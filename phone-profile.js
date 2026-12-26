const crypto = require('node:crypto');
function profileUuid(seed, label) {
    const h = crypto.createHash('sha256').update(seed).update(label).digest('hex').slice(0,32);
    return [h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20)].join('-').toUpperCase();
}
function createPhoneProfile(caDer) {
    const payloadId = profileUuid(caDer,'root');
    const profileId = profileUuid(caDer,'profile');
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array><dict><key>PayloadType</key><string>com.apple.security.root</string>
<key>PayloadVersion</key><integer>1</integer><key>PayloadIdentifier</key><string>com.mediaguy.lan.${payloadId}</string>
<key>PayloadUUID</key><string>${payloadId}</string><key>PayloadDisplayName</key><string>MediaGuy LAN Root</string>
<key>PayloadCertificateFileName</key><string>MediaGuy-LAN-Root.cer</string><key>PayloadContent</key><data>${caDer.toString('base64')}</data></dict></array>
<key>PayloadType</key><string>Configuration</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>com.mediaguy.phone.${profileId}</string><key>PayloadUUID</key><string>${profileId}</string>
<key>PayloadDisplayName</key><string>MediaGuy Phone Camera</string><key>PayloadOrganization</key><string>MediaGuy</string>
<key>PayloadDescription</key><string>Trust your own MediaGuy computer for offline camera use.</string>
<key>PayloadRemovalDisallowed</key><false/></dict></plist>`;
}
module.exports = { createPhoneProfile };
