import test from 'node:test';
import assert from 'node:assert/strict';
import { addressText, bookingPath, requestedVisit } from '../../../frontend/src/lib/careDirectory.js';

test('directory formats only provided address parts', () => {
  assert.equal(addressText({address:{line1:'Main Road',city:'Nagpur',state:'Maharashtra',postalCode:'440001'}}), 'Main Road, Nagpur, Maharashtra, 440001');
  assert.equal(addressText({}), '');
});
test('booking path carries the facility and chosen visit type', () => {
  const path = bookingPath('facility-a', 'video');
  assert.equal(path, '/patient/appointments?facility=facility-a&book=video');
  assert.equal(requestedVisit(new URLSearchParams(path.split('?')[1]),'facility-a'),'video');
});
test('a mismatched facility or missing active clinic cannot open a booking form', () => {
  const query = new URLSearchParams('facility=a&book=chat');
  assert.equal(requestedVisit(query,'b'),null);
  assert.equal(requestedVisit(query,undefined),null);
});
test('unsupported visit modes do not open a form', () => {
  for (const mode of ['','invalid','constructor','__proto__']) assert.equal(requestedVisit(new URLSearchParams({facility:'a',book:mode}),'a'),null);
});
