const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync('vite-core/public/camera-setup.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function run(target) {
  const button = { disabled: true, removeAttribute(name) { if (name==='aria-disabled') this.disabled=false; } };
  const status = {};
  vm.runInNewContext(script,{URL,decodeURIComponent,location:{hash:'#'+encodeURIComponent(target),hostname:'192.168.1.10'},document:{getElementById:id=>id==='start'?button:status}});
  return {button,status};
}
test('offline phone setup accepts only secure same-host camera invitations',()=>{
  const valid='https://192.168.1.10:8443/#/remote/cameras?cameraToken=example';
  assert.equal(run(valid).button.href,valid);
  assert.equal(run(valid).button.disabled,false);
  for(const target of ['http://192.168.1.10:8443/#/remote/cameras?cameraToken=example','https://elsewhere.invalid/#/remote/cameras?cameraToken=example','https://192.168.1.10:8443/#/remote/timer/control','https://abc:xyz@192.168.1.10/#/remote/cameras?cameraToken=example']) {
    assert.equal(run(target).button.disabled,true);
    assert.match(run(target).status.textContent,/invalid/);
  }
});
