# MediaGuy 1.0.5-test.3 — branding, timer visibility and camera handoff

This is a source test build, not a signed Windows installer. It builds on test.2, retains its existing features and supplied Bible data, and includes a rebuilt frontend in public/. Your existing workspace data is not overwritten by extracting the ZIP.

## Install and test on Windows

Back up the existing MediaGuy workspace/user data and close the running app. Extract to a new directory. In the extracted MediaGuy directory, use Node.js 24 LTS:

```bash
npm ci
npm --prefix vite-core ci
npm run build
npx electron-builder install-app-deps
npm start
```

After acceptance testing, build your local installer with `npm run build-installer`. Do not run release-win for testing; that publishes to GitHub. Dependencies, generated installers and signing keys are not included.

## Branding
- Display settings → Branding → On-screen branding. Import one or more images (including animated GIF); files are copied to managed local media storage.
- Each logo has nine placement choices, size (3–75% of screen width), opacity (0–100%) and individual duration (1–86,400 seconds). 60 seconds is one minute. Move first changes rotation order; restart rotation restarts the shared wall-clock schedule. Disable rotation to use the first logo only.
- Branding is now separate from timer text, and remains visible on Bible/Songs and background-only output. Existing church logos are read as a legacy fallback. Portable workspace export includes managed logo images and the branding preference.
- Live Timer control shows a branding preview. The overlay renders just one logo at a time, not all animated GIFs simultaneously.

## Timer display
- Timer → Live → Timer on display: Auto hides idle/finished zero timers, Hide timer keeps the background while the countdown continues, Always show is explicit (including 00:00).
- Starting a new manual timer restores Auto; queued automatic programs respect the current visibility mode. Reset clears timer text; Hide timer restores a previously cleared background.
- Escape should return to the assigned shared output whether the timer is running or idle. A hidden/finished timer should leave the configured background visible.
- Separate external screens remain independent. Clock and alerts are separate cues.
- Auto no longer holds the projected 00:00 completion animation indefinitely; Always show is available for events that want it.

## Transitions and output
- The shared display now keeps its live background mounted while Timer and Bible/Songs content change. Bible text renders transparently over that background, using its configured style and song override.
- An incoming mixer source remains hidden until its image is loaded, video has decoded frames, or an embedded page has loaded. The previous picture is retained during the switch; transition animation starts after readiness. Cut mode still waits for readiness. A small rolling video still can bridge a stopped camera connection while the next source initializes. PiP and logo layers are separate from the main source transition.
- The former default blue mixer fallback is replaced by neutral black while the first source initializes. Explicitly selected solid colors still work. The Program preview indicates when it is waiting for a source.
- Network iframe loading cannot prove a real video frame is visible; failed sources may retain the previous picture until another source is selected. Video snapshots are low resolution for performance. Hardware and cross-source transition acceptance testing is still required.

## Phone camera workflow
- Cameras → Connect phone → Secure link (recommended). This explicitly starts the existing temporary Cloudflare HTTPS tunnel. Scan one QR, open in Safari/Chrome, allow camera/mic, start camera, select source in MediaGuy. Both devices should be on the same Wi-Fi. Internet is required for the tunnel; the link is temporary and not a production service or a TURN relay.
- Offline Wi-Fi opens a phone-friendly HTTP setup page using one QR. Follow the appropriate iPhone/Android trust instructions once, then open the secure camera link from the same page. Subsequent visits can skip the setup step if trust is still valid. The token is in a URL fragment, not an HTTP request path; the setup page rejects non-HTTPS or different-host targets.
- A phone browser cannot grant camera permission to an ordinary insecure LAN IP. Local trust requires user approval; never bypass certificate warnings. Android device and policy support varies. For a production certificate-free flow, a managed trusted-domain endpoint and WebRTC connectivity design should be considered; it is not bundled.
- Stop the secure link when done and keep invitations private.

## Verification
- Automated checks: 55 tests total, 52 passed, zero failed, three network interface-dependent tests skipped. ESLint and TypeScript typecheck passed. Vite production build passed with its existing large-chunk advisory.
- A live browser/Electron smoke test was attempted but the execution environment lacks a usable browser executable. Physical projector, USB camera, iPhone/Android and Cloudflare tunnel have not been tested here.
- Test on a single external display first:
  1. Start a timer, project a Bible verse, then Escape. Verify the correct remaining time returns.
  2. Reset timer, project Bible, then Escape. Verify background only.
  3. Hide a running timer; project/clear lyrics and verify it remains hidden. Choose Auto to see the remaining time.
  4. Use solid color, image, video, webcam and phone feeds. Switch between Bible and timer repeatedly and take several camera transitions using Cut, Fade, Wipe and Slide.
  5. Add two static logos plus one animated GIF; set different position, opacity, size and timings. Check rotation persists across the Timer/Bible handoff and after restart.
  6. Test both phone connection modes, including a denied permission, interrupted internet, and a previously trusted device.
  7. Check scheduled videos, PiP, clock and alerts on the same output, then test a second external display when available.
  8. Compare CPU and memory with the previous version using Windows Task Manager, especially while transcription and a live camera are active.
