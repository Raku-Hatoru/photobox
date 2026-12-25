import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TEMPLATES_DIR, ensureDataDirs } from './config.js';
import {
  backupTemplatesToDisk,
  db,
  syncAdminPasswordFromEnvIfSet,
} from './db.js';
import { slugify } from './utils/format.js';
import { createSolidPng } from './utils/pngGenerator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SEED_ASSETS_DIR = path.join(__dirname, 'assets', 'seed-templates');

const DEFAULT_TAGS = ['Ulang tahun', 'Wedding', 'Santai', 'Wisuda', 'Koran'];

const NEWSPAPER_TEMPLATES = [
  {
    name: 'Koran Breaking News',
    filename: 'seed-koran-breaking-news.png',
    width: 1080,
    height: 3260,
    status: 'active',
    tags: ['Koran', 'Santai'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 46, y: 872, width: 988, height: 658 },
      { id: 'slot-2', label: 'Slot 2', x: 46, y: 1602, width: 988, height: 658 },
      { id: 'slot-3', label: 'Slot 3', x: 46, y: 2332, width: 988, height: 658 },
    ],
  },
  {
    name: 'Story Today',
    filename: 'seed-story-today.png',
    width: 1080,
    height: 3240,
    status: 'active',
    tags: ['Koran', 'Santai'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 56, y: 452, width: 968, height: 668 },
      { id: 'slot-2', label: 'Slot 2', x: 56, y: 1148, width: 968, height: 668 },
      { id: 'slot-3', label: 'Slot 3', x: 56, y: 1958, width: 968, height: 668 },
    ],
  },
  {
    name: 'Write Your Own Story',
    filename: 'seed-write-your-own-story.png',
    width: 1080,
    height: 3240,
    status: 'active',
    tags: ['Koran', 'Santai'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 56, y: 452, width: 968, height: 642 },
      { id: 'slot-2', label: 'Slot 2', x: 56, y: 1284, width: 968, height: 642 },
      { id: 'slot-3', label: 'Slot 3', x: 56, y: 1954, width: 968, height: 642 },
    ],
  },
];

const STARTER_TEMPLATES = [
  {
    name: 'Strip klasik',
    filename: 'seed-strip-klasik.png',
    color: '#f4c20d',
    width: 1200,
    height: 2000,
    status: 'active',
    tags: ['Santai'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 96, y: 80, width: 1008, height: 520 },
      { id: 'slot-2', label: 'Slot 2', x: 96, y: 648, width: 1008, height: 520 },
      { id: 'slot-3', label: 'Slot 3', x: 96, y: 1216, width: 1008, height: 520 },
    ],
  },
  {
    name: 'Pesta ulang tahun',
    filename: 'seed-pesta-ulang-tahun.png',
    color: '#c8261b',
    width: 1200,
    height: 2400,
    status: 'active',
    tags: ['Ulang tahun'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 96, y: 80, width: 1008, height: 495 },
      { id: 'slot-2', label: 'Slot 2', x: 96, y: 620, width: 1008, height: 495 },
      { id: 'slot-3', label: 'Slot 3', x: 96, y: 1160, width: 1008, height: 495 },
      { id: 'slot-4', label: 'Slot 4', x: 96, y: 1700, width: 1008, height: 495 },
    ],
  },
  {
    name: 'Wedding biru',
    filename: 'seed-wedding-biru.png',
    color: '#17499d',
    width: 1200,
    height: 1800,
    status: 'active',
    tags: ['Wedding'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 96, y: 96, width: 1008, height: 740 },
      { id: 'slot-2', label: 'Slot 2', x: 96, y: 904, width: 1008, height: 740 },
    ],
  },
  {
    name: 'Polaroid',
    filename: 'seed-polaroid.png',
    color: '#151515',
    width: 1200,
    height: 1360,
    status: 'active',
    tags: ['Santai'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 96, y: 96, width: 1008, height: 1008 },
    ],
  },
  {
    name: 'Natal',
    filename: 'seed-natal-draft.png',
    color: '#e4e4df',
    width: 1600,
    height: 900,
    status: 'draft',
    tags: ['Santai'],
    slots: [
      { id: 'slot-1', label: 'Slot 1', x: 90, y: 90, width: 680, height: 720 },
      { id: 'slot-2', label: 'Slot 2', x: 830, y: 90, width: 680, height: 720 },
    ],
  },
];

