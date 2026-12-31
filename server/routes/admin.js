import crypto from 'node:crypto';
import express from 'express';
import { getSettingsMap, normalizeProduct, parseProductImages } from '../db.js';
import { persistUploadedFile, persistUploadedFiles } from '../storage.js';
import { hashPassword, verifyPassword, createSession, destroySession, requireAdmin } from '../auth.js';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function slugify(text) {
  const base = String(text || 'part')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'part'}-${crypto.randomBytes(3).toString('hex')}`;
}

const VALID_PRODUCT_STATUS = new Set(['PENDING', 'APPROVED', 'RESERVED', 'SOLD', 'REJECTED']);
const VALID_SOURCE_TYPE = new Set(['OFFICIAL', 'MEMBER']);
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

  router.post('/login', asyncRoute(async (req, res) => {
    const { username, password } = req.body || {};
    const admin = await db.get('SELECT * FROM admins WHERE username = ?', String(username || '').trim());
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
  }));

  router.post('/logout', (req, res) => {
    destroySession(req.cookies?.ais_admin_session);
    res.clearCookie('ais_admin_session');
    res.json({ ok: true });
  });

  router.get('/me', requireAdmin, (req, res) => {
    res.json({ admin: req.admin });
  });

  router.post('/change-password', requireAdmin, asyncRoute(async (req, res) => {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password || String(new_password).length < 6) {
      return res.status(400).json({ error: 'Password lama wajib diisi dan password baru minimal 6 karakter.' });
    }
    const admin = await db.get('SELECT * FROM admins WHERE id = ?', req.admin.id);
    if (!admin || !verifyPassword(current_password, admin.password_hash)) {
      return res.status(403).json({ error: 'Password lama tidak cocok.' });
    }
    await db.run('UPDATE admins SET password_hash = ? WHERE id = ?', hashPassword(new_password), admin.id);
    return res.json({ message: 'Password admin berhasil diperbarui!' });
  }));

  router.get('/summary', requireAdmin, asyncRoute(async (_req, res) => {
    const officialRevenue = Number((await db.get(`
      SELECT COALESCE(SUM(o.item_price), 0) AS total
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE p.source_type = 'OFFICIAL' AND o.status IN ('FUNDS_HELD', 'SHIPPED', 'BUYER_CONFIRMED', 'COMPLETED')
    `))?.total || 0);

    const memberEscrowHeld = Number((await db.get(`
      SELECT COALESCE(SUM(o.item_price), 0) AS total
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE p.source_type = 'MEMBER' AND o.status IN ('FUNDS_HELD', 'SHIPPED', 'BUYER_CONFIRMED')
    `))?.total || 0);

    const estimatedCommission = Number((await db.get(`
      SELECT COALESCE(SUM(escrow_fee + seller_fee), 0) AS total
      FROM orders
      WHERE status IN ('FUNDS_HELD', 'SHIPPED', 'BUYER_CONFIRMED', 'COMPLETED')
    `))?.total || 0);

    const pendingListings = Number((await db.get("SELECT COUNT(*) AS c FROM products WHERE status = 'PENDING'"))?.c || 0);
    const activeOrders = Number((await db.get("SELECT COUNT(*) AS c FROM orders WHERE status NOT IN ('COMPLETED', 'CANCELLED')"))?.c || 0);

    res.json({
      summary: {
        officialRevenue,
        memberEscrowHeld,
        estimatedCommission,
        pendingListings,
        activeOrders,
      },
    });
  }));

  const productImagesUpload = upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'images', maxCount: 6 },
  ]);

  router.get('/products', requireAdmin, asyncRoute(async (_req, res) => {
    const products = await db.all("SELECT * FROM products ORDER BY CASE WHEN status='PENDING' THEN 0 ELSE 1 END, id DESC");
    res.json({ products: products.map(normalizeProduct) });
  }));

  router.post('/products', requireAdmin, productImagesUpload, asyncRoute(async (req, res) => {
    const { title, category, bike_type, condition, price, stock, description, location } = req.body || {};
    const numPrice = Math.round(Number(price) || 0);
    const numStock = Math.max(1, Math.round(Number(stock) || 1));
    if (!title || !category || !bike_type || !condition || numPrice < 10000 || !description) {
      return res.status(400).json({ error: 'Judul, kategori, motor, kondisi, harga (>=10rb), dan deskripsi wajib diisi.' });
    }

    const s = await getSettingsMap(db);
    const uploadedFiles = [
      ...(req.files?.image || []),
      ...(req.files?.images || []),
    ].slice(0, 6);
    const uploadedUrls = await persistUploadedFiles(uploadedFiles);
    const imageUrl = uploadedUrls[0] || '/assets/prod_knalpot.jpg';
    const galleryJson = JSON.stringify(uploadedUrls.length ? uploadedUrls : [imageUrl]);

    const info = await db.run(
      `INSERT INTO products (
        title, slug, category, bike_type, condition, price, stock, source_type,
        description, location, image_url, gallery_images, seller_name, seller_wa,
        seller_bank_name, seller_bank_account, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OFFICIAL', ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED')`,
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

    const product = normalizeProduct(await db.get('SELECT * FROM products WHERE id = ?', info.lastInsertRowid));
    return res.status(201).json({ product });
  }));

  function optionalImageUpload(req, res, next) {
    if (req.is('multipart/form-data')) {
      return productImagesUpload(req, res, next);
    }
    return next();
  }

  router.patch('/products/:id', requireAdmin, optionalImageUpload, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM products WHERE id = ?', id);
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

    const nextPrice = price !== undefined ? Math.max(10000, Math.round(Number(price))) : Number(existing.price);
    const nextStock = stock !== undefined ? Math.max(0, Math.round(Number(stock))) : Number(existing.stock);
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

    const singleNew = await persistUploadedFiles(req.files?.image || []);
    const multiNew = await persistUploadedFiles(req.files?.images || []);
    let mergedImages;
    if (singleNew.length && keep_images === undefined && !multiNew.length) {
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

    await db.run(
      `UPDATE products
       SET status = ?, price = ?, stock = ?, title = ?, category = ?, bike_type = ?,
           condition = ?, location = ?, source_type = ?, description = ?, reject_reason = ?,
           seller_name = ?, seller_wa = ?, seller_bank_name = ?, seller_bank_account = ?,
           image_url = ?, gallery_images = ?
       WHERE id = ?`,
      nextStatus, nextPrice, nextStock, nextTitle, nextCategory, nextBikeType,
      nextCondition, nextLocation, nextSource, nextDesc, nextReject,
      nextSellerName, nextSellerWa, nextSellerBank, nextSellerAcc,
      nextImageUrl, nextGalleryJson, id
    );

    const updated = normalizeProduct(await db.get('SELECT * FROM products WHERE id = ?', id));
    return res.json({ product: updated });
  }));

  router.post('/products/:id/duplicate', requireAdmin, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const src = await db.get('SELECT * FROM products WHERE id = ?', id);
    if (!src) return res.status(404).json({ error: 'Produk tidak ditemukan.' });

    const copyTitle = `${src.title} (Salinan)`;
    const info = await db.run(
      `INSERT INTO products (
        title, slug, category, bike_type, condition, price, stock, source_type,
        description, location, image_url, gallery_images, seller_name, seller_wa,
        seller_bank_name, seller_bank_account, status, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?)`,
      copyTitle, slugify(copyTitle), src.category, src.bike_type, src.condition,
      Number(src.price), Math.max(1, Number(src.stock)), src.source_type, src.description,
      src.location, src.image_url, src.gallery_images || JSON.stringify(parseProductImages(src)),
      src.seller_name, src.seller_wa, src.seller_bank_name, src.seller_bank_account, src.user_id || null
    );

    const product = normalizeProduct(await db.get('SELECT * FROM products WHERE id = ?', info.lastInsertRowid));
    return res.status(201).json({ product });
  }));

  router.delete('/products/:id', requireAdmin, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const hasOrders = Number((await db.get('SELECT COUNT(*) AS c FROM orders WHERE product_id = ?', id))?.c || 0);
    if (hasOrders > 0) {
      await db.run("UPDATE products SET status = 'SOLD', stock = 0 WHERE id = ?", id);
      return res.json({ message: 'Produk memiliki riwayat order, ditandai SOLD agar riwayat transaksi aman.' });
    }
    await db.run('DELETE FROM products WHERE id = ?', id);
    return res.json({ ok: true });
  }));

  router.delete('/products', requireAdmin, asyncRoute(async (_req, res) => {
    await db.run('DELETE FROM products WHERE id NOT IN (SELECT DISTINCT product_id FROM orders)');
    await db.run("UPDATE products SET status = 'SOLD', stock = 0 WHERE id IN (SELECT DISTINCT product_id FROM orders)");
    await db.run("INSERT INTO settings (key, value) VALUES ('initial_seed_done', '1') ON CONFLICT (key) DO UPDATE SET value = '1'");
    return res.json({ message: 'Semua produk tanpa riwayat order berhasil dihapus permanen!' });
  }));

  router.get('/testimonials', requireAdmin, asyncRoute(async (_req, res) => {
    const testimonials = await db.all('SELECT * FROM testimonials ORDER BY id DESC');
    res.json({ testimonials });
  }));

  router.post('/testimonials', requireAdmin, asyncRoute(async (req, res) => {
    const { buyer_name, city, item_name, rating, comment, verified_code } = req.body || {};
    if (!buyer_name || !comment) {
      return res.status(400).json({ error: 'Nama pembeli dan isi testimoni wajib diisi.' });
    }
    const cleanRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
    const code = String(verified_code || `AIS-${crypto.randomBytes(2).toString('hex').toUpperCase()}`).trim();
    const info = await db.run(
      `INSERT INTO testimonials (buyer_name, city, item_name, rating, comment, verified_code)
       VALUES (?, ?, ?, ?, ?, ?)`,
      String(buyer_name).trim(),
      String(city || 'Indonesia').trim(),
      String(item_name || 'Sparepart AIS Speed').trim(),
      cleanRating,
      String(comment).trim(),
      code
    );
    const testimonial = await db.get('SELECT * FROM testimonials WHERE id = ?', info.lastInsertRowid);
    return res.status(201).json({ testimonial });
  }));

  router.delete('/testimonials/:id', requireAdmin, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    await db.run('DELETE FROM testimonials WHERE id = ?', id);
    return res.json({ ok: true });
  }));

  router.delete('/testimonials', requireAdmin, asyncRoute(async (_req, res) => {
    await db.run('DELETE FROM testimonials');
    await db.run("INSERT INTO settings (key, value) VALUES ('initial_seed_done', '1') ON CONFLICT (key) DO UPDATE SET value = '1'");
    return res.json({ message: 'Semua testimoni berhasil dihapus permanen!' });
  }));

  // Member directory & block/unblock management
  router.get('/users', requireAdmin, asyncRoute(async (_req, res) => {
    const users = await db.all(`
      SELECT u.id, u.name, u.email, u.phone_wa, u.city, u.bank_name, u.is_blocked, u.created_at,
             (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
             (SELECT COUNT(*) FROM products p WHERE p.user_id = u.id) AS listing_count
      FROM users u
      ORDER BY u.id DESC
    `);
    res.json({
      users: users.map((u) => ({
        ...u,
        order_count: Number(u.order_count || 0),
        listing_count: Number(u.listing_count || 0),
      })),
    });
  }));

  router.patch('/users/:id', requireAdmin, asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM users WHERE id = ?', id);
    if (!existing) return res.status(404).json({ error: 'Member tidak ditemukan.' });
    const blocked = req.body?.is_blocked ? 1 : 0;
    await db.run('UPDATE users SET is_blocked = ? WHERE id = ?', blocked, id);
    return res.json({ ok: true, id, is_blocked: blocked });
  }));

  router.get('/orders', requireAdmin, asyncRoute(async (_req, res) => {
    const orders = await db.all(`
      SELECT o.*, p.title AS product_title, p.source_type AS product_source,
             p.seller_name, p.seller_wa, p.seller_bank_name, p.seller_bank_account
      FROM orders o
      JOIN products p ON p.id = o.product_id
      ORDER BY o.id DESC
    `);
    res.json({ orders });
  }));

  function optionalPayoutUpload(req, res, next) {
    if (req.is('multipart/form-data')) {
      return upload.single('payout_proof')(req, res, next);
    }
    return next();
  }

  router.patch('/orders/:code', requireAdmin, optionalPayoutUpload, asyncRoute(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const { status, courier, tracking_number, shipping_method } = req.body || {};
    const uploadedPayoutUrl = req.file ? await persistUploadedFile(req.file) : null;

    const result = await db.transaction(async (tx) => {
      const existing = await tx.get('SELECT * FROM orders WHERE order_code = ?', code);
      if (!existing) return { errorStatus: 404, error: 'Order tidak ditemukan.' };

      const nextStatus = status !== undefined ? String(status) : existing.status;
      if (!VALID_ORDER_STATUS.has(nextStatus)) {
        return { errorStatus: 400, error: 'Status order tidak valid.' };
      }

      const nextCourier = courier !== undefined ? String(courier).trim() : existing.courier;
      const nextTracking = tracking_number !== undefined ? String(tracking_number).trim() : existing.tracking_number;
      const nextMethod = shipping_method !== undefined ? String(shipping_method).trim() : existing.shipping_method;
      const nextPayoutProof = uploadedPayoutUrl || existing.payout_proof_url || '';

      // Idempotent stock restoration if transitioning into CANCELLED from non-CANCELLED
      if (nextStatus === 'CANCELLED' && existing.status !== 'CANCELLED') {
        const prod = await tx.get('SELECT * FROM products WHERE id = ?', existing.product_id);
        if (prod) {
          const restoredStock = Number(prod.stock) + 1;
          const restoredStatus = prod.status === 'RESERVED' ? 'APPROVED' : prod.status;
          await tx.run('UPDATE products SET stock = ?, status = ? WHERE id = ?', restoredStock, restoredStatus, prod.id);
        }
      }

      // Mark 0-stock product SOLD when order completes
      if (nextStatus === 'COMPLETED') {
        const prod = await tx.get('SELECT * FROM products WHERE id = ?', existing.product_id);
        if (prod && Number(prod.stock) === 0 && prod.status === 'RESERVED') {
          await tx.run("UPDATE products SET status = 'SOLD' WHERE id = ?", prod.id);
        }
      }

      await tx.run(
        `UPDATE orders
         SET status = ?, courier = ?, tracking_number = ?, shipping_method = ?,
             payout_proof_url = ?, updated_at = ?
         WHERE order_code = ?`,
        nextStatus, nextCourier, nextTracking, nextMethod, nextPayoutProof, new Date().toISOString(), code
      );

      const updated = await tx.get('SELECT * FROM orders WHERE order_code = ?', code);
      return { order: updated };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ error: result.error });
    }
    return res.json({ order: result.order });
  }));

  router.get('/settings', requireAdmin, asyncRoute(async (_req, res) => {
    res.json({ settings: await getSettingsMap(db) });
  }));

  router.put(
    '/settings',
    requireAdmin,
    (req, res, next) => settingsUpload.fields([
      { name: 'qris_image', maxCount: 1 },
      { name: 'bgm_file', maxCount: 1 },
    ])(req, res, next),
    asyncRoute(async (req, res) => {
      const allowedKeys = [
        'brand_name', 'company_name', 'bank_name', 'bank_account', 'bank_holder',
        'admin_wa', 'operating_hours', 'fee_low_percent', 'fee_high_percent',
        'fee_threshold', 'fee_min', 'interbank_fee', 'seller_fee_percent',
        'official_free_fee', 'bgm_enabled',
        'promo_banner', 'social_instagram', 'social_tiktok', 'social_youtube',
        'telegram_bot_token', 'telegram_chat_id',
      ];
      for (const k of allowedKeys) {
        if (req.body && req.body[k] !== undefined) {
          await db.run(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
            k,
            String(req.body[k]).trim()
          );
        }
      }
      if (req.files?.qris_image?.[0]) {
        const qrisUrl = await persistUploadedFile(req.files.qris_image[0]);
        await db.run(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
          'qris_image_url',
          qrisUrl
        );
      }
      if (req.files?.bgm_file?.[0]) {
        const bgmUrl = await persistUploadedFile(req.files.bgm_file[0]);
        await db.run(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
          'bgm_url',
          bgmUrl
        );
      }
      res.json({ settings: await getSettingsMap(db) });
    })
  );

  return router;
}
