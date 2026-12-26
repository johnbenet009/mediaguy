const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {normalizeTrustedHostname,verifyTrustedChain}=require('./trusted-lan-https');
const {ensureLocalHttpsCertificate}=require('./local-https');
test('trusted LAN refuses IPs, URLs and private names',()=>{
    assert.equal(normalizeTrustedHostname('Camera.Example.org.'),'camera.example.org');
    for(const value of ['192.168.1.78','https://camera.example.org','camera.local','localhost','camera.example.org:9175'])assert.throws(()=>normalizeTrustedHostname(value));
});
test('trusted LAN rejects an unrelated hostname or untrusted CA',async t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mediaguy-trust-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const cert=await ensureLocalHttpsCertificate(directory,['127.0.0.1']);
    await assert.rejects(verifyTrustedChain({key:cert.serverKey,cert:cert.serverCert,hostname:'camera.example.org'}),/does not cover/);
    await assert.rejects(verifyTrustedChain({key:cert.serverKey,cert:cert.serverCert,hostname:'localhost'}));
    const verified=await verifyTrustedChain({key:cert.serverKey,cert:cert.serverCert,hostname:'localhost',ca:cert.caCert});
    assert.ok(verified.checkHost('localhost'));
});
