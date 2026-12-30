# MediaGuy

## Desktop development has moved to Rust

**New desktop work and Windows releases continue in [MediaGuy-Rust](MediaGuy-Rust/).** The original Electron implementation remains here for reference. Both versions share the React interface and parts of the application services. The current Windows app uses a Rust host, WebView2 and a local Node.js service.

We made the switch after seeing several problems during live services with the Electron version.

- The operator preview could stay smooth while the audience screen fell behind.
- Live camera backgrounds sometimes froze briefly, skipped frames and then jumped ahead. The delay could grow during a long service.
- We needed reliable projection from USB cameras such as the Blackmagic ATEM Mini and from remote phones on laptops with 8 GB of RAM and integrated graphics.

The Rust host manages the output windows and camera routing. The media path favors the latest available frame and limits buffering so stale frames do not keep accumulating. This addresses a source of progressive lag while preserving the existing operator workflow. Camera drivers, network quality and display hardware still affect end-to-end latency.

See the [Rust desktop guide](MediaGuy-Rust/README.md) for build instructions and tests. Run **MediaGuy-Rust/Start.cmd** to launch a built copy.

**An open-source toolkit for the people who make church services happen.**

MediaGuy brings service timing, presentation, remote operation, and camera workflows together for church media teams. It is an actively evolving project: the goal is to grow it into a practical, complete solution for church media operators, with input from the people using it every week.

> **Project status:** The desktop app is the primary application. Bible presentation, song editing and projection, transcription, reference detection, display backgrounds, and remote camera workflows are available and continue to evolve. The Android companion is an early camera-only implementation; it sends video frames but no audio.
>
> **Current desktop version:** 1.0.13

<img width="1916" height="1036" alt="image" src="https://github.com/user-attachments/assets/35defdb6-9b5b-47aa-864b-994266201c46" />



<img width="1919" height="1033" alt="image" src="https://github.com/user-attachments/assets/5bef41ac-1a11-4707-a9f9-cf827f58985f" />
<img width="1919" height="1035" alt="image" src="https://github.com/user-attachments/assets/9762bf8f-3358-4e92-8d50-d08ac6311599" />
<img width="1919" height="1035" alt="image" src="https://github.com/user-attachments/assets/6c4d0d49-ef25-411d-bc0a-b9b4ca7ee0e9" />
<img width="1912" height="1024" alt="image" src="https://github.com/user-attachments/assets/9ce964f6-883f-40d0-b975-82e1d486dfd5" />
<img width="1909" height="1029" alt="image" src="https://github.com/user-attachments/assets/d82f9b36-276c-4dd8-8101-a62f728d2871" />



Auto Detect also offers an optional, cancellable Auto Project cue while transcription is live:

<img width="1499" height="1031" alt="image" src="https://github.com/user-attachments/assets/3f5858d8-1d6e-4d99-841f-a39b586ff361" />


## Production workflow

The 1.0.4 maintenance update adds the Studio (lower thirds, emergency visuals and system health), reusable background scenes, saved service plans and cue reports, Bible and song favorites, media filters and missing-file checks, transcript bookmarks, remote device controls, and an optional automatic camera profile. Existing 1080p/30 startup quality remains unchanged. New daily database snapshots retain the latest seven; portable workspace exports remain necessary for media and complete transfer. See the built-in Help guide and the maintenance notes for testing instructions.

## Features

### Desktop app

