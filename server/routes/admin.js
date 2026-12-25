import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import multer from 'multer';
import { SESSIONS_DIR, TEMPLATES_DIR, config, ensureDataDirs } from '../config.js';
import {
  backupTemplatesToDisk,
  db,
  getAdminPasswordHash,
  getAllTags,
  getTemplateById,
  getTemplates,
} from '../db.js';
import {
  computeDaysLeft,
  detectImageType,
  isValidSessionCode,
  readImageDimensions,
  safeJoin,
  sanitizeFilename,
  sanitizeSlot,
  slugify,
} from '../utils/format.js';

const router = express.Router();

const uploadBg = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
});

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin === true) {
    return next();
  }
  return res.status(401).json({ message: 'Sesi admin tidak valid atau sudah berakhir.' });
}

function serializeAdminSessionRow(row) {
  const expiresMs = Date.parse(String(row.expires_at));
  const nowMs = Date.now();
  const isActive = Number(row.is_active) === 1 && !Number.isNaN(expiresMs) && expiresMs > nowMs;
  const code = String(row.code);

  let photos = [];
  try {
    const parsed = JSON.parse(String(row.photos_json));
    if (Array.isArray(parsed)) photos = parsed;
  } catch {
    photos = [];
  }

  return {
    code,
    templateId: row.template_id ? Number(row.template_id) : null,
    templateName: String(row.template_name),
    photoCount: Number(row.photo_count),
    isActive,
    createdAt: String(row.created_at),
    expiresAt: String(row.expires_at),
    daysLeft: isActive ? computeDaysLeft(String(row.expires_at), nowMs) : 0,
    linkPath: `/s/${code}`,
    compositeUrl: `/api/admin/sessions/${code}/composite`,
    compositeDownloadUrl: `/api/admin/sessions/${code}/composite?download=1`,
    photos: photos.map((p) => ({
      index: Number(p.index),
      label: String(p.label || `Foto ${p.index}`),
      url: `/api/admin/sessions/${code}/photos/${p.index}`,
      downloadUrl: `/api/admin/sessions/${code}/photos/${p.index}?download=1`,
    })),
  };
}

function deleteBackgroundIfUnused(filename) {
  const safe = sanitizeFilename(filename);
  if (!safe) return;
  const used = db
    .prepare('SELECT COUNT(*) AS cnt FROM templates WHERE background_filename = ?')
    .get(safe);
  if (Number(used?.cnt || 0) === 0) {
    try {
      const fullPath = safeJoin(TEMPLATES_DIR, safe);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

// Secret admin gate check — never leaks the login URL unless caller already knows it.
router.get('/gate/:slug', (req, res) => {
  if (!timingSafeMatch(req.params.slug, config.adminLoginSlug)) {
    return res.status(404).json({ ok: false });
  }
  return res.json({
    ok: true,
    basePath: config.adminLoginPath,
    authenticated: Boolean(req.session && req.session.isAdmin === true),
  });
});

router.get('/me', (req, res) => {
  res.json({
    authenticated: Boolean(req.session && req.session.isAdmin === true),
  });
});

router.post('/login', async (req, res) => {
  const password = String(req.body?.password || '');
  if (!password) {
    return res.status(400).json({ message: 'Kata sandi wajib diisi.' });
  }

  try {
    const hash = getAdminPasswordHash();
    const ok = await bcrypt.compare(password, hash);
    if (!ok) {
      return res.status(401).json({ message: 'Kata sandi salah. Silakan coba lagi.' });
    }

    req.session.regenerate((regenErr) => {
      if (regenErr) {
        return res.status(500).json({ message: 'Gagal membuat sesi login.' });
      }
      req.session.isAdmin = true;
      req.session.loginAt = new Date().toISOString();
      req.session.save((saveErr) => {
        if (saveErr) {
          return res.status(500).json({ message: 'Gagal menyimpan sesi login.' });
        }
        return res.json({ ok: true, authenticated: true });
      });
    });
  } catch (err) {
    console.error('[Admin Auth] Login error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan saat memverifikasi kata sandi.' });
  }
});

router.post('/logout', (req, res) => {
  if (!req.session) {
    return res.json({ ok: true });
  }
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ message: 'Gagal keluar dari sesi admin.' });
    }
    res.clearCookie('photobox.sid');
    return res.json({ ok: true });
  });
});

