import crypto from 'node:crypto';
import express from 'express';
import { getSettingsMap, normalizeProduct, parseProductImages } from '../db.js';
import { hashPassword, verifyPassword, createSession, destroySession, requireAdmin } from '../auth.js';

function slugify(text) {
  const base = String(text || 'part')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'part'}-${crypto.randomBytes(3).toString('hex')}`;
}

const VALID_PRODUCT_STATUS = new Set(['PENDING', 'APPROVED', 'RESERVED', 'SOLD', 'REJECTED']);
const VALID_ORDER_STATUS = new Set([
  'WAITING_PAYMENT',
  'PROOF_UPLOADED',
  'FUNDS_HELD',
  'SHIPPED',
  'BUYER_CONFIRMED',
  'COMPLETED',
  'CANCELLED',
]);

export function createAdminRouter(db, upload, settingsUpload = upload) {
  const router = express.Router();

  router.post('/login', (req, res) => {
    const { username, password } = req.body || {};
    const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(String(username || '').trim());
    if (!admin || !verifyPassword(password || '', admin.password_hash)) {
      return res.status(401).json({ error: 'Username atau password admin salah.' });
    }
    const token = createSession(admin);
    res.cookie('ais_admin_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 12,
    });
    return res.json({ admin: { id: admin.id, username: admin.username } });
  });

  router.post('/logout', (req, res) => {
    destroySession(req.cookies?.ais_admin_session);
    res.clearCookie('ais_admin_session');
    res.json({ ok: true });
  });

  router.get('/me', requireAdmin, (req, res) => {
    res.json({ admin: req.admin });
  });

  router.post('/change-password', requireAdmin, (req, res) => {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password || String(new_password).length < 6) {
      return res.status(400).json({ error: 'Password lama wajib diisi dan password baru minimal 6 karakter.' });
    }
    const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
    if (!admin || !verifyPassword(current_password, admin.password_hash)) {
      return res.status(403).json({ error: 'Password lama tidak cocok.' });
    }
    db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), admin.id);
    return res.json({ message: 'Password admin berhasil diperbarui!' });
  });

  router.get('/summary', requireAdmin, (_req, res) => {
    const officialRevenue = db.prepare(`
      SELECT COALESCE(SUM(o.item_price), 0) AS total
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE p.source_type = 'OFFICIAL' AND o.status IN ('FUNDS_HELD', 'SHIPPED', 'BUYER_CONFIRMED', 'COMPLETED')
    `).get().total;

    const memberEscrowHeld = db.prepare(`
      SELECT COALESCE(SUM(o.item_price), 0) AS total
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE p.source_type = 'MEMBER' AND o.status IN ('FUNDS_HELD', 'SHIPPED', 'BUYER_CONFIRMED')
    `).get().total;

    const estimatedCommission = db.prepare(`
      SELECT COALESCE(SUM(escrow_fee + seller_fee), 0) AS total
      FROM orders
      WHERE status IN ('FUNDS_HELD', 'SHIPPED', 'BUYER_CONFIRMED', 'COMPLETED')
    `).get().total;

    const pendingListings = db.prepare("SELECT COUNT(*) c FROM products WHERE status = 'PENDING'").get().c;
    const activeOrders = db.prepare("SELECT COUNT(*) c FROM orders WHERE status NOT IN ('COMPLETED', 'CANCELLED')").get().c;

    res.json({
      summary: {
        officialRevenue,
        memberEscrowHeld,
        estimatedCommission,
        pendingListings,
        activeOrders,
      },
    });
  });

  const productImagesUpload = upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'images', maxCount: 6 },
  ]);

  router.get('/products', requireAdmin, (_req, res) => {
    const products = db.prepare("SELECT * FROM products ORDER BY CASE WHEN status='PENDING' THEN 0 ELSE 1 END, id DESC").all();
    res.json({ products: products.map(normalizeProduct) });
  });

  router.post('/products', requireAdmin, productImagesUpload, (req, res) => {
    const { title, category, bike_type, condition, price, stock, description, location } = req.body || {};
    const numPrice = Math.round(Number(price) || 0);
    const numStock = Math.max(1, Math.round(Number(stock) || 1));
    if (!title || !category || !bike_type || !condition || numPrice < 10000 || !description) {
      return res.status(400).json({ error: 'Judul, kategori, motor, kondisi, harga (>=10rb), dan deskripsi wajib diisi.' });
    }

    const s = getSettingsMap(db);
    const uploadedFiles = [
      ...(req.files?.image || []),
      ...(req.files?.images || []),
    ].slice(0, 6);
    const uploadedUrls = uploadedFiles.map((f) => `/uploads/${f.filename}`);
    const imageUrl = uploadedUrls[0] || '/assets/prod_knalpot.jpg';
    const galleryJson = JSON.stringify(uploadedUrls.length ? uploadedUrls : [imageUrl]);

    const info = db.prepare(`
      INSERT INTO products (
        title, slug, category, bike_type, condition, price, stock, source_type,
        description, location, image_url, gallery_images, seller_name, seller_wa,
        seller_bank_name, seller_bank_account, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OFFICIAL', ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED')
    `).run(
      String(title).trim(),
      slugify(title),
      String(category).trim(),
      String(bike_type).trim(),
      String(condition).trim(),
      numPrice,
      numStock,
      String(description).trim(),
      String(location || 'Workshop AIS Speed, Bekasi').trim(),
      imageUrl,
      galleryJson,
      `${s.brand_name} Official (${s.company_name})`,
      s.admin_wa,
      s.bank_name,
      s.bank_account
    );

    const product = normalizeProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
    return res.status(201).json({ product });
  });

  const VALID_SOURCE_TYPE = new Set(['OFFICIAL', 'MEMBER']);

  function optionalImageUpload(req, res, next) {
    if (req.is('multipart/form-data')) {
      return productImagesUpload(req, res, next);
    }
    return next();
  }

  router.patch('/products/:id', requireAdmin, optionalImageUpload, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Produk tidak ditemukan.' });

    const body = req.body || {};
    const {
      status, price, stock, title, description, reject_reason,
      category, bike_type, condition, location, source_type,
      seller_name, seller_wa, seller_bank_name, seller_bank_account,
      keep_images,
    } = body;

    const nextStatus = status !== undefined ? String(status) : existing.status;
    if (!VALID_PRODUCT_STATUS.has(nextStatus)) {
      return res.status(400).json({ error: 'Status produk tidak valid.' });
    }

    const nextSource = source_type !== undefined ? String(source_type) : existing.source_type;
    if (!VALID_SOURCE_TYPE.has(nextSource)) {
      return res.status(400).json({ error: 'Sumber produk harus OFFICIAL atau MEMBER.' });
    }

    const nextPrice = price !== undefined ? Math.max(10000, Math.round(Number(price))) : existing.price;
    const nextStock = stock !== undefined ? Math.max(0, Math.round(Number(stock))) : existing.stock;
    const nextTitle = title !== undefined && String(title).trim() ? String(title).trim() : existing.title;
    const nextCategory = category !== undefined && String(category).trim() ? String(category).trim() : existing.category;
    const nextBikeType = bike_type !== undefined && String(bike_type).trim() ? String(bike_type).trim() : existing.bike_type;
    const nextCondition = condition !== undefined && String(condition).trim() ? String(condition).trim() : existing.condition;
    const nextLocation = location !== undefined && String(location).trim() ? String(location).trim() : existing.location;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextReject = reject_reason !== undefined ? String(reject_reason).trim() : existing.reject_reason;
    const nextSellerName = seller_name !== undefined && String(seller_name).trim() ? String(seller_name).trim() : existing.seller_name;
    const nextSellerWa = seller_wa !== undefined ? String(seller_wa).trim() : existing.seller_wa;
    const nextSellerBank = seller_bank_name !== undefined ? String(seller_bank_name).trim() : existing.seller_bank_name;
    const nextSellerAcc = seller_bank_account !== undefined ? String(seller_bank_account).trim() : existing.seller_bank_account;

    // Build updated gallery (up to 6 images max)
    let baseImages = parseProductImages(existing);
    if (keep_images !== undefined) {
      try {
        const parsedKeep = JSON.parse(String(keep_images));
        if (Array.isArray(parsedKeep)) {
          baseImages = parsedKeep.filter((u) => typeof u === 'string' && u.trim()).map((u) => u.trim());
        }
      } catch (_) {}
    }

    const singleNew = (req.files?.image || []).map((f) => `/uploads/${f.filename}`);
    const multiNew = (req.files?.images || []).map((f) => `/uploads/${f.filename}`);
    let mergedImages;
    if (singleNew.length && keep_images === undefined && !multiNew.length) {
      // Legacy single-image replacement puts new image first
      mergedImages = [...singleNew, ...baseImages.filter((u) => !singleNew.includes(u))];
    } else {
      mergedImages = [...baseImages, ...singleNew, ...multiNew];
    }
    mergedImages = [...new Set(mergedImages)].slice(0, 6);
    if (!mergedImages.length) {
      mergedImages = [existing.image_url || '/assets/prod_knalpot.jpg'];
    }
    const nextImageUrl = mergedImages[0];
    const nextGalleryJson = JSON.stringify(mergedImages);

    db.prepare(`
      UPDATE products
      SET status = ?, price = ?, stock = ?, title = ?, category = ?, bike_type = ?,
          condition = ?, location = ?, source_type = ?, description = ?, reject_reason = ?,
          seller_name = ?, seller_wa = ?, seller_bank_name = ?, seller_bank_account = ?,
          image_url = ?, gallery_images = ?
      WHERE id = ?
    `).run(
      nextStatus, nextPrice, nextStock, nextTitle, nextCategory, nextBikeType,
      nextCondition, nextLocation, nextSource, nextDesc, nextReject,
      nextSellerName, nextSellerWa, nextSellerBank, nextSellerAcc,
      nextImageUrl, nextGalleryJson, id
    );

    const updated = normalizeProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
    return res.json({ product: updated });
  });

  router.post('/products/:id/duplicate', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const src = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!src) return res.status(404).json({ error: 'Produk tidak ditemukan.' });

    const copyTitle = `${src.title} (Salinan)`;
    const info = db.prepare(`
      INSERT INTO products (
        title, slug, category, bike_type, condition, price, stock, source_type,
        description, location, image_url, gallery_images, seller_name, seller_wa,
        seller_bank_name, seller_bank_account, status, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?)
    `).run(
      copyTitle, slugify(copyTitle), src.category, src.bike_type, src.condition,
      src.price, Math.max(1, src.stock), src.source_type, src.description,
      src.location, src.image_url, src.gallery_images || JSON.stringify(parseProductImages(src)),
      src.seller_name, src.seller_wa, src.seller_bank_name, src.seller_bank_account, src.user_id || null
    );

    const product = normalizeProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
    return res.status(201).json({ product });
  });

  router.delete('/products/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const hasOrders = db.prepare('SELECT COUNT(*) c FROM orders WHERE product_id = ?').get(id).c;
    if (hasOrders > 0) {
      db.prepare("UPDATE products SET status = 'SOLD', stock = 0 WHERE id = ?").run(id);
      return res.json({ message: 'Produk memiliki riwayat order, ditandai SOLD agar riwayat transaksi aman.' });
    }
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    return res.json({ ok: true });
  });

  router.get('/testimonials', requireAdmin, (_req, res) => {
    const testimonials = db.prepare('SELECT * FROM testimonials ORDER BY id DESC').all();
    res.json({ testimonials });
  });

  router.post('/testimonials', requireAdmin, (req, res) => {
    const { buyer_name, city, item_name, rating, comment, verified_code } = req.body || {};
    if (!buyer_name || !comment) {
      return res.status(400).json({ error: 'Nama pembeli dan isi testimoni wajib diisi.' });
    }
    const cleanRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
    const code = String(verified_code || `AIS-${crypto.randomBytes(2).toString('hex').toUpperCase()}`).trim();
    const info = db.prepare(`
      INSERT INTO testimonials (buyer_name, city, item_name, rating, comment, verified_code)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      String(buyer_name).trim(),
      String(city || 'Indonesia').trim(),
      String(item_name || 'Sparepart AIS Speed').trim(),
      cleanRating,
      String(comment).trim(),
      code
    );
    const testimonial = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(info.lastInsertRowid);
    return res.status(201).json({ testimonial });
  });

  router.delete('/testimonials/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM testimonials WHERE id = ?').run(id);
    return res.json({ ok: true });
  });

  // Member directory & block/unblock management
  router.get('/users', requireAdmin, (_req, res) => {
    const users = db.prepare(`
      SELECT u.id, u.name, u.email, u.phone_wa, u.city, u.bank_name, u.is_blocked, u.created_at,
             (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
             (SELECT COUNT(*) FROM products p WHERE p.user_id = u.id) AS listing_count
      FROM users u
      ORDER BY u.id DESC
    `).all();
    res.json({ users });
  });

  router.patch('/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Member tidak ditemukan.' });
    const blocked = req.body?.is_blocked ? 1 : 0;
    db.prepare('UPDATE users SET is_blocked = ? WHERE id = ?').run(blocked, id);
    return res.json({ ok: true, id, is_blocked: blocked });
  });

  router.get('/orders', requireAdmin, (_req, res) => {
    const orders = db.prepare(`
      SELECT o.*, p.title AS product_title, p.source_type AS product_source,
             p.seller_name, p.seller_wa, p.seller_bank_name, p.seller_bank_account
      FROM orders o
      JOIN products p ON p.id = o.product_id
      ORDER BY o.id DESC
    `).all();
    res.json({ orders });
  });

  function optionalPayoutUpload(req, res, next) {
    if (req.is('multipart/form-data')) {
      return upload.single('payout_proof')(req, res, next);
    }
    return next();
  }

  router.patch('/orders/:code', requireAdmin, optionalPayoutUpload, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const { status, courier, tracking_number, shipping_method } = req.body || {};

    try {
      db.exec('BEGIN IMMEDIATE');
      const existing = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(code);
      if (!existing) {
        db.exec('ROLLBACK');
        return res.status(404).json({ error: 'Order tidak ditemukan.' });
      }

      const nextStatus = status !== undefined ? String(status) : existing.status;
      if (!VALID_ORDER_STATUS.has(nextStatus)) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'Status order tidak valid.' });
      }

      const nextCourier = courier !== undefined ? String(courier).trim() : existing.courier;
      const nextTracking = tracking_number !== undefined ? String(tracking_number).trim() : existing.tracking_number;
      const nextMethod = shipping_method !== undefined ? String(shipping_method).trim() : existing.shipping_method;
      const nextPayoutProof = req.file ? `/uploads/${req.file.filename}` : (existing.payout_proof_url || '');

      // Idempotent stock restoration if transitioning into CANCELLED from non-CANCELLED
      if (nextStatus === 'CANCELLED' && existing.status !== 'CANCELLED') {
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.product_id);
        if (prod) {
          const restoredStock = prod.stock + 1;
          const restoredStatus = prod.status === 'RESERVED' ? 'APPROVED' : prod.status;
          db.prepare('UPDATE products SET stock = ?, status = ? WHERE id = ?').run(
            restoredStock,
            restoredStatus,
            prod.id
          );
        }
      }

      // Mark 0-stock product SOLD when order completes
      if (nextStatus === 'COMPLETED') {
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.product_id);
        if (prod && prod.stock === 0 && prod.status === 'RESERVED') {
          db.prepare("UPDATE products SET status = 'SOLD' WHERE id = ?").run(prod.id);
        }
      }

      db.prepare(`
        UPDATE orders
        SET status = ?, courier = ?, tracking_number = ?, shipping_method = ?,
            payout_proof_url = ?, updated_at = datetime('now')
        WHERE order_code = ?
      `).run(nextStatus, nextCourier, nextTracking, nextMethod, nextPayoutProof, code);

      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(code);
      return res.json({ order: updated });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      return res.status(500).json({ error: 'Gagal memperbarui order.', detail: err.message });
    }
  });

  router.get('/settings', requireAdmin, (_req, res) => {
    res.json({ settings: getSettingsMap(db) });
  });

  router.put(
    '/settings',
    requireAdmin,
    (req, res, next) => settingsUpload.fields([
      { name: 'qris_image', maxCount: 1 },
      { name: 'bgm_file', maxCount: 1 },
    ])(req, res, next),
    (req, res) => {
      const allowedKeys = [
        'brand_name', 'company_name', 'bank_name', 'bank_account', 'bank_holder',
        'admin_wa', 'operating_hours', 'fee_low_percent', 'fee_high_percent',
        'fee_threshold', 'fee_min', 'interbank_fee', 'seller_fee_percent',
        'official_free_fee', 'bgm_enabled',
        'promo_banner', 'social_instagram', 'social_tiktok', 'social_youtube',
        'telegram_bot_token', 'telegram_chat_id',
      ];
      const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
      for (const k of allowedKeys) {
        if (req.body && req.body[k] !== undefined) {
          upsert.run(k, String(req.body[k]).trim());
        }
      }
      if (req.files?.qris_image?.[0]) {
        upsert.run('qris_image_url', `/uploads/${req.files.qris_image[0].filename}`);
      }
      if (req.files?.bgm_file?.[0]) {
        upsert.run('bgm_url', `/uploads/${req.files.bgm_file[0].filename}`);
      }
      res.json({ settings: getSettingsMap(db) });
    }
  );

  return router;
}
