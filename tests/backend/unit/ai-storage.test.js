import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLocalStorage } from '../../../backend/src/services/storage.js';

const ORG = 'a'.repeat(24);

test('storage: put/get round-trips under a tenant-prefixed random key', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'axiom-store-'));
  try {
    const s = createLocalStorage(dir);
    const key = await s.put(ORG, Buffer.from('hello pdf'), 'application/pdf');
    assert.match(key, new RegExp(`^${ORG}/[a-f0-9-]{36}\\.pdf$`));
    assert.equal((await s.get(key)).toString(), 'hello pdf');
    assert.deepEqual(await readdir(dir), [ORG]);
    const other = await s.put(ORG, Buffer.from('hello pdf'), 'application/pdf');
    assert.notEqual(key, other, 'identical content still gets a new unguessable key');
    await s.remove(key);
    await assert.rejects(() => s.get(key));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('storage: keys that are not exactly tenant/uuid.ext are refused (no path traversal)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'axiom-store-'));
  try {
    const s = createLocalStorage(dir);
    for (const bad of ['../../etc/passwd', `${ORG}/../../x.pdf`, '/etc/passwd', `${ORG}/abc.pdf`, `${ORG}\\x.pdf`, '', `${ORG}/` + 'a'.repeat(36) + '.exe']) {
      await assert.rejects(() => s.get(bad), /Invalid storage key/, bad);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
