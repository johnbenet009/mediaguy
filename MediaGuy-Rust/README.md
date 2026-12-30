# MediaGuy Rust desktop build

Start.cmd runs the Rust WebView2 executable. Start-Hybrid.cmd runs the earlier Electron prototype for comparison. Use one at a time. They have independent settings. The Rust host stores data in %LOCALAPPDATA%\MediaGuyNative. Do not copy credential files or databases between them.

## Testing on another PC

Extract MediaGuy-Windows-x64-test.zip fully and open MediaGuy.exe. See desktop/TESTING.txt for the rehearsal checklist. Windows x64 with WebView2 is required. Speech recognition needs installed Google Chrome. The build includes Node and its dependencies. It is unsigned. Do not distribute as a finished release.

## Build on Windows

Install the parent Node project and vite-core dependencies, Rust stable MSVC and Visual Studio C++ build tools with a Windows SDK. From this folder run Build-Rust.cmd, then Archive.cmd. Use a clean checkout for packaging, as repeated development builds can retain old assets. Run npm.cmd test after building, and cargo test --manifest-path desktop/Cargo.toml --release. The packaged app accepts --smoke and --smoke --software for isolated two-window checks. Expect a SMOKE report with capture, phone and decoded frames. The test overrides the screen list, simulates a WebSocket phone with a canvas video source and uses loopback only for the phone listener. It does not measure physical latency.

## Migration status

desktop/src/main.rs owns native windows, display discovery, the WebView2 event loop, packaged assets, application startup and the service pipe. media.rs routes local WebRTC signaling and stores only the most recent JPEG per source. files.rs serves imported media with byte ranges. platform.rs provides Windows credential protection, file selection and display wakefulness.

The operator and output views reuse the React UI via WebView2. WebView2 handles camera capture, video, audio, and rendering. Local UVC devices try direct capture. Phone video uses WebRTC into the mixer and a second peer connection to the output, with a snapshot fallback. The Rust routing layer does not eliminate the second encode. Software rendering can be selected with --software. A saved quality preference overrides the initial Lite or Balanced profile.

desktop/prepare.cjs builds the existing application services against desktop/services.cjs. SQLite, Chrome transcription, remote access, application commands and AI provider integrations still use JavaScript in a bundled Node helper. This migration is incomplete. The legacy data-URL dialogs, dynamic scripts, full update and installer flows and virtual camera output are not supported in the test package. The file picker does not filter extensions. Run a full rehearsal before relying on any live workflow. No automatic transfer of existing settings or phone invitations occurs.
