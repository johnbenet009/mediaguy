const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { ensureLocalHttpsCertificate } = require('./local-https');

test('creates a LAN root certificate and server certificate with IP SANs', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mediaguy-local-https-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

    const certificate = await ensureLocalHttpsCertificate(directory, ['127.0.0.1', '192.168.1.20']);
    const ca = new crypto.X509Certificate(certificate.caCert);
    const server = new crypto.X509Certificate(certificate.serverCert);

    assert.equal(server.verify(ca.publicKey), true);
    assert.ok((Date.parse(server.validTo)-Date.parse(server.validFrom))/86400000 <= 365);
    assert.equal(server.checkIP('127.0.0.1'), '127.0.0.1');
    assert.equal(server.checkIP('192.168.1.20'), '192.168.1.20');
    assert.equal(certificate.caDer.length > 0, true);
    assert.equal(fs.existsSync(certificate.caDerPath), true);
});

test('reuses an existing certificate when LAN addresses are unchanged', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mediaguy-local-https-reuse-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

    const first = await ensureLocalHttpsCertificate(directory, ['127.0.0.1', '192.168.1.20']);
    const second = await ensureLocalHttpsCertificate(directory, ['192.168.1.20', '127.0.0.1']);

    assert.equal(second.serverCert, first.serverCert);
    assert.equal(second.caCert, first.caCert);
});

test('changes LAN server certificate without replacing established phone trust', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mediaguy-local-https-renew-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const first = await ensureLocalHttpsCertificate(directory, ['127.0.0.1','192.168.1.1']);
    const second = await ensureLocalHttpsCertificate(directory, ['127.0.0.1','192.168.1.2']);
    assert.equal(first.caCert,second.caCert);
    assert.notEqual(first.serverCert,second.serverCert);
    assert.equal(new crypto.X509Certificate(second.serverCert).checkIP('192.168.1.2'),'192.168.1.2');
});

test('new root and server include key identifiers, and obsolete metadata rotates the root', async t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mediaguy-strict-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const {X509Certificate,SubjectKeyIdentifierExtension,AuthorityKeyIdentifierExtension}=require('@peculiar/x509');
    const first=await ensureLocalHttpsCertificate(directory,['127.0.0.1']);
    const root=new X509Certificate(first.caCert),leaf=new X509Certificate(first.serverCert);
    assert.equal(root.getExtension(SubjectKeyIdentifierExtension).keyId,leaf.getExtension(AuthorityKeyIdentifierExtension).keyId);
    assert.ok((Date.parse(new crypto.X509Certificate(first.serverCert).validTo)-Date.parse(new crypto.X509Certificate(first.serverCert).validFrom))/86400000<=90);
    fs.writeFileSync(path.join(directory,'local-https','metadata.json'),JSON.stringify({addresses:['127.0.0.1']}));
    const second=await ensureLocalHttpsCertificate(directory,['127.0.0.1']);
    assert.notEqual(first.caCert,second.caCert);
});
