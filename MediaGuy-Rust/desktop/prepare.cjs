const fs=require('node:fs');
const path=require('node:path');
process.chdir(path.join(__dirname,'../app'));
let source=fs.readFileSync('../../main.js','utf8')
  .replaceAll("require('electron')","require('../desktop/services.cjs')")
  .replace("require('better-sqlite3')","require('../desktop/services.cjs').Database")
  .replace("require('electron-updater')","require('../desktop/services.cjs')");
source=source.replaceAll('mediaguy-media://source/','https://mg.localhost/media/').replace('setTimeout(() => { void checkForAppUpdates(); }, 10000);','').replace('if (config.enabled) {',"if (config.enabled && process.env.MG_SMOKE !== '1') {");
const server=fs.readFileSync('../../remote-server.js','utf8').replace("targetServer.listen(port, '0.0.0.0'", "targetServer.listen(port, process.env.MG_SMOKE==='1'?'127.0.0.1':'0.0.0.0'");
fs.writeFileSync('native-remote.cjs',server);
fs.writeFileSync('services.cjs',source.replace("require('./remote-server')","require('./native-remote.cjs')"));
const preload=fs.readFileSync('preload.js','utf8').replace("const { contextBridge, ipcRenderer } = require('electron');",'');
fs.writeFileSync('bridge.js',fs.readFileSync('../desktop/bridge.js','utf8').replace('/* PRELOAD */',()=>preload));




