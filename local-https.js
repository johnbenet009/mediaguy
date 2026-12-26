const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const selfsigned = require('selfsigned');

const getLanAddresses = () => {
    const addresses = new Set(['127.0.0.1']);
    for (const interfaces of Object.values(os.networkInterfaces())) {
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
    fs.writeFileSync(filePath, contents);
};

const generateCertificate = async addresses => {
    const notBeforeDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const notAfterDate = new Date();
    notAfterDate.setFullYear(notAfterDate.getFullYear() + 10);

    const ca = await selfsigned.generate([
        { name: 'commonName', value: 'MediaGuy LAN Root CA' },
        { name: 'organizationName', value: 'MediaGuy' },
    ], {
        algorithm: 'sha256',
        notBeforeDate,
        notAfterDate,
        extensions: [
            { name: 'basicConstraints', cA: true, critical: true },
            { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
        ],
    });

    const server = await selfsigned.generate([
        { name: 'commonName', value: 'MediaGuy LAN Camera' },
        { name: 'organizationName', value: 'MediaGuy' },
    ], {
        algorithm: 'sha256',
        notBeforeDate,
        notAfterDate,
        ca: { key: ca.private, cert: ca.cert },
        extensions: [
            { name: 'basicConstraints', cA: false, critical: true },
            { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
            { name: 'extKeyUsage', serverAuth: true },
            {
                name: 'subjectAltName',
                altNames: [
                    { type: 2, value: 'localhost' },
                    ...addresses.map(ip => ({ type: 7, ip })),
                ],
            },
        ],
    });

    return {
        caCert: ca.cert,
        caKey: ca.private,
        serverCert: server.cert,
        serverKey: server.private,
        caDer: new crypto.X509Certificate(ca.cert).raw,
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

    if (metadata?.addresses?.join('|') === normalizedAddresses.join('|') &&
        fs.existsSync(caCertPath) && fs.existsSync(caKeyPath) &&
        fs.existsSync(serverCertPath) && fs.existsSync(serverKeyPath) &&
        fs.existsSync(caDerPath)) {
        return {
            caCert: fs.readFileSync(caCertPath, 'utf8'),
            caKey: fs.readFileSync(caKeyPath, 'utf8'),
            serverCert: fs.readFileSync(serverCertPath, 'utf8'),
            serverKey: fs.readFileSync(serverKeyPath, 'utf8'),
            caDer: fs.readFileSync(caDerPath),
            caDerPath,
            addresses: normalizedAddresses,
        };
    }

    const generated = await generateCertificate(normalizedAddresses);
    writeFile(caCertPath, generated.caCert);
    writeFile(caKeyPath, generated.caKey);
    writeFile(serverCertPath, generated.serverCert);
    writeFile(serverKeyPath, generated.serverKey);
    writeFile(caDerPath, generated.caDer);
    writeFile(metadataPath, JSON.stringify({ addresses: normalizedAddresses, createdAt: Date.now() }));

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
