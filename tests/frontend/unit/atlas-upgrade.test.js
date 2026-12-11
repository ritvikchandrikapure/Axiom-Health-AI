import test from 'node:test';import assert from 'node:assert/strict';
import { atlasParts, validPartIndex, partKey, pickColor, pickIndex, pixelRatio, matchParts, createMeshCache } from '../../../frontend/src/components/anatomy/atlas.js';
import { motionAxes } from '../../../frontend/src/components/anatomy/reference.js';
import { elementLabels } from '../../../scripts/anatomy-assets.mjs';
const legacy={id:'skeletal',label:'Skeleton',bytes:144,min:[0,0,0],max:[2,2,2]};
const p={id:'FJ1',label:'Bone A',start:0,count:3,min:[0,0,0],max:[1,1,1]},q={id:'FJ2',label:'Bone B',start:3,count:3,min:[1,1,1],max:[2,2,2]};
test('v2.2 binary can be used without part index',()=>{assert.equal(validPartIndex(legacy),false);assert.equal(atlasParts(legacy)[0].count,6);});
test('valid contiguous index enables separate structures',()=>{const g={...legacy,parts:[p,q]};assert.equal(validPartIndex(g),true);assert.equal(atlasParts(g).length,2);assert.equal(partKey(g,q),'skeletal:FJ2');});
test('reject overlapping ranges, duplicates and out of bounds',()=>{for(const parts of [[p,{...q,start:0}],[p,{...q,id:p.id}],[p,{...q,max:[3,3,3]}],[p,{...q,count:6}],[p]])assert.equal(validPartIndex({...legacy,parts}),false);});
test('pick IDs round trip across RGB channels',()=>{for(const i of [0,1,255,256,572,1452,65536,16777215])assert.equal(pickIndex(pickColor(i).map(x=>Math.round(x*255))),i);});
test('quality controls cap physical resolution',()=>{assert.equal(pixelRatio('eco',3),1);assert.equal(pixelRatio('balanced',3),1.5);assert.equal(pixelRatio('detail',3),2);assert.equal(pixelRatio('detail',1),1);});
test('search names and IDs without fabricating labels',()=>{const parts=[{...p,groupLabel:'Skeleton'},{...q,groupLabel:'Skeleton'}];assert.deepEqual(matchParts(parts,' fj2 '),[parts[1]]);assert.equal(matchParts(parts,'skeleton').length,2);});
test('cache bounded and least recently used eviction',()=>{const c=createMeshCache(24);const a=new Float32Array(3);c.put('a',a);c.put('b',a);assert.equal(c.get('a'),a);c.put('c',a);assert.equal(c.get('b'),undefined);assert.equal(c.bytes,24);c.put('big',new Float32Array(10));assert.equal(c.get('big'),undefined);c.clear();assert.equal(c.bytes,0);});
test('installer labels only unambiguous single-element concepts',()=>{const m=elementLabels('FMA1\tSkeleton\tFJ1\nFMA1\tSkeleton\tFJ2\nFMA2\tBone A\tFJ1\nFMA3\tBone B\tFJ2\nFMA4\tOther\tFJ2\nFMA5\tBone B\tFJ2');assert.equal(m.get('FJ1'),'Bone A');assert.equal(m.get('FJ2'),'');});
test('motion deforms along axes and remains bounded',()=>{assert.deepEqual(motionAxes('heart',1,false),[1,1,1]);assert.deepEqual(motionAxes('brain',1,true),[1,1,1]);assert.ok(motionAxes('heart',.18/1.1,true)[1]<1);assert.ok(motionAxes('lungs',2,true)[1]>motionAxes('lungs',2,true)[0]);for(let t=0;t<5;t+=.05)for(const id of ['heart','lungs'])assert.ok(motionAxes(id,t,true).every(v=>v>.9&&v<1.1));});

test('mirrored source IDs support individual structure selection',()=>assert.equal(validPartIndex({...legacy,parts:[p,{...q,id:'FJ2M'}]}),true));
