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
