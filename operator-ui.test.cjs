const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync(path, 'utf8');

test('Bible is first on fresh installs and old default navigation migrates once', async () => {
  const { resolveNavigationOrder } = await import('./vite-core/src/navigationOrder.js');
  const old = ['main', 'bible', 'cameras', 'guide'];
  const next = ['bible', 'main', 'cameras', 'guide'];
  assert.deepEqual(resolveNavigationOrder(null, false), next);
  assert.deepEqual(resolveNavigationOrder(old, false), next);
  assert.deepEqual(resolveNavigationOrder(old, true), old);
  assert.deepEqual(resolveNavigationOrder(['cameras','bible','main','guide'], false), ['cameras','bible','main','guide']);
  assert.deepEqual(resolveNavigationOrder(['bible','invalid','bible'], true), next);
});

test('operator window minimum respects display work area on both entry paths', () => {
  const main = read('main.js');
  const source = main.slice(main.indexOf('function operatorWindowSize('), main.indexOf('function trackOperatorWindowMinimum('));
  const ctx = vm.createContext({});
  const size = vm.runInContext(source + '\noperatorWindowSize', ctx);
  assert.deepEqual({...size({workAreaSize:{width:1920,height:1040}})}, {width:1360,height:900,minWidth:1360,minHeight:900});
  assert.deepEqual({...size({workAreaSize:{width:1280,height:720}})}, {width:1280,height:720,minWidth:1280,minHeight:720});
  assert.equal((main.match(/\.\.\.operatorWindowSize\(\)/g)||[]).length, 2);
  assert.equal((main.match(/trackOperatorWindowMinimum\(mainWindow\)/g)||[]).length, 2);
});

test('Production Studio is retired while Transcript Library remains accessible', () => {
  const app = read('vite-core/src/App.tsx');
  const modal = read('vite-core/src/components/OperatorDialog.tsx');
  const tools = read('vite-core/src/components/TranscriptTools.tsx');
  assert.doesNotMatch(app, /ProductionStudio/);
  assert.match(modal, /dialog\.showModal\(\)/);
  assert.match(tools, /OperatorDialog label="Transcript library"/);
  for (const file of ['BibleProjection.tsx','TimerDisplay.tsx','remote/RemoteTimerDisplay.tsx','components/RemoteCameraMixer.tsx']) assert.doesNotMatch(read('vite-core/src/'+file), /ProductionOverlay|state\.production/);
});

test('title bar drag and transcript controls remain available independently', () => {
  const app = read('vite-core/src/App.tsx');
  const css = read('vite-core/src/index.css');
  const transcript = read('vite-core/src/components/TranscribeTab.tsx');
  assert.match(app, /title="Drag to move MediaGuy"/);
  assert.match(css, /\.app-titlebar\s*\{\s*-webkit-app-region: drag/);
  assert.match(css, /\.app-titlebar button,[\s\S]*?-webkit-app-region: no-drag/);
  const header = transcript.slice(transcript.indexOf('<header className="flex shrink-0 flex-wrap items-center justify-between gap-2'), transcript.indexOf('        {embedded && (',transcript.indexOf('<header className="flex shrink-0 flex-wrap items-center justify-between gap-2')));
  assert.match(header, /Start transcription/);
  assert.match(header, /aria-label="Clear transcript"/);
  assert.match(transcript, /<TranscriptTools transcript=/);
  assert.match(transcript, /Live captions/);
});
