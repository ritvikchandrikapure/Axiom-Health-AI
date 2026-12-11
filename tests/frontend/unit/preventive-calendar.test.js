import test from 'node:test';
import assert from 'node:assert/strict';
import { preventiveCalendar } from '../../../frontend/src/lib/preventiveCalendar.js';
const task={id:'a'.repeat(24),status:'active',dueDate:'2026-12-08',time:'09:00',repeat:'daily',label:'SECRET MEDICATION'};
const now=new Date('2026-12-07T00:00:00Z');
test('generic calendar export preserves IST, omits private data and only exports one occurrence',()=>{const s=preventiveCalendar(task,now);assert.match(s,/DTSTART:20261208T033000Z/);assert.match(s,/SUMMARY:Health reminder/);assert.ok(!s.includes(task.label));assert.ok(!s.includes('RRULE'));assert.match(s,/BEGIN:VALARM/);});
test('closed, past and malformed reminder cannot export',()=>{assert.throws(()=>preventiveCalendar({...task,status:'archived'},now));assert.throws(()=>preventiveCalendar({...task,dueDate:'2026-12-01'},now));assert.throws(()=>preventiveCalendar({...task,id:'invalid'},now));});
