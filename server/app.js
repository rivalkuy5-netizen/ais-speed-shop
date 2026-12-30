import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { initDb, seedInitialData } from './db.js';
import { createImageUpload, createSettingsUpload } from './upload.js';
import { createPublicRouter } from './routes/public.js';
import { createAdminRouter } from './routes/admin.js';
import { attachUser } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export function createApp({
  dbPath = path.join(ROOT_DIR, 'data', 'ais_speed.db'),
  uploadDir = path.join(ROOT_DIR, 'uploads'),
  seed = true,
} = {}) {
  const db = initDb(dbPath);
  if (seed) seedInitialData(db);

  const upload = createImageUpload(uploadDir);
  const settingsUpload = createSettingsUpload(uploadDir);
  const app = express();

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(attachUser);
  app.use('/uploads', express.static(uploadDir));
  app.use(express.static(path.join(ROOT_DIR, 'public')));

  app.use('/api', createPublicRouter(db, upload));
  app.use('/api/admin', createAdminRouter(db, upload, settingsUpload));

  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'public', 'admin.html'));
  });

  // Error handler (including multer upload validation errors)
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
    res.status(status).json({ error: err.message || 'Terjadi kesalahan server.' });
  });

  return { app, db };
}
