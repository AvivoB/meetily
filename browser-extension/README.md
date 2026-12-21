# Meetily for Google Meet (Chrome extension)

Labels Meetily transcripts with the Google Meet participant who was speaking.
It works without Meet captions: speaker detection happens in the Meet tab and
only speaking spans (name + start/end time) are sent to the Meetily desktop app.

## How it works

1. `src/page-audio.js` runs in the Meet page and reads WebRTC audio levels from
   `RTCPeerConnection.getStats()`: the microphone Meet is sending (zero when you
   are muted) and the loudest received stream. No audio samples are accessed.
2. `src/content.js` turns those levels into speakers:
   - **You**: microphone level above the threshold.
   - **Others**: received audio above the threshold, attributed to the
     participant whose Meet tile shows the speaking animation, or to the only
     other participant in a one-to-one call.
3. `src/background.js` posts the spans to Meetily on `http://127.0.0.1:47811`.
4. Meetily converts each span to recording time when it arrives and, when the
   recording is saved, labels every transcript segment with the participant
   who spoke most during it (`frontend/src-tauri/src/meet_bridge/`).

Spans only count while Meetily is recording (pauses are ignored). Start the
Meetily recording before or during the call; labels appear on the saved meeting.

## Install

Each Windows release of this fork ships the extension as
`meetily-meet-extension_<version>.zip`. Unzip it, then:

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the unzipped folder (or this
   `browser-extension/` folder when developing).
3. Join a Meet call, start recording in Meetily, and open the extension popup:
   it shows whether Meetily is reachable and who is currently detected as speaking.

## Tuning and troubleshooting

- Set **Your name in transcripts** in the popup; otherwise the name shown on
  your Meet tile (or "Me") is used.
- Enable **Show detection overlay** (popup → Advanced) to outline tiles in Meet
  (green = speaking) and display live audio levels against the thresholds.
- Meet's markup is obfuscated and changes over time. All DOM assumptions
  (tile, name and self selectors) are grouped at the top of `src/content.js`.
- Participants who are not visible as a tile (large calls, presentation
  layouts) cannot be attributed; their speech stays unlabeled unless the call
  is one-to-one.

## Privacy

The bridge listens on loopback only and rejects requests coming from web pages
(any `Origin` that is not a browser extension). Only participant display names
and timings are sent; no audio or caption text leaves the Meet tab.
