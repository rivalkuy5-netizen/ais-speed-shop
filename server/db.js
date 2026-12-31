import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { hashPassword } from './auth.js';

const { Pool } = pg;

export const DEFAULT_SETTINGS = {
  brand_name: 'AIS Speed',
  company_name: 'CV Hasil USA',
  bank_name: 'BCA',
  bank_account: '7820-4419-08',
  bank_holder: 'CV HASIL USA',
  qris_image_url: '',
  admin_wa: '6281234567890',
  operating_hours: 'Senin–Minggu, 08.00–22.00 WIB (Pencairan < 15 menit)',
  fee_low_percent: '2',
  fee_high_percent: '3',
  fee_threshold: '500000',
  fee_min: '10000',
  interbank_fee: '6500',
  seller_fee_percent: '0',
  official_free_fee: '1',
  bgm_url: '/assets/bgm_paddock.mp3',
  bgm_enabled: '1',
  promo_banner: 'REKBER RESMI CV HASIL USA — Stok Official AIS Speed GRATIS Biaya Rekber (Rp0) · Titip Jual Member 0% Potongan!',
  social_instagram: '',
  social_tiktok: '',
  social_youtube: '',
  telegram_bot_token: '',
  telegram_chat_id: '',
};

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function createSqliteAdapter(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const wrap = {
    isPostgres: false,
    async get(sql, ...params) {
      return sqlite.prepare(sql).get(...params);
    },
    async all(sql, ...params) {
      return sqlite.prepare(sql).all(...params);
    },
    async run(sql, ...params) {
      const info = sqlite.prepare(sql).run(...params);
      return { lastInsertRowid: Number(info.lastInsertRowid || 0), changes: Number(info.changes || 0) };
    },
    async exec(sql) {
      sqlite.exec(sql);
    },
    async transaction(fn) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(wrap);
        sqlite.exec('COMMIT');
        return result;
      } catch (err) {
        try { sqlite.exec('ROLLBACK'); } catch (_) {}
        throw err;
      }
    },
    async close() {
      sqlite.close();
    },
  };
  return wrap;
}

