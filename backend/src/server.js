import { retireAxiomDemo } from './services/organizationLifecycle.service.js';
import { createApp } from './app.js';
import { connectDb, disconnectDb, syncPermissionCatalog } from './config/db.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { attachRealtime } from './realtime/socket.js';
import { purgeExpiredAccountDeletions } from './services/accountDeletion.service.js';
import { expireUnansweredRequests } from './services/consultation.service.js';
import { expireUnpaidBookings } from './services/payment.service.js';

async function main() {
  const env = getEnv(); // fail fast on bad configuration
  await connectDb();
  await syncPermissionCatalog();
  await retireAxiomDemo();
  const server = createApp().listen(env.PORT, env.BIND_HOST, () => logger.info('server_listening', { port: env.PORT, env: env.NODE_ENV }));
  const realtime = attachRealtime(server);
  const active = new Set();
  let shuttingDown = false;
  function schedule(job, interval, label, immediate = false) {
    let running = false;
    const tick = () => {
      if (running || shuttingDown) return;
      running = true;
      const promise = Promise.resolve().then(job).catch(err => logger.error(label, { errorName: err?.name, error: err?.message })).finally(() => { running = false; active.delete(promise); });
      active.add(promise);
    };
    if (immediate) tick();
    const timer = setInterval(tick, interval); timer.unref(); return timer;
  }
  const timers = [schedule(async () => {
    const unpaid = await expireUnpaidBookings();
    const unanswered = await expireUnansweredRequests();
    if (unpaid || unanswered) logger.info('consultation_sweep', { unpaid, unanswered });
  }, 60_000, 'consultation_sweep_failed'), schedule(async () => {
    const result = await purgeExpiredAccountDeletions();
    if (result.failed) logger.error('account_deletion_sweep_incomplete', result);
  }, 900_000, 'account_deletion_sweep_failed', true)];
  const shutdown = async (signal, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('shutdown_started', { signal });
    timers.forEach(clearInterval);
    const deadline = setTimeout(() => process.exit(1), 15_000);
    try {
      // Socket.IO closes its attached HTTP server, including WebSockets.
      await realtime.close();
      await Promise.allSettled([...active]);
      await disconnectDb();
      clearTimeout(deadline);
      process.exit(exitCode);
    } catch { process.exit(1); }
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => { logger.error('unhandled_rejection', { errorName: err?.name }); void shutdown('unhandledRejection', 1); });
}

main().catch((err) => { process.stderr.write(process.env.NODE_ENV === 'production' && !String(err?.message).startsWith('Invalid environment configuration:') ? 'Startup failed; check configuration and database connectivity.\n' : `${err.message}\n`); process.exit(1); });
