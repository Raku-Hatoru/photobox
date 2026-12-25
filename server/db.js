import bcrypt from 'bcryptjs';
import session from 'express-session';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BACKUPS_DIR, DB_PATH, config, ensureDataDirs } from './config.js';

ensureDataDirs();

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    sid TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    background_filename TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    slots_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS template_tags (
    template_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (template_id, tag_id),
    FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS photo_sessions (
    code TEXT PRIMARY KEY,
    template_id INTEGER,
    template_name TEXT NOT NULL,
    folder_name TEXT NOT NULL,
    photo_count INTEGER NOT NULL,
    composite_filename TEXT NOT NULL,
    photos_json TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_photo_sessions_created_at ON photo_sessions(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_photo_sessions_expiry ON photo_sessions(is_active, expires_at);
  CREATE INDEX IF NOT EXISTS idx_templates_status ON templates(status);
`);

/**
 * Custom express-session store backed by the built-in Node SQLite database.
 */
export class SqliteSessionStore extends session.Store {
  get(sid, callback) {
    try {
      const row = db
        .prepare('SELECT data, expires_at FROM admin_sessions WHERE sid = ?')
        .get(sid);
      if (!row) return callback(null, null);
      if (Number(row.expires_at) <= Date.now()) {
        db.prepare('DELETE FROM admin_sessions WHERE sid = ?').run(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(row.data));
    } catch (err) {
      return callback(err);
    }
  }

  set(sid, sess, callback) {
    try {
      const maxAge = sess?.cookie?.maxAge || 24 * 60 * 60 * 1000;
      const expiresAt = Date.now() + Number(maxAge);
      const data = JSON.stringify(sess);
      db.prepare(
        `INSERT INTO admin_sessions (sid, data, expires_at)
         VALUES (?, ?, ?)
         ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
      ).run(sid, data, expiresAt);
      callback?.(null);
    } catch (err) {
      callback?.(err);
    }
  }

  destroy(sid, callback) {
    try {
      db.prepare('DELETE FROM admin_sessions WHERE sid = ?').run(sid);
      callback?.(null);
    } catch (err) {
      callback?.(err);
    }
  }

  touch(sid, sess, callback) {
    try {
      const maxAge = sess?.cookie?.maxAge || 24 * 60 * 60 * 1000;
      const expiresAt = Date.now() + Number(maxAge);
      db.prepare('UPDATE admin_sessions SET expires_at = ? WHERE sid = ?').run(expiresAt, sid);
      callback?.(null);
    } catch (err) {
      callback?.(err);
    }
  }
}

export function cleanupExpiredAdminSessions() {
  return db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(Date.now()).changes;
}

export function getAdminPasswordHash() {
  if (config.adminPasswordHash && config.adminPasswordHash.startsWith('$2')) {
    return config.adminPasswordHash;
  }
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('admin_password_hash');
  if (row?.value) return row.value;

  const initialPassword = config.adminPassword || 'photobox2026';
  const hash = bcrypt.hashSync(initialPassword, 10);
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('admin_password_hash', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(hash);
  if (!config.adminPassword) {
    console.warn(
      '[Photobox] ADMIN_PASSWORD belum diset di .env. Password awal otomatis dibuat: "photobox2026" (di-hash bcrypt di SQLite). Segera ganti untuk produksi!',
    );
  }
  return hash;
}

export function syncAdminPasswordFromEnvIfSet() {
  if (config.adminPasswordHash && config.adminPasswordHash.startsWith('$2')) {
    db.prepare(
      `INSERT INTO settings (key, value) VALUES ('admin_password_hash', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(config.adminPasswordHash);
    return;
  }
  const existing = db.prepare('SELECT value FROM settings WHERE key = ?').get('admin_password_hash');
  if (existing?.value && !config.adminPassword) return;
  if (!existing?.value) {
    getAdminPasswordHash();
    return;
  }
  // If ADMIN_PASSWORD is explicitly provided in env and differs from stored hash, update it
  if (config.adminPassword && !bcrypt.compareSync(config.adminPassword, existing.value)) {
    const hash = bcrypt.hashSync(config.adminPassword, 10);
    db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(hash, 'admin_password_hash');
  }
}

export function getAllTags() {
  const rows = db
    .prepare(
      `SELECT t.id, t.name, t.slug, t.created_at,
              COUNT(tt.template_id) AS template_count
       FROM tags t
       LEFT JOIN template_tags tt ON tt.tag_id = t.id
       GROUP BY t.id
       ORDER BY t.id ASC`,
    )
    .all();
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    slug: String(r.slug),
    createdAt: String(r.created_at),
    templateCount: Number(r.template_count || 0),
  }));
}

function hydrateTemplateRow(row) {
  if (!row) return null;
  const tagRows = db
    .prepare(
      `SELECT t.id, t.name, t.slug
       FROM tags t
       INNER JOIN template_tags tt ON tt.tag_id = t.id
       WHERE tt.template_id = ?
       ORDER BY t.id ASC`,
    )
    .all(row.id);

  let slots = [];
  try {
    const parsed = JSON.parse(row.slots_json);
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

export function getTemplates({ onlyActive = false, tag = '', search = '' } = {}) {
  const conditions = [];
  const params = [];

  if (onlyActive) {
    conditions.push("status = 'active'");
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM templates ${where} ORDER BY id ASC`)
    .all(...params);

  let templates = rows.map(hydrateTemplateRow);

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

export function getTemplateById(id, { onlyActive = false } = {}) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const row = onlyActive
    ? db.prepare("SELECT * FROM templates WHERE id = ? AND status = 'active'").get(numericId)
    : db.prepare('SELECT * FROM templates WHERE id = ?').get(numericId);
  return hydrateTemplateRow(row);
}

export function deactivateExpiredSessions(nowIso = new Date().toISOString()) {
  const res = db
    .prepare(
      `UPDATE photo_sessions
       SET is_active = 0
       WHERE is_active = 1 AND expires_at <= ?`,
    )
    .run(nowIso);
  return Number(res.changes || 0);
}

/**
 * Keeps an automatic JSON backup of admin templates, drafts, and tags on disk
 * (PRD Section 11: backup applies to admin template/draft data, not user session photos).
 */
export function backupTemplatesToDisk() {
  try {
    ensureDataDirs();
    const payload = {
      exportedAt: new Date().toISOString(),
      tags: getAllTags(),
      templates: getTemplates({ onlyActive: false }),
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
