import crypto from 'node:crypto';
import express from 'express';
import { getSettingsMap, normalizeProduct } from '../db.js';
import { persistUploadedFile, persistUploadedFiles } from '../storage.js';
import { sendAdminTelegram } from '../notify.js';
import { calculateEscrowBreakdown } from '../fees.js';
import {
  hashPassword,
  verifyPassword,
  createUserSession,
  destroyUserSession,
} from '../auth.js';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function slugify(text) {
  const base = String(text || 'part')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const rand = crypto.randomBytes(3).toString('hex');
  return `${base || 'part'}-${rand}`;
}

function generateOrderCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return `AIS-2026-${code}`;
}

function maskPhone(wa) {
  const digits = String(wa || '').replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 4)}****${digits.slice(-4)}`;
}

function maskName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 2 ? `${p[0] || ''}*` : `${p.slice(0, 2)}${'*'.repeat(Math.min(4, p.length - 2))}`))
    .join(' ');
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone_wa: u.phone_wa,
    city: u.city,
    address: u.address,
    bank_name: u.bank_name,
    bank_account: u.bank_account,
    created_at: u.created_at,
  };
}

export function createPublicRouter(db, upload) {
  const router = express.Router();

  // === Optional Member Account Endpoints ===
  router.post('/auth/register', asyncRoute(async (req, res) => {
    const { name, email, phone_wa, password, city, address, bank_name, bank_account } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!name || !cleanEmail || !cleanEmail.includes('@') || !phone_wa || !password || String(password).length < 6) {
      return res.status(400).json({ error: 'Nama, email valid, nomor WA, dan password (min 6 karakter) wajib diisi.' });
    }
    const exists = await db.get('SELECT id FROM users WHERE email = ?', cleanEmail);
    if (exists) {
      return res.status(409).json({ error: 'Email ini sudah terdaftar. Silakan langsung masuk.' });
    }
    const info = await db.run(
      `INSERT INTO users (name, email, phone_wa, city, address, bank_name, bank_account, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      String(name).trim(),
      cleanEmail,
      String(phone_wa).trim(),
      String(city || '').trim(),
      String(address || '').trim(),
      String(bank_name || '').trim(),
      String(bank_account || '').trim(),
      hashPassword(password)
    );
    const user = await db.get('SELECT * FROM users WHERE id = ?', info.lastInsertRowid);
    const token = createUserSession(user);
    res.cookie('ais_user_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 14,
    });
    return res.status(201).json({ message: 'Akun berhasil dibuat!', user: sanitizeUser(user) });
  }));

  router.post('/auth/login', asyncRoute(async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = await db.get('SELECT * FROM users WHERE email = ?', cleanEmail);
    if (!user || !verifyPassword(password || '', user.password_hash)) {
      return res.status(401).json({ error: 'Email atau password salah.' });
    }
    if (user.is_blocked) {
      return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh Admin AIS Speed.' });
    }
    const token = createUserSession(user);
    res.cookie('ais_user_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 14,
    });
    return res.json({ user: sanitizeUser(user) });
  }));

  router.post('/auth/logout', (req, res) => {
    destroyUserSession(req.cookies?.ais_user_session);
    res.clearCookie('ais_user_session');
    return res.json({ ok: true });
  });

  router.get('/auth/me', asyncRoute(async (req, res) => {
    if (!req.user) return res.json({ user: null, orders: [], listings: [] });
    const user = await db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    if (!user || user.is_blocked) return res.json({ user: null, orders: [], listings: [] });

    const orders = await db.all(
      `SELECT o.order_code, o.item_price, o.escrow_fee, o.total_amount, o.courier,
              o.tracking_number, o.status, o.created_at, p.title AS product_title
       FROM orders o
       JOIN products p ON p.id = o.product_id
       WHERE o.user_id = ?
       ORDER BY o.id DESC`,
      user.id
    );

    const listings = await db.all(
      `SELECT id, title, price, category, condition, status, reject_reason, created_at
       FROM products
       WHERE user_id = ?
       ORDER BY id DESC`,
      user.id
    );

    return res.json({ user: sanitizeUser(user), orders, listings });
  }));

  router.put('/auth/profile', asyncRoute(async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    const { name, phone_wa, city, address, bank_name, bank_account } = req.body || {};
    const cur = await db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    if (!cur) return res.status(404).json({ error: 'Akun tidak ditemukan.' });

    await db.run(
      `UPDATE users
       SET name = ?, phone_wa = ?, city = ?, address = ?, bank_name = ?, bank_account = ?
       WHERE id = ?`,
      name !== undefined ? String(name).trim() : cur.name,
      phone_wa !== undefined ? String(phone_wa).trim() : cur.phone_wa,
      city !== undefined ? String(city).trim() : cur.city,
      address !== undefined ? String(address).trim() : cur.address,
      bank_name !== undefined ? String(bank_name).trim() : cur.bank_name,
      bank_account !== undefined ? String(bank_account).trim() : cur.bank_account,
      cur.id
    );
    const updated = await db.get('SELECT * FROM users WHERE id = ?', cur.id);
    return res.json({ user: sanitizeUser(updated) });
  }));

  router.get('/settings/public', asyncRoute(async (_req, res) => {
    const s = await getSettingsMap(db);
    const totalTransactions = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status != 'CANCELLED'"))?.c || 0);
    const totalCompleted = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status = 'COMPLETED'"))?.c || 0);
    const totalOngoing = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status NOT IN ('COMPLETED', 'CANCELLED')"))?.c || 0);
    const totalProducts = Number((await db.get("SELECT COUNT(*) AS c FROM products WHERE status IN ('APPROVED', 'RESERVED')"))?.c || 0);
    const totalTestimonials = Number((await db.get('SELECT COUNT(*) AS c FROM testimonials'))?.c || 0);

    res.json({
      settings: {
        brand_name: s.brand_name,
        company_name: s.company_name,
        bank_name: s.bank_name,
        bank_account: s.bank_account,
        bank_holder: s.bank_holder,
        qris_image_url: s.qris_image_url,
        admin_wa: s.admin_wa,
        operating_hours: s.operating_hours,
        fee_low_percent: Number(s.fee_low_percent),
        fee_high_percent: Number(s.fee_high_percent),
        fee_threshold: Number(s.fee_threshold),
        fee_min: Number(s.fee_min),
        interbank_fee: Number(s.interbank_fee),
        seller_fee_percent: Number(s.seller_fee_percent),
        official_free_fee: s.official_free_fee === '1',
        bgm_url: s.bgm_url || '/assets/bgm_paddock.mp3',
        bgm_enabled: s.bgm_enabled !== '0',
        promo_banner: s.promo_banner || '',
        social_instagram: s.social_instagram || '',
        social_tiktok: s.social_tiktok || '',
        social_youtube: s.social_youtube || '',
      },
      stats: {
        total_transactions: totalTransactions,
        completed_transactions: totalCompleted,
        ongoing_transactions: totalOngoing,
        active_listings: totalProducts,
        verified_reviews: totalTestimonials,
      },
    });
  }));

  router.get('/orders/public-history', asyncRoute(async (_req, res) => {
    const rows = await db.all(
      `SELECT o.order_code, o.buyer_name, o.item_price, o.total_amount, o.courier,
              o.status, o.created_at, o.updated_at,
              p.title AS product_title, p.source_type AS product_source
       FROM orders o
       JOIN products p ON p.id = o.product_id
       ORDER BY o.id DESC
       LIMIT 30`
    );

    const totalTransactions = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status != 'CANCELLED'"))?.c || 0);
    const completedTransactions = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status = 'COMPLETED'"))?.c || 0);
    const ongoingTransactions = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status NOT IN ('COMPLETED', 'CANCELLED')"))?.c || 0);

    res.json({
      summary: {
        total_transactions: totalTransactions,
        completed_transactions: completedTransactions,
        ongoing_transactions: ongoingTransactions,
      },
      transactions: rows.map((r) => ({
        order_code: r.order_code,
        buyer_name_masked: maskName(r.buyer_name),
        product_title: r.product_title,
        product_source: r.product_source,
        total_amount: Number(r.total_amount),
        courier: r.courier,
        status: r.status,
        created_at: r.created_at,
      })),
    });
  }));

  router.get('/products', asyncRoute(async (req, res) => {
    const { q, category, bike_type, condition, source_type, sort } = req.query;
    const where = ["status IN ('APPROVED', 'RESERVED')"];
    const params = [];

    if (q && String(q).trim()) {
      where.push('(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(location) LIKE ?)');
      const term = `%${String(q).trim().toLowerCase()}%`;
      params.push(term, term, term);
    }
    if (category && category !== 'ALL') {
      where.push('category = ?');
      params.push(String(category));
    }
    if (bike_type && bike_type !== 'ALL') {
      where.push('bike_type = ?');
      params.push(String(bike_type));
    }
    if (condition && condition !== 'ALL') {
      where.push('condition = ?');
      params.push(String(condition));
    }
    if (source_type && source_type !== 'ALL') {
      where.push('source_type = ?');
      params.push(String(source_type));
    }

    let orderBy = "CASE WHEN status='APPROVED' THEN 0 ELSE 1 END, id DESC";
    if (sort === 'price_asc') orderBy = 'price ASC, id DESC';
    else if (sort === 'price_desc') orderBy = 'price DESC, id DESC';
    else if (sort === 'oldest') orderBy = 'id ASC';

    const rows = await db.all(
      `SELECT id, title, slug, category, bike_type, condition, price, stock, source_type,
              description, location, image_url, gallery_images, seller_name, seller_bank_name, status, created_at
       FROM products
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}`,
      ...params
    );

    const settings = await getSettingsMap(db);
    const products = rows.map((raw) => {
      const p = normalizeProduct(raw);
      return {
        ...p,
        fee_preview: calculateEscrowBreakdown({
          itemPrice: p.price,
          sourceType: p.source_type,
          sellerBankName: p.seller_bank_name,
          settings,
        }),
      };
    });

    res.json({ products });
  }));

  router.get('/products/:id', asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const raw = await db.get(
      `SELECT id, title, slug, category, bike_type, condition, price, stock, source_type,
              description, location, image_url, gallery_images, seller_name, seller_bank_name, status, created_at
       FROM products
       WHERE id = ? AND status IN ('APPROVED', 'RESERVED', 'SOLD')`,
      id
    );

    if (!raw) return res.status(404).json({ error: 'Produk tidak ditemukan.' });
    const p = normalizeProduct(raw);
    const settings = await getSettingsMap(db);
    return res.json({
      product: {
        ...p,
        fee_preview: calculateEscrowBreakdown({
          itemPrice: p.price,
          sourceType: p.source_type,
          sellerBankName: p.seller_bank_name,
          settings,
        }),
      },
    });
  }));

  const submitImagesUpload = upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'images', maxCount: 6 },
  ]);

  router.post('/products/submit', submitImagesUpload, asyncRoute(async (req, res) => {
    const {
      title, category, bike_type, condition, price,
      location, description, seller_name, seller_wa,
      seller_bank_name, seller_bank_account,
    } = req.body || {};

    const numPrice = Math.round(Number(price) || 0);
    if (!title || !category || !bike_type || !condition || numPrice < 10000 || !location || !description || !seller_name || !seller_wa || !seller_bank_name || !seller_bank_account) {
      return res.status(400).json({ error: 'Mohon lengkapi semua kolom wajib (harga minimal Rp10.000).' });
    }

    const uploadedFiles = [
      ...(req.files?.image || []),
      ...(req.files?.images || []),
    ].slice(0, 6);
    const uploadedUrls = await persistUploadedFiles(uploadedFiles);
    const imageUrl = uploadedUrls[0] || '/assets/prod_shock.jpg';
    const galleryJson = JSON.stringify(uploadedUrls.length ? uploadedUrls : [imageUrl]);

    const slug = slugify(title);
    const userId = req.user ? req.user.id : null;
    const info = await db.run(
      `INSERT INTO products (
        title, slug, category, bike_type, condition, price, stock, source_type,
        description, location, image_url, gallery_images, seller_name, seller_wa,
        seller_bank_name, seller_bank_account, status, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, 1, 'MEMBER', ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      String(title).trim(),
      slug,
      String(category).trim(),
      String(bike_type).trim(),
      String(condition).trim(),
      numPrice,
      String(description).trim(),
      String(location).trim(),
      imageUrl,
      galleryJson,
      String(seller_name).trim(),
      String(seller_wa).trim(),
      String(seller_bank_name).trim(),
      String(seller_bank_account).trim(),
      userId
    );

    const created = normalizeProduct(
      await db.get('SELECT id, title, status, image_url, gallery_images, price, stock FROM products WHERE id = ?', info.lastInsertRowid)
    );
    sendAdminTelegram(
      await getSettingsMap(db),
      `📦 TITIP JUAL BARU (Menunggu ACC)\nProduk: ${created.title}\nHarga: Rp${numPrice.toLocaleString('id-ID')}\nPenjual: ${seller_name} (${seller_wa})\nFoto: ${created.images.length} gambar\nCek di Panel Admin.`
    );
    return res.status(201).json({
      message: 'Barang berhasil diajukan! Menunggu verifikasi Admin AIS Speed sebelum tayang di katalog.',
      product: created,
    });
  }));

  router.post('/orders', asyncRoute(async (req, res) => {
    const { product_id, buyer_name, buyer_wa, buyer_address, notes, shipping_method, courier } = req.body || {};
    const pid = Number(product_id);
    if (!pid || !buyer_name || !buyer_wa || !buyer_address) {
      return res.status(400).json({ error: 'Nama pembeli, nomor WA, dan alamat pengiriman wajib diisi.' });
    }

    const settings = await getSettingsMap(db);
    const method = shipping_method === 'PICK_UP' ? 'PICK_UP' : 'DROP_OFF';
    const courierClean = String(courier || 'J&T Cargo').trim();
    const userId = req.user ? req.user.id : null;

    const result = await db.transaction(async (tx) => {
      const selectProdSql = tx.isPostgres
        ? 'SELECT * FROM products WHERE id = ? FOR UPDATE'
        : 'SELECT * FROM products WHERE id = ?';
      const prod = await tx.get(selectProdSql, pid);
      if (!prod || prod.status !== 'APPROVED' || Number(prod.stock) < 1) {
        return { conflict: true };
      }

      const newStock = Number(prod.stock) - 1;
      const newProdStatus = newStock === 0 ? 'RESERVED' : 'APPROVED';
      await tx.run('UPDATE products SET stock = ?, status = ? WHERE id = ?', newStock, newProdStatus, pid);

      const calc = calculateEscrowBreakdown({
        itemPrice: Number(prod.price),
        sourceType: prod.source_type,
        sellerBankName: prod.seller_bank_name,
        settings,
      });

      const orderCode = generateOrderCode();
      await tx.run(
        `INSERT INTO orders (
          order_code, product_id, buyer_name, buyer_wa, buyer_address, notes,
          item_price, escrow_fee, seller_fee, interbank_fee, seller_payout, total_amount,
          shipping_method, courier, status, user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WAITING_PAYMENT', ?)`,
        orderCode,
        pid,
        String(buyer_name).trim(),
        String(buyer_wa).trim(),
        String(buyer_address).trim(),
        String(notes || '').trim(),
        calc.itemPrice,
        calc.escrowFee,
        calc.sellerFee,
        calc.interbankFee,
        calc.sellerPayout,
        calc.totalAmount,
        method,
        courierClean,
        userId
      );

      const order = await tx.get('SELECT * FROM orders WHERE order_code = ?', orderCode);
      return { conflict: false, order, prod, calc };
    });

    if (result.conflict) {
      return res.status(409).json({
        error: 'Maaf, barang ini sudah dibooking/terjual ke pembeli lain. Silakan pilih barang lain di katalog.',
      });
    }

    sendAdminTelegram(
      settings,
      `🛒 ORDER REKBER BARU!\nKode: ${result.order.order_code}\nBarang: ${result.prod.title}\nPembeli: ${buyer_name} (${buyer_wa})\nTotal Transfer: Rp${result.calc.totalAmount.toLocaleString('id-ID')}\nKurir: ${courierClean} (${method})`
    );
    return res.status(201).json({
      order: result.order,
      payment: {
        bank_name: settings.bank_name,
        bank_account: settings.bank_account,
        bank_holder: settings.bank_holder,
        qris_image_url: settings.qris_image_url,
        admin_wa: settings.admin_wa,
      },
    });
  }));

  router.post('/orders/:code/proof', upload.single('proof'), asyncRoute(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!req.file) {
      return res.status(400).json({ error: 'File bukti transfer (JPG/PNG/WEBP) wajib diunggah.' });
    }
    const existing = await db.get('SELECT * FROM orders WHERE order_code = ?', code);
    if (!existing) {
      return res.status(404).json({ error: 'Kode pesanan tidak ditemukan.' });
    }
    if (!['WAITING_PAYMENT', 'PROOF_UPLOADED'].includes(existing.status)) {
      return res.status(400).json({ error: 'Bukti transfer tidak bisa diubah pada status pesanan ini.' });
    }

    const proofUrl = await persistUploadedFile(req.file);
    await db.run(
      `UPDATE orders
       SET payment_proof_url = ?, status = 'PROOF_UPLOADED', updated_at = ?
       WHERE order_code = ?`,
      proofUrl,
      new Date().toISOString(),
      code
    );

    const updated = await db.get('SELECT order_code, status, payment_proof_url, updated_at FROM orders WHERE order_code = ?', code);
    sendAdminTelegram(
      await getSettingsMap(db),
      `💸 BUKTI TRANSFER MASUK!\nKode Order: ${code}\nPembeli: ${existing.buyer_name}\nNominal: Rp${Number(existing.total_amount).toLocaleString('id-ID')}\nSilakan cek mutasi & verifikasi di Panel Admin.`
    );
    return res.json({ message: 'Bukti transfer diterima! Admin AIS Speed sedang memverifikasi dana.', order: updated });
  }));

  router.get('/orders/:code', asyncRoute(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const row = await db.get(
      `SELECT o.*, p.title AS product_title, p.image_url AS product_image,
              p.source_type AS product_source, p.category AS product_category
       FROM orders o
       JOIN products p ON p.id = o.product_id
       WHERE o.order_code = ?`,
      code
    );

    if (!row) {
      return res.status(404).json({ error: 'Kode transaksi tidak ditemukan. Pastikan format kode benar (contoh: AIS-2026-DEMO01).' });
    }

    return res.json({
      order: {
        order_code: row.order_code,
        product_title: row.product_title,
        product_image: row.product_image,
        product_source: row.product_source,
        product_category: row.product_category,
        buyer_name_masked: maskName(row.buyer_name),
        buyer_wa_masked: maskPhone(row.buyer_wa),
        item_price: Number(row.item_price),
        escrow_fee: Number(row.escrow_fee),
        total_amount: Number(row.total_amount),
        shipping_method: row.shipping_method,
        courier: row.courier,
        tracking_number: row.tracking_number,
        has_proof: Boolean(row.payment_proof_url),
        has_payout_proof: Boolean(row.payout_proof_url),
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
    });
  }));

  router.post('/orders/:code/confirm', asyncRoute(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const waLast4 = String(req.body?.wa_last4 || '').replace(/\D/g, '');
    const order = await db.get('SELECT * FROM orders WHERE order_code = ?', code);
    if (!order) return res.status(404).json({ error: 'Kode pesanan tidak ditemukan.' });

    if (order.status !== 'SHIPPED') {
      return res.status(400).json({ error: 'Konfirmasi barang diterima hanya bisa dilakukan setelah status barang DIKIRIM.' });
    }

    const actualLast4 = String(order.buyer_wa || '').replace(/\D/g, '').slice(-4);
    if (!waLast4 || waLast4.length !== 4 || waLast4 !== actualLast4) {
      return res.status(403).json({ error: '4 digit terakhir nomor WhatsApp pembeli tidak cocok.' });
    }

    await db.run(
      `UPDATE orders
       SET status = 'BUYER_CONFIRMED', updated_at = ?
       WHERE order_code = ?`,
      new Date().toISOString(),
      code
    );

    const updated = await db.get('SELECT order_code, status, updated_at FROM orders WHERE order_code = ?', code);
    sendAdminTelegram(
      await getSettingsMap(db),
      `✅ BARANG DITERIMA PEMBELI!\nKode Order: ${code}\nPembeli: ${order.buyer_name}\nDana siap dicairkan ke penjual: Rp${Number(order.seller_payout).toLocaleString('id-ID')}`
    );
    return res.json({
      message: 'Konfirmasi diterima! Admin AIS Speed (CV Hasil USA) akan segera memproses pencairan dana ke penjual.',
      order: updated,
    });
  }));

  router.get('/testimonials', asyncRoute(async (_req, res) => {
    const testimonials = await db.all('SELECT * FROM testimonials ORDER BY id DESC');
    res.json({ testimonials });
  }));

  return router;
}
