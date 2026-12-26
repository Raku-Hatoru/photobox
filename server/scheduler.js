import cron from 'node-cron';
import { cleanupExpiredAdminSessions, deactivateExpiredSessions } from './db.js';

let scheduledTask = null;

export async function runExpiryCheckOnce() {
  const [deactivated, cleanedAdmin] = await Promise.all([
    deactivateExpiredSessions(new Date().toISOString()),
    cleanupExpiredAdminSessions(),
  ]);
  if (deactivated > 0 || cleanedAdmin > 0) {
    console.log(
      `[Scheduler] Menonaktifkan ${deactivated} link sesi kedaluwarsa, membersihkan ${cleanedAdmin} sesi admin usang.`,
    );
  }
  return { deactivated, cleanedAdmin };
}

export async function startScheduler() {
  await runExpiryCheckOnce();
  // Check every 15 minutes; API also enforces expiry immediately on read.
  scheduledTask = cron.schedule('*/15 * * * *', () => {
    void runExpiryCheckOnce().catch((err) => {
      console.error('[Scheduler] Gagal menjalankan pengecekan kedaluwarsa:', err);
    });
  });
  return scheduledTask;
}

export function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
