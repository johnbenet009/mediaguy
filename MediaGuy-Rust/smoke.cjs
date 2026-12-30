const {app,BrowserWindow}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
app.setPath('userData',path.join(__dirname,'target','test-profile'));
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
if(process.argv.includes('--software')) app.disableHardwareAcceleration();
const windows=[];
async function makeWindow(){
  const w=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});
  windows.push(w);
  await w.loadFile(path.join(__dirname,'test.html'));
  return w.webContents;
}
const timeout=setTimeout(()=>{console.error('timeout');app.exit(1)},90000);
app.whenReady().then(async()=>{
  const first=await makeWindow();
  const id=await first.executeJavaScript(`(async()=>{
    window.feed=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:false});
    return feed.getVideoTracks()[0].getSettings().deviceId;
  })()`);
  const second=await makeWindow();
  const code=fs.readFileSync(path.join(__dirname,'direct.js'),'utf8').replaceAll('export function','function');
  const result=await second.executeJavaScript(code+`
    new Promise((resolve,reject)=>{
      const close=openDirect(${JSON.stringify(id)},{width:1280,height:720,fps:24},s=>{
        const v=document.querySelector('video');
        v.srcObject=s;
        let frames=0;
        function check(){
          if(++frames===720){close();resolve([frames,v.videoWidth,v.videoHeight]);}
          else v.requestVideoFrameCallback(check);
        }
        v.requestVideoFrameCallback(check);
      },()=>reject(Error('fallback')));
    })`);
  console.log('Simultaneous simulated capture [frames,width,height]',result);
  clearTimeout(timeout);
  app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});


