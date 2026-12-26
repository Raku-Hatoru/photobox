import bcrypt from 'bcryptjs';
import session from 'express-session';
import fs from 'node:fs';
import path from 'node:path';
import { BACKUPS_DIR, config, ensureDataDirs } from './config.js';
import { closeDatabaseAdapter, getDb, initDatabaseAdapter } from './dbAdapter.js';

export async function initDb() {
  ensureDataDirs();
  return initDatabaseAdapter();
}

export async function closeDb() {
  return closeDatabaseAdapter();
}

export { getDb };

/**
 * Custom express-session store backed by whichever database is active (SQLite or MySQL).
 */
export class DbSessionStore extends session.Store {
  get(sid, callback) {
    getDb()
      .get('SELECT data, expires_at FROM admin_sessions WHERE sid = ?', [sid])
      .then(async (row) => {
        if (!row) return callback(null, null);
        if (Number(row.expires_at) <= Date.now()) {
          await getDb().run('DELETE FROM admin_sessions WHERE sid = ?', [sid]);
          return callback(null, null);
        }
        return callback(null, JSON.parse(String(row.data)));
      })
      .catch((err) => callback(err));
  }

  set(sid, sess, callback) {
    const maxAge = sess?.cookie?.maxAge || 24 * 60 * 60 * 1000;
    const expiresAt = Date.now() + Number(maxAge);
    const data = JSON.stringify(sess);
    getDb()
      .upsertAdminSession(sid, data, expiresAt)
      .then(() => callback?.(null))
      .catch((err) => callback?.(err));
  }

  destroy(sid, callback) {
    getDb()
      .run('DELETE FROM admin_sessions WHERE sid = ?', [sid])
      .then(() => callback?.(null))
      .catch((err) => callback?.(err));
  }

  touch(sid, sess, callback) {
    const maxAge = sess?.cookie?.maxAge || 24 * 60 * 60 * 1000;
    const expiresAt = Date.now() + Number(maxAge);
    getDb()
      .run('UPDATE admin_sessions SET expires_at = ? WHERE sid = ?', [expiresAt, sid])
      .then(() => callback?.(null))
      .catch((err) => callback?.(err));
  }
}

export async function cleanupExpiredAdminSessions() {
  const res = await getDb().run('DELETE FROM admin_sessions WHERE expires_at <= ?', [Date.now()]);
  return res.changes;
}

export async function getAdminPasswordHash() {
  if (config.adminPasswordHash && config.adminPasswordHash.startsWith('$2')) {
    return config.adminPasswordHash;
  }
  const existing = await getDb().getSetting('admin_password_hash');
  if (existing) return existing;

  const initialPassword = config.adminPassword || 'photobox2026';
  const hash = bcrypt.hashSync(initialPassword, 10);
  await getDb().upsertSetting('admin_password_hash', hash);
  if (!config.adminPassword) {
    console.warn(
      '[Photobox] ADMIN_PASSWORD belum diset di .env. Password awal otomatis dibuat: "photobox2026" (di-hash bcrypt di DB). Segera ganti untuk produksi!',
    );
  }
  return hash;
}

export async function syncAdminPasswordFromEnvIfSet() {
  if (config.adminPasswordHash && config.adminPasswordHash.startsWith('$2')) {
    await getDb().upsertSetting('admin_password_hash', config.adminPasswordHash);
    return;
  }
  const existing = await getDb().getSetting('admin_password_hash');
  if (existing && !config.adminPassword) return;
  if (!existing) {
    await getAdminPasswordHash();
    return;
  }
  // If ADMIN_PASSWORD is explicitly provided in env and differs from stored hash, update it
  if (config.adminPassword && !bcrypt.compareSync(config.adminPassword, existing)) {
    const hash = bcrypt.hashSync(config.adminPassword, 10);
    await getDb().upsertSetting('admin_password_hash', hash);
  }
}

