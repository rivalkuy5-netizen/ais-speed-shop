import fs from 'node:fs/promises';

const DEFAULT_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'ais-uploads';
let bucketEnsured = false;

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key, bucket: DEFAULT_BUCKET };
}

export function isSupabaseStorageEnabled() {
  return Boolean(getSupabaseConfig());
}

async function ensurePublicBucket(cfg) {
  if (bucketEnsured) return;
  try {
    const res = await fetch(`${cfg.url}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        apikey: cfg.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: cfg.bucket,
        name: cfg.bucket,
        public: true,
        file_size_limit: 10 * 1024 * 1024,
      }),
      signal: AbortSignal.timeout(8000),
    });
    // 200/201 created, 409 already exists — both are fine
    if (res.ok || res.status === 409) {
      bucketEnsured = true;
    }
  } catch (_) {
    // Non-fatal: bucket might already exist
  }
}

/**
 * Persists a multer-uploaded file.
 * - If SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set: uploads to Supabase Storage public bucket
 *   and returns the permanent CDN URL (and removes the temporary local file).
 * - Otherwise: keeps the file in local /uploads and returns `/uploads/<filename>`.
 */
export async function persistUploadedFile(file) {
  if (!file) return '';
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return `/uploads/${file.filename}`;
  }

  await ensurePublicBucket(cfg);
  const buffer = await fs.readFile(file.path);
  const objectPath = encodeURIComponent(file.filename);
  const uploadUrl = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${objectPath}`;

  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      'Content-Type': file.mimetype || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: buffer,
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gagal upload file ke Supabase Storage (${res.status}): ${errText.slice(0, 160)}`);
  }

  // Clean up temporary file from ephemeral container disk
  fs.unlink(file.path).catch(() => {});

  return `${cfg.url}/storage/v1/object/public/${encodeURIComponent(cfg.bucket)}/${objectPath}`;
}

export async function persistUploadedFiles(files = []) {
  const urls = [];
  for (const f of files) {
    if (!f) continue;
    urls.push(await persistUploadedFile(f));
  }
  return urls;
}
