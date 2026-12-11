// Only share pending reads. No response cache, persistence or cross-session data.
export function createInflightReads(){
 const pending=new Map();
 return {run(key,loader){if(pending.has(key))return pending.get(key);const work=Promise.resolve().then(loader);pending.set(key,work);const clear=()=>{if(pending.get(key)===work)pending.delete(key);};work.then(clear,clear);return work;},get size(){return pending.size;}};
}
export function readKey(revision,epoch,url,params={}){
 return JSON.stringify([revision,epoch,url,Object.entries(params).sort(([a],[b])=>a.localeCompare(b))]);
}
