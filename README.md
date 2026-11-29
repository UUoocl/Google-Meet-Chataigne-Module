# Google Meet Custom Module (WebSocket Server)

A Chataigne community custom module based on `WebSocket Server` that receives Google Meet meeting events and sends bidirectional control commands over WebSocket via the included [meet_console_injector.js](meet_console_injector.js) browser console script.

video introduction: [https://youtu.be/4YzFXcEraXA](https://youtu.be/4YzFXcEraXA)

## Architecture

```
Browser (Google Meet: https://meet.google.com/...)
  └── meet_console_injector.js (DevTools console)
        ├── Polls DOM (1s): meetingTitle, muted, videoOff, handRaised, captionsOn,
        │                   isHost, screenSharing, localSharing, panel states,
        │                   activeSpeaker, participantsCount
        ├── Scrapes video tiles & People panel: per-participant state & leave events
        ├── MutationObserver: chat messages & live captions
        └── WebSocket client (ws://127.0.0.1:8080, auto-reconnect)
              ▲▼ Bidirectional JSON messages
Chataigne (Google Meet / WebSocket Server, Protocol: JSON)
  ├── Auto-parses incoming JSON into pre-declared & dynamic Chataigne Values
  └── googleMeet.js
        ├── Clears all values & participants on load
        ├── Fires responseReceived / onStateChanged / onChatMessage / onReaction triggers
        └── Sends control commands back over WebSocket
```

## Features

- Pre-configured `WebSocket Server` in `JSON` mode on port `8080` (`ws://127.0.0.1:8080`).
- **Pre-declared read-only Chataigne Values:**
  - `connectionStatus`, `meetingTitle`, `activeSpeaker`, `muted`, `videoOff`, `handRaised`, `captionsOn`, `isHost`, `screenSharing`, `screenSharer`, `localSharing`, `participantsPanelOpen`, `chatPanelOpen`, `hostPanelOpen`, `participantsCount`, `removedParticipant`, `lastChatSender`, `lastChatMessage`, `lastCaptionSender`, `lastCaptionText`, `lastReactionSender`, `lastReactionEmoji`, `lastReactionCode`, `reactionCount`, `event`, `error`
- **Dynamic per-participant Values** (auto-cleared on load, removed when participants leave):
  - `participants.<name>.muted`, `participants.<name>.videoOff`, `participants.<name>.handRaised`, `participants.<name>.reaction`, `participants.<name>.role`
- **Convenience Triggers:**
  - `responseReceived` — fires on every incoming WebSocket message.
  - `onStateChanged` — fires when meeting state values change.
  - `onChatMessage` — fires when a new chat message arrives (`lastChatSender` / `lastChatMessage`).
  - `onCaption` — fires when a live caption updates (`lastCaptionSender` / `lastCaptionText`).
  - `onReaction` — fires when a reaction is received (`lastReactionSender` / `lastReactionEmoji`).
- **Bidirectional Commands (Chataigne → Google Meet):**
  - **Send Chat Message** (`Message`)
  - **Send Reaction** (`Reaction` Enum: `💖`, `👍`, `🎉`, `👏`, `😂`, `😮`, `😢`, `🤔`, `👎`)
  - **Set Mute** (`Muted`)
  - **Set Video** (`Video Off`)
  - **Set Hand Raised** (`Raised`)
  - **Set Captions** (`Enabled`)
  - **Set Participants Panel** (`Open`)
  - **Set Chat Panel** (`Open`)
  - **Set Host Controls Panel** (`Open`)
  - **Pin Participant** (`Participant Name`)
  - **Open Share Screen**
- **Host Commands (Chataigne → Google Meet, under `Host`):**
  - **Mute All**
  - **Mute Participant** (`Participant Name`)
  - **Remove Participant** (`Participant Name`)
  - **Leave Call**

## Installation

Copy or symlink this folder into Chataigne's custom modules directory:

```bash
ln -s "$(pwd)" ~/Documents/Chataigne/modules/"Google Meet"
```

(Or place it in a `modules/Google Meet` folder next to your `.noisette` project file.)

## Setup in Chataigne & Browser

1. In Chataigne, add **Software → Google Meet**:
   - Default **Local Port** is `8080` (adjust if needed).
2. Open your Google Meet call in Chrome (`https://meet.google.com/...`).
3. Open the browser's Developer Tools console (`F12` / `Cmd+Option+J`), paste the contents of [meet_console_injector.js](meet_console_injector.js), and press Enter.
   - If you changed the Chataigne **Local Port**, update `wsUrl` at the top of `meet_console_injector.js` before pasting.
