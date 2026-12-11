import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { assertSafeJson, assertSafeQuery } from '../../../backend/src/utils/requestSecurity.js';
import { sanitizeRequest } from '../../../backend/src/middleware/sanitizeInput.js';
import { pipelineIsTenantScoped, queryHasTenant, safeUpdate, isValidId } from '../../../backend/src/utils/tenantScope.js';
import { assertStorageOwner } from '../../../backend/src/utils/storagePolicy.js';
import { createTokenService, TokenError } from '../../../backend/src/utils/tokens.js';
const org = 'a'.repeat(24), other = 'b'.repeat(24), match = {$match:{organizationId:org}};
const unsafe = {code:'UNSAFE_INPUT',status:400};
test('JSON request rejects unsafe operators, dotted keys and prototype keys, including nested arrays',()=>{
 for(const json of ['{"email":{"$ne":null}}','{"items":[{"$where":"x"}]}','{"a.b":1}','{"__proto__":{"admin":true}}','{"constructor":1}','{"nested":{"prototype":1}}']) assert.throws(()=>assertSafeJson(JSON.parse(json)),unsafe);
 assert.equal({}.admin,undefined);
});
test('ordinary text, array data and numeric medical values are not modified',()=>{
 const body={name:'Dr. Rao', notes:'$20 and 1.2', values:[{value:4.5}], flag:false}; const original=structuredClone(body); assert.doesNotThrow(()=>assertSafeJson(body)); assert.deepEqual(body,original);
});
test('oversized structural complexity fails closed',()=>{
 let nested={}; for(let i=0;i<15;i++) nested={child:nested}; assert.throws(()=>assertSafeJson(nested),unsafe); assert.throws(()=>assertSafeJson([1,2,3],{maxNodes:3}),unsafe);
});
test('raw query rejects encoded operators, nested keys, duplicates and hidden prototype keys',()=>{
 for(const url of ['/p?search%5B%24ne%5D=x','/p?%24where=x','/p?search=a&%73earch=b','/p?__proto__=x','/p?a.b=x','/p?filter%5Bx%5D=1']) assert.throws(()=>assertSafeQuery(url),unsafe);
 assert.doesNotThrow(()=>assertSafeQuery('/p?search=Dr.+Rao%20%24&limit=10&page=1'));
});
test('middleware blocks before route handlers and works with read-only query getters',()=>{
 const safe={originalUrl:'/p?page=1',get query(){return {page:'1'};},body:{name:'Rao'}}; let result; sanitizeRequest(safe,null,e=>{result=e;}); assert.equal(result,undefined); sanitizeRequest({...safe,originalUrl:'/p?x%5B%24ne%5D=1'},null,e=>{result=e;}); assert.equal(result.code,'UNSAFE_INPUT');
});
test('tenant aggregation rejects cross-collection reads and writes, even inside facets',()=>{
 for(const stage of [{$unionWith:'patients'},{$lookup:{from:'patients'}},{$graphLookup:{}},{$merge:'patients'},{$out:'patients'},{$facet:{rows:[{$unionWith:'patients'}]}},{$project:{x:{$function:{}}}}]) assert.equal(pipelineIsTenantScoped([match,stage]),false);
 assert.equal(pipelineIsTenantScoped([match,{$facet:{rows:[{$sort:{createdAt:-1}},{$limit:20}],total:[{$count:'n'}]}}]),true);
});
test('only explicitly enabled membership identity join is accepted',()=>{
 const join={$lookup:{from:'users',localField:'userId',foreignField:'_id',as:'user'}};
 assert.equal(pipelineIsTenantScoped([match,join]),false); assert.equal(pipelineIsTenantScoped([match,join],{allowMemberUserJoin:true}),true); assert.equal(pipelineIsTenantScoped([match,{$project:{userId:1}},join],{allowMemberUserJoin:true}),false); assert.equal(pipelineIsTenantScoped([match,{$lookup:{...join.$lookup,pipeline:[]}}],{allowMemberUserJoin:true}),false);
});
test('tenant identifiers reject arbitrary string coercion and excessive recursion',()=>{
 assert.equal(isValidId({toString:()=>org}),false); let nested={organizationId:org}; for(let i=0;i<35;i++) nested={$and:[nested]}; assert.equal(queryHasTenant(nested),false); assert.throws(()=>safeUpdate({name:'x',$set:{name:'y'}}),{code:'TENANT_SCOPE_VIOLATION'});
});
test('document key must belong to the active organization',()=>{
 const key=`${org}/12345678-1234-1234-1234-123456789abc.pdf`; assert.equal(assertStorageOwner(org,key),key); for(const bad of [other,null]) assert.throws(()=>assertStorageOwner(bad,key),{code:'TENANT_SCOPE_VIOLATION'}); assert.throws(()=>assertStorageOwner(org,`${org}/../x.pdf`),{code:'TENANT_SCOPE_VIOLATION'});
});
test('JWT rejects malformed JSON claims, invalid times and noncanonical signature',()=>{
 const secret='x'.repeat(48), svc=createTokenService({secret}), now=1700000000000; const token=svc.sign({sub:'a'},{use:'access',ttlSeconds:60,now}); const [h,p,s]=token.split('.'); const signed=(body)=>{const payload=Buffer.from(JSON.stringify(body)).toString('base64url');return `${h}.${payload}.${createHmac('sha256',secret).update(`${h}.${payload}`).digest('base64url')}`;};
 assert.throws(()=>svc.verify(signed(null),{use:'access',now}),TokenError); const claims=JSON.parse(Buffer.from(p,'base64url')); assert.throws(()=>svc.verify(signed({...claims,iat:null}),{use:'access',now}),{code:'bad_claims'}); assert.throws(()=>svc.verify(`${h}.${p}.${s}=`,{use:'access',now}),{code:'bad_signature'}); assert.equal(svc.verify(token,{use:'access',now}).sub,'a');
});
