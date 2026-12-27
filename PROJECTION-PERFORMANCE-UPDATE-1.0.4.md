# MediaGuy 1.0.4 — Projection performance and startup hotfix

Apply over the latest 1.0.4 AI model update. Close MediaGuy, back up the project, extract into the project root and replace matching files. The compiled frontend assets are included. No new dependencies or version changes.

## Timer and startup display

The default Bible/Songs navigation previously prevented the Timer output window from opening at startup. Startup now initializes the assigned external screen regardless of the active tab. Start, restart, resume, extra time, remote timer starts and service programs request the Timer output if missing. Starting the timer restores a previously cleared background. An active Bible/Songs/video output on the assigned screen is not replaced by a timer start; the existing handoff remains in control. No output is opened on the primary monitor.

## Camera projection

The local projection uses the live WebRTC relay first. It prefers available H.264 codecs without removing other codec options, sends video only (live camera audio is handled by the operator mixer), and prioritizes smooth motion instead of retaining full resolution at very low frame rates. The selected quality profile is the upper limit; sustained low decoded FPS causes scale reductions, and sustained recovery can raise quality again. This affects the local relay only, not the incoming phone stream or camera capture settings.

If the local relay is unavailable, the audience output requests only the newest frame through a bounded local cache. Frames are encoded asynchronously at up to approximately 15 FPS (10 FPS in Lite mode), capped at 1280 pixels on the long edge, without queuing stale images or sending the fallback through the general remote state channel. Encoding stops when no local fallback or remote viewer requires it. Browser remote output retains its separate lower-rate snapshot fallback. A stalled live relay retries and falls back while reconnecting.

Real frame rate and quality depend on capture speed, the machine, codec support and network conditions. A phone feed already using an internet JPEG fallback cannot be made smoother than the frames received from the phone.

## Test

1. Start MediaGuy with the external display already connected. Without projecting Bible verses, start a countdown and check the audience screen.
2. Project a Bible verse or song, press Escape, and verify the active countdown returns.
3. Set a camera live; compare Preview, Program and the physical audience display. In Display & Background, observe the output FPS and resolution for at least 30 seconds. Test 1080p/30, then Balanced (720p/24) if the computer cannot sustain the higher profile.
4. Switch to a solid background and back to the camera, and try a phone camera and PiP.

115 automated tests passed, 3 network-dependent tests skipped, no failures. Frontend lint, TypeScript and production build passed. Physical Windows display and camera performance must be verified on the target PC; these are code and regression tests, not real camera FPS measurements. The existing large-bundle build advisory remains.
