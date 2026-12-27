export function readList<T>(key:string):T[] {
  try {const data=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(data)?data.filter(item=>typeof item==='string'||(item&&typeof item==='object'&&!Array.isArray(item))):[];}catch{return [];}
}
export function saveList<T>(key:string,items:T[]) {
  localStorage.setItem(key,JSON.stringify(items));
  window.dispatchEvent(new StorageEvent('storage',{key}));
}
export const sceneKey='mediaguy.scenes.v1';
export type SceneSummary={id:string;name:string};
export function applyScene(id:string):Promise<void>{
  return new Promise((resolve,reject)=>{
    let handled=false;
    window.dispatchEvent(new CustomEvent('mediaguy:apply-scene',{detail:{id,complete:(error?:string)=>{handled=true;if(error)reject(new Error(error));else resolve();}}}));
    if(!handled)reject(new Error('Scene mixer unavailable.'));
  });
}
