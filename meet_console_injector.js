(function() {
    console.log("%c[Google Meet Sync] Script loaded. Initializing WebSocket...", "color: #00AC47; font-weight: bold; font-size: 14px;");

    // Chataigne WebSocket Server Configuration
    var wsUrl = 'ws://127.0.0.1:8080';
    var reconnectDelayMs = 2000;

    // Clean up any previous injector instance before starting
    if (window.meetSyncCleanup) {
        try { window.meetSyncCleanup(); } catch (e) {}
    }

    var ws = null;
    var reconnectTimer = null;
    var isCleanedUp = false;
    var reactionCount = 0;
    var lastTileReactions = {};
    var lastParticipantNames = {};

    // State Tracking
    var lastState = {
        meetingTitle: null,
        muted: null,
        videoOff: null,
        handRaised: null,
        captionsOn: null,
        isHost: null,
        screenSharing: null,
        screenSharer: null,
        localSharing: null,
        participantsPanelOpen: null,
        chatPanelOpen: null,
        hostPanelOpen: null,
        activeSpeaker: null,
        participantsCount: null,
        participantsJson: null,
        lastChatSender: null,
        lastChatMessage: null,
        lastCaptionSender: null,
        lastCaptionText: null
    };

    var REACTION_CODE_MAP = {
        '💖': 'sparkling_heart',
        '👍': 'thumbs_up',
        '🎉': 'party_popper',
        '👏': 'clapping_hands',
        '😂': 'tears_of_joy',
        '😮': 'open_mouth',
        '😢': 'crying_face',
        '🤔': 'thinking_face',
        '👎': 'thumbs_down'
    };

    function emojiToAlnumCode(emoji) {
        if (!emoji) return '';
        if (REACTION_CODE_MAP[emoji]) return REACTION_CODE_MAP[emoji];
        var cps = [];
        for (var i = 0; i < emoji.length; i++) {
            var cp = emoji.codePointAt(i);
            if (cp > 0xffff) i++;
            if (cp !== 0xfe0f) cps.push(cp.toString(16));
        }
        return cps.join('_');
    }

    // Helper to send flat JSON payloads to Chataigne WebSocket Server (Protocol: JSON)
    function sendToChataigne(payload) {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
            return false;
        }
        try {
            ws.send(JSON.stringify(payload));
            return true;
        } catch (e) {
            console.error("[Google Meet Sync] Failed to send WebSocket message:", e);
            return false;
        }
    }

    function sendFullState() {
        sendToChataigne({ event: 'clearParticipants' });
        var snapshot = {
            event: 'connectionStatus',
            connectionStatus: 'connected',
            error: ''
        };
        [
            'meetingTitle', 'muted', 'videoOff', 'handRaised', 'captionsOn', 'isHost',
            'screenSharing', 'screenSharer', 'localSharing',
            'participantsPanelOpen', 'chatPanelOpen', 'hostPanelOpen',
            'activeSpeaker', 'participantsCount'
        ].forEach(function(k) {
            if (lastState[k] !== null) snapshot[k] = lastState[k];
        });
        if (lastState.participantsJson !== null) {
            try { snapshot.participants = JSON.parse(lastState.participantsJson); } catch (e) {}
        }
        sendToChataigne(snapshot);
    }

    function connectWebSocket() {
        if (isCleanedUp) return;

        try {
            ws = new WebSocket(wsUrl);
        } catch (e) {
            console.error("[Google Meet Sync] WebSocket creation failed (check CSP / URL):", e);
            scheduleReconnect();
            return;
        }

        ws.onopen = function() {
            console.log("%c[Google Meet Sync] Connected to Chataigne at " + wsUrl, "color: #2ECC71; font-weight: bold;");
            sendFullState();
            checkMeetingState();
        };

        ws.onclose = function() {
            if (!isCleanedUp) {
                console.warn("[Google Meet Sync] WebSocket closed. Reconnecting in " + (reconnectDelayMs / 1000) + "s...");
                scheduleReconnect();
            }
        };

        ws.onerror = function(err) {
            console.error("[Google Meet Sync] WebSocket error:", err);
        };

        ws.onmessage = function(evt) {
            try {
                var cmd = JSON.parse(evt.data);
                if (cmd && cmd.action) {
                    handleCommand(cmd);
                }
            } catch (e) {
                console.warn("[Google Meet Sync] Failed to parse command from Chataigne:", evt.data, e);
            }
        };
    }

    function scheduleReconnect() {
        if (isCleanedUp || reconnectTimer) return;
        reconnectTimer = setTimeout(function() {
            reconnectTimer = null;
            connectWebSocket();
        }, reconnectDelayMs);
    }

    function isVisible(el) {
        return !!(el && (el.offsetParent !== null || el.getClientRects().length > 0));
    }

    function getPeopleBadgeButton() {
        var region = document.querySelector('[role="region"][aria-label="Call feature notifications and actions"]');
        if (region) {
            var btn = region.querySelector('[role="button"][aria-labelledby="DPUxh-nav9Xe"]');
            if (btn) return btn;
            var btns = region.querySelectorAll('[role="button"]');
            for (var i = 0; i < btns.length; i++) {
                var label = (btns[i].getAttribute('aria-label') || '') + ' ' + (btns[i].textContent || '');
                if (label.toLowerCase().indexOf('people') !== -1) return btns[i];
            }
        }
        return document.querySelector('button[aria-label="People"], button[data-panel-id="1"]');
    }

    function isPanelOpen(panelId) {
        var panel = document.querySelector('aside[aria-label="Side panel"] [data-panel-id="' + panelId + '"]');
        return isVisible(panel);
    }

    function ensurePeoplePanel(cb) {
        if (isPanelOpen('1')) {
            cb();
            return;
        }
        var btn = getPeopleBadgeButton();
        if (btn) {
            btn.click();
            setTimeout(cb, 300);
        }
    }

    function handleCommand(cmd) {
        if (cmd.action === 'setMute') {
            var micBtn = document.querySelector('button[jsname="hw0c9"], button[aria-label*="microphone"]');
            if (micBtn) {
                var isMuted = micBtn.getAttribute('data-is-muted') === 'true' ||
                              (micBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('turn on') !== -1;
                if (isMuted !== !!cmd.value) micBtn.click();
            }
        } else if (cmd.action === 'setVideo') {
            var camBtn = document.querySelector('button[jsname="psRWwc"], button[aria-label*="camera"]');
            if (camBtn) {
                var isOff = camBtn.getAttribute('data-is-muted') === 'true' ||
                            (camBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('turn on') !== -1;
                if (isOff !== !!cmd.value) camBtn.click();
            }
        } else if (cmd.action === 'setHandRaised') {
            var handBtn = document.querySelector('button[jsname="FpSaz"], button[aria-label*="Raise hand"], button[aria-label*="Lower hand"]');
            if (handBtn) {
                var isRaised = handBtn.getAttribute('aria-pressed') === 'true' ||
                               (handBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('lower') !== -1;
                if (isRaised !== !!cmd.value) handBtn.click();
            }
        } else if (cmd.action === 'setCaptions') {
            var capBtn = document.querySelector('button[aria-label="Captions and translation"], button[aria-label*="captions"]');
            if (capBtn) {
                var capOn = capBtn.getAttribute('aria-pressed') === 'true' ||
                            (capBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('turn off') !== -1;
                if (capOn !== !!cmd.value) capBtn.click();
            }
        } else if (cmd.action === 'sendReaction' && cmd.reaction) {
            triggerReaction(cmd.reaction);
        } else if (cmd.action === 'sendChatMessage' && cmd.message) {
            sendMeetChatMessage(cmd.message);
        } else if (cmd.action === 'setParticipantsPanel') {
            var pOpen = isPanelOpen('1');
            if (pOpen !== !!cmd.value) {
                var pBtn = getPeopleBadgeButton();
                if (pBtn) pBtn.click();
            }
        } else if (cmd.action === 'setChatPanel') {
            var cBtn = document.querySelector('button[jsname="A5il2e"][data-panel-id="2"], button[aria-label="Chat with everyone"]');
            if (cBtn) {
                var cOpen = cBtn.getAttribute('aria-expanded') === 'true' || isPanelOpen('2');
                if (cOpen !== !!cmd.value) cBtn.click();
            }
        } else if (cmd.action === 'setHostPanel') {
            var hBtn = document.querySelector('button[jsname="A5il2e"][data-panel-id="16"], button[aria-label="Host controls"]');
            if (hBtn) {
                var hOpen = hBtn.getAttribute('aria-expanded') === 'true' || isPanelOpen('16');
                if (hOpen !== !!cmd.value) hBtn.click();
            }
        } else if (cmd.action === 'pinParticipant' && cmd.name) {
            pinParticipantByName(cmd.name);
        } else if (cmd.action === 'openShareScreen') {
            var shareBtn = document.querySelector('button[jsname="hNGZQc"], button[aria-label="Share screen"]');
            if (shareBtn) shareBtn.click();
        } else if (cmd.action === 'muteAll') {
            ensurePeoplePanel(function() {
                var btns = document.querySelectorAll('aside[aria-label="Side panel"] [data-panel-id="1"] button');
                for (var i = 0; i < btns.length; i++) {
                    if ((btns[i].textContent || '').trim().toLowerCase() === 'mute all') {
                        btns[i].click();
                        return;
                    }
                }
            });
        } else if (cmd.action === 'muteParticipant' && cmd.name) {
            muteParticipantByName(cmd.name);
        } else if (cmd.action === 'removeParticipant' && cmd.name) {
            removeParticipantByName(cmd.name);
        } else if (cmd.action === 'leaveCall') {
            var leaveBtn = document.querySelector('button[jsname="CQylAd"][aria-label="Leave call"]');
            if (leaveBtn) leaveBtn.click();
        }
    }

    function triggerReaction(emoji) {
        var clickEmoji = function() {
            var btn = document.querySelector('[role="toolbar"][aria-label="Send a reaction"] button[data-emoji="' + emoji + '"], button[jsname="vnVdbf"][aria-label="' + emoji + '"]');
            if (btn) {
                btn.click();
                return true;
            }
            return false;
        };

        if (clickEmoji()) return;

        var launcher = document.querySelector('button[jsname="G0pghc"][aria-label="Send a reaction"]');
        if (launcher) {
            launcher.click();
            setTimeout(clickEmoji, 200);
        }
    }

    function sendMeetChatMessage(message) {
        var doSend = function() {
            var panel = document.querySelector('aside[aria-label="Side panel"] [data-panel-id="2"]') || document;
            var input = panel.querySelector('textarea[jsname="YPqjbf"], textarea[aria-label="Send a message"], textarea[aria-label*="Send a message"]');
            if (!input) {
                console.warn("[Google Meet Sync] Chat input not found.");
                return;
            }
            input.focus();
            if (input.tagName === 'TEXTAREA') {
                var setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
                if (setter) setter.call(input, message);
                else input.value = message;
                input.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
                document.execCommand('selectAll', false, null);
                document.execCommand('insertText', false, message);
            }

            setTimeout(function() {
                var sendBtn = panel.querySelector('button[jsname="SoqoBf"]:not([disabled]), button[aria-label="Send a message"]:not([disabled])');
                if (sendBtn) {
                    sendBtn.click();
                } else {
                    input.dispatchEvent(new KeyboardEvent('keydown', {
                        key: 'Enter',
                        code: 'Enter',
                        keyCode: 13,
                        which: 13,
                        bubbles: true,
                        cancelable: true
                    }));
                }
            }, 80);
        };

        if (isPanelOpen('2')) {
            doSend();
            return;
        }
        var cBtn = document.querySelector('button[jsname="A5il2e"][data-panel-id="2"], button[aria-label="Chat with everyone"]');
        if (cBtn) {
            cBtn.click();
            setTimeout(doSend, 300);
        }
    }

    function pinParticipantByName(targetName) {
        var needle = targetName.toLowerCase();
        var tiles = document.querySelectorAll('main [data-participant-id]');
        for (var i = 0; i < tiles.length; i++) {
            var nameEl = tiles[i].querySelector('[jsname="giiMnc"] .XEazBc span.notranslate, [jsname="giiMnc"] span.notranslate');
            var name = nameEl ? nameEl.textContent.trim().toLowerCase() : '';
            if (name.indexOf(needle) !== -1) {
                var pinBtn = tiles[i].querySelector('button[jsname="fxbmRe"][aria-label^="Pin "]');
                if (pinBtn) {
                    pinBtn.click();
                    return;
                }
            }
        }
    }

    function muteParticipantByName(targetName) {
        var needle = targetName.toLowerCase();
        var tiles = document.querySelectorAll('main [data-participant-id]');
        for (var i = 0; i < tiles.length; i++) {
            var nameEl = tiles[i].querySelector('[jsname="giiMnc"] .XEazBc span.notranslate, [jsname="giiMnc"] span.notranslate');
            var name = nameEl ? nameEl.textContent.trim().toLowerCase() : '';
            if (name.indexOf(needle) !== -1) {
                var muteBtn = tiles[i].querySelector('button[jsname="LgbsSe"][aria-label^="Mute "]:not([disabled])');
                if (muteBtn) {
                    muteBtn.click();
                    return;
                }
            }
        }

        ensurePeoplePanel(function() {
            var rows = document.querySelectorAll('[role="list"][aria-label="Participants"] [role="listitem"][data-participant-id]');
            for (var j = 0; j < rows.length; j++) {
                var rName = (rows[j].getAttribute('aria-label') || '').toLowerCase();
                if (rName.indexOf(needle) !== -1) {
                    var btn = rows[j].querySelector('button[aria-label^="Mute "]:not([disabled])');
                    if (btn) btn.click();
                    return;
                }
            }
        });
    }

    function removeParticipantByName(targetName) {
        var needle = targetName.toLowerCase();
        ensurePeoplePanel(function() {
            var rows = document.querySelectorAll('[role="list"][aria-label="Participants"] [role="listitem"][data-participant-id]');
            for (var i = 0; i < rows.length; i++) {
                var rName = (rows[i].getAttribute('aria-label') || '').toLowerCase();
                if (rName.indexOf(needle) !== -1) {
                    var moreBtn = rows[i].querySelector('button[jsname="YEvVxd"][aria-label="More actions"]');
                    if (moreBtn) {
                        moreBtn.click();
                        setTimeout(function() {
                            var items = document.querySelectorAll('[role="menu"] [role="menuitem"]');
                            for (var j = 0; j < items.length; j++) {
                                var txt = (items[j].textContent || '').trim().toLowerCase();
                                if (txt.indexOf('remove from the call') !== -1 || txt.indexOf('remove') !== -1) {
                                    items[j].click();
                                    return;
                                }
                            }
                        }, 180);
                    }
                    return;
                }
            }
        });
    }

    // Scrape Per-Participant Status from Video Tiles and People Panel Rows
    function scrapeParticipants() {
        var participants = {};

        // A. Video Tiles in <main>
        var tiles = document.querySelectorAll('main [data-participant-id]');
        for (var i = 0; i < tiles.length; i++) {
            var tile = tiles[i];
            var nameEl = tile.querySelector('[jsname="giiMnc"] .XEazBc span.notranslate, [jsname="giiMnc"] span.notranslate');
            if (!nameEl) continue;
            var name = nameEl.textContent.trim();
            if (!name) continue;

            var micIndicator = tile.querySelector('.JHK7jb');
            var isMuted = !!(micIndicator && micIndicator.classList.contains('FTMc0c'));
            var hasVideo = !!tile.querySelector('video');
            var isHandRaised = !!(tile.querySelector('.HwAV5d') || tile.querySelector('[data-hand-raised="true"], [aria-label*="hand raised"]'));

            var tileReactionCode = '';
            var reactionImg = tile.querySelector('[jsname="uwURIb"] img[data-emoji], .KFmDe img.RGrnrd[data-emoji]');
            if (reactionImg) {
                var rawEmoji = reactionImg.getAttribute('data-emoji') || reactionImg.getAttribute('alt') || '';
                tileReactionCode = emojiToAlnumCode(rawEmoji);
            }
            if (tileReactionCode && lastTileReactions[name] !== tileReactionCode) {
                reactionCount += 1;
                sendToChataigne({
                    event: 'reaction',
                    lastReactionSender: name,
                    lastReactionEmoji: tileReactionCode,
                    lastReactionCode: tileReactionCode,
                    reactionCount: reactionCount
                });
            }
            lastTileReactions[name] = tileReactionCode;

            participants[name] = {
                muted: isMuted,
                videoOff: !hasVideo,
                handRaised: isHandRaised,
                reaction: tileReactionCode,
                role: ''
            };
        }

        // B. People Panel Rows (enriches role & captures off-screen participants when panel is open)
        var rows = document.querySelectorAll('[role="list"][aria-label="Participants"] [role="listitem"][data-participant-id]');
        for (var j = 0; j < rows.length; j++) {
            var row = rows[j];
            var nameSpan = row.querySelector('.zWGUib');
            var name = nameSpan ? nameSpan.textContent.trim() : (row.getAttribute('aria-label') || '').trim();
            if (!name) continue;

            var roleEl = row.querySelector('.d93U2d');
            var role = roleEl ? roleEl.textContent.trim() : '';
            var rowMic = row.querySelector('.JHK7jb');
            var rowMuted = !!(rowMic && rowMic.classList.contains('FTMc0c'));

            if (!participants[name]) {
                participants[name] = {
                    muted: rowMuted,
                    videoOff: true,
                    handRaised: false,
                    reaction: '',
                    role: role
                };
            } else {
                participants[name].muted = rowMuted;
                if (role) participants[name].role = role;
            }
        }

        return Object.keys(participants).length > 0 ? participants : null;
    }

    // Scrape Meeting State
    function checkMeetingState() {
        var state = {};

        // 0. Meeting Title / Code
        var titleEl = document.querySelector('[jsname="NeC6gb"]');
        var unresolved = document.querySelector('[data-unresolved-meeting-id]');
        if (titleEl && titleEl.textContent.trim()) {
            state.meetingTitle = titleEl.textContent.trim();
        } else if (unresolved) {
            state.meetingTitle = unresolved.getAttribute('data-unresolved-meeting-id') || '';
        }

        // 1. Microphone Mute Status
        var micBtn = document.querySelector('button[jsname="hw0c9"]');
        if (micBtn) {
            state.muted = micBtn.getAttribute('data-is-muted') === 'true' ||
                          (micBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('turn on') !== -1;
        }

        // 2. Video Camera Status
        var camBtn = document.querySelector('button[jsname="psRWwc"]');
        if (camBtn) {
            state.videoOff = camBtn.getAttribute('data-is-muted') === 'true' ||
                             (camBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('turn on') !== -1;
        }

        // 3. Hand Raised Status
        var handBtn = document.querySelector('button[jsname="FpSaz"]');
        if (handBtn) {
            state.handRaised = handBtn.getAttribute('aria-pressed') === 'true' ||
                               (handBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('lower') !== -1;
        }

        // 4. Captions Status
        var capBtn = document.querySelector('button[aria-label="Captions and translation"]');
        if (capBtn) {
            state.captionsOn = capBtn.getAttribute('aria-pressed') === 'true';
        }

        // 5. Host Role & Side Panel States
        var hostBtn = document.querySelector('button[jsname="A5il2e"][data-panel-id="16"][aria-label="Host controls"]');
        state.isHost = !!hostBtn;
        state.participantsPanelOpen = isPanelOpen('1');
        state.chatPanelOpen = isPanelOpen('2');
        state.hostPanelOpen = isPanelOpen('16');

        // 6. Participants Count
        var countEl = document.querySelector('[role="region"][aria-label="Call feature notifications and actions"] .fs3avc') ||
                      document.querySelector('[data-panel-id="1"] .MKVSQd');
        if (countEl) {
            var num = parseInt(countEl.textContent.trim(), 10);
            if (!isNaN(num)) state.participantsCount = num;
        }

        // 7. Screen Sharing State
        var shareBtn = document.querySelector('button[jsname="hNGZQc"]');
        var isLocalSharing = !!(shareBtn && (shareBtn.getAttribute('aria-label') || '').toLowerCase().indexOf('stop') !== -1);
        state.localSharing = isLocalSharing;
        var presTile = document.querySelector('[data-requested-participant-id][data-tile-media-id*="presentation"], [aria-label*="presentation"]');
        state.screenSharing = isLocalSharing || !!presTile;
        state.screenSharer = '';

        // 8. Active Speaker (heuristic: tile with speaking indicator)
        var speakingTile = document.querySelector('main [data-participant-id] .tC2Wod.v5h6Xc');
        if (speakingTile) {
            var pTile = speakingTile.closest('[data-participant-id]');
            var sName = pTile ? pTile.querySelector('[jsname="giiMnc"] .XEazBc span.notranslate, [jsname="giiMnc"] span.notranslate') : null;
            if (sName) state.activeSpeaker = sName.textContent.trim();
        }

        // Detect and dispatch state changes
        var changes = { event: 'stateUpdate' };
        var hasChanges = false;

        [
            'meetingTitle', 'muted', 'videoOff', 'handRaised', 'captionsOn', 'isHost',
            'screenSharing', 'screenSharer', 'localSharing',
            'participantsPanelOpen', 'chatPanelOpen', 'hostPanelOpen',
            'activeSpeaker', 'participantsCount'
        ].forEach(function(key) {
            if (state[key] !== lastState[key] && state[key] !== undefined && state[key] !== null) {
                lastState[key] = state[key];
                changes[key] = state[key];
                hasChanges = true;
            }
        });

        // 9. Per-Participant Status & Leave Detection
        var participants = scrapeParticipants() || {};
        var currentNames = Object.keys(participants);

        Object.keys(lastParticipantNames).forEach(function(prevName) {
            if (!participants[prevName]) {
                delete lastTileReactions[prevName];
                sendToChataigne({
                    event: 'participantLeft',
                    removedParticipant: prevName
                });
            }
        });
        lastParticipantNames = {};
        currentNames.forEach(function(n) { lastParticipantNames[n] = true; });

        if (currentNames.length > 0) {
            var participantsJson = JSON.stringify(participants);
            if (participantsJson !== lastState.participantsJson) {
                lastState.participantsJson = participantsJson;
                changes.participants = participants;
                hasChanges = true;
            }
        } else if (lastState.participantsJson !== null) {
            lastState.participantsJson = null;
        }

        if (hasChanges) {
            sendToChataigne(changes);
        }

        checkChatObserver();
        checkCaptionsObserver();
    }

    // 10. Chat Messages Observer
    var observedChatContainer = null;
    var chatObserver = null;

    function emitLatestChatFromPanel(panel) {
        var groups = panel.querySelectorAll('.Ss4fHf[jsname="Ypafjf"]');
        if (groups.length > 0) {
            var lastGroup = groups[groups.length - 1];
            var senderEl = lastGroup.querySelector('[data-sender-name], .YTbUzc, .poVWob');
            var sender = senderEl ? senderEl.textContent.trim() : '';
            var msgNodes = lastGroup.querySelectorAll('[data-message-text], .oIy2qc, [jsname="dTKtvb"]');
            var text = msgNodes.length > 0 ? msgNodes[msgNodes.length - 1].textContent.trim() : '';

            if (!text) {
                var leaves = [];
                var all = lastGroup.querySelectorAll('div, span');
                for (var i = 0; i < all.length; i++) {
                    if (all[i].children.length === 0 && all[i].textContent.trim()) {
                        leaves.push(all[i].textContent.trim());
                    }
                }
                if (leaves.length >= 2) {
                    if (!sender) sender = leaves[0];
                    text = leaves[leaves.length - 1];
                } else if (leaves.length === 1) {
                    text = leaves[0];
                }
            }

            if (text && (lastState.lastChatMessage !== text || lastState.lastChatSender !== (sender || 'Participant'))) {
                lastState.lastChatMessage = text;
                lastState.lastChatSender = sender || 'Participant';
                sendToChataigne({
                    event: 'chatMessage',
                    lastChatSender: lastState.lastChatSender,
                    lastChatMessage: text
                });
            }
        }
    }

    function checkChatObserver() {
        var chatContainer = document.querySelector('aside[aria-label="Side panel"] [data-panel-id="2"]');

        if (chatContainer && chatContainer !== observedChatContainer) {
            if (chatObserver) {
                try { chatObserver.disconnect(); } catch (e) {}
            }
            observedChatContainer = chatContainer;
            console.log("[Google Meet Sync] Chat panel found. Observing chat messages...");
            emitLatestChatFromPanel(chatContainer);

            chatObserver = new MutationObserver(function() {
                emitLatestChatFromPanel(chatContainer);
            });
            chatObserver.observe(chatContainer, { childList: true, subtree: true });
        } else if (!chatContainer && observedChatContainer) {
            observedChatContainer = null;
            if (chatObserver) {
                try { chatObserver.disconnect(); } catch (e) {}
                chatObserver = null;
            }
        }
    }

    // 11. Live Captions Observer
    var observedCaptionsContainer = null;
    var captionsObserver = null;

    function emitLatestCaption(container) {
        var blocks = container.querySelectorAll('.nMcdL');
        if (blocks.length === 0) return;
        var lastBlock = blocks[blocks.length - 1];
        var senderEl = lastBlock.querySelector('.NWpY1d');
        var textEl = lastBlock.querySelector('.ygicle');
        var sender = senderEl ? senderEl.textContent.trim() : '';
        var text = textEl ? textEl.textContent.trim() : '';
        if (text && (lastState.lastCaptionText !== text || lastState.lastCaptionSender !== sender)) {
            lastState.lastCaptionSender = sender;
            lastState.lastCaptionText = text;
            sendToChataigne({
                event: 'caption',
                lastCaptionSender: sender,
                lastCaptionText: text
            });
        }
    }

    function checkCaptionsObserver() {
        var captionsContainer = document.querySelector('.a4cQT');

        if (captionsContainer && captionsContainer !== observedCaptionsContainer) {
            if (captionsObserver) {
                try { captionsObserver.disconnect(); } catch (e) {}
            }
            observedCaptionsContainer = captionsContainer;
            console.log("[Google Meet Sync] Captions container found. Observing live captions...");
            emitLatestCaption(captionsContainer);

            captionsObserver = new MutationObserver(function() {
                emitLatestCaption(captionsContainer);
            });
            captionsObserver.observe(captionsContainer, { childList: true, subtree: true, characterData: true });
        } else if (!captionsContainer && observedCaptionsContainer) {
            observedCaptionsContainer = null;
            if (captionsObserver) {
                try { captionsObserver.disconnect(); } catch (e) {}
                captionsObserver = null;
            }
        }
    }

    // Connect WebSocket and set up periodic check for state updates
    connectWebSocket();
    var stateCheckInterval = setInterval(checkMeetingState, 1000);
    checkMeetingState();

    window.meetSyncCleanup = function() {
        isCleanedUp = true;
        clearInterval(stateCheckInterval);
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        if (chatObserver) {
            try { chatObserver.disconnect(); } catch (e) {}
            chatObserver = null;
        }
        if (captionsObserver) {
            try { captionsObserver.disconnect(); } catch (e) {}
            captionsObserver = null;
        }
        if (ws) {
            try {
                sendToChataigne({ event: 'connectionStatus', connectionStatus: 'disconnected' });
                ws.close();
            } catch (e) {}
            ws = null;
        }
        console.log("[Google Meet Sync] Cleaned up previous observer instance.");
    };
})();
