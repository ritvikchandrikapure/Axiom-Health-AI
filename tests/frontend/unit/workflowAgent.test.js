import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkflow,TASKS} from '../../../frontend/src/lib/workflowAgent.js';
test('routine task requests resolve to fixed read tools',()=>{for(const [q,tool] of [['show my appointments','appointments'],['मेरी रिपोर्ट','reports'],['show follow-ups','followups'],['doctor directory','doctors']])assert.deepEqual(planWorkflow(q),{kind:'task',tool});});
test('emergency phrases take precedence over routine tools',()=>{for(const q of ['book appointment for chest pain','accident ho gaya','heart attack','कोई बेहोश है','अपघात झाला','Call 112'])assert.deepEqual(planWorkflow(q),{kind:'emergency'});});
test('ambiguous or unknown input does not execute a task',()=>{for(const q of ['', 'report and appointment', 'hello','https://evil.example','x'.repeat(301)])assert.deepEqual(planWorkflow(q),{kind:'unknown'});});
test('booking and explanation are navigation-only',()=>{assert.deepEqual(planWorkflow('cancel appointment'),{kind:'task',tool:'booking'});assert.deepEqual(planWorkflow('explain report'),{kind:'task',tool:'report_help'});assert.equal(TASKS.booking.read,undefined);assert.equal(TASKS.report_help.read,undefined);});
