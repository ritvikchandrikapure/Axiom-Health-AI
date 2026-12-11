import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../config/db.js';
import '../models/index.js';
import { getEnv } from '../config/env.js';

await connectDb();
try {
for (const name of mongoose.modelNames()) {
  // Production only adds declared indexes; never silently drops existing ones.
  if (getEnv().isProd) await mongoose.model(name).createIndexes();
  else await mongoose.model(name).syncIndexes();
  process.stdout.write(`indexes synced: ${name}\n`);
}
} finally { await disconnectDb(); }
