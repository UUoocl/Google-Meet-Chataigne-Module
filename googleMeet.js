/*
  Google Meet Custom Module (WebSocket Server + JSON Events & Commands)
  Receives Google Meet state, participant status, reactions, and chat events
  over WebSocket from meet_console_injector.js, and sends control commands back over
  the same WebSocket connection.
*/

var isInitializing = false;

var DEFAULT_VALUES = {
	connectionStatus: "disconnected",
	meetingTitle: "",
	activeSpeaker: "",
	muted: false,
	videoOff: false,
	handRaised: false,
	captionsOn: false,
	isHost: false,
	screenSharing: false,
	screenSharer: "",
	localSharing: false,
	participantsPanelOpen: false,
	chatPanelOpen: false,
	hostPanelOpen: false,
	participantsCount: 0,
	removedParticipant: "",
	lastChatSender: "",
	lastChatMessage: "",
	lastCaptionSender: "",
	lastCaptionText: "",
	lastReactionSender: "",
	lastReactionEmoji: "",
	lastReactionCode: "",
	reactionCount: 0,
	event: "",
	error: ""
};

var STATE_KEYS = [
	"muted", "videoOff", "handRaised", "captionsOn", "isHost",
	"activeSpeaker", "participantsCount", "meetingTitle",
	"screenSharing", "screenSharer", "localSharing",
	"participantsPanelOpen", "chatPanelOpen", "hostPanelOpen"
];

function clearParticipants()
{
	if (!local.values.participants) return;
	if (typeof local.values.removeContainer == "function")
	{
		local.values.removeContainer("participants");
	}
	else if (typeof local.values.participants.clear == "function")
	{
		local.values.participants.clear();
	}
}

function removeParticipant(name)
{
	if (!name || name === "" || !local.values.participants) return;
	if (typeof local.values.participants.removeContainer == "function")
	{
		local.values.participants.removeContainer(name);
	}
}

function clearValues()
{
	isInitializing = true;
	var keys = [
		"connectionStatus", "meetingTitle", "activeSpeaker", "muted", "videoOff",
		"handRaised", "captionsOn", "isHost", "screenSharing", "screenSharer",
		"localSharing", "participantsPanelOpen", "chatPanelOpen", "hostPanelOpen",
		"participantsCount", "removedParticipant", "lastChatSender", "lastChatMessage",
		"lastCaptionSender", "lastCaptionText",
		"lastReactionSender", "lastReactionEmoji", "lastReactionCode", "reactionCount", "event", "error"
	];
	for (var i = 0; i < keys.length; i++)
	{
		var k = keys[i];
		if (local.values[k])
		{
			local.values[k].set(DEFAULT_VALUES[k]);
		}
	}
	clearParticipants();
	isInitializing = false;
}

function init()
{
	clearValues();
}

function wsMessageReceived(connectionId, message)
{
	if (local.values.responseReceived)
	{
		local.values.responseReceived.trigger();
	}
}

function isStateKey(name)
{
	for (var i = 0; i < STATE_KEYS.length; i++)
	{
		if (STATE_KEYS[i] == name) return true;
	}
	return false;
}

function moduleValueChanged(value)
{
	if (isInitializing) return;

	if (value.name == "lastChatMessage" || value.name == "lastChatSender")
	{
		if (local.values.onChatMessage)
		{
			local.values.onChatMessage.trigger();
		}
	}
	else if (value.name == "lastCaptionText")
	{
		if (local.values.onCaption)
		{
			local.values.onCaption.trigger();
		}
	}
	else if (value.name == "reactionCount")
	{
		if (local.values.onReaction)
		{
			local.values.onReaction.trigger();
		}
	}
	else if (isStateKey(value.name))
	{
		if (local.values.onStateChanged)
		{
			local.values.onStateChanged.trigger();
		}
	}
	else if (value.name == "event")
	{
		if (value.get() == "clearParticipants")
		{
			clearParticipants();
		}
	}
	else if (value.name == "removedParticipant")
	{
		var leftName = value.get();
		if (leftName != "")
		{
			removeParticipant(leftName);
		}
	}
	else if (value.name == "error")
	{
		var err = value.get();
		if (err != "")
		{
			script.logWarning("Google Meet error: " + err);
		}
	}
}

function escapeJson(str)
{
	var s = "" + str;
	var out = "";
	for (var i = 0; i < s.length; i++)
	{
		var c = s.charAt(i);
		if (c == "\\") out += "\\\\";
		else if (c == "\"") out += "\\\"";
		else if (c == "\n") out += "\\n";
		else if (c == "\r") out += "\\r";
		else if (c == "\t") out += "\\t";
		else out += c;
	}
	return out;
}

function sendChatMessage(message)
{
	if (!message || message === "")
	{
		script.logWarning("Chat message is empty");
		return;
	}
	local.send('{"action":"sendChatMessage","message":"' + escapeJson(message) + '"}');
}

function sendReaction(reaction)
{
	if (!reaction || reaction === "")
	{
		script.logWarning("Reaction is empty");
		return;
	}
	local.send('{"action":"sendReaction","reaction":"' + escapeJson(reaction) + '"}');
}

function setMute(muted)
{
	local.send('{"action":"setMute","value":' + (muted ? "true" : "false") + '}');
}

function setVideo(videoOff)
{
	local.send('{"action":"setVideo","value":' + (videoOff ? "true" : "false") + '}');
}

function setHandRaised(raised)
{
	local.send('{"action":"setHandRaised","value":' + (raised ? "true" : "false") + '}');
}

function setCaptions(enabled)
{
	local.send('{"action":"setCaptions","value":' + (enabled ? "true" : "false") + '}');
}

function setParticipantsPanel(open)
{
	local.send('{"action":"setParticipantsPanel","value":' + (open ? "true" : "false") + '}');
}

function setChatPanel(open)
{
	local.send('{"action":"setChatPanel","value":' + (open ? "true" : "false") + '}');
}

function setHostPanel(open)
{
	local.send('{"action":"setHostPanel","value":' + (open ? "true" : "false") + '}');
}

function pinParticipant(participantName)
{
	if (!participantName || participantName === "")
	{
		script.logWarning("Participant Name is empty");
		return;
	}
	local.send('{"action":"pinParticipant","name":"' + escapeJson(participantName) + '"}');
}

function openShareScreen()
{
	local.send('{"action":"openShareScreen"}');
}

function muteAll()
{
	local.send('{"action":"muteAll"}');
}

function muteParticipant(participantName)
{
	if (!participantName || participantName === "")
	{
		script.logWarning("Participant Name is empty");
		return;
	}
	local.send('{"action":"muteParticipant","name":"' + escapeJson(participantName) + '"}');
}

function removeParticipantAction(participantName)
{
	if (!participantName || participantName === "")
	{
		script.logWarning("Participant Name is empty");
		return;
	}
	local.send('{"action":"removeParticipant","name":"' + escapeJson(participantName) + '"}');
}

function leaveCall()
{
	local.send('{"action":"leaveCall"}');
}