export async function getAllTags() {
  const rows = await getDb().all(
    `SELECT t.id, t.name, t.slug, t.created_at,
            COUNT(tt.template_id) AS template_count
     FROM tags t
     LEFT JOIN template_tags tt ON tt.tag_id = t.id
     GROUP BY t.id, t.name, t.slug, t.created_at
     ORDER BY t.id ASC`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    slug: String(r.slug),
    createdAt: String(r.created_at),
    templateCount: Number(r.template_count || 0),
  }));
}

async function hydrateTemplateRow(row) {
  if (!row) return null;
  const tagRows = await getDb().all(
    `SELECT t.id, t.name, t.slug
     FROM tags t
     INNER JOIN template_tags tt ON tt.tag_id = t.id
     WHERE tt.template_id = ?
     ORDER BY t.id ASC`,
    [Number(row.id)],
  );

  let slots = [];
  try {
    const parsed = JSON.parse(String(row.slots_json));
    if (Array.isArray(parsed)) slots = parsed;
  } catch {
    slots = [];
  }

  return {
    id: Number(row.id),
    name: String(row.name),
    backgroundFilename: String(row.background_filename),
    backgroundUrl: `/uploads/templates/${encodeURIComponent(String(row.background_filename))}`,
    width: Number(row.width),
    height: Number(row.height),
    slots,
    status: row.status === 'active' ? 'active' : 'draft',
    tags: tagRows.map((t) => ({
      id: Number(t.id),
      name: String(t.name),
      slug: String(t.slug),
    })),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function getTemplates({ onlyActive = false, tag = '', search = '' } = {}) {
  const where = onlyActive ? "WHERE status = 'active'" : '';
  const rows = await getDb().all(`SELECT * FROM templates ${where} ORDER BY id ASC`);
  let templates = await Promise.all(rows.map((row) => hydrateTemplateRow(row)));

  const normalizedTag = String(tag || '').trim().toLowerCase();
  if (normalizedTag && normalizedTag !== 'semua' && normalizedTag !== 'all') {
    templates = templates.filter((tpl) =>
      tpl.tags.some(
        (t) => t.slug.toLowerCase() === normalizedTag || t.name.toLowerCase() === normalizedTag,
      ),
    );
  }

  const normalizedSearch = String(search || '').trim().toLowerCase();
  if (normalizedSearch) {
    templates = templates.filter(
      (tpl) =>
        tpl.name.toLowerCase().includes(normalizedSearch) ||
        tpl.tags.some((t) => t.name.toLowerCase().includes(normalizedSearch)),
    );
  }

  return templates;
}

export async function getTemplateById(id, { onlyActive = false } = {}) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const row = onlyActive
    ? await getDb().get("SELECT * FROM templates WHERE id = ? AND status = 'active'", [numericId])
    : await getDb().get('SELECT * FROM templates WHERE id = ?', [numericId]);
  return hydrateTemplateRow(row);
}

export async function deactivateExpiredSessions(nowIso = new Date().toISOString()) {
  const res = await getDb().run(
    `UPDATE photo_sessions
     SET is_active = 0
     WHERE is_active = 1 AND expires_at <= ?`,
    [nowIso],
  );
  return res.changes;
}

/**
 * Keeps an automatic JSON backup of admin templates, drafts, and tags on disk
 * (PRD Section 11: backup applies to admin template/draft data, not user session photos).
 */
export async function backupTemplatesToDisk() {
  try {
    ensureDataDirs();
    const [tags, templates] = await Promise.all([
      getAllTags(),
      getTemplates({ onlyActive: false }),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      dbClient: config.dbClient,
      tags,
      templates,
    };
    const target = path.join(BACKUPS_DIR, 'templates-backup.json');
    const prev = path.join(BACKUPS_DIR, 'templates-backup.prev.json');
    if (fs.existsSync(target)) {
      fs.copyFileSync(target, prev);
    }
    fs.writeFileSync(target, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.error('[Photobox] Gagal menulis backup template:', err);
  }
}
