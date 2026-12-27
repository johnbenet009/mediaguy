const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');
const { isNewerStableVersion } = require('./update-release');
const { secureStorageAvailable, atomicCredentialWrite } = require('./secure-credentials');
const { verifyRelease } = require('./verify-release');

test('stable updates compare numeric versions and ignore same-version or prerelease tags', () => {
    assert.equal(isNewerStableVersion('1.0.5','1.0.4'), true);
    assert.equal(isNewerStableVersion('1.0.10','1.0.9'), true);
    assert.equal(isNewerStableVersion('2.0.0','1.99.99'), true);
    assert.equal(isNewerStableVersion('1.0.4','1.0.4'), false);
    assert.equal(isNewerStableVersion('1.0.3','1.0.4'), false);
    assert.equal(isNewerStableVersion('1.0.5-beta.1','1.0.4'), false);
    assert.equal(isNewerStableVersion('1.0.5garbage','1.0.4'), false);
});

test('credential replacement survives a new read and leaves no temporary files', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mg-credentials-'));
    try {
        const file = path.join(dir,'nested','meta-social.secure');
        const first = Buffer.from('test-encrypted-credential-one');
        const second = Buffer.from('test-encrypted-credential-two');
        atomicCredentialWrite(file, first);
        assert.deepEqual(fs.readFileSync(file), first);
        atomicCredentialWrite(file, second);
        assert.deepEqual(fs.readFileSync(file), second);
        assert.deepEqual(fs.readdirSync(path.dirname(file)), ['meta-social.secure']);
        assert.equal(secureStorageAvailable({isEncryptionAvailable:()=>true}, 'win32'), true);
        assert.equal(secureStorageAvailable({isEncryptionAvailable:()=>false}, 'win32'), false);
        assert.equal(secureStorageAvailable({isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'basic_text'}, 'linux'), false);
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('all credential paths retain original userData filenames and installer retains app data', () => {
    const main = fs.readFileSync('main.js','utf8');
    const pkg = require('./package.json');
    assert.match(main, /app\.getPath\('userData'\), 'meta-social\.secure'/);
    assert.match(main, /app\.getPath\('userData'\), 'copilot-token\.bin'/);
    assert.match(main, /app\.getPath\('userData'\), `\$\{provider\}-key\.bin`/);
    assert.match(main, /atomicCredentialWrite\(metaPath\(\), safeStorage\.encryptString/);
    assert.match(main, /safeStorage\.decryptString\(readFileSync\(metaPath\(\)\)\)/);
    assert.equal(pkg.build.nsis.deleteAppDataOnUninstall,false);
    assert.equal(pkg.version,require('./package-lock.json').version);
});

test('release manifest requires correct installer hash, version, and blockmap', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mg-release-'));
    try {
        const name = 'MediaGuy-1.0.4-win.exe';
        const bytes = Buffer.from('synthetic installer test');
        fs.writeFileSync(path.join(dir,name),bytes);
        fs.writeFileSync(path.join(dir,name+'.blockmap'),'test blockmap');
        fs.writeFileSync(path.join(dir,'latest.yml'),yaml.dump({version:'1.0.4',files:[{url:name,size:bytes.length,sha512:crypto.createHash('sha512').update(bytes).digest('base64')}]}));
        assert.doesNotThrow(()=>verifyRelease(dir,'win','1.0.4'));
        assert.throws(()=>verifyRelease(dir,'win','1.0.5'),/Invalid update manifest/);
        fs.writeFileSync(path.join(dir,name),'tampered');
        assert.throws(()=>verifyRelease(dir,'win','1.0.4'),/integrity mismatch/);
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('custom dialogs replace native confirmation calls and desktop replies are operator restricted', () => {
    function walk(dir) {
        return fs.readdirSync(dir,{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(path.join(dir,item.name)):[path.join(dir,item.name)]);
    }
    for (const file of walk('vite-core/src').filter(file=>/\.(ts|tsx)$/.test(file))) assert.doesNotMatch(fs.readFileSync(file,'utf8'), /window\.confirm\s*\(/, file);
    const main = fs.readFileSync('main.js','utf8');
    assert.doesNotMatch(main,/dialog\.showMessageBox\s*\(/);
    assert.match(main,/ipcMain\.on\('operator-dialog-response',[\s\S]*?if \(!isOperator\(event\)/);
    const dialog = fs.readFileSync('vite-core/src/components/actionDialog.ts','utf8');
    assert.match(dialog,/dialog\.showModal\(\)/);
    assert.match(dialog,/event\.key === 'Escape'/);
    assert.match(dialog,/cancel\.onclick = \(\) => finish\(null\)/);
});
