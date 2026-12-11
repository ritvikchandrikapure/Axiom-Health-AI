// Optional part index added by the v2.3 installer. Legacy group-only assets remain supported.
export function validPartIndex(group){
 const parts=group.parts;if(!Array.isArray(parts)||!parts.length||parts.length>10000)return false;
 let offset=0;const ids=new Set();
 for(const p of parts){if(!/^FJ\d+M?$/.test(p.id)||ids.has(p.id)||typeof p.label!=='string'||!p.label.length||p.label.length>200||p.start!==offset||!Number.isSafeInteger(p.count)||p.count<=0||p.count%3||![p.min,p.max].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||p.min.some((v,i)=>v>p.max[i]||v<group.min[i]||p.max[i]>group.max[i]))return false;ids.add(p.id);offset+=p.count;}
 return offset===group.bytes/24;
}
export function atlasParts(group){return validPartIndex(group)?group.parts:[{id:group.id,label:group.label||group.id,start:0,count:group.bytes/24,min:group.min,max:group.max}];}
export const partKey=(group,part)=>`${group.id}:${part.id}`;
export function pickColor(index){return [(index&255)/255,((index>>8)&255)/255,((index>>16)&255)/255];}
export function pickIndex(pixel){return pixel[0]+pixel[1]*256+pixel[2]*65536;}
export function pixelRatio(quality,dpr=1){return Math.min(dpr||1,quality==='detail'?2:quality==='eco'?1:1.5);}
export function matchParts(parts,query){const q=query.trim().toLowerCase();return parts.filter(p=>`${p.label} ${p.id} ${p.groupLabel}`.toLowerCase().includes(q));}
export function createMeshCache(budget=64*1024*1024){const items=new Map();let bytes=0;return {get(key){const item=items.get(key);if(item){items.delete(key);items.set(key,item);}return item;},put(key,data){if(items.has(key)){bytes-=items.get(key).byteLength;items.delete(key);}if(data.byteLength>budget)return;while(bytes+data.byteLength>budget&&items.size){const first=items.keys().next().value;bytes-=items.get(first).byteLength;items.delete(first);}items.set(key,data);bytes+=data.byteLength;},clear(){items.clear();bytes=0;},get bytes(){return bytes;}};}
