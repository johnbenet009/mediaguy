# MediaGuy v2.0.0

Copy this patch into the existing MediaGuy **1.0.5-test.8** project root and overwrite matching files. Close MediaGuy first and keep a backup. No node_modules or unchanged media is included. The updated public frontend is included for testing with npm start. If you are rebuilding or creating an installer, run npm run build first, then your usual installer command. Existing generated assets from the older build are harmless and a fresh build removes them.

## New capabilities
- Transcript and Social studio are separate workspaces. The current transcript, speech detection, archive, captions, search and timestamp tools remain available.
- Seven-day graphic generation now defaults to 1080×1350 JPEG feed posts; 1080×1920 stories are optional. Logo decoding is awaited before rendering.
- Weekly caption and date editor, images + caption text + CSV ZIP export. Review and export before closing MediaGuy; the weekly publishing plan is held in the current session.
- Meta Business Suite is the recommended no-developer-setup route. Authorize your Page in Meta, attach each exported image, paste its caption, and schedule in Planner. Meta handles the scheduled delivery even if the PC is off.
- Advanced Meta direct posting uses a user token from Graph API Explorer, picks a managed Facebook Page, and retains the selected Page credential encrypted on supported desktops (session-only otherwise). Do not put an app secret into MediaGuy. The older nonfunctional OAuth path is removed.
- Direct Facebook immediate publishing and scheduling (15 minutes to 28 days ahead), including sequential scheduling of remaining days after review. Direct Instagram publishing requires a publicly hosted JPEG and a linked professional Instagram account. Instagram scheduled publishing is via Business Suite. Token expiry and Meta permissions remain subject to Meta. Check Business Suite before retrying a failed or uncertain request.
- Remote phone cameras advertise their available lenses after camera permission is granted. Both local and online connections use the same control protocol. The PC input card has a compact zoom button opening lens/zoom controls. Available physical lenses depend on the device and browser; hidden lenses cannot be forced. Digital zoom crops the image.
- Fixed a marginal local HTTPS certificate validity calculation that could occasionally exceed the configured 90-day duration.
- Help Center redesigned with searchable step-by-step guides and current workflows, including Meta setup.

## Validation
Run npm run check and npm run build. The automated suite includes mocked Meta Graph API flows and camera control normalization. Test on actual Windows, iOS and Android devices; real Meta credentials, a remote phone network and physical camera hardware were not available here. Browser UI screenshot verification was not possible because the installed Chromium launcher lacks its browser binary.

## Suggested test
1. Start live transcription or paste a sermon; switch between Transcript and Social studio without losing the current text. Archive, export, search and clear only after saving.
2. Generate seven posts, choose feed or story, edit each caption and date, export and verify the ZIP.
3. Open Meta Business Suite, schedule one test post and verify it in Planner. If using direct API, connect an authorized test Page and try one post before scheduling a week.
4. Connect a phone on same Wi-Fi and online from another network. Select the compact zoom button, switch available lens, zoom/reset, and check the live projector output and microphone behavior.
5. Open Help and search for timer, lenses, Instagram, caption or ticker. Verify version 2.0.0.
