import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getEnv } from '../config/env.js';
import { validStorageKey, assertStorageOwner } from '../utils/storagePolicy.js';

const EXT = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/**
 * Local-disk storage adapter. Keys are "<organizationId>/<uuid>.<ext>": tenant-prefixed and never derived from user input.
 * Swap for an S3-compatible adapter (same three methods) when deploying to a cloud.
 */
export function createLocalStorage(baseDir) {
  const root = path.resolve(baseDir);
  const resolveKey = (key) => {
    if (!validStorageKey(key)) throw new Error('Invalid storage key');
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error('Invalid storage key'); // belt and braces
    return full;
  };
  return {
    async put(organizationId, buffer, contentType) {
      const key = `${organizationId}/${randomUUID()}.${EXT[contentType]}`;
      const full = resolveKey(assertStorageOwner(organizationId, key));
      await mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
      await writeFile(full, buffer, { flag: 'wx', mode: 0o600 });
      return key;
    },
    async get(key) { return readFile(resolveKey(key)); },
    async getForOrganization(organizationId, key) { return readFile(resolveKey(assertStorageOwner(organizationId, key))); },
    async remove(key) { return rm(resolveKey(key), { force: true }); },
  };
}

let storage;
export const getStorage = () => (storage ??= createLocalStorage(getEnv().DOCUMENT_STORAGE_DIR));
