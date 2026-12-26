import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSolidPng } from '../server/utils/pngGenerator.js';

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN_SLUG = 'ruang-gelap-7f';
const ADMIN_PASSWORD = 'test-password-123';
const DB_CLIENT = (process.env.TEST_DB_CLIENT || 'sqlite').toLowerCase();
const MYSQL_URL = process.env.TEST_MYSQL_URL || '';
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'photobox-verify-'));

let serverProc = null;
let cookieHeader = '';

async function backdateSessionExpiry(code, pastIso) {
  if (DB_CLIENT === 'mysql') {
    const mysql = await import('mysql2/promise');
    const conn = await mysql.createConnection(MYSQL_URL);
    await conn.execute('UPDATE photo_sessions SET expires_at = ? WHERE code = ?', [pastIso, code]);
    await conn.end();
    return;
  }
  const dbPath = path.join(tempDataDir, 'photobox.sqlite');
  const testDb = new DatabaseSync(dbPath);
  testDb.prepare('UPDATE photo_sessions SET expires_at = ? WHERE code = ?').run(pastIso, code);
  testDb.close();
}

async function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server gagal menyala dalam batas waktu.');
}

async function req(urlPath, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (cookieHeader) headers.Cookie = cookieHeader;
  const res = await fetch(`${BASE}${urlPath}`, { ...options, headers });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length > 0) {
    cookieHeader = setCookie.map((c) => c.split(';')[0]).join('; ');
  }
  return res;
}

