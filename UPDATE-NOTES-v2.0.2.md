# MediaGuy v2.0.2 — YouTube PiP fix

Apply this patch over v2.0.1. Close MediaGuy, back up the source folder, extract the archive to the folder containing package.json, replace affected files, then run `npm run dev`. No extra dependencies are required.

- YouTube's PiP preview, live mixer and projection now instantiate players rather than source-card placeholders.
- The player uses a responsive viewport for small PiP boxes; dragging the draft remains possible.
- Take PiP live transfers the draft time and playlist item. Reapplying a live PiP layout keeps the existing cue. Program publishes playback updates for external displays.
- The live PiP audio follows the YouTube source card's mute and volume settings. Preview and audience instances are silent to avoid duplicates; the PC Program player provides audio. A YouTube source already used as the main Program does not produce a second audio stream from PiP.
- Clear PiP removes the PiP players. Normal full-screen YouTube and other PiP sources retain their existing workflow.

Test with an embeddable video you have permission to use: select a camera as the background, add YouTube using its Layers button, check movement in the Preview box, drag it into position, then click Take PiP live. Check the external display and the source mute/volume, then Clear PiP. Retest normal full-screen YouTube. For a specific starting point, cue the YouTube video in the main Preview before adding it to PiP. Allow a moment for independently embedded players to buffer and synchronize.

Automated tests, lint, type checking and production build passed. Physical projector and live internet playback compatibility remain to be verified on your equipment.
