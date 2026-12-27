const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('./vite-core/node_modules/typescript');
function setup(){
  const window=new EventTarget();
  const published=[];
  window.electronAPI={remotePublish:value=>published.push(value)};
  const storage=new Map();
  const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync('vite-core/src/components/workspaceLists.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  class TestEvent extends Event{constructor(type,options={}){super(type);Object.assign(this,options);}}
  vm.runInNewContext(code,{window,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},exports:module.exports,require:()=>({}),CustomEvent:TestEvent,StorageEvent:TestEvent,Date,setTimeout,clearTimeout});
  return {state:module.exports,window,published,storage};
}
test('scene dispatch requires a mixer acknowledgment and surfaces failures',async()=>{
  const {state,window}=setup();
  await assert.rejects(state.applyScene('missing'),/unavailable/);
  window.addEventListener('mediaguy:apply-scene',event=>event.detail.complete(event.detail.id==='good'?undefined:'Missing source'));
  await state.applyScene('good');
  await assert.rejects(state.applyScene('bad'),/Missing source/);
});
test('list storage tolerates corrupt values',()=>{
  const {state,storage}=setup();
  storage.set('bad','not json');
  assert.equal(state.readList('bad').length,0);
  state.saveList('good',[{id:'1'}]);
  assert.equal(state.readList('good')[0].id,'1');
});
