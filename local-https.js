const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { X509CertificateGenerator, X509Certificate, BasicConstraintsExtension, KeyUsagesExtension, KeyUsageFlags, ExtendedKeyUsageExtension, ExtendedKeyUsage, SubjectAlternativeNameExtension, SubjectKeyIdentifierExtension, AuthorityKeyIdentifierExtension } = require('@peculiar/x509');
const webcrypto = crypto.webcrypto;
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const generateKeys = () => webcrypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
const exportKey = async key => crypto.KeyObject.from(key).export({ type: 'pkcs8', format: 'pem' });
const importKey = key => webcrypto.subtle.importKey('pkcs8', crypto.createPrivateKey(key).export({type:'pkcs8',format:'der'}), algorithm, true, ['sign']);
const CERT_VERSION = 3;
const DAY = 86400000;

const getLanAddresses = () => {
    const addresses = new Set(['127.0.0.1']);
    let networkInterfaces;
    try { networkInterfaces = os.networkInterfaces(); } catch { return [...addresses]; }
    for (const interfaces of Object.values(networkInterfaces)) {
        for (const address of interfaces || []) {
            if (address.family === 'IPv4' && !address.internal) addresses.add(address.address);
        }
    }
    return [...addresses].sort();
};

const readJson = filePath => {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
        return null;
    }
};

const writeFile = (filePath, contents) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents, { mode: 0o600 });
};

const generateCertificate = async (addresses, existingCa) => {
    const notBefore = new Date(Date.now() - DAY);
    let ca;
    if (existingCa) {
        ca = { cert: new X509Certificate(existingCa.cert), private: existingCa.private, signingKey: await importKey(existingCa.private) };
    } else {
        const keys = await generateKeys();
        const name = 'CN=MediaGuy LAN Root ' + crypto.randomBytes(3).toString('hex').toUpperCase() + ', O=MediaGuy';
        const cert = await X509CertificateGenerator.createSelfSigned({
            name, keys, notBefore, notAfter: new Date(Date.now() + 5 * 365 * DAY), signingAlgorithm: algorithm,
            extensions: [
                new BasicConstraintsExtension(true, 0, true),
                new KeyUsagesExtension(KeyUsageFlags.keyCertSign | KeyUsageFlags.cRLSign, true),
                await SubjectKeyIdentifierExtension.create(keys.publicKey, false, webcrypto)
            ]
        }, webcrypto);
        ca = { cert, private: await exportKey(keys.privateKey), signingKey: keys.privateKey };
    }
    const keys = await generateKeys();
    const server = await X509CertificateGenerator.create({
        subject: 'CN=MediaGuy LAN Camera, O=MediaGuy', issuer: ca.cert.subject,
        notBefore, notAfter: new Date(notBefore.getTime() + 90 * DAY), signingAlgorithm: algorithm,
        publicKey: keys.publicKey, signingKey: ca.signingKey,
        extensions: [
            new BasicConstraintsExtension(false, undefined, true),
            new KeyUsagesExtension(KeyUsageFlags.digitalSignature | KeyUsageFlags.keyEncipherment, true),
            new ExtendedKeyUsageExtension([ExtendedKeyUsage.serverAuth], false),
            new SubjectAlternativeNameExtension([{type:'dns',value:'localhost'}, ...addresses.map(value=>({type:'ip',value}))], false),
            await SubjectKeyIdentifierExtension.create(keys.publicKey,false,webcrypto),
            await AuthorityKeyIdentifierExtension.create(ca.cert.publicKey,false,webcrypto)
        ]
    }, webcrypto);
    return {
        caCert: ca.cert.toString('pem'), caKey: ca.private,
        serverCert: server.toString('pem'), serverKey: await exportKey(keys.privateKey),
        caDer: Buffer.from(ca.cert.rawData)
    };
};

