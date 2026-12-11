// Configuration/storage validation only; does not start server or modify database.
import { getEnv } from '../config/env.js';
import { access, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
try {
  const env = getEnv();
  await mkdir(env.DOCUMENT_STORAGE_DIR, { recursive: true, mode: 0o700 });
  await access(env.DOCUMENT_STORAGE_DIR, constants.R_OK | constants.W_OK);
  console.log(`Configuration parsed (${env.NODE_ENV}); document storage accessible. Database, mail and providers are NOT verified.`);
} catch (err) {
  console.error(String(err?.message).startsWith('Invalid environment configuration:') ? err.message : 'Preflight failed: check configuration and document storage permissions.');
  process.exitCode = 1;
}
