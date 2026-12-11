import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scopeFilter, queryHasTenant, pipelineIsTenantScoped, stripProtected, safeUpdate, tenantRepo, isValidId,
} from '../../../backend/src/utils/tenantScope.js';
import { TenantIsolationError } from '../../../backend/src/utils/httpErrors.js';

const ORG_A = 'a'.repeat(24);
const ORG_B = 'b'.repeat(24);
const ID = 'c'.repeat(24);

test('scopeFilter pins the tenant and nests the caller filter under $and', () => {
  assert.deepEqual(scopeFilter(ORG_A, {}), { organizationId: ORG_A });
  assert.deepEqual(scopeFilter(ORG_A, { status: 'active' }), { $and: [{ organizationId: ORG_A }, { status: 'active' }] });
});

test('caller $or cannot widen the tenant clause', () => {
  const f = scopeFilter(ORG_A, { $or: [{ lastName: 'x' }, { lastName: 'y' }] });
  assert.deepEqual(f.$and[0], { organizationId: ORG_A });
  assert.ok(queryHasTenant(f));
});

test('caller attempting to name an organizationId is rejected, at any depth', () => {
  assert.throws(() => scopeFilter(ORG_A, { organizationId: ORG_B }), TenantIsolationError);
  assert.throws(() => scopeFilter(ORG_A, { $or: [{ organizationId: ORG_B }] }), TenantIsolationError);
  assert.throws(() => scopeFilter(ORG_A, { $and: [{ x: { organizationId: ORG_B } }] }), TenantIsolationError);
});

test('server-side JavaScript operators are rejected', () => {
  assert.throws(() => scopeFilter(ORG_A, { $where: 'sleep(1000)' }), TenantIsolationError);
  assert.throws(() => scopeFilter(ORG_A, { $or: [{ $where: '1' }] }), TenantIsolationError);
});

test('missing or malformed tenant id is rejected', () => {
  for (const bad of [undefined, null, '', 'short', 'z'.repeat(24), { $ne: null }, 12345]) {
    assert.throws(() => scopeFilter(bad, {}), TenantIsolationError, `accepted ${JSON.stringify(bad)}`);
  }
});

test('queryHasTenant: top-level, inside $and, and negative cases', () => {
  assert.equal(queryHasTenant({ organizationId: ORG_A }), true);
  assert.equal(queryHasTenant({ $and: [{ x: 1 }, { organizationId: ORG_A }] }), true);
  assert.equal(queryHasTenant({ x: 1 }), false);
  assert.equal(queryHasTenant({ $or: [{ organizationId: ORG_A }] }), false, '$or does not guarantee tenant pinning');
  assert.equal(queryHasTenant({}), false);
  assert.equal(queryHasTenant(null), false);
});

test('queryHasTenant rejects operator / empty values that would match other tenants', () => {
  assert.equal(queryHasTenant({ organizationId: { $ne: ORG_A } }), false);
  assert.equal(queryHasTenant({ organizationId: { $in: [ORG_A, ORG_B] } }), false);
  assert.equal(queryHasTenant({ organizationId: { $exists: true } }), false);
  assert.equal(queryHasTenant({ organizationId: undefined }), false);
  assert.equal(queryHasTenant({ organizationId: null }), false);
  assert.equal(queryHasTenant({ $and: [{ organizationId: { $ne: ORG_A } }] }), false);
  // Arbitrary objects with a string coercion method are not concrete identifiers.
  assert.equal(queryHasTenant({ organizationId: { toString: () => ORG_A } }), false);
});

test('pipelineIsTenantScoped requires a leading $match with the tenant', () => {
  assert.equal(pipelineIsTenantScoped([{ $match: { organizationId: ORG_A } }, { $group: { _id: '$x' } }]), true);
  assert.equal(pipelineIsTenantScoped([{ $group: { _id: '$x' } }, { $match: { organizationId: ORG_A } }]), false);
  assert.equal(pipelineIsTenantScoped([{ $match: { x: 1 } }]), false);
  assert.equal(pipelineIsTenantScoped([]), false);
  assert.equal(pipelineIsTenantScoped(undefined), false);
});

test('stripProtected removes server-owned fields', () => {
  assert.deepEqual(stripProtected({ firstName: 'A', organizationId: ORG_B, _id: ID, createdAt: 1, __v: 2 }), { firstName: 'A' });
});