- **Service timer:** Build and organize a service run of show, group programs into categories, reorder items, and control live countdowns. Includes timer history, attention and alert controls, clock display, and an autopilot queue with configurable transitions.
- **Projection:** Send the timer and Bible passages to a selected display. Adjust presentation styles and use image, video, webcam, or connected-camera backgrounds where supported. Output commands are acknowledged before the control panel marks a display live, conflicts with an existing live output are reported instead of silently replacing it, and a compact status strip shows each output's state.
- **Bible, songs, and auto-detect:** Use one unified Bible/Songs workspace with bundled KJV, ESV, NASB, NIV, NKJV, and NLT texts, a lyrics editor with non-overlapping slide previews, saved song libraries, and a slide-out Auto Detect panel. The panel transcribes live speech or scans typed/pasted transcript text for Bible references. Detection is local and does not require an AI token. While Auto Detect is live, the optional Auto Project toolbar button sends a detected verse to the display after two seconds; the prompt can be cancelled. Auto Project is off by default, so manual **Jump to Bible** remains the normal flow. Optional AI tools can create a reviewed post draft from a transcript.
- **Shared display settings:** Assign Timer and Bible/Songs to the same or separate screens and control shared backgrounds and presentation styles from Display & Background. Switching workspaces does not replace the assigned background.
- **Camera mixer:** Connect browser-based or Android phone cameras, preview sources, choose a program feed, send messages to camera operators, and use a camera feed as a timer or Bible background.
- **Remote operation:** Open the desktop app's remote interface on a phone, tablet, or computer for supported timer, Bible, transcription, and display controls.
- **Local display state:** Timer and Bible/Songs display windows receive program, timer, and camera state from the desktop app directly. Local projection works even when Remote Access is off; Remote Access is still needed for phone/tablet controls.
- **Local-first data:** Songs and settings are persisted in SQLite with a localStorage read cache. Corrupt localStorage values are backed up before defaults are restored, and the error screen can reset recoverable workspace state after saving a backup. MediaGuy does not provide built-in account-based cloud sync.

### Android companion

The Android project is called **Church Guy** in the app launcher and **MediaGuy Camera** on its connection screen. It is intended as a phone-camera companion, not as an Android version of the desktop controls.

To connect, start Remote Access on the desktop and use **Auto-Detect MediaGuy on Network** in the Android app. Select the discovered desktop to retrieve its camera-only invitation token automatically; no QR scan or manual token entry is needed, and the remote-control PIN is not exposed. The app locks to landscape while live and instructs the phone holder to enable Auto-rotate and hold the phone sideways. Its on-screen framing guide is local preview only and is not included in video sent to the PC. The companion sends JPEG video frames and supports stage messages, but currently sends no audio.

Android frames are relayed through the desktop app to the camera mixer and timer/Bible display clients. This JPEG-over-WebSocket path is video-only and less efficient than the browser camera's WebRTC path; performance depends on the network and device.

## Getting Started

### Desktop requirements

- Windows 10 or later is the simplest supported development and packaging workflow.
- Node.js and npm.
- Git.
- For live speech transcription: Google Chrome, microphone access, and an internet connection.
- For optional AI-assisted content planning: a token or API key from a supported provider (GitHub Copilot, Google Gemini, OpenAI, or OpenRouter) and internet access. Provider pricing and free tiers are set by each provider.

### Run the Rust desktop app from source

Install the Rust stable MSVC toolchain, Visual Studio C++ Build Tools and a Windows SDK in addition to the requirements above.

```powershell
git clone https://github.com/johnbenet009/mediaguy.git
cd mediaguy
npm install
npm --prefix vite-core install
cd MediaGuy-Rust
.\Build-Rust.cmd
.\Start.cmd
```

### Legacy Electron development

From the repository root, `npm run dev` builds the Vite frontend and then launches Electron. To run Electron against the current built files in `public`, use `npm start`. After changing frontend code, rebuild with `npm run build` before starting Electron. For frontend-only iteration, use `npm run dev-vite`.

### Legacy Electron packages

On Windows, create an installer or an unpacked app with:

```powershell
npm run build-installer
npm run build-clean
```

Linux packaging scripts are included (`build-linux`, `build-linux-clean`, and `build-linux-appimage`). The shared frontend build uses the Node-based `build-copy.js` step, but Linux packaging should still be verified on a Linux host or CI environment because this repo is primarily developed and packaged on Windows. A macOS packaging target is not currently configured.

### Build the Android companion