function createPostgresAdapter(databaseUrl) {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
  });

  function makeExecutor(queryable) {
    return {
      isPostgres: true,
      async get(sql, ...params) {
        const res = await queryable.query(toPgSql(sql), params);
        return res.rows[0];
      },
      async all(sql, ...params) {
        const res = await queryable.query(toPgSql(sql), params);
        return res.rows;
      },
      async run(sql, ...params) {
        let q = toPgSql(sql).trim();
        const isInsertWithId =
          /^INSERT\s+INTO\s+(?!settings\b)/i.test(q) &&
          !/\bRETURNING\b/i.test(q);
        if (isInsertWithId) {
          q = `${q.replace(/;+$/, '')} RETURNING id`;
        }
        const res = await queryable.query(q, params);
        return {
          lastInsertRowid: Number(res.rows?.[0]?.id || 0),
          changes: Number(res.rowCount || 0),
        };
      },
      async exec(sql) {
        await queryable.query(sql);
      },
    };
  }

  const base = makeExecutor(pool);
  return {
    ...base,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = makeExecutor(client);
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

export async function initDb({ dbPath, databaseUrl = process.env.DATABASE_URL } = {}) {
  const isPg = Boolean(databaseUrl && String(databaseUrl).trim());
  const db = isPg ? createPostgresAdapter(String(databaseUrl).trim()) : createSqliteAdapter(dbPath);

  if (isPg) {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        bike_type TEXT NOT NULL,
        condition TEXT NOT NULL,
        price INTEGER NOT NULL,
        stock INTEGER NOT NULL DEFAULT 1,
        source_type TEXT NOT NULL CHECK (source_type IN ('OFFICIAL', 'MEMBER')),
        description TEXT NOT NULL,
        location TEXT NOT NULL,
        image_url TEXT NOT NULL,
        gallery_images TEXT NOT NULL DEFAULT '[]',
        seller_name TEXT NOT NULL,
        seller_wa TEXT NOT NULL,
        seller_bank_name TEXT NOT NULL,
        seller_bank_account TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'RESERVED', 'SOLD', 'REJECTED')),
        reject_reason TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        order_code TEXT NOT NULL UNIQUE,
        product_id INTEGER NOT NULL REFERENCES products(id),
        buyer_name TEXT NOT NULL,
        buyer_wa TEXT NOT NULL,
        buyer_address TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        item_price INTEGER NOT NULL,
        escrow_fee INTEGER NOT NULL,
        seller_fee INTEGER NOT NULL,
        interbank_fee INTEGER NOT NULL,
        seller_payout INTEGER NOT NULL,
        total_amount INTEGER NOT NULL,
        payment_proof_url TEXT NOT NULL DEFAULT '',
        payout_proof_url TEXT NOT NULL DEFAULT '',
        shipping_method TEXT NOT NULL DEFAULT 'DROP_OFF',
        courier TEXT NOT NULL DEFAULT '',
        tracking_number TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'WAITING_PAYMENT',
        user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS testimonials (
        id SERIAL PRIMARY KEY,
        buyer_name TEXT NOT NULL,
        city TEXT NOT NULL,
        item_name TEXT NOT NULL,
        rating INTEGER NOT NULL DEFAULT 5,
        comment TEXT NOT NULL,
        verified_code TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admins (
        id SERIAL PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone_wa TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        bank_name TEXT NOT NULL DEFAULT '',
        bank_account TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        is_blocked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Safe column migrations for existing Postgres DBs
    await db.exec("ALTER TABLE products ADD COLUMN IF NOT EXISTS gallery_images TEXT NOT NULL DEFAULT '[]'");
    await db.exec('ALTER TABLE products ADD COLUMN IF NOT EXISTS user_id INTEGER');
    await db.exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS payout_proof_url TEXT NOT NULL DEFAULT ''");
    await db.exec('ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id INTEGER');
    await db.exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked INTEGER NOT NULL DEFAULT 0');
  } else {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        bike_type TEXT NOT NULL,
        condition TEXT NOT NULL,
        price INTEGER NOT NULL,
        stock INTEGER NOT NULL DEFAULT 1,
        source_type TEXT NOT NULL CHECK (source_type IN ('OFFICIAL', 'MEMBER')),
        description TEXT NOT NULL,
        location TEXT NOT NULL,
        image_url TEXT NOT NULL,
        gallery_images TEXT NOT NULL DEFAULT '[]',
        seller_name TEXT NOT NULL,
        seller_wa TEXT NOT NULL,
        seller_bank_name TEXT NOT NULL,
        seller_bank_account TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'RESERVED', 'SOLD', 'REJECTED')),
        reject_reason TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_code TEXT NOT NULL UNIQUE,
        product_id INTEGER NOT NULL,
        buyer_name TEXT NOT NULL,
        buyer_wa TEXT NOT NULL,
        buyer_address TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        item_price INTEGER NOT NULL,
        escrow_fee INTEGER NOT NULL,
        seller_fee INTEGER NOT NULL,
        interbank_fee INTEGER NOT NULL,
        seller_payout INTEGER NOT NULL,
        total_amount INTEGER NOT NULL,
        payment_proof_url TEXT NOT NULL DEFAULT '',
        payout_proof_url TEXT NOT NULL DEFAULT '',
        shipping_method TEXT NOT NULL DEFAULT 'DROP_OFF',
        courier TEXT NOT NULL DEFAULT '',
        tracking_number TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'WAITING_PAYMENT',
        user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (product_id) REFERENCES products(id)
      );

      CREATE TABLE IF NOT EXISTS testimonials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        buyer_name TEXT NOT NULL,
        city TEXT NOT NULL,
        item_name TEXT NOT NULL,
        rating INTEGER NOT NULL DEFAULT 5,
        comment TEXT NOT NULL,
        verified_code TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone_wa TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        bank_name TEXT NOT NULL DEFAULT '',
        bank_account TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        is_blocked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    const prodCols = (await db.all('PRAGMA table_info(products)')).map((c) => c.name);
    if (!prodCols.includes('user_id')) await db.exec('ALTER TABLE products ADD COLUMN user_id INTEGER');
    if (!prodCols.includes('gallery_images')) await db.exec("ALTER TABLE products ADD COLUMN gallery_images TEXT NOT NULL DEFAULT '[]'");
    const orderCols = (await db.all('PRAGMA table_info(orders)')).map((c) => c.name);
    if (!orderCols.includes('user_id')) await db.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER');
    if (!orderCols.includes('payout_proof_url')) await db.exec("ALTER TABLE orders ADD COLUMN payout_proof_url TEXT NOT NULL DEFAULT ''");
    const userCols = (await db.all('PRAGMA table_info(users)')).map((c) => c.name);
    if (!userCols.includes('is_blocked')) await db.exec('ALTER TABLE users ADD COLUMN is_blocked INTEGER NOT NULL DEFAULT 0');
  }

  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING',
      k,
      v
    );
  }

  const adminRow = await db.get('SELECT COUNT(*) AS cnt FROM admins');
  if (Number(adminRow?.cnt || 0) === 0) {
    await db.run(
      'INSERT INTO admins (username, password_hash) VALUES (?, ?)',
      'admin',
      hashPassword('aisspeed2026')
    );
  }

  return db;
}

