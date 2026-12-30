const {EventEmitter}=require('node:events');
const {DatabaseSync,backup}=require('node:sqlite');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {createInterface}=require('node:readline');
const write=m=>process.stdout.write(JSON.stringify(m)+'\n');
console.log=console.info=console.debug=console.warn=console.error;
const handlers=new Map(),windows=new Map();
const ipcMain=Object.assign(new EventEmitter(),{handle:(k,f)=>handlers.set(k,f),removeHandler:k=>handlers.delete(k)});
let screens=[],sequence=0,resolveReady,quitting=false;
const ready=new Promise(resolve=>resolveReady=resolve);
const dir=process.env.MG_DATA;
const app=Object.assign(new EventEmitter(),{
  getPath:k=>k==='userData'?dir:process.env.APPDATA,
  getVersion:()=>require('../app/package.json').version,
  whenReady:()=>ready, commandLine:{appendSwitch(){}},
  requestSingleInstanceLock:()=>true,
  quit(){if(quitting)return;quitting=true;app.emit('before-quit');write({op:'quit'});setTimeout(()=>process.exit(),500)}
});
const screen=Object.assign(new EventEmitter(),{
  getPrimaryDisplay:()=>screens.find(d=>d.primary)||screens[0],
  getAllDisplays:()=>screens,getDisplayMatching:b=>screens.find(d=>d.bounds.x===b.x&&d.bounds.y===b.y)||screen.getPrimaryDisplay()
});
class Database extends DatabaseSync{
  pragma(s){return this.prepare('PRAGMA '+s).all()}
  backup(file){return backup(this,file)}
  transaction(fn){return (...args)=>{this.exec('BEGIN');try{const value=fn(...args);this.exec('COMMIT');return value}catch(e){this.exec('ROLLBACK');throw e}}}
}
const session={defaultSession:{setPermissionRequestHandler(){},setPermissionCheckHandler(){},webRequest:{onBeforeSendHeaders(){}},async clearCache(){}}};
class BrowserWindow extends EventEmitter{
  static getAllWindows(){return [...windows.values()]}
  static fromWebContents(w){return windows.get(w.id)}
  static getFocusedWindow(){return this.getAllWindows().find(w=>w.focused)}
  constructor(o){
    super();this.id=++sequence;windows.set(this.id,this);this.bounds={x:o.x||0,y:o.y||0,width:o.width,height:o.height};
    this.full=!!o.fullscreen;this.title=o.title;this.focused=this.id===1;
    this.webContents=Object.assign(new EventEmitter(),{id:this.id,mainFrame:{},session:session.defaultSession,
      getURL:()=>this.url,isDestroyed:()=>this.isDestroyed(),setWindowOpenHandler(){},
      send:(channel,...args)=>this.post('event',{channel,args}),
      reload:()=>this.post('reload'),reloadIgnoringCache:()=>this.post('reload'),
      async insertCSS(){},async executeJavaScript(){throw Error('Dynamic scripts unavailable in native host')}
    });
  }
  post(op,data={}){write({op,id:this.id,...data})}
  loadFile(file){return this.loadURL(pathToFileURL(file).href)}
  async loadURL(url){
    this.url=url;if(process.env.MG_SMOKE==="1")console.error("opening",new URL(url).hash);
    if(!url.startsWith('file:')){setImmediate(()=>this.close());return}
    this.post('open',{bounds:this.bounds,title:this.title,full:this.full,hash:new URL(url).hash});
  }
  isDestroyed(){return !windows.has(this.id)}
  getBounds(){return this.bounds}
  setBounds(b){this.bounds=b;this.post('bounds',{bounds:b})}
  setFullScreen(v){this.full=v;this.post('full',{full:v})}
  isFullScreen(){return this.full}
  setMinimumSize(){}
  isFocused(){return this.focused}
  isVisible(){return !this.min}
  isMinimized(){return !!this.min}
  isMaximized(){return !!this.max}
  maximize(){this.max=true;this.post('maximize')}
  unmaximize(){this.max=false;this.post('unmaximize')}
  minimize(){this.min=true;this.post('minimize')}
  restore(){this.min=false;this.post('show')}
  show(){this.restore()}
  showInactive(){this.restore()}
  focus(){this.post('focus')}
  close(){if(this.isDestroyed())return;windows.delete(this.id);this.post('close');this.webContents.emit('destroyed');this.emit('closed')}
  destroy(){this.close()}
}
const autoUpdater=new EventEmitter();
const {execFile,execFileSync}=require('node:child_process');
const helper=require('node:util').promisify(execFile);
const native=process.env.MG_NATIVE;
const safeStorage={
 isEncryptionAvailable:()=>!!native,
 encryptString:input=>execFileSync(native,['--seal'],{input,windowsHide:true}),
 decryptString:input=>execFileSync(native,['--unseal'],{input,windowsHide:true}).toString('utf8')
};
const nativeImage={createFromDataURL(url){
 const data=Buffer.from(url.slice(url.indexOf(',')+1),'base64');
 let width=0,height=0;
 if(data.readUInt16BE(0)===0xffd8 && data.readUInt16BE(data.length-2)===0xffd9){
   for(let i=2;i+9<data.length && data[i]===255;){
     const len=data.readUInt16BE(i+2);
     if(len<2 || i+2+len>data.length)break;
     if([192,193,194].includes(data[i+1])&&len>=8){height=data.readUInt16BE(i+5);width=data.readUInt16BE(i+7);break}
     i+=2+len;
   }
 }
 return {getSize:()=>({width,height}),isEmpty:()=>!width||!height,toJPEG:()=>data};
}};
const services={nativeImage,app,screen,session,BrowserWindow,ipcMain,Database,autoUpdater,nativeTheme:{},net:{fetch},
  Menu:{buildFromTemplate:t=>t,setApplicationMenu(){}},powerSaveBlocker:{start:()=>null},
  safeStorage,protocol:{registerSchemesAsPrivileged(){},handle(){}},
  dialog:{async showOpenDialog(_,opts){
    const flags=opts.properties.includes('openDirectory')?'1':opts.properties.includes('multiSelections')?'2':'0';
    const {stdout}=await helper(native,['--pick',flags],{windowsHide:true});
    const filePaths=JSON.parse(stdout);
    return {filePaths,canceled:!filePaths.length};
  }},
  shell:{async openExternal(url){await helper(native,['--open-url',new URL(url).href],{windowsHide:true})}}
};
module.exports=services;
// The test surface is created independently of any running timer or Bible output.
function testDisplay(event,id,kind){
  if(event.sender!==windows.get(1)?.webContents)return {ok:false,message:'Only the operator can test a screen.'};
  const screen=screens.find(s=>s.id===id && !s.primary);
  if(!screen)return {ok:false,message:'Select a connected secondary screen.'};
  const win=new BrowserWindow({...screen.bounds,fullscreen:true,title:'MediaGuy screen check'});
  return new Promise(resolve=>{
    const timer=setTimeout(()=>win.close(),10000);
    win.once('closed',()=>{clearTimeout(timer);resolve({ok:false,message:'Could not open the selected display.'})});
    win.once('ready-to-show',()=>{
      clearTimeout(timer);
      resolve({ok:true});
      setTimeout(()=>win.close(),3500);
    });
    win.post('open',{bounds:screen.bounds,full:true,test:kind==='timer'?'timer':'bible',display:id});
  });
}
async function handle(m){
  if(m.op==='screens'){
    screens=m.screens;
    if(process.env.MG_SMOKE==='1'){
      // Keep the routing test independent of physical monitors on the build PC.
      screens=screens.filter(d=>d.primary || d.id===987);
      const audience=screens.find(d=>d.id===987);
      if(process.env.MG_SINGLE_OUTPUT!=='1')screens.push({...audience,id:988,label:'Stage test',bounds:{...audience.bounds,x:14000}});
    }
    if(!sequence){require('../app/services.cjs');handlers.set('test-display',testDisplay);resolveReady();await ready;app.emit('ready')}
    else screen.emit('display-metrics-changed');
    return;
  }
  if(process.env.MG_SMOKE==="1" && /remote-server-start|remote-send-signal|open-bible|open-timer/.test(m.channel))console.error(m.channel);
  const w=windows.get(m.id);if(!w)return;
  if(m.op==='close')return w.close();
  if(m.op==='focused'){w.focused=m.focused;if(m.focused)w.min=false;return}
  if(m.op==='loaded'){w.webContents.emit('did-finish-load');w.emit('ready-to-show');return}
  const event={sender:w.webContents,senderFrame:w.webContents.mainFrame,reply:(...args)=>w.webContents.send(...args)};
  if(m.op==='send')return ipcMain.emit(m.channel,event,...m.args);
  if(m.op==='invoke'){
    try{
      const fn=handlers.get(m.channel);
      if(!fn)throw Error('Unsupported command '+m.channel);
      const value=await fn(event,...m.args);

      w.post('reply',{request:m.request,value});
    }catch(e){w.post('reply',{request:m.request,error:e.message})}
  }
}
createInterface({input:process.stdin}).on('line',line=>handle(JSON.parse(line)).catch(e=>{console.error(e);if(!sequence)process.exit(1)})).on('close',()=>app.quit());