const ensureLocalHttpsCertificate = async (userDataPath, addresses = getLanAddresses()) => {
    const certDirectory = path.join(userDataPath, 'local-https');
    const metadataPath = path.join(certDirectory, 'metadata.json');
    const caCertPath = path.join(certDirectory, 'mediaGuy-root-ca.pem');
    const caKeyPath = path.join(certDirectory, 'mediaGuy-root-ca.key');
    const serverCertPath = path.join(certDirectory, 'mediaGuy-server.pem');
    const serverKeyPath = path.join(certDirectory, 'mediaGuy-server.key');
    const caDerPath = path.join(certDirectory, 'mediaGuy-root-ca.cer');
    const normalizedAddresses = [...new Set(addresses)].sort();
    const metadata = readJson(metadataPath);

    let existingCa;
    try {
        const cert = fs.readFileSync(caCertPath, 'utf8');
        const privateKey = fs.readFileSync(caKeyPath, 'utf8');
        const x509 = new crypto.X509Certificate(cert);
        if (metadata?.version === CERT_VERSION && new X509Certificate(cert).getExtension(SubjectKeyIdentifierExtension) && x509.ca && x509.checkPrivateKey(crypto.createPrivateKey(privateKey)) && Date.parse(x509.validFrom) <= Date.now() && Date.parse(x509.validTo) > Date.now() + 100 * DAY) existingCa = { cert, private: privateKey };
    } catch (error) { if (error.code !== 'ENOENT') console.warn('Could not reuse local certificate authority',error.message); }
    let validLeaf = false;
    try {
        const leaf = new crypto.X509Certificate(fs.readFileSync(serverCertPath));
        validLeaf = Boolean(existingCa && leaf.verify(new crypto.X509Certificate(existingCa.cert).publicKey) && leaf.checkPrivateKey(crypto.createPrivateKey(fs.readFileSync(serverKeyPath))) && normalizedAddresses.every(ip => leaf.checkIP(ip)) && Date.parse(leaf.validFrom) <= Date.now() && new X509Certificate(leaf.raw).getExtension(AuthorityKeyIdentifierExtension) && Date.parse(leaf.validTo) - Date.parse(leaf.validFrom) <= 90 * DAY && Date.parse(leaf.validTo) > Date.now() + 14 * 86400000);
    } catch (error) { if (error.code !== 'ENOENT') console.warn('Could not reuse local server certificate',error.message); }
    if (validLeaf && metadata?.addresses?.join('|') === normalizedAddresses.join('|') &&
        fs.existsSync(caCertPath) && fs.existsSync(caKeyPath) &&
        fs.existsSync(serverCertPath) && fs.existsSync(serverKeyPath) &&
        fs.existsSync(caDerPath)) {
        return {
            caCert: fs.readFileSync(caCertPath, 'utf8'),
            caKey: fs.readFileSync(caKeyPath, 'utf8'),
            serverCert: fs.readFileSync(serverCertPath, 'utf8'),
            serverKey: fs.readFileSync(serverKeyPath, 'utf8'),
            caDer: new crypto.X509Certificate(existingCa.cert).raw,
            caDerPath,
            addresses: normalizedAddresses,
        };
    }

    const generated = await generateCertificate(normalizedAddresses, existingCa);
    writeFile(caCertPath, generated.caCert);
    writeFile(caKeyPath, generated.caKey);
    writeFile(serverCertPath, generated.serverCert);
    writeFile(serverKeyPath, generated.serverKey);
    writeFile(caDerPath, generated.caDer);
    writeFile(metadataPath, JSON.stringify({ version: CERT_VERSION, addresses: normalizedAddresses, createdAt: Date.now() }));

    return {
        caCert: generated.caCert,
        caKey: generated.caKey,
        serverCert: generated.serverCert,
        serverKey: generated.serverKey,
        caDer: generated.caDer,
        caDerPath,
        addresses: normalizedAddresses,
    };
};

module.exports = {
    ensureLocalHttpsCertificate,
    getLanAddresses,
};