// All endpoints below require authenticated admin session
router.use(requireAdmin);

// ---- Sessions management ----

router.get('/sessions', (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';

  const rows = db
    .prepare('SELECT * FROM photo_sessions ORDER BY created_at DESC')
    .all();

  let sessions = rows.map(serializeAdminSessionRow);

  // Filter using server-local calendar date to match Indonesian user input (YYYY-MM-DD)
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    const [fy, fm, fd] = from.split('-').map(Number);
    const fromMs = new Date(fy, fm - 1, fd, 0, 0, 0, 0).getTime();
    sessions = sessions.filter((s) => Date.parse(s.createdAt) >= fromMs);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const [ty, tm, td] = to.split('-').map(Number);
    const toMs = new Date(ty, tm - 1, td, 23, 59, 59, 999).getTime();
    sessions = sessions.filter((s) => Date.parse(s.createdAt) <= toMs);
  }

  return res.json({ sessions });
});

router.get('/sessions/:code', (req, res) => {
  const { code } = req.params;
  if (!isValidSessionCode(code)) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  const row = db.prepare('SELECT * FROM photo_sessions WHERE code = ?').get(code);
  if (!row) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  return res.json({ session: serializeAdminSessionRow(row) });
});

router.get('/sessions/:code/composite', (req, res) => {
  const { code } = req.params;
  if (!isValidSessionCode(code)) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  const row = db.prepare('SELECT * FROM photo_sessions WHERE code = ?').get(code);
  if (!row) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  try {
    const filePath = safeJoin(
      SESSIONS_DIR,
      sanitizeFilename(row.folder_name),
      sanitizeFilename(row.composite_filename),
    );
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File foto gabungan tidak ditemukan.' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'image/png');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="photobox-${row.code}.png"`);
    }
    return res.sendFile(filePath);
  } catch {
    return res.status(400).json({ message: 'Permintaan file tidak valid.' });
  }
});

