import path from 'node:path';

export function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Generates session link code directly from local timestamp (YYYYMMDD-HHmmss),
 * matching PRD 6.5 & 8.3 (no extra hashing).
 */
export function formatSessionCode(date = new Date()) {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
  );
}

export function isValidSessionCode(code) {
  return typeof code === 'string' && /^\d{8}-\d{6}$/.test(code);
}

export function safeJoin(baseDir, ...segments) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolvedTarget;
}

export function sanitizeFilename(name) {
  return path.basename(String(name || '')).replace(/[^a-zA-Z0-9._-]/g, '');
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Detects image format using magic bytes so uploaded files cannot masquerade as images.
 */
export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // WebP: RIFF????WEBP
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

/**
 * Reads true pixel dimensions of PNG, JPEG, or WebP without external native dependencies.
 */
export function readImageDimensions(buffer, mime) {
  try {
    if (mime === 'image/png' && buffer.length >= 24) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }

    if (mime === 'image/jpeg') {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
          offset += 2;
          continue;
        }
        const segmentLength = buffer.readUInt16BE(offset + 2);
        const isSof =
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf);
        if (isSof && offset + 9 <= buffer.length) {
          const height = buffer.readUInt16BE(offset + 5);
          const width = buffer.readUInt16BE(offset + 7);
          if (width > 0 && height > 0) return { width, height };
        }
        if (segmentLength < 2) break;
        offset += 2 + segmentLength;
      }
    }

    if (mime === 'image/webp' && buffer.length >= 30) {
      const chunkHeader = buffer.toString('ascii', 12, 16);
      if (chunkHeader === 'VP8X' && buffer.length >= 30) {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        if (width > 0 && height > 0) return { width, height };
      }
      if (chunkHeader === 'VP8 ' && buffer.length >= 30) {
        const width = buffer.readUInt16LE(26) & 0x3fff;
        const height = buffer.readUInt16LE(28) & 0x3fff;
        if (width > 0 && height > 0) return { width, height };
      }
      if (chunkHeader === 'VP8L' && buffer.length >= 25) {
        const bits = buffer.readUInt32LE(21);
        const width = (bits & 0x3fff) + 1;
        const height = ((bits >> 14) & 0x3fff) + 1;
        if (width > 0 && height > 0) return { width, height };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeSlot(raw, maxW, maxH, index) {
  const safeMaxW = Math.max(20, Math.round(Number(maxW) || 1200));
  const safeMaxH = Math.max(20, Math.round(Number(maxH) || 1200));

  const width = Math.max(20, Math.min(safeMaxW, Math.round(Number(raw?.width) || 300)));
  const height = Math.max(20, Math.min(safeMaxH, Math.round(Number(raw?.height) || 300)));
  const x = Math.max(0, Math.min(safeMaxW - width, Math.round(Number(raw?.x) || 0)));
  const y = Math.max(0, Math.min(safeMaxH - height, Math.round(Number(raw?.y) || 0)));
  const id =
    typeof raw?.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(raw.id)
      ? raw.id
      : `slot-${index + 1}`;
  const label =
    typeof raw?.label === 'string' && raw.label.trim().length > 0
      ? raw.label.trim().slice(0, 40)
      : `Slot ${index + 1}`;

  return { id, label, x, y, width, height };
}

export function computeDaysLeft(expiresAtIso, nowMs = Date.now()) {
  const expiresMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresMs) || expiresMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((expiresMs - nowMs) / (1000 * 60 * 60 * 24)));
}
