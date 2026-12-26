# MediaGuy 1.0.5-test.2 — single-screen workflow update

This is a new source test build, not a released or signed installer. It builds upon the previous MediaGuy-Updated.zip. The supplied Bible data and existing operator workflows are retained. The version is a prerelease identifier so operators can identify the test build.

## Install on Windows

Back up your existing MediaGuy user data and close the installed app. Extract this ZIP into a fresh directory, then open a terminal in MediaGuy. Use Node.js 24 LTS.

```bash
npm ci
npm --prefix vite-core ci
npm run build
npx electron-builder install-app-deps
npm start
```

To create a local installer after acceptance testing, run `npm run build-installer`. Do not use release-win for testing; that publishes to GitHub. The private signing certificate is deliberately not included.

## Priority fix: one shared projector

The operator's Escape action previously cleared the scripture/lyrics but did not invoke the output-window close/return IPC. It now closes the temporary projection, restores the existing timer renderer on its assigned screen, and keeps the countdown/deadline running. If the shared timer renderer was unavailable but an assigned timer is running or paused, the main process can reopen it. The timer renderer queries current output mode on startup/reload to reduce missed handoff events.

The main-process output registry and projection scene now provide mode ownership and a scene snapshot; the legacy storage bridge remains for compatibility. The shared live program background component is used by timer and Bible/song output; legacy camera mode follows the mixer rather than opening camera hardware independently. The app still uses separate view composition for timer and Bible and some timer/legacy state remains localStorage-based. This is not a complete replacement with one GPU compositing engine.

## New controls

- Display & Background: four navigable settings pages (Screens, Style & Themes, Timer Layout, Branding), visible high-contrast theme buttons, clean labels and one-shared-screen guidance.
- Independent theme/layout overrides: select a display and its Timer or Bible & Songs role in Style & Themes. Use shared style resets the override. This also works on one projector with two modes. Global branding and timer size controls still apply broadly.
- Rundown (top navigation): add, order, remove and take live programme timer, Bible reference/range, first saved-song slide and return-to-timer cues. Next cue advances manually. Scripture uses the selected translation. Cueing a song starts its first slide; full song navigation remains in the Bible/Songs module.
- Stage (top navigation): resizable confidence window with clock, countdown, current programme, next programme, alert. It does not automatically take over the external display. Move it to another monitor when one is available. It receives a reduced state payload without camera frames.
- Transcript tools: archive/restore/delete sessions, export approximate WebVTT from recognition completion times and optionally show lower-third live captions. Existing text editing/search stays available. Captions are opt-in and may cover some content; word-level timestamps and diarization are not exact. With timing display enabled, search still shows timestamped segment text; the editable field contains only raw transcript text.
- SQLite Bible storage: indexed normalized tables, lazy migration of bundled translations as used, migration of imported translations from IndexedDB when catalog loads. The existing APIs still return full selected translation records to the renderer. SQLite preference checkpoints recover selected persistent settings when browser storage is unavailable; existing local storage remains a compatibility cache. Full migration of all app state/search queries is not completed.
- Portable service folder: Export/Import has a second option to export managed camera-media images/videos, imported SQLite Bible translations, local preferences and filtered settings. Restore selects the folder, confirms, takes a pre-restore SQLite backup and copies media without overwriting existing matching IDs. The export folder is not an installer; keep the whole folder together. Network/YouTube links require their original availability; external/unmanaged files and credentials are not embedded. Restoring may be partially applied if a later operation fails, so keep an independent backup. Only use trusted folders. Transcripts and network stream links may be sensitive.
- Security: operator-only output/database/backup IPC for additional paths, stricter media permission requests, Meta secrets encrypted when OS secure storage is available, exclusion of nested remote config from settings exports. Full external security penetration testing and all legacy IPC authorization are not completed.
- Lower-end performance: route-based code splitting avoids loading the whole operator bundle into each output, confidence only receives required data, SQLite on-demand translation cache and existing Lite profile. The operator App chunk still has a bundle-size warning (~650 KB minified), not a measured hardware benchmark.

## Test first, on one external screen

1. Assign the same external display to Timer and Bible & Songs.
2. Start a 5-minute timer. Note countdown.
3. Present a verse from the operator tab. Press Escape **on the operator computer**. Confirm the countdown is shown again, continues from actual elapsed time, and was not reset.
4. Repeat using lyrics; press Escape while the projector is focused too.
5. Repeat while paused. Present another verse repeatedly, then exit.
6. Try the four settings tabs, verify every button is readable, and create distinct Timer and Bible/Songs styles on the same output.
7. Add timer, Bible, song and return cues; take each live. Open Stage with only one projector and verify it does not replace the audience display.
8. Test portable folder backup on a disposable profile including an imported Bible, managed video and image, theme and rundown. Restore and verify media paths work.
9. Record or paste a transcript, archive it, test restore, enable captions, turn off captions; export VTT after recognition segments exist.
10. When available, test USB/phone camera, duplicate displays, scheduled video, virtual camera, audio device changes, long service and disconnected display.

## Verification

- JavaScript syntax, TypeScript and ESLint passed.
- Vite production build passed.
- 49 automated tests passed, 0 failures, 3 LAN tests skipped due unavailable network interface enumeration. New tests include assigned-timer recovery logic and SQLite transaction rollback using Node's SQLite test adapter.
- ZIP integrity checked after packaging.
- No Windows Electron runtime, live projector, camera, native installer, speech service or physical resource benchmark was executed in this environment. The changes require acceptance testing before a live church service.
