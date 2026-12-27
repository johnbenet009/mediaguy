const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function secureStorageAvailable(storage, platform = process.platform) {
    return Boolean(storage?.isEncryptionAvailable() && (platform !== 'linux' || storage.getSelectedStorageBackend?.() !== 'basic_text'));
}

function atomicCredentialWrite(filename, bytes) {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    const temp = filename + '.tmp-' + crypto.randomUUID();
    try {
        fs.writeFileSync(temp, bytes, { mode: 0o600, flag: 'wx' });
        fs.renameSync(temp, filename);
    } finally {
        fs.rmSync(temp, { force: true });
    }
}

module.exports = { secureStorageAvailable, atomicCredentialWrite };
