const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');

function verifyRelease(directory, platform, version) {
    const manifestName = platform === 'win' ? 'latest.yml' : 'latest-linux.yml';
    const manifest = yaml.load(fs.readFileSync(path.join(directory, manifestName), 'utf8'));
    if (manifest.version !== version || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error('Invalid update manifest: ' + manifestName);
    const extension = platform === 'win' ? '.exe' : '.AppImage';
    const names = fs.readdirSync(directory);
    for (const artifact of manifest.files) {
        const name = decodeURIComponent(artifact.url);
        if (path.basename(name) !== name || !name.endsWith(extension)) throw new Error('Unexpected artifact URL: ' + name);
        const bytes = fs.readFileSync(path.join(directory, name));
        const hash = crypto.createHash('sha512').update(bytes).digest('base64');
        if (hash !== artifact.sha512 || (artifact.size !== undefined && bytes.length !== artifact.size)) throw new Error('Installer integrity mismatch: ' + name);
        if (platform === 'win' && !names.includes(name + '.blockmap')) throw new Error('Missing Windows blockmap: ' + name);
    }
    if (platform === 'linux' && !names.some(name => name.endsWith('.deb'))) throw new Error('Missing Debian installer');
    console.log('Verified update manifest and installer for ' + platform + ' v' + version);
}

if (require.main === module) verifyRelease(process.argv[2] || 'dist', process.argv[3], require('./package.json').version);
module.exports = { verifyRelease };
