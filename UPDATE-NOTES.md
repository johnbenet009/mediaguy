# MediaGuy 1.0.5-test.8 — phone camera controls

Apply over test.7. Close MediaGuy, extract the patch into the existing project folder containing main.js, and overwrite existing files. No new dependencies. Start MediaGuy and reload the phone camera page so it uses the new controls.

## What's new

- Back camera, Front camera, zoom slider and Reset zoom on both the phone camera page and each connected phone camera card in Display & Background.
- The phone reports its actual lens/zoom and errors back to the operator. The operator can control a mounted phone after it has started sharing, using either Same Wi-Fi or Online camera.
- Native camera zoom uses the camera's reported zoom range (up to 8× in the operator UI). Where the browser does not expose or apply native zoom, digital center crop supports 1×–3×. Digital zoom is applied to phone preview and MediaGuy's source thumbnail, Preview, Program, PiP, audience output, and captured pictures. It avoids a second video-encoding pipeline and does not increase the capture resolution. At high digital zoom picture detail will reduce.
- Front/rear switching replaces the video track while retaining the existing microphone track and mute state. Switching may briefly interrupt video, especially on phones requiring the current camera to be released first. If a camera is unavailable the previous camera is attempted again. If a direct connection cannot replace its video track, the existing relay can act as a fallback.
- The existing connection modal, certificates, YouTube integration, phone audio and other features have not been replaced.

## Test

1. Connect an iPhone/Android phone and start its camera, then mount it on a tripod.
2. Use the camera card's zoom slider and Reset zoom; check Preview and audience output.
3. Switch front and back from the computer. Check phone controls reflect the actual setting.
4. Capture a picture while digitally zoomed and verify the crop.
5. Repeat over an online connection and with microphone sharing enabled/muted.
6. Stop sharing during a lens switch and confirm the camera does not stay active.

Automated tests: 74 total, 71 passed, zero failed, three skipped (network interface unavailable). TypeScript and production build passed. The native zoom range and camera switching depend on phone/browser hardware and permissions; they have not been tested with physical phones in this environment. Existing frontend bundle-size warning remains.
