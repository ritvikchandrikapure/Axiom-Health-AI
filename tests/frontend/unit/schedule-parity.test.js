import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAvailability as client } from '../../../frontend/src/lib/schedule.js';
import { validateAvailability as server } from '../../../backend/src/utils/slots.js';

test('client and server availability validation agree on a broad set of schedules', () => {
  const w = (day, start, end) => ({ day, start, end });
  const cases = [
    [], [w(1, '09:00', '12:00')], [w(1, '09:00', '12:00'), w(1, '14:00', '18:00')], [w(1, '09:00', '12:00'), w(1, '11:59', '13:00')],
    [w(1, '12:00', '09:00')], [w(1, '09:00', '09:00')], [w(1, '09:00', '09:10')], [w(7, '09:00', '12:00')], [w(-1, '09:00', '12:00')],
    [w(1, '9:00', '12:00')], [w(1, '24:00', '25:00')], [w(0, '00:00', '23:59')], [w(1.5, '09:00', '12:00')],
    [w(2, '09:00', '10:00'), w(2, '10:00', '11:00')], [w(3, '10:00', '11:00'), w(3, '09:00', '10:30')],
  ];
  for (const slot of [10, 15, 30, 60]) {
    for (const c of cases) assert.deepEqual(client(c, slot), server(c, slot), `slot=${slot} case=${JSON.stringify(c)}`);
  }
});
