import cron from 'node-cron';
import { cleanupExpiredAdminSessions, deactivateExpiredSessions } from './db.js';

let scheduledTask = null;

export function runExpiryCheckOnce() {
  const deactivated = deactivateExpiredSessions(new Date().toISOString());
  const cleanedAdmin = cleanupExpiredAdminSessions();
  if (deactivated > 0 || cleanedAdmin > 0) {
    console.log(
      `[Scheduler] Menonaktifkan ${deactivated} link sesi kedaluwarsa, membersihkan ${cleanedAdmin} sesi admin usang.`,
    );
  }
  return { deactivated, cleanedAdmin };
}

export function startScheduler() {
  runExpiryCheckOnce();
  // Check every 15 minutes; API also enforces expiry immediately on read.
  scheduledTask = cron.schedule('*/15 * * * *', () => {
    try {
      runExpiryCheckOnce();
    } catch (err) {
      console.error('[Scheduler] Gagal menjalankan pengecekan kedaluwarsa:', err);
    }
  });
  return scheduledTask;
}

export function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
