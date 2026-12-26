import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

function normalizeAdminPath(raw) {
  const cleaned = String(raw || '/ruang-gelap-7f')
    .trim()
    .replace(/\/+/g, '/')
    .replace(/\/+$/, '');
  const withSlash = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  if (withSlash === '/' || withSlash === '/admin' || withSlash === '/login') {
    return '/ruang-gelap-7f';
  }
  return withSlash;
}

function normalizeDbClient(raw) {
  const val = String(raw || 'sqlite').trim().toLowerCase();
  if (val === 'sqlite' || val === 'mysql') return val;
  throw new Error(
    `[Photobox] Nilai DB_CLIENT="${raw}" tidak valid. Gunakan "sqlite" atau "mysql".`,
  );
}

const rawDataDir = process.env.DATA_DIR || './server/data';
export const DATA_DIR = path.isAbsolute(rawDataDir)
  ? rawDataDir
  : path.resolve(ROOT_DIR, rawDataDir);

export const DB_PATH = path.join(DATA_DIR, 'photobox.sqlite');
export const TEMPLATES_DIR = path.join(DATA_DIR, 'uploads', 'templates');
export const SESSIONS_DIR = path.join(DATA_DIR, 'sessions');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');

export function ensureDataDirs() {
  for (const dir of [DATA_DIR, TEMPLATES_DIR, SESSIONS_DIR, BACKUPS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function resolveSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  ensureDataDirs();
  const secretFile = path.join(DATA_DIR, '.session_secret');
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

const adminLoginPath = normalizeAdminPath(process.env.ADMIN_LOGIN_PATH);
const dbClient = normalizeDbClient(process.env.DB_CLIENT);

export const config = {
  port: Number.parseInt(process.env.PORT || '3001', 10) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  dbClient,
  mysql: {
    url: (process.env.MYSQL_URL || '').trim(),
    host: (process.env.MYSQL_HOST || '127.0.0.1').trim(),
    port: Number.parseInt(process.env.MYSQL_PORT || '3306', 10) || 3306,
    user: (process.env.MYSQL_USER || 'root').trim(),
    password: process.env.MYSQL_PASSWORD || '',
    database: (process.env.MYSQL_DATABASE || 'photobox').trim(),
    connectionLimit: Math.max(1, Number.parseInt(process.env.MYSQL_POOL_LIMIT || '10', 10) || 10),
    ssl: process.env.MYSQL_SSL === 'true',
  },
  adminLoginPath,
  adminLoginSlug: adminLoginPath.slice(1),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',
  linkTtlDays: Math.max(1, Number.parseInt(process.env.LINK_TTL_DAYS || '14', 10) || 14),
  cookieSecure: process.env.COOKIE_SECURE || 'auto',
  trustProxy: process.env.TRUST_PROXY === 'true',
  sessionSecret: resolveSessionSecret(),
  maxUploadBytes: 25 * 1024 * 1024,
};
