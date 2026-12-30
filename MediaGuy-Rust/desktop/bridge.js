(()=>{
  if(window!==top || location.origin!=='https://mg.localhost')return;
  const pending=new Map(), listeners=new Map();
  let seq=0;
  const post=m=>window.ipc.postMessage(JSON.stringify(m));
  const ipcRenderer={
    send:(channel,...args)=>post({op:'send',channel,args}),
    invoke:(channel,...args)=>new Promise((resolve,reject)=>{
      const request=++seq;
      pending.set(request,{resolve,reject});
      post({op:'invoke',channel,request,args});
    }),
    on(channel,fn){if(!listeners.has(channel))listeners.set(channel,new Set());listeners.get(channel).add(fn)},
    removeListener(channel,fn){listeners.get(channel)?.delete(fn)}
  };
  window.__mgReceive=m=>{
    if(m.op==='reply'){
      const p=pending.get(m.request);pending.delete(m.request);
      if(p)m.error?p.reject(Error(m.error)):p.resolve(m.value);
    }else listeners.get(m.channel)?.forEach(fn=>fn({},...m.args));
  };
  const process={env:{MEDIAGUY_SOFTWARE:window.__mgSoftware?'1':'0'}};
  const contextBridge={exposeInMainWorld:(name,obj)=>Object.defineProperty(window,name,{value:Object.freeze(obj)})};
  /* PRELOAD */
  addEventListener('mousedown',e=>{
    if(e.button===0 && getComputedStyle(e.target).webkitAppRegion==='drag')post({op:'drag'});
  });
})();
