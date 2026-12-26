import express from 'express';
import fs from 'node:fs';
import multer from 'multer';
import { SESSIONS_DIR, config, ensureDataDirs } from '../config.js';
import { getAllTags, getDb, getTemplateById, getTemplates } from '../db.js';
import {
  computeDaysLeft,
  detectImageType,
  formatSessionCode,
  isValidSessionCode,
  safeJoin,
  sanitizeFilename,
} from '../utils/format.js';

const router = express.Router();

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const uploadSessionFiles = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxUploadBytes,
    files: 25,
    fields: 10,
  },
});

async function loadActiveSessionOrRespond(req, res) {
  const { code } = req.params;
  if (!isValidSessionCode(code)) {
    res.status(404).json({ status: 'not_found', message: 'Link tidak ditemukan.' });
    return null;
  }

  const db = getDb();
  const row = await db.get('SELECT * FROM photo_sessions WHERE code = ?', [code]);
  if (!row) {
    res.status(404).json({ status: 'not_found', message: 'Link tidak ditemukan.' });
    return null;
  }

  const expiresMs = Date.parse(String(row.expires_at));
  const nowMs = Date.now();
  const expired = Number.isNaN(expiresMs) || expiresMs <= nowMs;

  if (expired && Number(row.is_active) === 1) {
    await db.run('UPDATE photo_sessions SET is_active = 0 WHERE code = ?', [code]);
  }

  if (Number(row.is_active) !== 1 || expired) {
    res.status(410).json({
      status: 'inactive',
      code: String(row.code),
      message: 'Link ini sudah tidak aktif.',
    });
    return null;
  }

  return row;
}

router.get('/health', (_req, res) => {
  res.json({ ok: true, dbClient: config.dbClient, time: new Date().toISOString() });
});

router.get(
  '/tags',
  asyncHandler(async (_req, res) => {
    res.json({ tags: await getAllTags() });
  }),
);

router.get(
  '/templates',
  asyncHandler(async (req, res) => {
    const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
    const search = typeof req.query.q === 'string' ? req.query.q : '';
    res.json({ templates: await getTemplates({ onlyActive: true, tag, search }) });
  }),
);

router.get(
  '/templates/:id',
  asyncHandler(async (req, res) => {
    const template = await getTemplateById(req.params.id, { onlyActive: true });
    if (!template) {
      return res.status(404).json({ message: 'Template tidak ditemukan atau masih berstatus draft.' });
    }
    return res.json({ template });
  }),
);

