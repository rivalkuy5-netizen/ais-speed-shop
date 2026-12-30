import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';

const ALLOWED_MIMES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

export function createImageUpload(uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIMES.get(file.mimetype) || '.jpg';
      const rand = crypto.randomBytes(8).toString('hex');
      cb(null, `${Date.now()}_${rand}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIMES.has(file.mimetype)) {
        const err = new Error('Format gambar tidak didukung. Gunakan JPG, PNG, atau WEBP (maks 5 MB).');
        err.status = 400;
        return cb(err);
      }
      return cb(null, true);
    },
  });
}
