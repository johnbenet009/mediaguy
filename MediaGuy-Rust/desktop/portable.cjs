const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const installer=process.argv.includes('--installer');
const out=installer?fs.mkdtempSync(path.join(__dirname,'../target/payload-')):path.resolve(__dirname,'../portable');
const assets=installer?new Set(require('../target/ui-files.json')):null;
const copy=(src,name)=>{
  const dest=path.join(out,name);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.cpSync(src,dest,{recursive:true,filter:s=>(!installer||!s.startsWith(path.resolve(__dirname,'../app/public/assets')+path.sep)||assets.has(path.relative(path.resolve(__dirname,'../app/public'),s).split(path.sep).join('/')))&&path.basename(s)!=='node_modules' && !s.endsWith(path.join('public','virtual-camera'))});
};
copy(path.join(__dirname,'target/release/mediaguy.exe'),'MediaGuy.exe');
copy(process.execPath,'runtime/node.exe');
if(!installer)copy(path.join(__dirname,'TESTING.txt'),'TESTING.txt');
copy(path.join(__dirname,'services.cjs'),'desktop/services.cjs');
copy(path.join(__dirname,'smoke.js'),'desktop/smoke.js');
const src=path.join(__dirname,'../app');
for(const f of fs.readdirSync(src)){
  if(/^(?:build-|inspect|run-tests|verify-release|main\.js|preload\.js|modal-preload|remote-server)/.test(f))continue;
  copy(path.join(src,f),'app/'+f);
}
const seen=new Set();
function dependency(name,from,optional=false){
  for(let dir=from;dir.startsWith(root);dir=path.dirname(dir)){
    const p=path.join(dir,'node_modules',name);
    if(seen.has(p))return;
    if(!fs.existsSync(path.join(p,'package.json')))continue;
    const pkg=JSON.parse(fs.readFileSync(path.join(p,'package.json')));
    seen.add(p);
    copy(p,path.relative(root,p));
    for(const sub of Object.keys(pkg.dependencies||{}))dependency(sub,p,!!pkg.optionalDependencies?.[sub]);
    for(const sub of Object.keys(pkg.optionalDependencies||{}))dependency(sub,p,true);
    return;
  }
  if(!optional)throw Error('Missing '+name);
}
for(const name of ['ws','puppeteer-core','@peculiar/x509','@github/copilot-sdk','@google/generative-ai','openai','selfsigned'])dependency(name,root);
if(installer)require('./manifest.cjs')(out);
console.log('Portable build with',seen.size,'packages');

