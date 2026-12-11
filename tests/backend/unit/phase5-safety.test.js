import test from 'node:test';
import assert from 'node:assert/strict';
import { detectEmergency, guardPatientReply } from '../../../backend/src/utils/aiSafety.js';

test('Phase 5 recognises Devanagari emergency phrases and common Hinglish variants',()=>{
  for(const phrase of ['सीने में दर्द हो रहा है','साँस नहीं आ रही','अचानक कमजोरी','बहुत ज्यादा खून बह रहा है','वह बेहोश है','आत्महत्या करना चाहता हूँ','heartattack','sans nhi aa rahi'])assert.equal(detectEmergency(phrase).emergency,true,phrase);
  assert.equal(detectEmergency('मुझे रिपोर्ट का सामान्य अर्थ बताइए').emergency,false);
});
test('Phase 5 output guard blocks common Hindi and Hinglish dose instructions',()=>{assert.equal(guardPatientReply('500 mg le lo').blocked,'dosing');assert.equal(guardPatientReply('2 गोली ले लो').blocked,'dosing');});
