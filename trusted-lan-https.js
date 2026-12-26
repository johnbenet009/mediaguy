const crypto = require('node:crypto');
const tls = require('node:tls');
const dns = require('node:dns').promises;
const fs = require('node:fs');
const net = require('node:net');

function normalizeTrustedHostname(value) {
    const name = String(value || '').trim().toLowerCase().replace(/\.$/, '');
    if (name.length > 253 || net.isIP(name) || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name) || /\.(?:local|localhost|internal|test|invalid)$/.test(name)) throw new Error('Enter a registered DNS hostname, for example camera.yourchurch.org.');
    return name;
}

async function verifyTrustedChain({ key, cert, hostname, ca }) {
    const leaf = new crypto.X509Certificate(cert);
    if (!leaf.checkHost(hostname, {subject:'never'})) throw new Error('The certificate does not cover this hostname.');
    if (!leaf.checkPrivateKey(crypto.createPrivateKey(key))) throw new Error('The private key does not match this certificate.');
    if (Date.parse(leaf.validFrom) > Date.now() || Date.parse(leaf.validTo) <= Date.now()) throw new Error('The certificate is expired or not yet valid.');
    const listener = tls.createServer({ key, cert, minVersion:'TLSv1.2' }, socket => socket.end());
    await new Promise((resolve,reject) => { listener.once('error',reject); listener.listen(0,'127.0.0.1',resolve); });
    try {
        await new Promise((resolve,reject) => {
            const socket = tls.connect({ host:'127.0.0.1', port:listener.address().port, servername:hostname, rejectUnauthorized:true, ...(ca ? {ca} : {}) });
            socket.setTimeout(5000, () => socket.destroy(new Error('Certificate verification timed out.')));
            socket.once('secureConnect', () => {socket.end();resolve();});
            socket.once('error',reject);
        });
    } finally { listener.close(); }
    return leaf;
}

async function prepareTrustedLan({ hostname, certPath, keyPath }, localAddresses) {
    hostname = normalizeTrustedHostname(hostname);
    const records = await dns.lookup(hostname,{all:true});
    const addresses = records.map(record=>record.address);
    if (!addresses.length || addresses.some(address=>!localAddresses.includes(address) || address==='127.0.0.1')) throw new Error('This hostname must resolve only to this computer on the venue Wi-Fi. Configure the router/local DNS first.');
    for (const file of [certPath,keyPath]) if (fs.statSync(file).size > 1024*1024) throw new Error('Certificate files are too large.');
    const key=fs.readFileSync(keyPath,'utf8'), cert=fs.readFileSync(certPath,'utf8');
    const leaf=await verifyTrustedChain({key,cert,hostname});
    return { hostname, key, cert, expiry:leaf.validTo };
}
module.exports={normalizeTrustedHostname,verifyTrustedChain,prepareTrustedLan};
