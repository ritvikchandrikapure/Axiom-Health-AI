import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarFile } from '../../../frontend/src/lib/careCalendar.js';
test('calendar export has UTC times, generic title and one-hour alarm without PHI',()=>{
  const content=calendarFile({id:'abcdefabcdefabcdefabcdef',start:'2026-12-07T10:30:00+05:30',end:'2026-12-07T10:45:00+05:30',patientName:'private patient',doctorName:'private doctor',reason:'private symptom'},new Date('2026-12-06T00:00:00Z'));
  assert.match(content,/DTSTART:20261207T050000Z/);
  assert.match(content,/DTEND:20261207T051500Z/);
  assert.match(content,/TRIGGER:-PT1H/);
  assert.doesNotMatch(content,/private/);
  assert.ok(content.endsWith('END:VCALENDAR\r\n'));
});
test('invalid reference rejected rather than injected into ICS',()=>assert.throws(()=>calendarFile({id:'x\r\nSUMMARY:Bad'})));
