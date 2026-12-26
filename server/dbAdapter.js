import { DatabaseSync } from 'node:sqlite';
import { DB_PATH, config, ensureDataDirs } from './config.js';

function normalizeParams(params = []) {
  return params.map((p) => (p === undefined ? null : p));
}

function createSqliteAdapter() {
  ensureDataDirs();
  const raw = new DatabaseSync(DB_PATH);
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec('PRAGMA foreign_keys = ON;');

  return {
    client: 'sqlite',

    async initSchema() {
      raw.exec(`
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
    },

    async get(sql, params = []) {
      const row = raw.prepare(sql).get(...normalizeParams(params));
      return row ? { ...row } : undefined;
    },

    async all(sql, params = []) {
      return raw
        .prepare(sql)
        .all(...normalizeParams(params))
        .map((row) => ({ ...row }));
    },

    async run(sql, params = []) {
      const info = raw.prepare(sql).run(...normalizeParams(params));
      return {
        changes: Number(info.changes || 0),
        lastInsertRowid: Number(info.lastInsertRowid || 0),
      };
    },

    async getSetting(key) {
      const row = raw.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      return row ? String(row.value) : null;
    },

    async upsertSetting(key, value) {
      raw
        .prepare(
          `INSERT INTO settings (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        )
        .run(key, value);
    },

    async upsertAdminSession(sid, data, expiresAt) {
      raw
        .prepare(
          `INSERT INTO admin_sessions (sid, data, expires_at)
           VALUES (?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
        )
        .run(sid, data, expiresAt);
    },

    async insertIgnoreTag(name, slug, createdAt) {
      const info = raw
        .prepare('INSERT OR IGNORE INTO tags (name, slug, created_at) VALUES (?, ?, ?)')
        .run(name, slug, createdAt);
      return Number(info.changes || 0);
    },

    async insertIgnoreTemplateTag(templateId, tagId) {
      raw
        .prepare('INSERT OR IGNORE INTO template_tags (template_id, tag_id) VALUES (?, ?)')
        .run(templateId, tagId);
    },

    isDuplicateError(err) {
      const msg = String(err?.message || '');
      return msg.includes('UNIQUE') || msg.includes('PRIMARY KEY');
    },

    async close() {
      raw.close();
    },
  };
}

async function createMysqlAdapter() {
  const mysql = await import('mysql2/promise');

  const poolConfig = config.mysql.url
    ? {
        uri: config.mysql.url,
        waitForConnections: true,
        connectionLimit: config.mysql.connectionLimit,
        charset: 'utf8mb4',
        ...(config.mysql.ssl ? { ssl: {} } : {}),
      }
    : {
        host: config.mysql.host,
        port: config.mysql.port,
        user: config.mysql.user,
        password: config.mysql.password,
        database: config.mysql.database,
        waitForConnections: true,
        connectionLimit: config.mysql.connectionLimit,
        charset: 'utf8mb4',
        ...(config.mysql.ssl ? { ssl: {} } : {}),
      };

  const pool = mysql.createPool(poolConfig);

  // Fail fast with a clear Indonesian message if MySQL credentials/host are wrong
  try {
    const conn = await pool.getConnection();
    conn.release();
  } catch (err) {
    await pool.end().catch(() => {});
    throw new Error(
      `[Photobox] Gagal terhubung ke MySQL (${err.code || err.message}). Periksa konfigurasi DB_CLIENT dan MYSQL_* di file .env.`,
    );
  }

  return {
    client: 'mysql',

    async initSchema() {
      const statements = [
        `CREATE TABLE IF NOT EXISTS settings (
          \`key\` VARCHAR(100) NOT NULL PRIMARY KEY,
          \`value\` TEXT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

        `CREATE TABLE IF NOT EXISTS admin_sessions (
          sid VARCHAR(191) NOT NULL PRIMARY KEY,
          data LONGTEXT NOT NULL,
          expires_at BIGINT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

        `CREATE TABLE IF NOT EXISTS tags (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(100) NOT NULL,
          slug VARCHAR(100) NOT NULL,
          created_at VARCHAR(40) NOT NULL,
          UNIQUE KEY uq_tags_name (name),
          UNIQUE KEY uq_tags_slug (slug)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

        `CREATE TABLE IF NOT EXISTS templates (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(120) NOT NULL,
          background_filename VARCHAR(255) NOT NULL,
          width INT NOT NULL,
          height INT NOT NULL,
          slots_json LONGTEXT NOT NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'draft',
          created_at VARCHAR(40) NOT NULL,
          updated_at VARCHAR(40) NOT NULL,
          INDEX idx_templates_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

        `CREATE TABLE IF NOT EXISTS template_tags (
          template_id INT NOT NULL,
          tag_id INT NOT NULL,
          PRIMARY KEY (template_id, tag_id),
          CONSTRAINT fk_tt_template FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE CASCADE,
          CONSTRAINT fk_tt_tag FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

        `CREATE TABLE IF NOT EXISTS photo_sessions (
          code VARCHAR(32) NOT NULL PRIMARY KEY,
          template_id INT NULL,
          template_name VARCHAR(120) NOT NULL,
          folder_name VARCHAR(64) NOT NULL,
          photo_count INT NOT NULL,
          composite_filename VARCHAR(120) NOT NULL,
          photos_json LONGTEXT NOT NULL,
          is_active TINYINT(1) NOT NULL DEFAULT 1,
          created_at VARCHAR(40) NOT NULL,
          expires_at VARCHAR(40) NOT NULL,
          INDEX idx_photo_sessions_created_at (created_at),
          INDEX idx_photo_sessions_expiry (is_active, expires_at),
          CONSTRAINT fk_ps_template FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      ];

      for (const stmt of statements) {
        await pool.query(stmt);
      }
    },

    async get(sql, params = []) {
      const [rows] = await pool.execute(sql, normalizeParams(params));
      return Array.isArray(rows) && rows.length > 0 ? { ...rows[0] } : undefined;
    },

    async all(sql, params = []) {
      const [rows] = await pool.execute(sql, normalizeParams(params));
      return Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
    },

    async run(sql, params = []) {
      const [result] = await pool.execute(sql, normalizeParams(params));
      return {
        changes: Number(result?.affectedRows || 0),
        lastInsertRowid: Number(result?.insertId || 0),
      };
    },

    async getSetting(key) {
      const row = await this.get('SELECT `value` FROM settings WHERE `key` = ?', [key]);
      return row ? String(row.value) : null;
    },

    async upsertSetting(key, value) {
      await pool.execute(
        `INSERT INTO settings (\`key\`, \`value\`) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
        [key, value],
      );
    },

    async upsertAdminSession(sid, data, expiresAt) {
      await pool.execute(
        `INSERT INTO admin_sessions (sid, data, expires_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE data = VALUES(data), expires_at = VALUES(expires_at)`,
        [sid, data, expiresAt],
      );
    },

    async insertIgnoreTag(name, slug, createdAt) {
      const [result] = await pool.execute(
        'INSERT IGNORE INTO tags (name, slug, created_at) VALUES (?, ?, ?)',
        [name, slug, createdAt],
      );
      return Number(result?.affectedRows || 0);
    },

    async insertIgnoreTemplateTag(templateId, tagId) {
      await pool.execute(
        'INSERT IGNORE INTO template_tags (template_id, tag_id) VALUES (?, ?)',
        [templateId, tagId],
      );
    },

    isDuplicateError(err) {
      return err?.code === 'ER_DUP_ENTRY' || Number(err?.errno) === 1062;
    },

    async close() {
      await pool.end();
    },
  };
}

let activeAdapter = null;

export async function initDatabaseAdapter() {
  if (activeAdapter) return activeAdapter;
  activeAdapter =
    config.dbClient === 'mysql' ? await createMysqlAdapter() : createSqliteAdapter();
  await activeAdapter.initSchema();
  return activeAdapter;
}

export function getDb() {
  if (!activeAdapter) {
    throw new Error('[Photobox] Database belum diinisialisasi. Panggil initDb() terlebih dahulu.');
  }
  return activeAdapter;
}

export async function closeDatabaseAdapter() {
  if (activeAdapter) {
    const closing = activeAdapter;
    activeAdapter = null;
    await closing.close();
  }
}
