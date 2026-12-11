import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyVoice, guideLink, incidentSummary } from '../../../frontend/src/lib/emergencyVoice.js';
test('English, Hindi, Marathi and Hinglish navigation phrases',()=>{
 for(const [phrase,topic] of [['Heart attack!','chest'],['सीने में दर्द','chest'],['छातीत दुखत आहे','chest'],['बेहोश','unresponsive'],['बेशुद्ध','unresponsive'],['behosh','unresponsive'],['road accident','accident'],['अपघात','accident'],['दुर्घटना','accident']])assert.deepEqual(classifyVoice(phrase),{topic,urgent:true,ambiguous:false});
});
test('call commands never create a clinical topic',()=>assert.deepEqual(classifyVoice('call 112'),{topic:'unknown',urgent:true,ambiguous:false}));
test('unknown input is not classified as safe',()=>assert.deepEqual(classifyVoice('hello'),{topic:'unknown',urgent:false,ambiguous:false}));
test('multiple matching topics require manual choice',()=>assert.deepEqual(classifyVoice('accident unconscious'),{topic:'unknown',urgent:true,ambiguous:true}));
test('guide link restricts inputs to fixed hashes',()=>{assert.equal(guideLink('mr','accident'),'/emergency-offline/index.html#mr/accident');assert.equal(guideLink('https://bad.example','?patient=secret'),'/emergency-offline/index.html#en');});
test('notes preserve unknown observations and do not claim dispatch',()=>{const s=incidentSummary();assert.match(s,/Responsiveness: Unknown/);assert.match(s,/Breathing: Unknown/);assert.match(s,/No call or dispatch is confirmed/);});
test('notes validate observation values and remove line breaks from location',()=>{const s=incidentSummary({topic:'chest',responsiveness:'Responds',breathing:'wrong',location:'Main road\nFake label'});assert.match(s,/Possible chest/);assert.match(s,/Responsiveness: Responds/);assert.match(s,/Breathing: Unknown/);assert.match(s,/Main road Fake label/);});