export function seedDatabaseIfEmpty() {
  ensureDataDirs();
  syncAdminPasswordFromEnvIfSet();

  const now = new Date().toISOString();

  // Ensure default tags exist
  const insertTag = db.prepare(
    'INSERT OR IGNORE INTO tags (name, slug, created_at) VALUES (?, ?, ?)',
  );
  const tagCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM tags').get();
  if (Number(tagCountRow?.cnt || 0) === 0) {
    for (const tagName of DEFAULT_TAGS) {
      insertTag.run(tagName, slugify(tagName), now);
    }
  } else {
    // Also ensure the "Koran" tag exists for newspaper templates
    insertTag.run('Koran', 'koran', now);
  }

  const insertTemplate = db.prepare(
    `INSERT INTO templates (name, background_filename, width, height, slots_json, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const findTag = db.prepare('SELECT id FROM tags WHERE slug = ?');
  const linkTag = db.prepare(
    'INSERT OR IGNORE INTO template_tags (template_id, tag_id) VALUES (?, ?)',
  );

  // Ensure starter solid-color Bauhaus templates exist when table is empty
  const tplCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM templates').get();
  let changed = false;

  if (Number(tplCountRow?.cnt || 0) === 0) {
    for (const tpl of STARTER_TEMPLATES) {
      const targetPath = path.join(TEMPLATES_DIR, tpl.filename);
      if (!fs.existsSync(targetPath)) {
        const pngBuf = createSolidPng(tpl.width, tpl.height, tpl.color);
        fs.writeFileSync(targetPath, pngBuf);
      }

      const info = insertTemplate.run(
        tpl.name,
        tpl.filename,
        tpl.width,
        tpl.height,
        JSON.stringify(tpl.slots),
        tpl.status,
        now,
        now,
      );

      for (const tagName of tpl.tags) {
        const tagRow = findTag.get(slugify(tagName));
        if (tagRow?.id) {
          linkTag.run(info.lastInsertRowid, tagRow.id);
        }
      }
    }
    changed = true;
  } else {
    // Make sure any existing starter background files still exist on disk
    const existingSeedFiles = db
      .prepare('SELECT background_filename FROM templates')
      .all()
      .map((r) => String(r.background_filename));
    for (const tpl of STARTER_TEMPLATES) {
      const targetPath = path.join(TEMPLATES_DIR, tpl.filename);
      if (existingSeedFiles.includes(tpl.filename) && !fs.existsSync(targetPath)) {
        fs.writeFileSync(targetPath, createSolidPng(tpl.width, tpl.height, tpl.color));
      }
    }
  }

  // Always ensure the 3 ArtCraft vintage newspaper templates are installed & synced
  const findByFilename = db.prepare('SELECT id FROM templates WHERE background_filename = ?');
  for (const tpl of NEWSPAPER_TEMPLATES) {
    const srcPath = path.join(SEED_ASSETS_DIR, tpl.filename);
    const targetPath = path.join(TEMPLATES_DIR, tpl.filename);
    if (fs.existsSync(srcPath)) {
      const shouldCopy =
        !fs.existsSync(targetPath) ||
        fs.statSync(srcPath).size !== fs.statSync(targetPath).size;
      if (shouldCopy) {
        fs.copyFileSync(srcPath, targetPath);
      }
    }
    const existing = findByFilename.get(tpl.filename);
    if (!existing && fs.existsSync(targetPath)) {
      const info = insertTemplate.run(
        tpl.name,
        tpl.filename,
        tpl.width,
        tpl.height,
        JSON.stringify(tpl.slots),
        tpl.status,
        now,
        now,
      );
      for (const tagName of tpl.tags) {
        const tagRow = findTag.get(slugify(tagName));
        if (tagRow?.id) {
          linkTag.run(info.lastInsertRowid, tagRow.id);
        }
      }
      changed = true;
    }
  }

  if (changed) {
    backupTemplatesToDisk();
    console.log('[Photobox] Seed selesai: template awal & template koran berhasil disiapkan.');
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  seedDatabaseIfEmpty();
  db.close();
}
