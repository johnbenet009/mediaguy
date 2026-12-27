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

  console.log('Preserved Electron runtime resources in ' + path.basename(unpackedPath));
}

// Remove bulky/unnecessary files from Linux electron-builder outputs.
function cleanLinuxBuild() {
  const distPath = path.join(__dirname, 'dist');

  if (!fs.existsSync(distPath)) {
    console.log('No dist folder found');
    return;
  }

  const entries = fs.readdirSync(distPath, { withFileTypes: true });
  const unpackedDirs = entries
    .filter((entry) => entry.isDirectory() && /linux.*unpacked/i.test(entry.name))
    .map((entry) => path.join(distPath, entry.name));

  const defaultLinuxUnpacked = path.join(distPath, 'linux-unpacked');
  if (fs.existsSync(defaultLinuxUnpacked) && !unpackedDirs.includes(defaultLinuxUnpacked)) {
    unpackedDirs.push(defaultLinuxUnpacked);
  }

  // Legacy packaged output name kept for safety.
  const legacyPackaged = path.join(distPath, 'stage-timer-app-linux-x64');
  if (fs.existsSync(legacyPackaged)) unpackedDirs.push(legacyPackaged);

  if (unpackedDirs.length === 0) {
    console.log('No Linux unpacked build directories found');
  }

  for (const dir of unpackedDirs) {
    cleanUnpackedDir(dir);
  }

  console.log('Linux build cleanup completed!');
}

cleanLinuxBuild();
