const {test} = require('node:test');
const assert = require('node:assert/strict');
test('automatic, hidden and explicit timer visibility', async () => {
  const {timerOverlayVisible} = await import('./vite-core/src/components/timerOverlayState.js');
  const idle = {minutes:0,seconds:0,isComplete:true,programName:'Previous program'};
  assert.equal(timerOverlayVisible('auto',idle,false,false),false);
  assert.equal(timerOverlayVisible('auto',{minutes:5,seconds:0},false,false),true);
  assert.equal(timerOverlayVisible('hidden',{minutes:5,seconds:0},true,true),false);
  assert.equal(timerOverlayVisible('shown',idle,false,false),true);
  assert.equal(timerOverlayVisible('auto',idle,true,false),true);
  assert.equal(timerOverlayVisible('auto',idle,false,true),true);
});
