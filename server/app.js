import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { initDb, seedInitialData } from './db.js';
import { createImageUpload, createSettingsUpload } from './upload.js';
import { isSupabaseStorageEnabled } from './storage.js';
import { createPublicRouter } from './routes/public.js';
import { createAdminRouter } from './routes/admin.js';
import { attachUser } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export async function createApp({
  dbPath = path.join(ROOT_DIR, 'data', 'ais_speed.db'),
  databaseUrl = process.env.DATABASE_URL,
  uploadDir = path.join(ROOT_DIR, 'uploads'),
  seed = true,
} = {}) {
  const db = await initDb({ dbPath, databaseUrl });
  if (seed) await seedInitialData(db);

  const upload = createImageUpload(uploadDir);
  const settingsUpload = createSettingsUpload(uploadDir);
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(attachUser);
  app.use('/uploads', express.static(uploadDir));
  app.use(express.static(path.join(ROOT_DIR, 'public')));

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'ais-speed-shop',
      company: 'CV Hasil USA',
      database: db.isPostgres ? 'postgres' : 'sqlite',
      storage: isSupabaseStorageEnabled() ? 'supabase' : 'local',
    });
  });

  function getBaseUrl(req) {
    const host = req.get('host');
    if (host) return `${req.protocol}://${host}`.replace(/\/+$/, '');
    return (process.env.SITE_URL || 'https://aisspeedshops.my.id').replace(/\/+$/, '');
  }

  app.get('/robots.txt', (req, res) => {
    const base = getBaseUrl(req);
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\n\nSitemap: ${base}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      const base = getBaseUrl(req);
      const products = await db.all(
        "SELECT id, slug, created_at FROM products WHERE status IN ('APPROVED', 'RESERVED') ORDER BY id DESC"
      );
      const today = new Date().toISOString().slice(0, 10);
      const urls = [
        `<url><loc>${base}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
        ...products.map((p) => {
          const lastmod = String(p.created_at || today).slice(0, 10);
          return `<url><loc>${base}/?produk=${p.id}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
        }),
      ];
      res.type('application/xml').send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
      );
    } catch (err) {
      next(err);
    }
  });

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
