import express from 'express';
import session from 'express-session';
import fs from 'node:fs';
import path from 'node:path';
import { DIST_DIR, TEMPLATES_DIR, config, ensureDataDirs } from './config.js';
import { DbSessionStore, closeDb, initDb } from './db.js';
import adminRouter from './routes/admin.js';
import publicRouter from './routes/public.js';
import { startScheduler, stopScheduler } from './scheduler.js';
import { seedDatabaseIfEmpty } from './seed.js';

async function bootstrap() {
  ensureDataDirs();
  await initDb();
  await seedDatabaseIfEmpty();

  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  const cookieSecureOption =
    config.cookieSecure === 'true'
      ? true
      : config.cookieSecure === 'false'
        ? false
        : 'auto';

  app.use(
    session({
      name: 'photobox.sid',
      store: new DbSessionStore(),
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: cookieSecureOption,
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7 hari
      },
    }),
  );

  // Template background images are safe to serve publicly (no user session photos here!)
  app.use(
    '/uploads/templates',
    express.static(TEMPLATES_DIR, {
      dotfiles: 'deny',
      index: false,
      maxAge: '1d',
      fallthrough: false,
    }),
  );

  app.use('/api/admin', adminRouter);
  app.use('/api', publicRouter);

  // Any unknown /api route always returns JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ message: 'Endpoint API tidak ditemukan.' });
  });

  // Serve built frontend when dist/ exists
  if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    app.use(express.static(DIST_DIR, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  // Generic error handler
  app.use((err, _req, res, _next) => {
    if (err?.status === 404 || err?.statusCode === 404) {
      return res.status(404).json({ message: 'Sumber daya tidak ditemukan.' });
    }
    console.error('[Server Error]', err);
    return res.status(500).json({ message: 'Terjadi kesalahan internal pada server.' });
  });

  await startScheduler();

  const server = app.listen(config.port, () => {
    console.log(`[Photobox] Server berjalan di http://localhost:${config.port}`);
    console.log(`[Photobox] Database aktif: ${config.dbClient}`);
    console.log(`[Photobox] Path login admin: ${config.adminLoginPath}`);
  });

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    stopScheduler();
    server.close(async () => {
      try {
        await closeDb();
      } catch {
        // ignore
      }
      process.exit(0);
    });
  }

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[Photobox] Gagal memulai server:', err.message || err);
  process.exit(1);
});
