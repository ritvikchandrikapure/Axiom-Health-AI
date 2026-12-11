import test from 'node:test';
import assert from 'node:assert/strict';
import { ORGANS, drawAnatomy } from '../../../frontend/src/components/anatomy/scene.js';
function context(){const coords=[];let fills=0;return {coords,get fills(){return fills},clearRect(){},beginPath(){},closePath(){},stroke(){},fill(){fills++},moveTo(...v){coords.push(...v)},lineTo(...v){coords.push(...v)},ellipse(...v){coords.push(...v)},arc(...v){coords.push(...v)}};}
test('seven distinct educational organ groups have descriptions',()=>{assert.equal(ORGANS.length,7);assert.equal(new Set(ORGANS.map(x=>x.id)).size,7);assert.ok(ORGANS.every(x=>x.detail&&x.system&&x.specialist));});
test('all selectable organ views produce finite coordinates at mobile size',()=>{for(const o of ORGANS){const ctx=context();drawAnatomy(ctx,320,380,{selected:o.id,angle:2.2,zoom:1.7,time:1,animated:true});assert.ok(ctx.fills>100);assert.ok(ctx.coords.every(Number.isFinite));assert.equal(ctx.globalAlpha,1);}});
test('rotation changes projected geometry',()=>{const a=context(),b=context();drawAnatomy(a,400,500,{angle:0});drawAnatomy(b,400,500,{angle:Math.PI/2});assert.notDeepEqual(a.coords,b.coords);});
test('animation changes geometry only when enabled',()=>{const a=context(),b=context(),c=context();drawAnatomy(a,400,500,{time:0});drawAnatomy(b,400,500,{time:.25});drawAnatomy(c,400,500,{time:.25,animated:true});assert.deepEqual(a.coords,b.coords);assert.notDeepEqual(a.coords,c.coords);});