router.get('/sessions/:code/photos/:index', (req, res) => {
  const { code } = req.params;
  const targetIndex = Number.parseInt(req.params.index, 10);
  if (!isValidSessionCode(code) || !Number.isInteger(targetIndex) || targetIndex <= 0) {
    return res.status(404).json({ message: 'Foto tidak ditemukan.' });
  }
  const row = db.prepare('SELECT * FROM photo_sessions WHERE code = ?').get(code);
  if (!row) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  let photos = [];
  try {
    const parsed = JSON.parse(String(row.photos_json));
    if (Array.isArray(parsed)) photos = parsed;
  } catch {
    photos = [];
  }
  const target = photos.find((p) => Number(p.index) === targetIndex);
  if (!target) {
    return res.status(404).json({ message: 'Foto satuan tidak ditemukan.' });
  }
  try {
    const filePath = safeJoin(
      SESSIONS_DIR,
      sanitizeFilename(row.folder_name),
      sanitizeFilename(target.filename),
    );
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File foto satuan tidak ditemukan.' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'image/png');
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="photobox-${row.code}-foto-${targetIndex}.png"`,
      );
    }
    return res.sendFile(filePath);
  } catch {
    return res.status(400).json({ message: 'Permintaan file tidak valid.' });
  }
});

router.post('/sessions/:code/extend', (req, res) => {
  const { code } = req.params;
  if (!isValidSessionCode(code)) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  const row = db.prepare('SELECT * FROM photo_sessions WHERE code = ?').get(code);
  if (!row) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }

  const rawDays = Number.parseInt(String(req.body?.days || config.linkTtlDays), 10);
  const days = Math.max(1, Math.min(365, Number.isNaN(rawDays) ? config.linkTtlDays : rawDays));
  const nowMs = Date.now();
  const currentExpiryMs = Date.parse(String(row.expires_at));
  const baseMs =
    Number(row.is_active) === 1 && !Number.isNaN(currentExpiryMs) && currentExpiryMs > nowMs
      ? currentExpiryMs
      : nowMs;

  const newExpiresAt = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('UPDATE photo_sessions SET is_active = 1, expires_at = ? WHERE code = ?').run(
    newExpiresAt,
    code,
  );

  const updated = db.prepare('SELECT * FROM photo_sessions WHERE code = ?').get(code);
  return res.json({ session: serializeAdminSessionRow(updated), extendedDays: days });
});

router.delete('/sessions/:code', (req, res) => {
  const { code } = req.params;
  if (!isValidSessionCode(code)) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }
  const row = db.prepare('SELECT * FROM photo_sessions WHERE code = ?').get(code);
  if (!row) {
    return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
  }

  db.prepare('DELETE FROM photo_sessions WHERE code = ?').run(code);
  try {
    const dir = safeJoin(SESSIONS_DIR, sanitizeFilename(row.folder_name));
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch (err) {
    console.error('[Admin API] Gagal menghapus folder sesi:', err);
  }
  return res.json({ ok: true, deletedCode: code });
});

// ---- Templates management ----

router.get('/templates', (_req, res) => {
  res.json({ templates: getTemplates({ onlyActive: false }) });
});

router.get('/templates/:id', (req, res) => {
  const template = getTemplateById(req.params.id, { onlyActive: false });
  if (!template) {
    return res.status(404).json({ message: 'Template tidak ditemukan.' });
  }
  return res.json({ template });
});

router.post(
  '/templates/upload-background',
  (req, res, next) => {
    uploadBg.single('background')(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          message:
            err.code === 'LIMIT_FILE_SIZE'
              ? 'Ukuran gambar background terlalu besar (maksimal 25 MB).'
              : 'Gagal mengunggah gambar background.',
        });
      }
      return next();
    });
  },
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'File gambar background wajib dipilih.' });
    }

    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      return res.status(400).json({
        message: 'Format gambar tidak didukung. Gunakan PNG, JPG, atau WebP.',
      });
    }

    const dims = readImageDimensions(req.file.buffer, detected.mime);
    if (!dims || dims.width < 100 || dims.height < 100) {
      return res.status(400).json({
        message: 'Gagal membaca ukuran piksel gambar background atau ukuran terlalu kecil (minimal 100x100 px).',
      });
    }

    ensureDataDirs();
    const filename = `bg-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${detected.ext}`;
    const fullPath = safeJoin(TEMPLATES_DIR, filename);
    fs.writeFileSync(fullPath, req.file.buffer);

    return res.status(201).json({
      filename,
      url: `/uploads/templates/${encodeURIComponent(filename)}`,
      width: dims.width,
      height: dims.height,
    });
  },
);

function parseTemplatePayload(body) {
  const name = String(body?.name || '').trim().slice(0, 80);
  const status = body?.status === 'active' ? 'active' : 'draft';
  const backgroundFilename = sanitizeFilename(body?.backgroundFilename || '');
  const rawTagIds = Array.isArray(body?.tagIds) ? body.tagIds : [];
  const tagIds = [
    ...new Set(
      rawTagIds
        .map((id) => Number.parseInt(String(id), 10))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];

  if (!name) {
    return { error: 'Nama template wajib diisi.' };
  }
  if (!backgroundFilename) {
    return { error: 'Silakan unggah gambar background template terlebih dahulu.' };
  }

  let bgPath;
  try {
    bgPath = safeJoin(TEMPLATES_DIR, backgroundFilename);
  } catch {
    return { error: 'Nama file background tidak valid.' };
  }
  if (!fs.existsSync(bgPath)) {
    return { error: 'File background tidak ditemukan di server. Silakan unggah ulang.' };
  }

  const bgBuf = fs.readFileSync(bgPath);
  const detected = detectImageType(bgBuf);
  const dims = detected ? readImageDimensions(bgBuf, detected.mime) : null;
  if (!dims) {
    return { error: 'File background bukan gambar valid.' };
  }

  const rawSlots = Array.isArray(body?.slots) ? body.slots : [];
  const slots = rawSlots.map((slot, index) => sanitizeSlot(slot, dims.width, dims.height, index));

  if (status === 'active' && slots.length === 0) {
    return { error: 'Tambahkan minimal 1 slot foto sebelum mengaktifkan template.' };
  }

  return {
    name,
    status,
    backgroundFilename,
    width: dims.width,
    height: dims.height,
    slots,
    tagIds,
  };
}

function replaceTemplateTags(templateId, tagIds) {
  db.prepare('DELETE FROM template_tags WHERE template_id = ?').run(templateId);
  if (tagIds.length === 0) return;
  const checkTag = db.prepare('SELECT id FROM tags WHERE id = ?');
  const insertLink = db.prepare(
    'INSERT OR IGNORE INTO template_tags (template_id, tag_id) VALUES (?, ?)',
  );
  for (const tagId of tagIds) {
    if (checkTag.get(tagId)) {
      insertLink.run(templateId, tagId);
    }
  }
}

router.post('/templates', (req, res) => {
  const parsed = parseTemplatePayload(req.body);
  if (parsed.error) {
    return res.status(400).json({ message: parsed.error });
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO templates (name, background_filename, width, height, slots_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      parsed.name,
      parsed.backgroundFilename,
      parsed.width,
      parsed.height,
      JSON.stringify(parsed.slots),
      parsed.status,
      now,
      now,
    );

  const templateId = Number(info.lastInsertRowid);
  replaceTemplateTags(templateId, parsed.tagIds);
  backupTemplatesToDisk();

  return res.status(201).json({ template: getTemplateById(templateId) });
});

router.put('/templates/:id', (req, res) => {
  const existing = getTemplateById(req.params.id, { onlyActive: false });
  if (!existing) {
    return res.status(404).json({ message: 'Template tidak ditemukan.' });
  }

  const parsed = parseTemplatePayload(req.body);
  if (parsed.error) {
    return res.status(400).json({ message: parsed.error });
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE templates
     SET name = ?, background_filename = ?, width = ?, height = ?, slots_json = ?, status = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    parsed.name,
    parsed.backgroundFilename,
    parsed.width,
    parsed.height,
    JSON.stringify(parsed.slots),
    parsed.status,
    now,
    existing.id,
  );

  replaceTemplateTags(existing.id, parsed.tagIds);

  if (existing.backgroundFilename !== parsed.backgroundFilename) {
    deleteBackgroundIfUnused(existing.backgroundFilename);
  }
  backupTemplatesToDisk();

  return res.json({ template: getTemplateById(existing.id) });
});

router.delete('/templates/:id', (req, res) => {
  const existing = getTemplateById(req.params.id, { onlyActive: false });
  if (!existing) {
    return res.status(404).json({ message: 'Template tidak ditemukan.' });
  }

  db.prepare('DELETE FROM templates WHERE id = ?').run(existing.id);
  deleteBackgroundIfUnused(existing.backgroundFilename);
  backupTemplatesToDisk();

  return res.json({ ok: true, deletedId: existing.id });
});

// ---- Tags management ----

router.get('/tags', (_req, res) => {
  res.json({ tags: getAllTags() });
});

router.post('/tags', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) {
    return res.status(400).json({ message: 'Nama tag wajib diisi.' });
  }
  const slug = slugify(name);
  if (!slug) {
    return res.status(400).json({ message: 'Nama tag tidak valid.' });
  }

  const exists = db.prepare('SELECT id FROM tags WHERE LOWER(name) = LOWER(?) OR slug = ?').get(name, slug);
  if (exists) {
    return res.status(409).json({ message: 'Tag dengan nama tersebut sudah ada.' });
  }

  const now = new Date().toISOString();
  const info = db
    .prepare('INSERT INTO tags (name, slug, created_at) VALUES (?, ?, ?)')
    .run(name, slug, now);
  backupTemplatesToDisk();

  return res.status(201).json({
    tag: {
      id: Number(info.lastInsertRowid),
      name,
      slug,
      createdAt: now,
      templateCount: 0,
    },
  });
});

router.delete('/tags/:id', (req, res) => {
  const tagId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(tagId) || tagId <= 0) {
    return res.status(400).json({ message: 'ID tag tidak valid.' });
  }
  const existing = db.prepare('SELECT id FROM tags WHERE id = ?').get(tagId);
  if (!existing) {
    return res.status(404).json({ message: 'Tag tidak ditemukan.' });
  }
  db.prepare('DELETE FROM tags WHERE id = ?').run(tagId);
  backupTemplatesToDisk();
  return res.json({ ok: true, deletedId: tagId });
});

export default router;
