import test from 'node:test';
import assert from 'node:assert/strict';
import { languages, topicIds, selectGuide, localVoice } from '../../../frontend/public/emergency-offline/content.js';
import { allowedPublicRequest, PUBLIC_FILES } from '../../../frontend/public/emergency-offline/offline-policy.js';
const base='https://clinic.example/emergency-offline/';
for(const [key,l] of Object.entries(languages))test(`all ${key} guide topics start with emergency call`,()=>{
  assert.deepEqual(Object.keys(l.topics),topicIds);
  for(const topic of topicIds){const g=selectGuide(key,topic);assert.match(g.steps[0],/112/);assert.ok(g.steps.length>=3);}
});
test('missing topic/language falls back to emergency guidance, not reassurance',()=>assert.equal(selectGuide('xx','xx'),languages.en.topics.unresponsive));
test('voice uses only matching local voices',()=>{
 const cloud={lang:'hi-IN',localService:false},local={lang:'hi',localService:true};assert.equal(localVoice([cloud,local],'hi'),local);assert.equal(localVoice([cloud],'hi'),null);assert.equal(localVoice([{lang:'en-US',localService:true}],'mr'),null);
});
test('offline allowlist permits only exact fixed public assets',()=>{for(const file of PUBLIC_FILES)assert.equal(allowedPublicRequest({method:'GET',url:base+file},base),true);});
test('offline allowlist excludes API, private pages, query data, external URLs and mutations',()=>{
 for(const url of ['https://clinic.example/api/v1/emergency/me/id','https://clinic.example/patient/emergency',base+'index.html?patient=x','https://evil.example/emergency-offline/index.html',base+'other.js'])assert.equal(allowedPublicRequest({method:'GET',url},base),false);
 assert.equal(allowedPublicRequest({method:'POST',url:base+'index.html'},base),false);
});
