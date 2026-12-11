import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, validCapacity, capacityView, BED_MAX_AGE_MS, ACCESS, STATES } from '../../../backend/src/utils/connectedRules.js';
import { resolvePermissions } from '../../../backend/src/utils/rbac.js';
import { encryptField, decryptField } from '../../../backend/src/utils/crypto.js';
test('staff transitions are limited and terminal states cannot reopen',()=>{
 const valid=new Set(['requested:confirmed','requested:declined','confirmed:completed','confirmed:declined']);
 for(const a of STATES)for(const b of STATES)assert.equal(canTransition(a,b),valid.has(`${a}:${b}`));
});
test('patient can only cancel a requested service',()=>{for(const a of STATES)for(const b of STATES)assert.equal(canTransition(a,b,true),a==='requested'&&b==='cancelled');});
test('bed capacity validates integers and count boundaries',()=>{assert.ok(validCapacity(0,0));assert.ok(validCapacity(20,4));for(const x of [[2,3],[-1,0],[2,-1],[1.5,1],[10001,1],['2',1],[NaN,0]])assert.equal(validCapacity(...x),false);});
test('stale, invalid and future bed counts are not advertised',()=>{const now=Date.now(),row={_id:'test',ward:'General',total:10,available:3,revision:1};assert.equal(capacityView({...row,updatedAt:new Date(now-BED_MAX_AGE_MS)},now).available,3);for(const t of [now-BED_MAX_AGE_MS-1,now+1,'bad']){const view=capacityView({...row,updatedAt:new Date(t)},now);assert.equal(view.available,null);assert.equal(view.stale,true);}});
test('service management permission is department-specific',()=>{for(const [role,kind] of [['lab_technician','lab'],['pharmacist','pharmacy'],['billing_staff','insurance']]){const p=resolvePermissions({roleKey:role});for(const k of Object.keys(ACCESS))assert.equal(p.has(ACCESS[k].manage),kind===k);}for(const kind of Object.keys(ACCESS))assert.equal(resolvePermissions({roleKey:'patient'}).has(ACCESS[kind].read),false);});
test('bed write access excludes patient, receptionist and normal doctor',()=>{for(const r of ['patient','receptionist','doctor','pharmacist','lab_technician'])assert.equal(resolvePermissions({roleKey:r}).has('bed:manage'),false);for(const r of ['org_admin','clinic_owner_doctor'])assert.ok(resolvePermissions({roleKey:r}).has('bed:manage'));});
test('request details can roundtrip authenticated encryption',()=>{const key='ab'.repeat(32),detail=JSON.stringify({test:'Synthetic test',collection:'home'});const enc=encryptField(detail,key);assert.ok(!enc.includes('Synthetic test'));assert.equal(decryptField(enc,key),detail);assert.throws(()=>decryptField(enc,'cd'.repeat(32)));});
