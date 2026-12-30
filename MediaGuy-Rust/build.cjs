const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const out = path.join(__dirname,'app');
const read = name => fs.readFileSync(path.join(__dirname,name),'utf8');
function replaceOnce(src, before, after) {
  if (src.split(before).length !== 2) throw Error('Check integration point: '+before);
  return src.replace(before,()=>after);
}
async function build(){
  fs.mkdirSync(path.join(__dirname,"target"),{recursive:true});
  fs.mkdirSync(out,{recursive:true});
  for(const name of [...fs.readdirSync(root).filter(n=>n.endsWith('.js')), 'package.json','public','youtube-player','kjv.sqlite']){
    fs.cpSync(path.join(root,name),path.join(out,name),{recursive:true});
  }
  const main = read('app/main.js');
  fs.writeFileSync(path.join(out,'main.js'),replaceOnce(main,"const path = require('path');",
    "const path = require('path');\napp.setPath('userData', path.join(app.getPath('appData'), 'MediaGuy-Rust-Lab'));"));
  fs.writeFileSync(path.join(out,'preload.js'),replaceOnce(read('app/preload.js'),
    "contextBridge.exposeInMainWorld('electronAPI', {",
    "contextBridge.exposeInMainWorld('electronAPI', { softwareRendering: process.env.MEDIAGUY_SOFTWARE === '1',"));
  process.chdir(path.join(root,'vite-core'));
  const {build} = await import('../vite-core/node_modules/vite/dist/node/index.js');
  const result=await build({build:{outDir:path.join(out,'public'),emptyOutDir:false},plugins:[{
    name:'direct-local-camera', enforce:'pre',
    transform(code,id){
      if(id.endsWith('/remote/useRemoteState.ts')||id.endsWith('/components/YouTubePlayer.tsx'))
        return code.replaceAll(/(?:window\.)?location\.protocol/g,"(location.origin==='https://mg.localhost' && window.electronAPI ? 'file:' : location.protocol)");
      if(id.endsWith('/components/performanceSettings.ts'))
        return replaceOnce(code,"? value : 'high'","? value : (window.electronAPI?.softwareRendering ? 'lite' : 'balanced')");
      if(!id.endsWith('/components/localMediaRelay.ts')) return;
      code=replaceOnce(code,'const previous = peers.get(key);',`
        const previous = peers.get(key);
        if (message.type === 'quality' && message.requestId === 'direct' && message.quality) {
          onQualityRef.current?.(message.sourceId,message.from,message.quality);
          return;
        }`);
      return replaceOnce(code,'export function useLocalMediaStream(', 'function useRelayStream(')
        + '\n'+read('direct.js')+'\n'+read('output.ts');
    }
  }]});
  fs.writeFileSync(path.join(__dirname,'target','ui-files.json'),JSON.stringify(result.output.map(f=>f.fileName)));
}
build().then(()=>require('./desktop/prepare.cjs')).catch(e=>{console.error(e);process.exitCode=1});