test('safeUpdate wraps plain fields in $set and refuses protected paths / unknown operators', () => {
  assert.deepEqual(safeUpdate({ firstName: 'A', organizationId: ORG_B }), { $set: { firstName: 'A' } });
  assert.deepEqual(safeUpdate({ $set: { phone: '1' } }), { $set: { phone: '1' } });
  assert.throws(() => safeUpdate({ $set: { organizationId: ORG_B } }), TenantIsolationError);
  assert.throws(() => safeUpdate({ $set: { 'organizationId.x': 1 } }), TenantIsolationError);
  assert.throws(() => safeUpdate({ $rename: { a: 'organizationId' } }), TenantIsolationError);
  assert.throws(() => safeUpdate({ $unset: { _id: '' } }), TenantIsolationError);
});

/** Records every call so we can assert on exactly what would be sent to MongoDB. */
function fakeModel() {
  const calls = [];
  const chain = (name, args) => {
    const q = { name, args, ops: [] };
    for (const m of ['select', 'sort', 'skip', 'limit', 'populate', 'session']) q[m] = (...a) => { q.ops.push([m, ...a]); return q; };
    calls.push(q);
    return q;
  };
  return {
    calls,
    find: (...a) => chain('find', a),
    findOne: (...a) => chain('findOne', a),
    countDocuments: (...a) => { calls.push({ name: 'countDocuments', args: a }); return Promise.resolve(0); },
    create: async (...a) => { calls.push({ name: 'create', args: a }); return a[0]; },
    findOneAndUpdate: async (...a) => { calls.push({ name: 'findOneAndUpdate', args: a }); return {}; },
    deleteOne: async (...a) => { calls.push({ name: 'deleteOne', args: a }); return { deletedCount: 1 }; },
  };
}

test('tenantRepo: every read is pinned to its own tenant', async () => {
  const m = fakeModel();
  const a = tenantRepo(m, ORG_A);
  const b = tenantRepo(m, ORG_B);
  a.find({ status: 'active' }, { limit: 5 });
  b.find({ status: 'active' });
  a.findOne({ mrn: 'P-1' });
  await a.count();
  assert.deepEqual(m.calls[0].args[0].$and[0], { organizationId: ORG_A });
  assert.deepEqual(m.calls[1].args[0].$and[0], { organizationId: ORG_B });
  assert.deepEqual(m.calls[2].args[0].$and[0], { organizationId: ORG_A });
  assert.deepEqual(m.calls[3].args[0], { organizationId: ORG_A });
});

test('tenantRepo: a forged organizationId in a create payload is overwritten with the authenticated tenant', async () => {
  const m = fakeModel();
  const repo = tenantRepo(m, ORG_A);
  await repo.create({ firstName: 'Eve', organizationId: ORG_B, _id: ID });
  assert.deepEqual(m.calls[0].args[0], [{ firstName: 'Eve', organizationId: ORG_A }]);
});

test('tenantRepo: updates and deletes are tenant-pinned and cannot move a record to another tenant', async () => {
  const m = fakeModel();
  const repo = tenantRepo(m, ORG_A);
  await repo.updateById(ID, { firstName: 'X', organizationId: ORG_B });
  const [filter, update, opts] = m.calls[0].args;
  assert.deepEqual(filter.$and[0], { organizationId: ORG_A });
  assert.deepEqual(update, { $set: { firstName: 'X' } });
  assert.equal(opts.runValidators, true);
  await assert.rejects(() => repo.updateById(ID, { $set: { organizationId: ORG_B } }), TenantIsolationError);
  await repo.deleteById(ID);
  assert.deepEqual(m.calls.at(-1).args[0].$and[0], { organizationId: ORG_A });
});

test('tenantRepo: invalid ids never reach the database', async () => {
  const m = fakeModel();
  const repo = tenantRepo(m, ORG_A);
  assert.equal(await repo.findById('not-an-id'), null);
  assert.equal(await repo.updateById('../etc', { a: 1 }), null);
  assert.equal(await repo.deleteById({ $ne: null }), false);
  assert.equal(m.calls.length, 0);
});

test('tenantRepo cannot be constructed without a valid tenant', () => {
  assert.throws(() => tenantRepo(fakeModel(), undefined), TenantIsolationError);
  assert.throws(() => tenantRepo(fakeModel(), 'nope'), TenantIsolationError);
});

test('isValidId', () => {
  assert.equal(isValidId(ID), true);
  assert.equal(isValidId('xyz'), false);
  assert.equal(isValidId(null), false);
});
