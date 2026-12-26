const fs = require('fs');
const path = require('path');

function removePath(targetPath, label) {
  if (!fs.existsSync(targetPath)) return false;
  fs.rmSync(targetPath, { recursive: true, force: true });
  console.log(`Removed ${label}`);
  return true;
}

function cleanUnpackedDir(unpackedPath) {
  if (!fs.existsSync(unpackedPath) || !fs.statSync(unpackedPath).isDirectory()) return;

  removePath(path.join(unpackedPath, 'locales'), `language packs from ${path.basename(unpackedPath)}`);
  removePath(path.join(unpackedPath, 'resources', 'public'), `duplicate public resources from ${path.basename(unpackedPath)}`);

  for (const file of ['chrome_100_percent.pak', 'chrome_200_percent.pak']) {
    const filePath = path.join(unpackedPath, file);
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
      console.log(`Removed ${file} from ${path.basename(unpackedPath)}`);
    }
  }
}

// Remove bulky/unnecessary files from Windows electron-builder outputs.
function cleanBuild() {
  const distPath = path.join(__dirname, 'dist');

  if (!fs.existsSync(distPath)) {
    console.log('No dist folder found');
    return;
  }

  const entries = fs.readdirSync(distPath, { withFileTypes: true });
  const unpackedDirs = entries
    .filter((entry) => entry.isDirectory() && /win.*unpacked/i.test(entry.name))
    .map((entry) => path.join(distPath, entry.name));

  // Common electron-builder output name.
  const defaultWinUnpacked = path.join(distPath, 'win-unpacked');
  if (fs.existsSync(defaultWinUnpacked) && !unpackedDirs.includes(defaultWinUnpacked)) {
    unpackedDirs.push(defaultWinUnpacked);
  }

  // Legacy packaged output name kept for safety.
  const legacyPackaged = path.join(distPath, 'stage-timer-app-win32-x64');
  if (fs.existsSync(legacyPackaged)) unpackedDirs.push(legacyPackaged);

  if (unpackedDirs.length === 0) {
    console.log('No Windows unpacked build directories found');
  }

  for (const dir of unpackedDirs) {
    cleanUnpackedDir(dir);
  }

  console.log('Build cleanup completed!');
}

cleanBuild();
