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

const ALLOWED_AUDIO_MIMES = new Map([
  ['audio/mpeg', '.mp3'],
  ['audio/mp3', '.mp3'],
  ['audio/wav', '.wav'],
  ['audio/ogg', '.ogg'],
  ['audio/mp4', '.m4a'],
  ['audio/x-m4a', '.m4a'],
]);

export function createSettingsUpload(uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIMES.get(file.mimetype) || ALLOWED_AUDIO_MIMES.get(file.mimetype) || '.bin';
      const rand = crypto.randomBytes(8).toString('hex');
      cb(null, `${Date.now()}_${rand}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.fieldname === 'bgm_file') {
        if (!ALLOWED_AUDIO_MIMES.has(file.mimetype)) {
          const err = new Error('Format musik tidak didukung. Gunakan MP3, M4A, WAV, atau OGG (maks 10 MB).');
          err.status = 400;
          return cb(err);
        }
        return cb(null, true);
      }
      if (!ALLOWED_MIMES.has(file.mimetype)) {
        const err = new Error('Format gambar tidak didukung. Gunakan JPG, PNG, atau WEBP (maks 5 MB).');
        err.status = 400;
        return cb(err);
      }
      return cb(null, true);
    },
  });
}
