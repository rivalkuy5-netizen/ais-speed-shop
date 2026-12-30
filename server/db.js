import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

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
};

export function initDb(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      bike_type TEXT NOT NULL,
      condition TEXT NOT NULL,
      price INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 1,
      source_type TEXT NOT NULL DEFAULT 'MEMBER',
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      image_url TEXT NOT NULL,
      seller_name TEXT NOT NULL,
      seller_wa TEXT NOT NULL,
      seller_bank_name TEXT NOT NULL DEFAULT '',
      seller_bank_account TEXT NOT NULL DEFAULT '',
      reject_reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING',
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
      seller_fee INTEGER NOT NULL DEFAULT 0,
      interbank_fee INTEGER NOT NULL DEFAULT 0,
      seller_payout INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      payment_proof_url TEXT NOT NULL DEFAULT '',
      shipping_method TEXT NOT NULL DEFAULT 'DROP_OFF',
      courier TEXT NOT NULL DEFAULT '',
      tracking_number TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'WAITING_PAYMENT',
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
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migration for existing databases
  const prodCols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
  if (!prodCols.includes('user_id')) {
    db.exec('ALTER TABLE products ADD COLUMN user_id INTEGER');
  }
  const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  if (!orderCols.includes('user_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER');
  }

  const upsertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    upsertSetting.run(k, v);
  }

  const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get().cnt;
  if (adminCount === 0) {
    db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run(
      'admin',
      hashPassword('aisspeed2026')
    );
  }

  return db;
}

export function getSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export function seedInitialData(db) {
  const prodCount = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  if (prodCount === 0) {
    const insertProd = db.prepare(`
      INSERT INTO products (
        title, slug, category, bike_type, condition, price, stock, source_type,
        description, location, image_url, seller_name, seller_wa,
        seller_bank_name, seller_bank_account, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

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
      insertProd.run(...p);
    }
  }

  const testCount = db.prepare('SELECT COUNT(*) AS cnt FROM testimonials').get().cnt;
  if (testCount === 0) {
    const insertTest = db.prepare(`
      INSERT INTO testimonials (buyer_name, city, item_name, rating, comment, verified_code)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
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
    for (const r of rows) insertTest.run(...r);
  }

  const orderCount = db.prepare('SELECT COUNT(*) AS cnt FROM orders').get().cnt;
  if (orderCount === 0) {
    const firstOfficial = db.prepare("SELECT id, price FROM products WHERE source_type='OFFICIAL' LIMIT 1").get();
    const firstMember = db.prepare("SELECT id, price FROM products WHERE source_type='MEMBER' LIMIT 1").get();
    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_code, product_id, buyer_name, buyer_wa, buyer_address, notes,
        item_price, escrow_fee, seller_fee, interbank_fee, seller_payout, total_amount,
        shipping_method, courier, tracking_number, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    if (firstMember) {
      const fee = Math.round(firstMember.price * 0.03);
      insertOrder.run(
        'AIS-2026-DEMO01',
        firstMember.id,
        'Hendra Wijaya',
        '6281299887766',
        'Jl. Margonda Raya No. 88, Depok, Jawa Barat',
        'Tolong packing bubble tebal ya',
        firstMember.price,
        fee,
        0,
        6500,
        firstMember.price - 6500,
        firstMember.price + fee,
        'DROP_OFF',
        'J&T Cargo',
        'JTC202699881234',
        'SHIPPED'
      );
    }

    if (firstOfficial) {
      insertOrder.run(
        'AIS-2026-DEMO02',
        firstOfficial.id,
        'Bayu Santoso',
        '6281355443322',
        'Jl. Sudirman No. 14, Semarang, Jawa Tengah',
        'Motor ZX-25R tahun 2023',
        firstOfficial.price,
        0,
        0,
        0,
        firstOfficial.price,
        firstOfficial.price,
        'PICK_UP',
        'JNE Trucking (JTR)',
        'JNE882716253411',
        'COMPLETED'
      );
    }
  }
}
