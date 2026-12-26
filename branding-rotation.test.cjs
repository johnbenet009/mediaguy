const {test}=require('node:test');
const assert=require('node:assert/strict');
test('logos use individual durations and share a stable rotation clock',async()=>{
  const {brandingRotation}=await import('./vite-core/src/components/brandingRotation.js');
  const logos=[{seconds:3},{seconds:7},{seconds:60}];
  assert.deepEqual(brandingRotation(logos,1000,1000),{index:0,nextMs:3000});
  assert.deepEqual(brandingRotation(logos,1000,4000),{index:1,nextMs:7000});
  assert.deepEqual(brandingRotation(logos,1000,11000),{index:2,nextMs:60000});
  assert.deepEqual(brandingRotation(logos,1000,71100),{index:0,nextMs:2900});
});