Install Android Studio with the Android SDK Platform 37 and a JDK supported by the Android Gradle Plugin (JDK 17 or newer), then from PowerShell:

```powershell
cd AndroidApp
.\gradlew.bat :app:assembleDebug
```

The debug APK is written to `AndroidApp/app/build/outputs/apk/debug/app-debug.apk`. With an Android device connected and USB debugging enabled, install it with:

```powershell
.\gradlew.bat :app:installDebug
```

The app supports Android 7.0 (API 24) and later. To build a release APK, use `:app:assembleRelease`; release builds enable code shrinking and may need release signing configured before distribution.

## Remote Access and Security

Remote access is designed for trusted networks. The desktop server generates and requires a random eight-digit access PIN by default; the host can reveal it in the Remote Access window and replace it with a PIN of at least eight characters. The interface and local WebSocket use **unencrypted HTTP**, so the PIN and remote traffic can be observed by someone with access to the network.

- Do not expose the local remote server directly to the public internet.
- Share the access PIN only with intended operators. Camera invitations are camera-only links and do not grant timer control; treat their QR codes and URLs as private while active.
- Five failed PIN attempts from one address within five minutes trigger a one-minute cooldown. This limits casual guessing but does not make the unencrypted LAN server suitable for public exposure.
- Local Wi-Fi camera connections require the phone and desktop to be on the same trusted network.
- Local HTTPS camera mode provides a private LAN HTTPS link for iPhone Safari and other browsers that require secure camera access. It generates a MediaGuy LAN root certificate; install and fully trust that certificate once on the phone before opening the camera QR link.
- Online camera mode creates a temporary Cloudflare HTTPS tunnel. Stop the tunnel when it is no longer needed; direct video can still be affected by restrictive networks.

The Android app uses cleartext networking for local HTTP/WebSocket connections. The phone browser camera workflow requires a secure context for camera access; use Local HTTPS for an offline same-network browser connection or Online HTTPS for internet-tunnel access.

## Development

Run the standard quality checks from the repository root:

```powershell
npm run check
npm run build
```

GitHub Actions runs these checks and builds the Android companion on pushes and pull requests.

Android unit tests and debug build:

```powershell
cd AndroidApp
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

The project is organized as follows:

```text
main.js                 Electron main process and desktop services
preload.js              Renderer-to-Electron API bridge
modal-preload.js        Restricted bridge for internal modal windows
remote-server.js        Local HTTP/HTTPS and WebSocket remote server
public/                 Built frontend served by Electron and remote devices
vite-core/src/          React and TypeScript desktop interface
vite-core/src/data/     Bundled Bible reference index and app data
AndroidApp/             Kotlin and Jetpack Compose camera companion
docs/                   Project documentation, screenshot guide, and screenshots
```

### Transcription and Bible-reference detection

Live transcription and Bible detection are related but separate features:

1. **Capture and speech recognition:** The selected microphone is opened through Chromium's media-device APIs. MediaGuy starts continuous Chrome Web Speech recognition in its speech bridge, and receives interim and finalized results. A reconnect loop retries temporary recognition interruptions. The input-level meter and Peak sensitivity slider only affect the displayed meter; they do not amplify or clean the audio.
2. **Transcript editing and recovery:** Finalized words are added to an editable transcript and saved locally. Operators can correct the text, search it, copy it, or download it. Internet access is required by Chrome's Web Speech recognition service; recognition quality depends on microphone placement, room noise, and the incoming mixer signal. MediaGuy does not configure a paid Google Cloud Speech API or billing key for this feature, but the service and its availability are controlled by Google.
3. **Reference detection:** `vite-core/src/bibleReferenceDetector.js` scans transcript text without calling an AI service. It recognizes canonical Bible book names and aliases, spoken ordinal forms such as “First Corinthians,” numeric and spoken chapter/verse values, verse ranges, and contextual mentions such as “verse 16” after a book and chapter were established. It validates each candidate against the chapter and verse counts of the selected translation, orders matches by their position, and suppresses overlapping results. Detection creates a cue for review. Manual **Jump to Bible** is the default; when the operator enables **Auto Project** in the live workspace toolbar, a two-second countdown sends the verse to the display and the cue can be cancelled.
4. **Translation-aware bounds:** The selected translation is loaded into a reference index before validation. This avoids treating a reference as valid merely because its book name matched. KJV is the default translation; bundled alternatives and imported translations use the same index-building path.
5. **Optional AI generation:** Transcript analysis and social-post generation are explicit user actions. The chosen provider is used only when requested. An AI provider is not needed to transcribe, detect a Bible reference, or display a verse.

The main implementation points are:

| Area | Files |
|---|---|
| Speech bridge | `main.js`, `preload.js`, and `vite-core/src/components/TranscribeTab.tsx` |
| Reference parsing and translation bounds | `vite-core/src/bibleReferenceDetector.js`, `vite-core/src/components/bibleTranslationStorage.ts` |
| Reference detection regression tests | `bible-reference-detector.test.cjs` |
| Bible, song editor, and Auto Detect entry point | `vite-core/src/components/BibleSongsTab.tsx` |
| Projection and shared display backgrounds | `vite-core/src/components/DisplaySettings.tsx`, `vite-core/src/components/projectionSettings.ts`, and `vite-core/src/components/ProjectionSurface.tsx` |
| Output acknowledgement and display ownership | `main.js`, `preload.js`, `vite-core/src/components/OutputStatusStrip.tsx`, and `vite-core/src/components/displayOutput.js` |
| Durable song library and corrupt-value recovery | `vite-core/src/songLibrary.ts`, `vite-core/src/components/storageRecovery.js`, and `vite-core/src/components/ErrorBoundary.tsx` |

### Working on transcription or detection

Contributions that improve transcription reliability and reference detection are especially welcome. For detector changes, add focused cases to `bible-reference-detector.test.cjs` for spoken phrasing, aliases, ranges, contextual references, and invalid chapter/verse bounds. Use the actual selected translation's reference index in tests where verse counts matter. Keep detection deterministic and independent of AI so it remains fast, works without provider credentials, and can be reviewed by operators before projection.

For transcription changes, preserve the distinction between interim speech and finalized transcript text, avoid duplicating recognized words during reconnects, and keep the locally saved transcript intact unless the operator clears it. Add regression tests for the exact failure being fixed and verify behavior with the microphone/network conditions relevant to the change. Do not claim a recognition-accuracy improvement from code inspection alone; compare representative audio and document the test conditions. If replacing Chrome Web Speech recognition, explain the runtime, licensing, model download, and offline behavior clearly.

## Contributing

I took the Bible UI/UX inspiration from @holyrics, thank you guys.

Ideas, bug reports, documentation improvements, and code contributions are welcome. **Our mission is to make MediaGuy a more complete, dependable toolkit for church media teams**, and the people running services are an important part of deciding what to build next.

- Open an issue to report a problem, suggest an improvement, or request a feature. Include your operating system, app version, steps to reproduce, and what you expected to happen.
- For a substantial change, open an issue first so we can discuss the approach and make sure it fits the project's direction.
- Fork the repository, make your change on a branch, and open a pull request with a clear summary and the checks you ran. We review contributions for usefulness, quality, and fit; a pull request may need changes before it can be merged.
- For frontend changes, run `npm --prefix vite-core run typecheck` and `npm --prefix vite-core run lint`; for detector or server changes, run the focused Node tests or `npm test`. Include updated Help screenshots when a workflow or major screen changes.
- Developers are encouraged to pull the project, try it, leave a comment, and give it a star if it is useful to them.

Please do not include access PINs, camera invitation links, private network details, personal information, or copyrighted lyrics shared without permission in issues, screenshots, or pull requests.

## License

MediaGuy is released under the [MIT License](LICENSE.txt). You are welcome to use, fork, modify, and redistribute it under the terms of that license.