export function parseProductImages(product) {
  if (!product) return [];
  let list = [];
  if (product.gallery_images) {
    try {
      const parsed = JSON.parse(product.gallery_images);
      if (Array.isArray(parsed)) {
        list = parsed.filter((u) => typeof u === 'string' && u.trim()).map((u) => u.trim());
      }
    } catch (_) {}
  }
  if (!list.length && product.image_url) {
    list = [product.image_url];
  } else if (product.image_url && !list.includes(product.image_url)) {
    list.unshift(product.image_url);
  }
  return [...new Set(list)].slice(0, 6);
}

export function normalizeProduct(product) {
  if (!product) return null;
  const images = parseProductImages(product);
  return {
    ...product,
    price: Number(product.price),
    stock: Number(product.stock),
    image_url: images[0] || product.image_url || '/assets/prod_knalpot.jpg',
    images,
  };
}

export async function getSettingsMap(db) {
  const rows = await db.all('SELECT key, value FROM settings');
  const map = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export async function seedInitialData(db) {
  const seedFlag = await db.get("SELECT value FROM settings WHERE key = 'initial_seed_done'");
  if (seedFlag?.value === '1') {
    return;
  }

  const prodCount = Number((await db.get('SELECT COUNT(*) AS cnt FROM products'))?.cnt || 0);
  if (prodCount === 0) {
    const seedProducts = [
      [
        'Knalpot Full System Titanium Carbon Pro-Race',
        'knalpot-full-system-titanium-carbon',
        'Knalpot & Performa',
        'Sport / Naked',
        'Baru',
        2450000,
        4,
        'OFFICIAL',
        'Knalpot full system stainless-titanium dengan silencer karbon asli. Las cacing rapi argon, karakter suara ngebas padat tidak pecah di RPM tinggi. PNP ZX-25R, CBR250RR, R25, Ninja 250. Kelengkapan: header, silencer, DB killer, per, bracket.',
        'Workshop AIS Speed, Bekasi',
        '/assets/prod_knalpot.jpg',
        'AIS Speed Official (CV Hasil USA)',
        '6281234567890',
        'BCA',
        '7820-4419-08',
        'APPROVED',
      ],
      [
        'Kaliper Rem Radial 4 Piston Monoblock CNC',
        'kaliper-rem-radial-4p-monoblock',
        'Kaki-Kaki & Rem',
        'Universal',
        'Baru',
        1850000,
        6,
        'OFFICIAL',
        'Kaliper radial 4 piston CNC billet anodized gunmetal dengan kampas sintered bawaan. Pengereman jauh lebih pakem dan linear untuk harian maupun trackday. Pitch 100mm, cocok untuk semua motor dengan bracket radial.',
        'Workshop AIS Speed, Bekasi',
        '/assets/prod_kaliper.jpg',
        'AIS Speed Official (CV Hasil USA)',
        '6281234567890',
        'BCA',
        '7820-4419-08',
        'APPROVED',
      ],
      [
        'Helm Fullface Carbon Matte ECE 22.06',
        'helm-fullface-carbon-matte-ece',
        'Helm & Apparel',
        'Universal',
        'Baru',
        3200000,
        3,
        'OFFICIAL',
        'Helm fullface shell carbon fiber ringan (1.350 gr), visor iridium smoke + clear visor cadangan, DD-Ring strap, busa interior nyaman & bisa dilepas. Ukuran M / L / XL (tulis ukuran di catatan checkout).',
        'Workshop AIS Speed, Bekasi',
        '/assets/prod_helm.jpg',
        'AIS Speed Official (CV Hasil USA)',
        '6281234567890',
        'BCA',
        '7820-4419-08',
        'APPROVED',
      ],
      [
        'Jaket Riding Touring Mesh Protector CE Level 2',
        'jaket-riding-touring-mesh-ce2',
        'Helm & Apparel',
        'Universal',
        'Baru',
        890000,
        8,
        'OFFICIAL',
        'Jaket riding harian & touring bahan Cordura + airflow mesh adem untuk iklim tropis. Sudah termasuk protector bahu, siku, dan punggung CE Level 2. Jahitan bartack kuat, aksen reflektor malam.',
        'Workshop AIS Speed, Bekasi',
        '/assets/prod_jaket.jpg',
        'AIS Speed Official (CV Hasil USA)',
        '6281234567890',
        'BCA',
        '7820-4419-08',
        'APPROVED',
      ],
      [
        'Shockbreaker Tabung Belakang Adjustable 330mm (Copotan Mulus)',
        'shockbreaker-tabung-adjustable-330mm',
        'Kaki-Kaki & Rem',
        'Matic',
        'Bekas Mulus',
        1650000,
        1,
        'MEMBER',
        'Pemakaian 3 bulan di NMAX / PCX, rebound & preload klik fungsi semua 100%, tidak ada rembes oli sama sekali. Minus hanya lecet halus pemakaian di lubang baut bawah. Lengkap dus & kunci setelan.',
        'Bandung, Jawa Barat',
        '/assets/prod_shock.jpg',
        'Raka Pratama',
        '6281398765432',
        'BRI',
        '0341-0102-8891-503',
        'APPROVED',
      ],
      [
        'Velg Forged Racing CNC Ring 14 Palang 6 (Copotan Ori)',
        'velg-forged-racing-ring14-palang6',
        'Kaki-Kaki & Rem',
        'Matic',
        'Copotan Original',
        2150000,
        1,
        'MEMBER',
        'Velg forged ringan warna hitam anodized gold lips, bekas Vario 160 / Stylo. No peyang, no retak, no repaint, bearing masih sangat rapat. Jual santai karena ganti konsep motor.',
        'Tangerang Selatan',
        '/assets/prod_velg.jpg',
        'Dimas Putra',
        '6285711223344',
        'BCA',
        '5210-9918-44',
        'APPROVED',
      ],
      [
        'Master Rem Radial RCS 17 Corsa Corta + Tabung Minyak',
        'master-rem-radial-rcs17-corsa-corta',
        'Kaki-Kaki & Rem',
        'Universal',
        'Bekas Mulus',
        2950000,
        1,
        'MEMBER',
        'Master rem radial original pemakaian jarang (motor pajangan), handle lipat mulus tidak pernah jatuh. Lengkap switch rem hidrolik & tabung minyak smoke.',
        'Surabaya, Jawa Timur',
        '/assets/prod_master_rem.jpg',
        'Fajar Nugroho',
        '6281233445566',
        'Mandiri',
        '1420-0192-8841-0',
        'APPROVED',
      ],
      [
        'Sarung Tangan Riding Kulit Carbon Knuckle Full Finger',
        'sarung-tangan-kulit-carbon-knuckle',
        'Helm & Apparel',
        'Universal',
        'Baru',
        345000,
        10,
        'OFFICIAL',
        'Sarung tangan kulit asli lembut dengan pelindung knuckle karbon keras & palm slider anti-gesek. Ujung telunjuk support touchscreen HP. Nyaman untuk sunmori maupun touring jauh.',
        'Workshop AIS Speed, Bekasi',
        '/assets/prod_gloves.jpg',
        'AIS Speed Official (CV Hasil USA)',
        '6281234567890',
        'BCA',
        '7820-4419-08',
        'APPROVED',
      ],
    ];

    for (const p of seedProducts) {
      await db.run(
        `INSERT INTO products (
          title, slug, category, bike_type, condition, price, stock, source_type,
          description, location, image_url, seller_name, seller_wa,
          seller_bank_name, seller_bank_account, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...p
      );
    }
  }

  const testCount = Number((await db.get('SELECT COUNT(*) AS cnt FROM testimonials'))?.cnt || 0);
  if (testCount === 0) {
    const rows = [
      [
        'Andi Setiawan',
        'Depok',
        'Shockbreaker Tabung Adjustable 330mm',
        5,
        'Awalnya ragu beli part copotan luar kota, tapi karena rekber langsung lewat CV Hasil USA jadi tenang. Resi J&T Cargo jelas, barang sampai mulus banget baru dana cair.',
        'AIS-2026-K9M2P4',
      ],
      [
        'Budi Hartono',
        'Semarang',
        'Knalpot Full System Titanium Carbon',
        5,
        'Beli stok official AIS Speed gratis biaya rekber, packing kayu rapi banget, suara mantap. Admin respon WA nggak sampai 5 menit!',
        'AIS-2026-R4T8W1',
      ],
      [
        'Reza Mahendra',
        'Yogyakarta',
        'Helm Fullface Carbon Matte ECE 22.06',
        5,
        'Webnya bersih nggak bikin pusing kayak marketplace sebelah. Kode tracking gampang dicek, beneran rekber amanah buat anak motor.',
        'AIS-2026-H7V3N6',
      ],
      [
        'Deni Kurniawan',
        'Malang',
        'Titip Jual — Velg Forged Ring 17',
        5,
        'Titip jual part di sini sementara gratis potongan, barang dicek admin dulu jadi pembelinya juga serius semua. Pembeli konfirmasi aman, 10 menit langsung cair ke BCA.',
        'AIS-2026-Q2X5L8',
      ],
    ];
    for (const r of rows) {
      await db.run(
        `INSERT INTO testimonials (buyer_name, city, item_name, rating, comment, verified_code)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ...r
      );
    }
  }
  await db.run(
    "INSERT INTO settings (key, value) VALUES ('initial_seed_done', '1') ON CONFLICT (key) DO UPDATE SET value = '1'"
  );
  // Orders intentionally start empty (0) so public transaction history is 100% real from day one.
}
