# MediaGuy 1.0.4 — Windows installer packaging fix

The Vite build completed. Windows blocked MediaGuyVirtualCamera.exe while NSIS was collecting the packaged application using 7-Zip. This is not a Vite or Browserslist failure. The detection cannot be assumed to be a false positive.

The standard package now excludes the native virtual webcam directory, does not launch its helper, and no longer registers its virtual webcam. The installer removes the previous app-owned virtual webcam CLSID registration. The optional virtual webcam output button is hidden. Ordinary USB/webcam and phone inputs, Preview/Program and audience display remain available.

## Apply the patch

Close MediaGuy. Extract this ZIP into the project root and replace the matching files. Back up any previous valid installer you want to retain. In Command Prompt at the project root run:

```bat
if exist dist rmdir /s /q dist
npm run build-installer
node verify-release.js dist win
```

The dist folder contains generated installers and build output, not your saved settings. Do not restore quarantined files or disable antivirus. Review Windows Security Protection History and let Windows remove or quarantine a detected file. The binary should be audited and rebuilt from trusted source, then verified before any future distribution. Microsoft accepts developer submissions for analysis at https://www.microsoft.com/en-us/wdsi/filesubmission.

## Verification

- 116 passed, 3 skipped, 0 failed (119 automated tests).
- Frontend ESLint, TypeScript and production build passed.
- Version 1.0.4 and dependency set unchanged.
- Windows NSIS build and actual Windows antivirus behavior require testing on a Windows computer.
- Existing updater configuration is unchanged. A published replacement with the same version is not normally offered as a new automatic update to clients already on 1.0.4.
