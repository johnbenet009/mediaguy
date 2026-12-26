# MediaGuy 2.0.1 — Mixer and remote update

## Install the patch
1. Close MediaGuy and make a backup of your v2.0.0 source project.
2. Extract the ZIP into the project's root folder (the folder containing package.json). Replace conflicting files. Preserve your existing node_modules and application data.
3. Run `npm run build` then `npm start` (or `npm run dev`). No new npm packages are required. The patch also includes the changed generated public assets so that an existing source installation can be started without rebuilding.
4. To build a new Windows installer, use your existing installer build command.

## Changes
- YouTube Preview autoplays silently and has playback, seek and playlist controls. The center Take live button transfers the selected video/playlist index and cue position to Program; it pauses the Preview. Program controls adjust live playback and audio. A single desktop audio owner prevents duplicates across displays.
- Projection uses full-size, overflow-hidden embeds without MediaGuy's loading/error messages or normal YouTube player controls. Output follows the Program clock, rather than restarting from zero. YouTube transitions use cuts.
- The centered Take live button works for available Preview sources. Phone camera lens selection and zoom +/- sit below the images, not in a modal.
- Remote home is now a direct dashboard for Timer, Bible, Songs, Transcript, and live screen views. Camera-only invitations remain separate. Camera pages report connection loss and request screen wake lock where supported.
- Updated Help and version information.

## Acceptance test
- Add an embeddable YouTube video that you are authorized to use. Preview and seek to a distinctive point; pause it, then Take live. Confirm Program and external screen start near that position. Repeat while playing.
- Verify the Program speaker is unmuted and volume is up. If using HDMI audio, select the HDMI playback device in Windows. Existing saved sources retain their previous mute setting. Check for duplicated audio by opening another output.
- Check projection for no MediaGuy scrollbar, loading message or operator transport. Native YouTube title/branding, ads, buffering, end screens and captions affected by YouTube preferences are outside MediaGuy's full control. A locally supplied, authorized MP4 is the reliable choice for completely clean background video.
- Switch between Timer and Bible/Songs while YouTube is live. Return to the mixer and verify Program still plays.
- Connect an iPhone or Android on Same Wi-Fi and then Online; select a lens, use +/− and reset by tapping the zoom value. Confirm the picture stays visible. Try different available lenses; some browsers do not expose every physical lens.
- Open the remote dashboard via the PIN-protected remote link and verify each control panel, then confirm camera-only links cannot issue timer/Bible control commands.
- Test with a second screen and actual remote network before using at a live event. Separate YouTube players can buffer at different times and may take a moment to synchronize; this is not a frame-exact video mixer.
