if(window===top){
 const report=o=>window.ipc.postMessage(JSON.stringify({op:'smoke',...o}));
 addEventListener('error',e=>report({error:e.message}));
 addEventListener('unhandledrejection',e=>report({error:String(e.reason?.stack||e.reason)}));
 const a=window.electronAPI;const testBus=new BroadcastChannel('native-smoke-session');
 const colorBus=new BroadcastChannel('mg-color-check');
 const observed=new Set();
 colorBus.onmessage=e=>observed.add(e.data);
 const stageSmoke=new BroadcastChannel('mg-stage-check');
 if(location.hash==='#/confidence'){
   const check=setInterval(()=>{
     const stage=document.querySelector('main[data-projection-alpha="true"]');
     if(!stage)return;
     clearInterval(check);
     stageSmoke.postMessage({background:[stage,document.body,document.documentElement].map(el=>getComputedStyle(el).backgroundColor),theme:document.documentElement.dataset.mgTheme,toolbar:!!document.querySelector('.app-titlebar')});
   },200);
 }
 if(['#/timer','#/bible-projection'].includes(location.hash)){
   colorBus.onmessage=e=>{
     if(e.data==='inspect-transition'){
       const layer=[...document.querySelectorAll('[style]')].find(el=>el.style.animationPlayState==='paused');
       if(layer)colorBus.postMessage('manual:'+layer.style.animationName+':'+getComputedStyle(layer).opacity);
       return;
     }
     if(!String(e.data).startsWith('check-cc'))return;
     const line=document.querySelector('[aria-label="Live caption"] > div > div');
     colorBus.postMessage(e.data+':'+(line?line.style.fontFamily.split(',')[0]:'hidden'));
   };
   document.addEventListener('animationend',event=>{
     if(event.animationName.startsWith('camera') && event.elapsedTime>=0.4) {
       colorBus.postMessage(event.animationName+':'+event.target.style.animationDirection);
     }
   });
   const sample=setInterval(()=>{
     const tint=document.querySelector('[data-input-tint],[data-desktop-tint]');
     if(!tint)return;
     const name=tint.hasAttribute('data-input-tint')?'input':'desktop';
     if(tint.style.backgroundColor.startsWith('rgba(0, 0, 0, 0.') && tint.style.backgroundColor!=='rgba(0, 0, 0, 0)'){
       colorBus.postMessage(name);
       if(name==='desktop')clearInterval(sample);
     }
   },100);
   setTimeout(async()=>{
     let frame;
     for(let i=0;i<220 && !frame;i++){frame=await a.readLocalCameraFrame('phone-test',0);if(!frame) await new Promise(r=>setTimeout(r,300));}
     if(!frame?.src)throw Error('Frame unavailable');
     if(!document.querySelector('[data-projection-alpha=true]'))throw Error('Transparent state missing on audience output');
     if(!document.querySelector('[data-live-logo] img')?.naturalWidth)throw Error('Logo did not reach audience');
     const image=new Image();image.src=frame.src;await image.decode();
     testBus.onmessage=async ({data:sourceId})=>{
       testBus.onmessage=null;
       const peer=new RTCPeerConnection();
       const requestId='test-live';
       const pending=[];
       peer.addTransceiver('video',{direction:'recvonly'});
       peer.onicecandidate=e=>{if(e.candidate)a.mediaRelay({requestId,sourceId,type:'candidate',candidate:e.candidate.toJSON()})};
       a.onMediaRelay(async m=>{
         if(m.requestId!==requestId)return;
         if(m.type==='unavailable')throw Error('Mixer has no live phone track');
         if(m.type==='candidate'){
           if(peer.remoteDescription)await peer.addIceCandidate(m.candidate);else pending.push(m.candidate);
         }
         if(m.type==='answer'){
           await peer.setRemoteDescription(m.description);
           for(const c of pending)await peer.addIceCandidate(c);
         }
       });
       const video=document.createElement('video');video.muted=true;video.autoplay=true;document.body.append(video);
       peer.ontrack=e=>{video.srcObject=new MediaStream([e.track]);video.play()};
       await peer.setLocalDescription(await peer.createOffer());
       a.mediaRelay({requestId,sourceId,type:'offer',description:peer.localDescription.toJSON()});
       const start=performance.now();
       let previous=0,stalls=0,longest=0;
       const timer=setInterval(async()=>{
         (await peer.getStats()).forEach(r=>{
           if(r.type==='inbound-rtp' && r.framesDecoded>=10){
             stalls=previous===r.framesDecoded?stalls+1:0;
             longest=Math.max(longest,stalls);
             previous=r.framesDecoded;
             const seconds=(performance.now()-start)/1000;
             if(seconds<(window.__mgTestSeconds||30))return;
             if(longest>=6)throw Error('Decode stalled for '+longest+' samples after '+r.framesDecoded+' frames');
             clearInterval(timer);testBus.postMessage({decoded:r.framesDecoded,seconds:Math.round(seconds),longestFlatSamples:longest,dropped:r.framesDropped});
             a.mediaRelay({requestId:'native-test',sourceId,type:'quality',quality:{width:image.width,height:image.height,fps:24}});
           }
         });
       },500);
     };
   },2500);
 }else if(!location.hash || location.hash==='#/'){
   // Emulate WebView2 withholding device identifiers until permission is granted.
   const md=navigator.mediaDevices;
   const enumerate=md.enumerateDevices.bind(md),open=md.getUserMedia.bind(md);
   let permission=false;
   md.enumerateDevices=async()=>permission?enumerate():[{kind:'videoinput',label:'',deviceId:''}];
   md.getUserMedia=async constraints=>{
     const stream=await open(constraints);
     if(constraints.video)permission=true;
     return stream;
   };
   setTimeout(async()=>{
     localStorage.removeItem('mediaguy.branding.v1');
     const displays=await a.getDisplays();
     const settings=await a.dbGetAll();
     const summary={title:document.title,displays:displays.length,db:!!settings,secure:isSecureContext};
     const wait=ms=>new Promise(r=>setTimeout(r,ms));
     const button=label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label)??{click(){throw Error('Missing '+label+' / '+[...document.querySelectorAll('button')].filter(b=>/webcam|ticker|display|camera|announce|live|sermon/i.test(b.textContent)).map(b=>b.textContent).slice(0,18).join(','))}};
     for(let i=0;i<40&&!document.querySelector('.app-titlebar');i++)await wait(200);
     if(!document.querySelector('.app-titlebar'))throw Error(document.body.innerText.slice(0,250));
     summary.buttons=document.querySelectorAll('button').length;
     button('Display & Background')?.click();
     await wait(300);
     if(!(await a.testDisplay(987,'timer')).ok||!(await a.testDisplay(987,'bible')).ok)throw Error('Test screen failed');
     if((await a.testDisplay(displays.find(d=>d.isPrimary).id,'timer')).ok)throw Error('Primary test accepted');
     summary.screenTests=true;
     const speech=event=>window.__mgReceive({channel:'speech-recognition-event',args:[event]});
     button('CC Captions').click();await wait(120);
     const checks=document.querySelectorAll('.mix-toolbar input[type=checkbox]');
     checks[0].click();speech({type:'start'});await wait(250);
     speech({type:'result',interimText:'Test caption'});await wait(250);
     if(!document.querySelector('.mix-preview [aria-label="Live caption"]')||(await a.getLocalDisplayState()).caption?.text)throw Error('Preview caption routing');
     const captionFont=document.querySelector('[aria-label="Caption font"]');
     captionFont.value='Georgia';captionFont.dispatchEvent(new Event('change',{bubbles:true}));await wait(120);
     checks[1].click();await wait(350);
     if((await a.getLocalDisplayState()).caption?.style?.font!=='Georgia')throw Error('Caption styling');
     if((await a.getLocalDisplayState()).caption?.text!=='Test caption')throw Error('Projection caption routing');
     const maxLines=document.querySelector('[aria-label="Maximum caption lines"]');
     for(const count of [1,2,3]){
       maxLines.value=String(count);
       maxLines.dispatchEvent(new Event('change',{bubbles:true}));
       speech({type:'result',interimText:'Continuous speech '.repeat(40)+'latest words'});
       await wait(250);
       for(const monitor of ['.mix-preview','.mix-program']){
         const box=document.querySelector(monitor+' [data-caption-lines]');
         const span=box.firstElementChild;
         const bounds=box.getBoundingClientRect();
         const height=parseFloat(getComputedStyle(box).lineHeight);
         if(Math.abs(bounds.height-count*height)>1 || span.getBoundingClientRect().height<=bounds.height ||
            Math.abs(span.getBoundingClientRect().bottom-bounds.bottom)>1 || !span.textContent.endsWith('latest words') ||
            getComputedStyle(box).overflow!=='hidden')throw Error('Rolling caption failed '+monitor+' '+count+' '+bounds.height+' '+height);
       }
       if((await a.getLocalDisplayState()).caption?.style?.lines!==count)throw Error('Line setting not sent');
     }
     summary.rollingCaptions=true;
     const ccAlpha=document.querySelector('[aria-label="Caption background opacity"]');
     const pixel=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
     for(const percent of [0,45,100]){
       Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(ccAlpha,String(percent));
       ccAlpha.dispatchEvent(new Event('input',{bubbles:true}));
       await wait(220);
       for(const monitor of ['.mix-preview','.mix-program']){
         const css=getComputedStyle(document.querySelector(monitor+' [data-caption-lines]').parentElement);
         pixel.clearRect(0,0,1,1);
         pixel.fillStyle=css.backgroundColor;
         pixel.fillRect(0,0,1,1);
         if(Math.abs(pixel.getImageData(0,0,1,1).data[3]-percent*2.55)>1 || css.opacity!=='1')throw Error('Caption alpha '+percent+' '+css.backgroundColor);
       }
       if((await a.getLocalDisplayState()).caption?.style?.backgroundOpacity!==percent || JSON.parse(localStorage.getItem('captionStyle')).backgroundOpacity!==percent)throw Error('Caption opacity routing');
     }
     summary.captionOpacity=true;
     button('Reset caption style').click();await wait(120);
     if((await a.getLocalDisplayState()).caption?.style?.backgroundOpacity!==90)throw Error('Caption opacity reset');
     if((await a.getLocalDisplayState()).caption?.style?.lines!==2)throw Error('Caption reset');
     speech({type:'end'});await wait(350);
     if((await a.getLocalDisplayState()).caption?.text)throw Error('Caption retained');
     checks[1].click();checks[0].click();await wait(120);button('CC Captions').click();
     summary.captions=true;
     button('Enable PC camera').click();
     for(let i=0;i<25;i++){
       await wait(200);
       const v=[...document.querySelectorAll('video')].find(v=>v.srcObject?.getVideoTracks()[0]?.readyState==='live'&&v.videoWidth);
       if(v){summary.webcam=v.videoWidth;break}
     }
     if(!summary.webcam)throw Error('No webcam frames: '+[...document.querySelectorAll('[role=alert]')].map(el=>el.textContent).join(' '));
     if(![...document.querySelectorAll('article video')].some(el=>el.srcObject?.getVideoTracks()[0]?.readyState==='live'))throw Error('Camera missing after grant');
     summary.cameraList=true;
     const range=document.querySelector('.color-slider input');
     if(!range || range.closest('[draggable=true]'))throw Error('Opacity drag blocked by card reordering');
     const takeMix=()=>document.querySelector('[title="Send the current Preview to Program"]').click();
     const mixer=async()=> (await a.getLocalDisplayState()).cameraMixer;
     const opacity=async(label,n)=>{
       const element=document.querySelector('input[aria-label="'+label+' opacity"]');
       Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,String(n));
       element.dispatchEvent(new Event('input',{bubbles:true}));
       await wait(180);
     };
     const pickEffect=async name=>{
       const menu=document.querySelector('[aria-label="Take live transition"]');
       menu.value=name;
       menu.dispatchEvent(new Event('change',{bubbles:true}));
       await wait(120);
     };
     const effectOnOutput=async name=>{
       for(let i=0;i<35 && !observed.has(name);i++)await wait(100);
       if(!observed.has(name))throw Error('Audience missing '+name+' saw '+JSON.stringify([...observed])+' selected '+(await mixer()).transition);
     };
     if(window.__mgSoftware){
       const quality=document.querySelector('[aria-label="Camera quality"]');
       quality.value='lite';
       quality.dispatchEvent(new Event('change',{bubbles:true}));
       await wait(200);
       summary.lite=true;
     }
     await pickEffect('fade');
     const before=(await mixer()).programTint;
     document.querySelector('.color-tabs button:last-child').click();await wait(180);
     document.querySelector('.color-tools button').click();
     await opacity('Overlay',30);
     if(!document.querySelector('.mix-preview [data-input-tint="#0000004d"]')||(await mixer()).programTint!==before)throw Error('Overlay draft failed');
     takeMix();await wait(600);
     await effectOnOutput('cameraFadeIn:normal');
     const tinted=await mixer();
     if(tinted.programSourceType!=='device'||tinted.programTint!=='#0000004d'||!document.querySelector('.mix-program [data-input-tint]'))throw Error('Camera tint failed');
     const timing=document.querySelector('[aria-label="Color visibility"]');
     for(const value of ['text','always']){
       timing.value=value;timing.dispatchEvent(new Event('change',{bubbles:true}));await wait(120);
       takeMix();await wait(350);
       const current=await mixer();
       if(current.programTextOnly!==(value==='text')||current.programRevision!==tinted.programRevision)throw Error('Tint timing failed');
     }
     summary.tintTiming=true;
     await opacity('Overlay',0);
     takeMix();await wait(350);
     if((await mixer()).programTint!=='transparent'||(await mixer()).programRevision!==tinted.programRevision)throw Error('Clearing overlay restarted camera');
     document.querySelector('.color-tabs button:first-child').click();await wait(180);
     document.querySelector('.color-tools button').click();
     await pickEffect('wipe-left');
     await opacity('Background',50);
     takeMix();await wait(500);
     if((await mixer()).programSolidColor!=='#00000080')throw Error('Background opacity failed');
     if(!observed.has('desktop')||!observed.has('input'))throw Error('Missing audience tint: '+[...observed].join(','));
     await effectOnOutput('cameraWipeRight:reverse');
     await pickEffect('slide-left');
     await opacity('Background',100);
     takeMix();
     await effectOnOutput('cameraSlideLeft:normal');
     const bible=await a.openBibleProjection(987,{allowReplace:true});
     if(!bible.ok)throw Error('Bible handoff failed');
     a.remotePublish({caption:{enabled:true,text:'Caption check',style:{font:'Georgia',color:'#ffffff',background:'#000000',size:3}}});
     for(const [name,scene] of [['start',null],['lyrics',{songTitle:'Song',songText:'Line',verses:[]}],['bible',{verses:[],referenceOnly:true,book:'John',chapter:1}],['clear',null]]){
       a.publishProjectionScene(scene);
       await wait(450);
       const key='check-cc-'+name;
       colorBus.postMessage(key);
       await wait(250);
       if(!observed.has(key+':'+(scene?'hidden':'Georgia')))throw Error('CC priority '+name+' '+JSON.stringify([...observed]));
     }
     a.remotePublish({caption:{enabled:false,text:''}});
     summary.ccPriority=true;
     await wait(400);
     for(const [choice,name] of [['dissolve','cameraDissolveIn'],['wipe-left','cameraWipeLeft'],['wipe-up','cameraWipeUp'],['wipe-down','cameraWipeDown'],['slide-right','cameraSlideRight'],['flip','cameraFlipIn'],['zoom-in','cameraZoomIn'],['zoom-out','cameraZoomOut']]){
       await pickEffect(choice);
       takeMix();
       await effectOnOutput(name+':normal');
     }
     await pickEffect('cut');
     takeMix();await wait(300);
     if((await mixer()).transition!=='cut')throw Error('Cut was overridden');
     const mixCmd=(action,value,id)=>window.__mgReceive({channel:'remote-command',args:[{scope:'mixer',action,value,id}]});
     const deck=(await a.getLocalDisplayState()).mixerDeck;
     if(!deck.sources.some(s=>s.id==='solid-color')||!deck.ready)throw Error('Missing mobile inputs');
     mixCmd('transition',undefined,'fade');await wait(150);
     if(document.querySelector('[aria-label="Take live transition"]').value!=='fade')throw Error('Mobile transition');
     mixCmd('preview',undefined,'solid-color');await wait(170);
     const fader=document.querySelector('[aria-label="Manual transition"]');

     const color=document.querySelector('[aria-label="Solid camera source color"]');
     const input=(el,value)=>{
       Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
       el.dispatchEvent(new Event('input',{bubbles:true}));
     };
     input(color,'#ce2525');await wait(150);
     takeMix();await wait(650);
     const startRevision=(await mixer()).programRevision;
     input(color,'#2244cc');await wait(160);
     for(const percent of [25,50,75]){
       input(fader,String(percent));await wait(300);
       const layer=document.querySelector('.mix-program [style*="paused"]');
       if(!layer || Math.abs(Number(getComputedStyle(layer).opacity)-percent/100)>.02 ||
          !layer.previousElementSibling || document.querySelector('[data-mix-fade]'))throw Error('Manual blending '+percent+' '+layer?.style.cssText);
       if(!layer.previousElementSibling.querySelector('[style*="206, 37, 37"]')||!layer.querySelector('[style*="34, 68, 204"]'))throw Error('Expected red under blue');
       colorBus.postMessage('inspect-transition');await wait(140);
       if(!observed.has('manual:cameraFadeIn:'+(percent/100)))throw Error('Audience blend '+[...observed]);
     }
     fader.dispatchEvent(new Event('pointerup',{bubbles:true}));await wait(450);
     if((await mixer()).programRevision!==startRevision+1)throw Error('Multiple takes during one drag');
     await pickEffect('wipe-left');
     input(color,'#000000');await wait(150);
     mixCmd('fade',60);await wait(350);
     colorBus.postMessage('inspect-transition');await wait(150);
     if(!observed.has('manual:cameraWipeLeft:1'))throw Error('Selected transition missing '+[...observed]);
     mixCmd('fade',0);await wait(480);
     if((await mixer()).programRevision!==startRevision+2 || (await a.getLocalDisplayState()).mixFade!==0)throw Error('Fader take');
     summary.manualBlend=true;
     await pickEffect('zoom-in');
     await opacity('Background',75);
     takeMix();
     await effectOnOutput('cameraZoomOut:reverse');
     await pickEffect('fade');
     summary.transitions=true;
     summary.opacity=true;
     const transparent=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Transparent'));
     if(!transparent)throw Error('Missing transparent choice');
     if(transparent.getAttribute('aria-pressed')!=='true')transparent.click();
     await wait(150);
     transparent.closest('article').click();await wait(350);
     document.querySelector('[title="Send the current Preview to Program"]').click();
     await wait(500);
     if((await a.getLocalDisplayState()).cameraMixer.programSolidColor!=='transparent')throw Error('Transparent not live');
     summary.transparent=true;
     const take=document.querySelector('[title="Send the current Preview to Program"]');
     const pipState=async()=> (await a.getLocalDisplayState()).cameraMixer.pipSources;
     const add=document.querySelector('[title="Add to PiP draft"]');
     add.click();await wait(200);
     if((await pipState()).length)throw Error('Draft appeared on Program');
     take.click();await wait(400);
     const first=(await pipState())[0];
     if(!first)throw Error('Main Take did not include PiP');
     const handle=document.querySelector('[data-resize-pip="nw"]');
     const canvas=handle.parentElement.parentElement;
     // Synthetic events have no OS pointer to capture.
     canvas.setPointerCapture=()=>{};
     const pointer=(node,type,pos)=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:7,clientX:pos,clientY:pos,buttons:1}));
     pointer(handle,'pointerdown',100);
     pointer(canvas,'pointermove',50);
     pointer(canvas,'pointerup',50);
     delete canvas.setPointerCapture;
     await wait(200);
     if((await pipState())[0].width!==first.width)throw Error('Resize went live early');
     take.click();await wait(400);
     const resized=(await pipState())[0];
     if(!(resized.width>first.width && resized.height>first.height && resized.x<first.x))throw Error('Resize failed');
     document.querySelector('[aria-label="Remove from PiP draft"]').click();await wait(200);
     if(!(await pipState()).length)throw Error('Removal went live early');
     take.click();await wait(400);
     if((await pipState()).length)throw Error('Removal failed');
     add.click();await wait(150);take.click();await wait(350);
     button('Clear PiP preview').click();await wait(200);
     if(!(await pipState()).length)throw Error('Clear went live early');
     take.click();await wait(400);
     if((await pipState()).length)throw Error('Clear failed');
     const liveMixer=(await a.getLocalDisplayState()).cameraMixer;
     if(liveMixer.programSourceType!=='color'||liveMixer.programSolidColor!=='transparent')throw Error('PiP changed background to '+liveMixer.programSourceType);
     summary.pip=true;
     const theme=document.querySelector('[aria-label="Light mode"]');
     if(theme.getAttribute('aria-pressed')!=='true')theme.click();
     await wait(180);
     const bar=document.querySelector('.app-titlebar');
     if(localStorage.getItem('mediaguy.operatorTheme')!=='light'||getComputedStyle(bar).backgroundColor!=='rgb(255, 255, 255)')throw Error('Light theme '+getComputedStyle(bar).backgroundColor);
     if(getComputedStyle(document.documentElement,'::-webkit-scrollbar').width!=='11px')throw Error('Scrollbar missing');
     let stageInfo;stageSmoke.onmessage=e=>{stageInfo=e.data};
     const dedicated=displays.find(d=>d.id===988);
     if((await a.openConfidenceMonitor(null)).ok || (await a.openConfidenceMonitor(987)).ok ||
        (await a.openConfidenceMonitor(displays.find(d=>d.isPrimary).id)).ok ||
        (await a.openConfidenceMonitor(11111)).ok)throw Error('Stage routing accepted an unsafe display');
     if(button('Stage').disabled!==!dedicated)throw Error('Stage availability mismatch');
     summary.audienceProtected=true;
     if(dedicated){
     const stageOpened=await a.openConfidenceMonitor(988);
     for(let i=0;i<40&&!stageInfo;i++)await wait(200);
     if(!stageOpened.ok||!stageInfo||stageInfo.background.some(c=>c!=='rgba(0, 0, 0, 0)')||stageInfo.toolbar||stageInfo.theme)throw Error('Stage '+JSON.stringify({stageOpened,stageInfo}));
     await a.closeConfidenceMonitor();
     summary.stage=true;
     }
     theme.click();await wait(180);
     if(document.documentElement.dataset.mgTheme!=='dark')throw Error('Dark theme');
     summary.theme=true;
     button('Sermon & ticker').click();await wait(200);
     const setText=(input,value)=>{
       Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
       input.dispatchEvent(new Event('input',{bubbles:true}));
     };
     const inputs=document.querySelectorAll('.mg-studio input[placeholder]');
     ['Pastor Daniel','Living by Faith','John 3:16'].forEach((v,i)=>setText(inputs[i],v));
     await wait(150);
     const picture=document.createElement('canvas');picture.width=100;picture.height=150;
     picture.getContext('2d').fillRect(0,0,100,150);
     const dt=new DataTransfer();dt.items.add(new File([await new Promise(resolve=>picture.toBlob(resolve))],'portrait.png',{type:'image/png'}));
     const upload=document.querySelector('.mg-studio input[type=file]');upload.files=dt.files;
     upload.dispatchEvent(new Event('change',{bubbles:true}));await wait(350);
     if(!document.querySelector('.mg-preview .sermon-card img')?.naturalWidth)throw Error('Portrait missing');
     summary.portrait=true;
     summary.designs=0;
     for(const label of ['Heritage','Studio','Ivory','Cinema']){
       [...document.querySelectorAll('.mg-choice')].find(el=>el.textContent.endsWith(label)).click();await wait(100);
       const lines=document.querySelector('.mg-preview .sermon-lines');
       if(lines?.children.length===3 && lines.textContent.includes('John 3:16') && !lines.closest('.mg-news-content'))summary.designs++;
     }
     if(summary.designs!==4)throw Error('Stationary sermon preview failed');
     const font=document.querySelector('select[aria-label="Sermon title font"]');
     font.value='Georgia';font.dispatchEvent(new Event('change',{bubbles:true}));await wait(120);
     const fields=[...document.querySelectorAll('.mg-studio fieldset input[type=range]')];
     for(const [i,field] of fields.entries()){setText(field,String(105+i*10));await wait(80)}
     setText(document.querySelector('input[aria-label="Card background"]'),'#162738');await wait(120);
     button('Go live').click();await wait(300);
     button('Announcements').click();await wait(150);
     setText(document.querySelector('.mg-studio input[placeholder]'),'Sunday service');
     await wait(150);button('Go live').click();await wait(300);
     const broadcast=(await a.getLocalDisplayState()).newsTicker;
     if(!broadcast?.enabled || !broadcast.sermon?.image?.startsWith('data:image/jpeg') || broadcast.sermon?.reference!=='John 3:16')throw Error('Combined overlay missing');
     if(broadcast.sermon.referenceStyle.size!==125||broadcast.sermon.titleStyle.size!==115||broadcast.sermon.nameStyle.size!==105||broadcast.sermon.titleStyle.font!=='Georgia'||broadcast.sermon.cardColor!=='#162738')throw Error('Custom styling lost');
     summary.styles=true;
     button('Stop announcement').click();await wait(200);
     const remaining=(await a.getLocalDisplayState()).newsTicker;
     if(remaining.enabled || !remaining.sermon)throw Error('Independent stop failed');
     document.querySelector('.mg-studio [title="Close studio"]').click();
     summary.independent=true;
     document.querySelector('[aria-label="Open display settings"]').click();await wait(300);
     button('Branding').click();await wait(300);
     const logo=document.querySelector('[aria-label="Upload logos"]');
     if(!logo.closest('#ds-branding').offsetWidth)throw Error('Branding not visible');
     const brandingFile=new DataTransfer();brandingFile.items.add(new File([await new Promise(resolve=>picture.toBlob(resolve))],'church.png',{type:'image/png'}));
     logo.files=brandingFile.files;logo.dispatchEvent(new Event('change',{bubbles:true}));await wait(1100);
     if(!document.querySelector('#ds-branding img')?.naturalWidth)throw Error('No logo preview '+document.querySelector('#ds-branding').innerText.slice(0,300)+' / '+(localStorage.getItem('mediaguy.branding.v1')||'').length+' files '+logo.files.length);
     summary.logo=true;
     document.querySelector('[aria-label="Close display settings"]').click();await wait(200);
     let projected=false,encoded=0,sourceId=null;
     testBus.onmessage=e=>{Object.assign(summary,e.data);done()};
     setInterval(()=>{if(sourceId && encoded>=10)testBus.postMessage(sourceId)},300);
     function done(){if(projected && encoded>=10 && summary.decoded && document.querySelector('button.mg-unread-camera'))report({chat:true,...summary,phone:true,output:projected,encoded});}
     a.onMediaRelay(m=>{if(m.requestId==='native-test' && m.quality.width===640){projected=m.from;done()}});
     a.onRemoteSignal(async ({from,payload})=>{
       if(payload.type==='register' && payload.label==='native-test' && !sourceId)a.remoteSendSignal(from,{type:'connect',role:'preview'});
       if(payload.type==='video-frame'){sourceId=from;
          if(a.saveCameraCapture || document.querySelector('#captured-library'))throw Error('Obsolete capture tools present');
          const result=await a.openBibleProjection(987,{allowReplace:true});
          if(!result.ok)throw Error(result.message);
          const timer=setInterval(()=>a.writeLocalCameraFrame('phone-test','data:image/jpeg;base64,'+payload.frame),250);
          setTimeout(()=>clearInterval(timer),15000);
       }
     });
     const playerUrl=await a.getYouTubePlayerUrl();
     if(!playerUrl.startsWith('http://127.0.0.1:'))throw Error('Missing desktop YouTube bridge');
     const result=await a.remoteStart();
     if(!result.ok)throw Error(result.error);
     const mobile=new WebSocket('ws://127.0.0.1:'+result.port+'/ws');
     mobile.onopen=()=>mobile.send(JSON.stringify({type:'hello',pin:result.accessPin}));
     let receivedDeck=false;
     mobile.onmessage=e=>{
       const msg=JSON.parse(e.data);
       if(receivedDeck || !msg.state?.mixerDeck?.sources?.length)return;
       receivedDeck=true;
       mobile.send(JSON.stringify({type:'command',command:{scope:'mixer',action:'preview',id:'solid-color'}}));
       setTimeout(()=>mobile.send(JSON.stringify({type:'command',command:{scope:'mixer',action:'fade',value:25}})),250);
     };
     for(let i=0;i<35 && (await a.getLocalDisplayState()).mixFade!==0.25;i++)await wait(100);
     if(!receivedDeck || (await a.getLocalDisplayState()).mixFade!==0.25)throw Error('Phone fader command');
     mobile.close();
     setTimeout(async()=>{
       if((await a.getLocalDisplayState()).mixFade!==0)report({error:'Fader disconnect recovery'});
       else summary.mobileMixer=true;
     },11000);
     const socket=new WebSocket('ws://127.0.0.1:'+result.port+'/ws');
     const send=data=>socket.send(JSON.stringify(data));
     const signal=payload=>send({type:'signal',to:'host',payload});
     socket.onopen=()=>send({type:'hello',role:'camera',cameraToken:result.cameraInviteToken});
     socket.onerror=()=>report({error:'phone socket'});
     let peer;
     const pending=[];
     socket.onmessage=async e=>{
       const m=JSON.parse(e.data);
       if(m.type==='auth' && m.ok && m.role==='camera'){
         const heartbeat=()=>signal({type:'register',label:'native-test'});
         heartbeat();
         const keepAlive=setInterval(heartbeat,4000);
         socket.addEventListener('close',()=>clearInterval(keepAlive));
       }
       if(m.type!=='signal')return;
       const p=m.payload;
       if(p.type==='connect' && !peer){
         signal({type:'camera-operator-message',id:'msg',text:'Test camera message'});
         peer=new RTCPeerConnection();
         const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;
         const ctx=canvas.getContext('2d');
         function paint(){ctx.fillStyle='rgb('+(Date.now()%255)+',90,130)';ctx.fillRect(0,0,640,360)}
         paint();setInterval(paint,80);
         signal({type:'video-frame',frame:canvas.toDataURL('image/jpeg').split(',')[1]});
         const feed=canvas.captureStream(12);
         peer.addTrack(feed.getVideoTracks()[0],feed);
         peer.onicecandidate=e=>{if(e.candidate)signal({type:'candidate',candidate:e.candidate.toJSON()})};
         await peer.setLocalDescription(await peer.createOffer());
         signal({type:'offer',sdp:peer.localDescription.sdp});
         setInterval(async()=>{
           (await peer.getStats()).forEach(r=>{if(r.type==='outbound-rtp' && r.kind==='video'){encoded=r.framesEncoded;done()}});
         },500);
       }else if(p.type==='candidate'){
         if(peer?.remoteDescription)await peer.addIceCandidate(p.candidate);else pending.push(p.candidate);
       }else if(p.type==='answer'){
         await peer.setRemoteDescription({type:'answer',sdp:p.sdp});
         for(const c of pending)await peer.addIceCandidate(c);
       }
     };
   },4000);
 }
}


