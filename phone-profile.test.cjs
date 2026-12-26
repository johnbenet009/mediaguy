const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createPhoneProfile}=require('./phone-profile');
test('iPhone profile contains only public root certificate and stable profile identifiers',()=>{
    const der=Buffer.from('test certificate');
    const profile=createPhoneProfile(der);
    assert.match(profile,/com.apple.security.root/);
    assert.ok(profile.includes(der.toString('base64')));
    assert.match(profile,/<key>PayloadRemovalDisallowed<\/key><false\/>/);
    assert.equal(profile,createPhoneProfile(der));
    assert.notEqual(profile,createPhoneProfile(Buffer.from('another certificate')));
});