router.post(
  '/sessions',
  (req, res, next) => {
    uploadSessionFiles.fields([
      { name: 'composite', maxCount: 1 },
      { name: 'photos', maxCount: 20 },
    ])(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          message:
            err.code === 'LIMIT_FILE_SIZE'
              ? 'Ukuran file foto terlalu besar (maksimal 25 MB per file).'
              : 'Gagal memproses unggahan foto.',
        });
      }
      return next();
    });
  },
  asyncHandler(async (req, res) => {
    const templateId = Number.parseInt(String(req.body?.templateId || ''), 10);
    const template = await getTemplateById(templateId, { onlyActive: true });
    if (!template) {
      return res.status(400).json({ message: 'Template yang dipilih tidak valid atau sudah nonaktif.' });
    }

    const compositeFile = req.files?.composite?.[0];
    const photoFiles = req.files?.photos || [];

    if (!compositeFile) {
      return res.status(400).json({ message: 'Hasil foto gabungan (PNG) wajib dikirim.' });
    }

    const compositeType = detectImageType(compositeFile.buffer);
    if (!compositeType || compositeType.mime !== 'image/png') {
      return res.status(400).json({ message: 'Format hasil gabungan harus berupa PNG valid.' });
    }

    if (photoFiles.length !== template.slots.length) {
      return res.status(400).json({
        message: `Jumlah foto satuan (${photoFiles.length}) harus sama dengan jumlah slot template (${template.slots.length}).`,
      });
    }

    for (let i = 0; i < photoFiles.length; i += 1) {
      const photoType = detectImageType(photoFiles[i].buffer);
      if (!photoType || photoType.mime !== 'image/png') {
        return res.status(400).json({
          message: `Foto satuan ${i + 1} harus berupa file PNG valid.`,
        });
      }
    }

    let slotMeta = [];
    try {
      const parsed = JSON.parse(String(req.body?.slotMeta || '[]'));
      if (Array.isArray(parsed)) slotMeta = parsed;
    } catch {
      slotMeta = [];
    }

    ensureDataDirs();
    const db = getDb();
    const nowDate = new Date();
    const code = formatSessionCode(nowDate);
    const existing = await db.get('SELECT code FROM photo_sessions WHERE code = ?', [code]);
    if (existing) {
      return res.status(409).json({
        message: 'Sesi lain baru saja dibuat di detik yang sama. Silakan coba lagi.',
        retryable: true,
      });
    }

    const sessionDir = safeJoin(SESSIONS_DIR, code);
    const compositeFilename = 'composite.png';
    const photosList = [];

    try {
      fs.mkdirSync(sessionDir, { recursive: false });
      fs.writeFileSync(safeJoin(sessionDir, compositeFilename), compositeFile.buffer);

      for (let i = 0; i < photoFiles.length; i += 1) {
        const filename = `foto-${i + 1}.png`;
        fs.writeFileSync(safeJoin(sessionDir, filename), photoFiles[i].buffer);
        const rawLabel = slotMeta[i]?.label;
        photosList.push({
          index: i + 1,
          label:
            typeof rawLabel === 'string' && rawLabel.trim()
              ? rawLabel.trim().slice(0, 40)
              : `Foto ${i + 1}`,
          filename,
        });
      }

      const createdAt = nowDate.toISOString();
      const expiresAt = new Date(
        nowDate.getTime() + config.linkTtlDays * 24 * 60 * 60 * 1000,
      ).toISOString();

      await db.run(
        `INSERT INTO photo_sessions
          (code, template_id, template_name, folder_name, photo_count, composite_filename, photos_json, is_active, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          code,
          template.id,
          template.name,
          code,
          photosList.length,
          compositeFilename,
          JSON.stringify(photosList),
          createdAt,
          expiresAt,
        ],
      );

      return res.status(201).json({
        status: 'active',
        code,
        templateName: template.name,
        photoCount: photosList.length,
        createdAt,
        expiresAt,
        daysLeft: computeDaysLeft(expiresAt, nowDate.getTime()),
        linkPath: `/s/${code}`,
        compositeUrl: `/api/sessions/${code}/composite`,
        compositeDownloadUrl: `/api/sessions/${code}/composite?download=1`,
        photos: photosList.map((p) => ({
          index: p.index,
          label: p.label,
          url: `/api/sessions/${code}/photos/${p.index}`,
          downloadUrl: `/api/sessions/${code}/photos/${p.index}?download=1`,
        })),
      });
    } catch (err) {
      try {
        if (fs.existsSync(sessionDir)) {
          fs.rmSync(sessionDir, { recursive: true, force: true });
        }
      } catch {
        // ignore cleanup error
      }
      if (db.isDuplicateError(err)) {
        return res.status(409).json({
          message: 'Sesi lain baru saja dibuat di detik yang sama. Silakan coba lagi.',
          retryable: true,
        });
      }
      console.error('[Public API] Gagal menyimpan sesi:', err);
      return res.status(500).json({ message: 'Gagal menyimpan hasil foto ke server.' });
    }
  }),
);

router.get(
  '/sessions/:code',
  asyncHandler(async (req, res) => {
    const row = await loadActiveSessionOrRespond(req, res);
    if (!row) return;

    let photos = [];
    try {
      const parsed = JSON.parse(String(row.photos_json));
      if (Array.isArray(parsed)) photos = parsed;
    } catch {
      photos = [];
    }

    const code = String(row.code);
    return res.json({
      status: 'active',
      code,
      templateName: String(row.template_name),
      photoCount: Number(row.photo_count),
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
      daysLeft: computeDaysLeft(String(row.expires_at)),
      linkPath: `/s/${code}`,
      compositeUrl: `/api/sessions/${code}/composite`,
      compositeDownloadUrl: `/api/sessions/${code}/composite?download=1`,
      photos: photos.map((p) => ({
        index: Number(p.index),
        label: String(p.label || `Foto ${p.index}`),
        url: `/api/sessions/${code}/photos/${p.index}`,
        downloadUrl: `/api/sessions/${code}/photos/${p.index}?download=1`,
      })),
    });
  }),
);

router.get(
  '/sessions/:code/composite',
  asyncHandler(async (req, res) => {
    const row = await loadActiveSessionOrRespond(req, res);
    if (!row) return;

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
  }),
);

router.get(
  '/sessions/:code/photos/:index',
  asyncHandler(async (req, res) => {
    const row = await loadActiveSessionOrRespond(req, res);
    if (!row) return;

    const targetIndex = Number.parseInt(req.params.index, 10);
    if (!Number.isInteger(targetIndex) || targetIndex <= 0) {
      return res.status(404).json({ message: 'Foto satuan tidak ditemukan.' });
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
  }),
);

export default router;