async function run() {
  console.log(`Memulai server pengujian (${DB_CLIENT}) di port ${PORT} dengan data dir: ${tempDataDir}`);
  const serverEnv = {
    ...process.env,
    PORT: String(PORT),
    DATA_DIR: tempDataDir,
    DB_CLIENT,
    ...(DB_CLIENT === 'mysql' ? { MYSQL_URL } : {}),
    ADMIN_LOGIN_PATH: `/${ADMIN_SLUG}`,
    ADMIN_PASSWORD,
    COOKIE_SECURE: 'false',
    NODE_ENV: 'test',
  };
  serverProc = spawn(process.execPath, ['server/index.js'], {
    env: serverEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  serverProc.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  await waitForServer();
  const health = await (await req('/api/health')).json();
  assert.equal(health.dbClient, DB_CLIENT);
  console.log(`✔ Server aktif dan merespons /api/health (dbClient=${health.dbClient})`);

  // 1. Seeded tags & active templates only
  const tagsRes = await req('/api/tags');
  assert.equal(tagsRes.status, 200);
  const { tags } = await tagsRes.json();
  assert.equal(tags.length, 5);
  console.log('✔ Tag awal ter-seed (5 tag termasuk Koran)');

  const tplsRes = await req('/api/templates');
  assert.equal(tplsRes.status, 200);
  const { templates } = await tplsRes.json();
  assert.equal(templates.length, 7, 'Harusnya hanya 7 template aktif di galeri publik (4 Bauhaus + 3 Koran)');
  assert.ok(!templates.some((t) => t.name === 'Natal'), 'Draft Natal tidak boleh tampil ke publik');
  assert.ok(templates.some((t) => t.name === 'Koran Breaking News'));
  assert.ok(templates.some((t) => t.name === 'Story Today'));
  assert.ok(templates.some((t) => t.name === 'Write Your Own Story'));
  console.log('✔ Galeri publik menampilkan 7 template aktif (termasuk 3 koran, draft disembunyikan)');

  // 2. Filtering & search
  const weddingRes = await req('/api/templates?tag=wedding');
  const { templates: weddingTpls } = await weddingRes.json();
  assert.equal(weddingTpls.length, 1);
  assert.equal(weddingTpls[0].name, 'Wedding biru');

  const searchRes = await req('/api/templates?q=polaroid');
  const { templates: searchTpls } = await searchRes.json();
  assert.equal(searchTpls.length, 1);
  assert.equal(searchTpls[0].name, 'Polaroid');
  console.log('✔ Filter tag dan pencarian nama/tag berfungsi');

  // 3. Static template backgrounds readable, no session folder exposed
  const bgRes = await req(templates[0].backgroundUrl);
  assert.equal(bgRes.status, 200);
  assert.equal(bgRes.headers.get('content-type'), 'image/png');
  console.log('✔ Gambar background template dapat diakses');

  // 4. Admin secret gate
  assert.equal((await req('/api/admin/gate/admin')).status, 404);
  assert.equal((await req('/api/admin/gate/login')).status, 404);
  const gateOk = await req(`/api/admin/gate/${ADMIN_SLUG}`);
  assert.equal(gateOk.status, 200);
  assert.equal((await gateOk.json()).authenticated, false);
  console.log('✔ Path login admin tersembunyi (/admin & /login -> 404)');

  // 5. Unauthenticated admin routes blocked
  assert.equal((await req('/api/admin/sessions')).status, 401);
  assert.equal((await req('/api/admin/templates')).status, 401);
  assert.equal((await req('/api/admin/tags')).status, 401);
  console.log('✔ Route admin terkunci sebelum login (401)');

  // 6. Wrong password rejected, right password succeeds
  const badLogin = await req('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'salah' }),
  });
  assert.equal(badLogin.status, 401);

  const goodLogin = await req('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: ADMIN_PASSWORD }),
  });
  assert.equal(goodLogin.status, 200);
  assert.equal((await (await req('/api/admin/me')).json()).authenticated, true);
  console.log('✔ Autentikasi admin bcrypt & cookie session berhasil');

  // 7. Admin sees draft + active templates (8 total)
  const adminTplsRes = await req('/api/admin/templates');
  const { templates: adminTpls } = await adminTplsRes.json();
  assert.equal(adminTpls.length, 8);
  const draftTpl = adminTpls.find((t) => t.name === 'Natal');
  assert.ok(draftTpl);
  assert.equal((await req(`/api/templates/${draftTpl.id}`)).status, 404);
  console.log('✔ Admin melihat draft, publik ditolak akses langsung ke draft (404)');

  // 8. Background upload magic byte validation & exact dimension read
  const fakeForm = new FormData();
  fakeForm.append('background', new Blob(['<svg>xss</svg>'], { type: 'image/png' }), 'fake.png');
  const fakeUploadRes = await req('/api/admin/templates/upload-background', {
    method: 'POST',
    body: fakeForm,
  });
  assert.equal(fakeUploadRes.status, 400);

  const validBgPng = createSolidPng(800, 600, '#17499d');
  const validBgForm = new FormData();
  validBgForm.append('background', new Blob([validBgPng], { type: 'image/png' }), 'bg.png');
  const bgUploadRes = await req('/api/admin/templates/upload-background', {
    method: 'POST',
    body: validBgForm,
  });
  assert.equal(bgUploadRes.status, 201);
  const uploadedBg = await bgUploadRes.json();
  assert.equal(uploadedBg.width, 800);
  assert.equal(uploadedBg.height, 600);
  console.log('✔ Validasi magic byte upload & pembacaan ukuran piksel otomatis akurat');

  // 9. Create draft template -> activate -> verify backup JSON
  const createTplRes = await req('/api/admin/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Template Uji',
      backgroundFilename: uploadedBg.filename,
      slots: [{ id: 's1', label: 'Slot 1', x: 50, y: 50, width: 700, height: 500 }],
      tagIds: [tags[0].id],
      status: 'draft',
    }),
  });
  assert.equal(createTplRes.status, 201);
  const { template: createdTpl } = await createTplRes.json();
  assert.equal(createdTpl.status, 'draft');
  assert.equal((await req(`/api/templates/${createdTpl.id}`)).status, 404);

  const activateRes = await req(`/api/admin/templates/${createdTpl.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Template Uji Aktif',
      backgroundFilename: uploadedBg.filename,
      slots: [{ id: 's1', label: 'Slot 1', x: 50, y: 50, width: 700, height: 500 }],
      tagIds: [tags[0].id],
      status: 'active',
    }),
  });
  assert.equal(activateRes.status, 200);
  assert.equal((await req(`/api/templates/${createdTpl.id}`)).status, 200);

  const backupPath = path.join(tempDataDir, 'backups', 'templates-backup.json');
  assert.ok(fs.existsSync(backupPath), 'File backup template otomatis harus ada');
  console.log('✔ Siklus template draft -> aktif & auto-backup JSON berhasil');

  // 10. Tag CRUD & duplicate rejection
  const newTagRes = await req('/api/admin/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Natal' }),
  });
  assert.equal(newTagRes.status, 201);
  const { tag: newTag } = await newTagRes.json();
  const dupTagRes = await req('/api/admin/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'natal' }),
  });
  assert.equal(dupTagRes.status, 409);
  assert.equal((await req(`/api/admin/tags/${newTag.id}`, { method: 'DELETE' })).status, 200);
  console.log('✔ Tambah, deteksi duplikat (409), dan hapus tag berhasil');

  // 11. Photo session creation, validation, and download
  const badSessForm = new FormData();
  badSessForm.append('templateId', String(createdTpl.id));
  badSessForm.append('composite', new Blob(['not-a-png'], { type: 'image/png' }), 'c.png');
  badSessForm.append('photos', new Blob([validBgPng], { type: 'image/png' }), 'p1.png');
  assert.equal((await req('/api/sessions', { method: 'POST', body: badSessForm })).status, 400);

  const goodSessForm = new FormData();
  goodSessForm.append('templateId', String(createdTpl.id));
  goodSessForm.append('composite', new Blob([createSolidPng(800, 600, '#c8261b')], { type: 'image/png' }), 'composite.png');
  goodSessForm.append('photos', new Blob([createSolidPng(400, 300, '#f4c20d')], { type: 'image/png' }), 'foto-1.png');
  goodSessForm.append('slotMeta', JSON.stringify([{ label: 'Foto 1' }]));

  const sessCreateRes = await req('/api/sessions', { method: 'POST', body: goodSessForm });
  assert.equal(sessCreateRes.status, 201);
  const session = await sessCreateRes.json();
  assert.match(session.code, /^\d{8}-\d{6}$/, 'Kode sesi harus format timestamp YYYYMMDD-HHmmss');
  assert.equal(session.daysLeft, 14);

  const getSessRes = await req(`/api/sessions/${session.code}`);
  assert.equal(getSessRes.status, 200);

  const dlCompRes = await req(`/api/sessions/${session.code}/composite?download=1`);
  assert.equal(dlCompRes.status, 200);
  assert.equal(dlCompRes.headers.get('content-type'), 'image/png');
  assert.ok(dlCompRes.headers.get('content-disposition')?.includes('attachment'));

  const dlPhotoRes = await req(`/api/sessions/${session.code}/photos/1?download=1`);
  assert.equal(dlPhotoRes.status, 200);
  assert.equal(dlPhotoRes.headers.get('content-type'), 'image/png');
  console.log('✔ Pembuatan sesi, link timestamp, & unduh PNG gabungan/satuan berhasil:', session.code);

  // 12. Delete template — past session snapshot must survive!
  assert.equal((await req(`/api/admin/templates/${createdTpl.id}`, { method: 'DELETE' })).status, 200);
  const sessAfterTplDel = await (await req(`/api/sessions/${session.code}`)).json();
  assert.equal(sessAfterTplDel.templateName, 'Template Uji Aktif');
  console.log('✔ Snapshot nama template pada sesi tetap aman setelah template dihapus');

  // 13. Path traversal checks
  assert.equal((await req('/api/sessions/..%2F..%2Fetc%2Fpasswd')).status, 404);
  assert.equal((await req('/api/sessions/20261225-000000')).status, 404);
  console.log('✔ Proteksi path traversal aktif');

  // 14. Expiry enforcement: backdate expires_at directly in active DB (SQLite or MySQL)
  const pastIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await backdateSessionExpiry(session.code, pastIso);

  const expiredRes = await req(`/api/sessions/${session.code}`);
  assert.equal(expiredRes.status, 410);
  assert.equal((await expiredRes.json()).status, 'inactive');
  assert.equal((await req(`/api/sessions/${session.code}/composite`)).status, 410);
  assert.equal((await req(`/api/sessions/${session.code}/photos/1`)).status, 410);
  // Files remain on disk until admin deletes manually
  const sessFolder = path.join(tempDataDir, 'sessions', session.code);
  assert.ok(fs.existsSync(path.join(sessFolder, 'composite.png')));
  // Admin can still preview inactive session
  assert.equal((await req(`/api/admin/sessions/${session.code}/composite`)).status, 200);
  console.log('✔ Link kedaluwarsa diblok untuk publik (410), file tetap aman & dapat dilihat admin');

  // 15. Admin extend reactivates session for 14 days
  const extRes = await req(`/api/admin/sessions/${session.code}/extend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ days: 14 }),
  });
  assert.equal(extRes.status, 200);
  const { session: extended } = await extRes.json();
  assert.equal(extended.isActive, true);
  assert.equal(extended.daysLeft, 14);
  assert.equal((await req(`/api/sessions/${session.code}`)).status, 200);
  console.log('✔ Perpanjangan masa aktif oleh admin mengaktifkan kembali link');

  // 16. Date range filter
  const futureList = await (await req('/api/admin/sessions?from=2099-01-01')).json();
  assert.equal(futureList.sessions.length, 0);
  const allList = await (await req('/api/admin/sessions')).json();
  assert.equal(allList.sessions.length, 1);
  console.log('✔ Filter rentang tanggal dashboard sesi berfungsi');

  // 17. Permanent delete removes DB record & folder from disk
  assert.equal((await req(`/api/admin/sessions/${session.code}`, { method: 'DELETE' })).status, 200);
  assert.ok(!fs.existsSync(sessFolder), 'Folder foto sesi harus terhapus dari disk');
  assert.equal((await req(`/api/sessions/${session.code}`)).status, 404);
  console.log('✔ Hapus permanen sesi menghapus data DB sekaligus folder file di server');

  // 18. Logout invalidates cookie
  assert.equal((await req('/api/admin/logout', { method: 'POST' })).status, 200);
  assert.equal((await req('/api/admin/sessions')).status, 401);
  console.log('✔ Logout admin menonaktifkan sesi cookie');

  console.log('\nSEMUA 18 SKENARIO PENGUJIAN BACKEND LULUS TANPA ERROR!');
  if (stderrBuf.trim()) {
    console.log('Catatan stderr server:\n', stderrBuf.trim());
  }
}

run()
  .catch((err) => {
    console.error('❌ Pengujian gagal:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    if (serverProc) {
      serverProc.kill('SIGTERM');
    }
    try {
      fs.rmSync(tempDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });
