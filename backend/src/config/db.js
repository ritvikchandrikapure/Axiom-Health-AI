import mongoose from 'mongoose';
import { getEnv } from './env.js';
import { logger } from './logger.js';
import { ALL_PERMISSIONS, isClinicalPermission, isPlatformPermission, permissionGroupOf } from '../constants/permissions.js';
import { Permission } from '../models/index.js';

export async function connectDb() {
  const env = getEnv();
  mongoose.set('strictQuery', true);
  mongoose.connection.on('error', (err) => logger.error('mongo_connection_error', { error: err.message }));
  await mongoose.connect(env.MONGODB_URI, { autoIndex: !env.isProd, serverSelectionTimeoutMS: 10_000 });
  logger.info('mongo_connected', { db: mongoose.connection.name });
}

export const disconnectDb = () => mongoose.disconnect();

/** Idempotently mirror the code-defined permission catalog into the permissions collection. */
export async function syncPermissionCatalog() {
  await Permission.bulkWrite(ALL_PERMISSIONS.map((key) => ({
    updateOne: {
      filter: { key },
      update: { $set: { group: permissionGroupOf(key), platformOnly: isPlatformPermission(key), clinical: isClinicalPermission(key) } },
      upsert: true,
    },
  })));
}

/**
 * Run `fn(session)` in a transaction. Requires a replica set (Atlas and docker-compose provide one).
 * With ENABLE_TRANSACTIONS=false, `fn` receives `undefined` and runs without one (single-node dev only).
 */
export async function runInTransaction(fn) {
  if (!getEnv().ENABLE_TRANSACTIONS) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } finally {
    await session.endSession();
  }
}
