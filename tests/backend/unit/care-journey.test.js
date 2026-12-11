import test from 'node:test';
import assert from 'node:assert/strict';
import { queuePositions, followUpState } from '../../../backend/src/utils/careJourney.js';
test('queue uses check-in order independently per doctor and does not mutate input', () => {
  const rows = [
    {_id:'c', doctorUserId:'one', checkedInAt:'2026-12-07T04:30:00Z'},
    {_id:'b', doctorUserId:'two', checkedInAt:'2026-12-07T04:20:00Z'},
    {_id:'a', doctorUserId:'one', checkedInAt:'2026-12-07T04:00:00Z'},
  ];
  assert.deepEqual(queuePositions(rows).map(r=>[r._id,r.position,r.ahead]), [['a',1,0],['b',1,0],['c',2,1]]);
  assert.equal(rows[0]._id,'c');
  assert.equal(queuePositions(rows.filter(r=>r._id!=='a')).find(r=>r._id==='c').ahead,0);
});
test('equal arrival timestamps use stable id ordering', () => {
  const checkedInAt='2026-12-07T04:00:00Z';
  assert.deepEqual(queuePositions([{_id:'b',doctorUserId:'x',checkedInAt},{_id:'a',doctorUserId:'x',checkedInAt}]).map(r=>r._id),['a','b']);
});
test('pending follow-ups become overdue after due date, but closed ones stay closed', () => {
  const today='2026-12-07';
  assert.equal(followUpState({status:'pending',dueDate:'2026-12-06'},today),'overdue');
  assert.equal(followUpState({status:'pending',dueDate:today},today),'pending');
  assert.equal(followUpState({status:'completed',dueDate:'2026-12-01'},today),'completed');
  assert.equal(followUpState({status:'cancelled',dueDate:'2026-12-01'},today),'cancelled');
});
