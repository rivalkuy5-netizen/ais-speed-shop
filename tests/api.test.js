import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { seedInitialData } from '../server/db.js';

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-speed-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadDir = path.join(tmpDir, 'uploads');
  const { app, db } = await createApp({ dbPath, databaseUrl: '', uploadDir, seed: true });
  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        server,
        db,
        tmpDir,
        close: () => new Promise((r) => {
          server.close(async () => {
            await db.close();
            fs.rmSync(tmpDir, { recursive: true, force: true });
            r();
          });
        }),
      });
    });
  });
}

async function loginAdmin(baseUrl) {
  const res = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'aisspeed2026' }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'expected session cookie');
  return cookie;
}

test('Review Focus 1: Double-buy on 1-of-1 MEMBER part atomically locks stock (201 then 409)', async () => {
  const ctx = await startTestServer();
  try {
    const listRes = await fetch(`${ctx.baseUrl}/api/products?source_type=MEMBER`);
    const { products } = await listRes.json();
    const target = products.find((p) => p.stock === 1 && p.status === 'APPROVED');
    assert.ok(target, 'expected a seeded MEMBER product with stock 1');

    const payload = {
      product_id: target.id,
      buyer_name: 'Buyer Satu',
      buyer_wa: '6281200001111',
      buyer_address: 'Jl. Raya Bogor No. 1',
      shipping_method: 'DROP_OFF',
      courier: 'J&T Cargo',
    };

    const [r1, r2] = await Promise.all([
      fetch(`${ctx.baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      fetch(`${ctx.baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, buyer_name: 'Buyer Dua' }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const prodRow = await ctx.db.get('SELECT stock, status FROM products WHERE id = ?', target.id);
    assert.equal(prodRow.stock, 0);
    assert.equal(prodRow.status, 'RESERVED');
  } finally {
    await ctx.close();
  }
});

test('Review Focus 2: Non-image upload is rejected with 400', async () => {
  const ctx = await startTestServer();
  try {
    const form = new FormData();
    form.append('title', 'Barang Test');
    form.append('category', 'Kaki-Kaki & Rem');
    form.append('bike_type', 'Matic');
    form.append('condition', 'Bekas Mulus');
    form.append('price', '600000');
    form.append('location', 'Jakarta');
    form.append('description', 'Deskripsi tes');
    form.append('seller_name', 'Tester');
    form.append('seller_wa', '628123456789');
    form.append('seller_bank_name', 'BRI');
    form.append('seller_bank_account', '11223344');
    form.append('image', new Blob(['<html>bad</html>'], { type: 'text/html' }), 'evil.html');

    const res = await fetch(`${ctx.baseUrl}/api/products/submit`, { method: 'POST', body: form });
    assert.equal(res.status, 400);
  } finally {
    await ctx.close();
  }
});

test('Review Focus 3 & 4 & 5: Full Rekber E2E lifecycle, masked PII, 4-digit WA confirm gate, and idempotent cancel stock restore', async () => {
  const ctx = await startTestServer();
  try {
    // 1. Member submits product with valid PNG image & different bank (BRI vs BCA)
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const form = new FormData();
    form.append('title', 'Knalpot Racing Copotan ZX25R');
    form.append('category', 'Knalpot & Performa');
    form.append('bike_type', 'Sport / Naked');
    form.append('condition', 'Bekas Mulus');
    form.append('price', '1000000');
    form.append('location', 'Bekasi');
    form.append('description', 'Mulus no penyok');
    form.append('seller_name', 'Rian Biker');
    form.append('seller_wa', '6281299998888');
    form.append('seller_bank_name', 'BRI');
    form.append('seller_bank_account', '9988776655');
    form.append('image', new Blob([tinyPng], { type: 'image/png' }), 'part.png');

    const submitRes = await fetch(`${ctx.baseUrl}/api/products/submit`, { method: 'POST', body: form });
    assert.equal(submitRes.status, 201);
    const submitted = await submitRes.json();
    assert.equal(submitted.product.status, 'PENDING');

    // Pending product must NOT appear in public catalog yet
    const pubBefore = await (await fetch(`${ctx.baseUrl}/api/products`)).json();
    assert.equal(pubBefore.products.some((p) => p.id === submitted.product.id), false);

    // 2. Admin approves product
    const adminCookie = await loginAdmin(ctx.baseUrl);
    const appRes = await fetch(`${ctx.baseUrl}/api/admin/products/${submitted.product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(appRes.status, 200);

    // 3. Buyer creates order -> 3% fee (30k), interbank fee 6500, seller payout 993500
    const ordRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: submitted.product.id,
        buyer_name: 'Agus Rider',
        buyer_wa: '6281377774321',
        buyer_address: 'Jl. Rahasia No. 99, Bandung',
        shipping_method: 'PICK_UP',
        courier: 'J&T Cargo',
      }),
    });
    assert.equal(ordRes.status, 201);
    const { order } = await ordRes.json();
    assert.equal(order.escrow_fee, 30000);
    assert.equal(order.interbank_fee, 6500);
    assert.equal(order.seller_payout, 993500);
    assert.equal(order.total_amount, 1030000);

    // 4. Public tracking masks PII
    const trackRes = await fetch(`${ctx.baseUrl}/api/orders/${order.order_code}`);
    assert.equal(trackRes.status, 200);
    const tracked = await trackRes.json();
    assert.equal(tracked.order.buyer_wa, undefined);
    assert.equal(tracked.order.buyer_address, undefined);
    assert.equal(tracked.order.seller_bank_account, undefined);
    assert.ok(tracked.order.buyer_wa_masked.endsWith('4321'));

    // 5. Buyer cannot confirm before SHIPPED (400)
    const earlyConfirm = await fetch(`${ctx.baseUrl}/api/orders/${order.order_code}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wa_last4: '4321' }),
    });
    assert.equal(earlyConfirm.status, 400);

    // 6. Buyer uploads payment proof -> PROOF_UPLOADED
    const proofForm = new FormData();
    proofForm.append('proof', new Blob([tinyPng], { type: 'image/png' }), 'bukti.png');
    const proofRes = await fetch(`${ctx.baseUrl}/api/orders/${order.order_code}/proof`, {
      method: 'POST',
      body: proofForm,
    });
    assert.equal(proofRes.status, 200);
    assert.equal((await proofRes.json()).order.status, 'PROOF_UPLOADED');

    // 7. Admin verifies funds -> FUNDS_HELD, then ships -> SHIPPED
    const holdRes = await fetch(`${ctx.baseUrl}/api/admin/orders/${order.order_code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'FUNDS_HELD' }),
    });
    assert.equal(holdRes.status, 200);

    const shipRes = await fetch(`${ctx.baseUrl}/api/admin/orders/${order.order_code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'SHIPPED', courier: 'J&T Cargo', tracking_number: 'JTC998877' }),
    });
    assert.equal(shipRes.status, 200);

    // 8. Wrong last 4 WA digits -> 403
    const badConfirm = await fetch(`${ctx.baseUrl}/api/orders/${order.order_code}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wa_last4: '0000' }),
    });
    assert.equal(badConfirm.status, 403);

    // 9. Right last 4 WA digits -> BUYER_CONFIRMED (not auto COMPLETED)
    const okConfirm = await fetch(`${ctx.baseUrl}/api/orders/${order.order_code}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wa_last4: '4321' }),
    });
    assert.equal(okConfirm.status, 200);
    assert.equal((await okConfirm.json()).order.status, 'BUYER_CONFIRMED');

    // 10. Test cancel & idempotent stock restore on another order
    const ord2Res = await fetch(`${ctx.baseUrl}/api/products?source_type=MEMBER`);
    const member2 = (await ord2Res.json()).products.find((p) => p.status === 'APPROVED' && p.stock === 1);
    assert.ok(member2);
    const cOrd = await (await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: member2.id,
        buyer_name: 'Cancel Test',
        buyer_wa: '6281111112222',
        buyer_address: 'Jakarta',
      }),
    })).json();
    assert.equal((await ctx.db.get('SELECT stock FROM products WHERE id = ?', member2.id)).stock, 0);

    // Cancel twice -> stock must restore to 1 (not 2!)
    await fetch(`${ctx.baseUrl}/api/admin/orders/${cOrd.order.order_code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    await fetch(`${ctx.baseUrl}/api/admin/orders/${cOrd.order.order_code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    const restored = await ctx.db.get('SELECT stock, status FROM products WHERE id = ?', member2.id);
    assert.equal(restored.stock, 1);
    assert.equal(restored.status, 'APPROVED');
  } finally {
    await ctx.close();
  }
});

test('Optional Member Account: register, login, auto-linked order & listing in /api/auth/me', async () => {
  const ctx = await startTestServer();
  try {
    const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Biker Member',
        email: 'biker@example.com',
        phone_wa: '6281234569999',
        city: 'Bekasi',
        address: 'Jl. Kalimalang No. 10',
        bank_name: 'BCA',
        bank_account: '111222333 a.n. Biker Member',
        password: 'password123',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = regRes.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);

    // Place order as logged-in member
    const prod = (await (await fetch(`${ctx.baseUrl}/api/products`)).json()).products[0];
    const ordRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        product_id: prod.id,
        buyer_name: 'Biker Member',
        buyer_wa: '6281234569999',
        buyer_address: 'Jl. Kalimalang No. 10',
      }),
    });
    assert.equal(ordRes.status, 201);

    // Check /api/auth/me returns profile and linked order
    const meRes = await fetch(`${ctx.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(meRes.status, 200);
    const me = await meRes.json();
    assert.equal(me.user.email, 'biker@example.com');
    assert.equal(me.orders.length, 1);
  } finally {
    await ctx.close();
  }
});

test('Production SEO & Security: /health, /robots.txt, dynamic /sitemap.xml, and admin change-password', async () => {
  const ctx = await startTestServer();
  try {
    const h = await fetch(`${ctx.baseUrl}/health`);
    assert.equal(h.status, 200);
    assert.equal((await h.json()).ok, true);

    const robots = await (await fetch(`${ctx.baseUrl}/robots.txt`)).text();
    assert.ok(robots.includes('Disallow: /admin'));
    assert.ok(robots.includes('Sitemap:'));

    const sitemap = await (await fetch(`${ctx.baseUrl}/sitemap.xml`)).text();
    assert.ok(sitemap.includes('<urlset'));
    assert.ok(sitemap.includes('/?produk='));

    const cookie = await loginAdmin(ctx.baseUrl);
    const badPw = await fetch(`${ctx.baseUrl}/api/admin/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ current_password: 'wrong', new_password: 'newpassword123' }),
    });
    assert.equal(badPw.status, 403);

    const okPw = await fetch(`${ctx.baseUrl}/api/admin/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ current_password: 'aisspeed2026', new_password: 'newpassword123' }),
    });
    assert.equal(okPw.status, 200);

    const relogin = await fetch(`${ctx.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'newpassword123' }),
    });
    assert.equal(relogin.status, 200);
  } finally {
    await ctx.close();
  }
});

test('Public Transaction History starts empty (0) and reflects real masked transactions live', async () => {
  const ctx = await startTestServer();
  try {
    const emptyRes = await fetch(`${ctx.baseUrl}/api/orders/public-history`);
    assert.equal(emptyRes.status, 200);
    const emptyData = await emptyRes.json();
    assert.equal(emptyData.summary.total_transactions, 0);
    assert.equal(emptyData.transactions.length, 0);

    // Create 1 real order
    const prod = (await (await fetch(`${ctx.baseUrl}/api/products`)).json()).products[0];
    const ordRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: prod.id,
        buyer_name: 'Rizky Pratama',
        buyer_wa: '6281234567890',
        buyer_address: 'Jl. Rahasia 123',
      }),
    });
    assert.equal(ordRes.status, 201);

    const afterRes = await fetch(`${ctx.baseUrl}/api/orders/public-history`);
    const afterData = await afterRes.json();
    assert.equal(afterData.summary.total_transactions, 1);
    assert.equal(afterData.summary.ongoing_transactions, 1);
    assert.equal(afterData.transactions.length, 1);
    assert.equal(afterData.transactions[0].buyer_name, undefined);
    assert.ok(afterData.transactions[0].buyer_name_masked.includes('*'));
  } finally {
    await ctx.close();
  }
});

test('Admin full product edit (multipart + image), duplicate, and testimonials CRUD', async () => {
  const ctx = await startTestServer();
  try {
    // Admin login
    const loginRes = await fetch(`${ctx.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'aisspeed2026' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    // Full multipart edit of seeded product #1 including image replacement
    const fd = new FormData();
    fd.append('title', 'Knalpot Racing Custom Edited');
    fd.append('category', 'Sparepart Mesin');
    fd.append('bike_type', 'Matic');
    fd.append('condition', 'Bekas Mulus');
    fd.append('source_type', 'MEMBER');
    fd.append('price', '750000');
    fd.append('stock', '3');
    fd.append('status', 'APPROVED');
    fd.append('location', 'Bandung');
    fd.append('description', 'Deskripsi baru hasil edit lengkap.');
    fd.append('seller_name', 'Bos Rival');
    fd.append('image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'edited.png');

    const editRes = await fetch(`${ctx.baseUrl}/api/admin/products/1`, {
      method: 'PATCH',
      headers: { Cookie: cookie },
      body: fd,
    });
    assert.equal(editRes.status, 200);
    const edited = (await editRes.json()).product;
    assert.equal(edited.title, 'Knalpot Racing Custom Edited');
    assert.equal(edited.category, 'Sparepart Mesin');
    assert.equal(edited.bike_type, 'Matic');
    assert.equal(edited.condition, 'Bekas Mulus');
    assert.equal(edited.source_type, 'MEMBER');
    assert.equal(edited.price, 750000);
    assert.equal(edited.location, 'Bandung');
    assert.equal(edited.seller_name, 'Bos Rival');
    assert.ok(edited.image_url.startsWith('/uploads/'));

    // Duplicate product #1
    const dupRes = await fetch(`${ctx.baseUrl}/api/admin/products/1/duplicate`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(dupRes.status, 201);
    const dup = (await dupRes.json()).product;
    assert.ok(dup.title.includes('(Salinan)'));
    assert.notEqual(dup.id, 1);

    // Add & delete testimonial
    const addTesti = await fetch(`${ctx.baseUrl}/api/admin/testimonials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ buyer_name: 'Dimas', city: 'Jakarta', item_name: 'Knalpot CBR 250RR', rating: 5, comment: 'Rekber super aman!' }),
    });
    assert.equal(addTesti.status, 201);
    const testi = (await addTesti.json()).testimonial;
    assert.equal(testi.buyer_name, 'Dimas');

    const delTesti = await fetch(`${ctx.baseUrl}/api/admin/testimonials/${testi.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    assert.equal(delTesti.status, 200);
  } finally {
    await ctx.close();
  }
});

test('Multi-photo gallery (up to 6 photos), edit keep_images, and member block/unblock', async () => {
  const ctx = await startTestServer();
  try {
    const loginRes = await fetch(`${ctx.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'aisspeed2026' }),
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    // Upload 6 photos on new official product
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fd = new FormData();
    fd.append('title', 'Velg Forged 6 Foto Test');
    fd.append('category', 'Kaki-Kaki & Rem');
    fd.append('bike_type', 'Sport / Naked');
    fd.append('condition', 'Baru');
    fd.append('price', '4500000');
    fd.append('stock', '2');
    fd.append('description', 'Velg forged lengkap 6 sudut foto.');
    for (let i = 1; i <= 6; i++) {
      fd.append('images', new Blob([pngBytes], { type: 'image/png' }), `velg_${i}.png`);
    }

    const createRes = await fetch(`${ctx.baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: fd,
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).product;
    assert.equal(created.images.length, 6);

    // Edit gallery: keep 3 existing + add 1 new = 4 total
    const editFd = new FormData();
    editFd.append('keep_images', JSON.stringify(created.images.slice(0, 3)));
    editFd.append('images', new Blob([pngBytes], { type: 'image/png' }), 'velg_extra.png');
    const editRes = await fetch(`${ctx.baseUrl}/api/admin/products/${created.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookie },
      body: editFd,
    });
    assert.equal(editRes.status, 200);
    const edited = (await editRes.json()).product;
    assert.equal(edited.images.length, 4);

    // Register a member, then block them via admin API
    const reg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Oknum Test',
        email: 'oknum@example.com',
        phone_wa: '081200001111',
        password: 'password123',
      }),
    });
    assert.equal(reg.status, 201);
    const member = (await reg.json()).user;

    const usersRes = await fetch(`${ctx.baseUrl}/api/admin/users`, { headers: { Cookie: cookie } });
    assert.equal(usersRes.status, 200);
    const users = (await usersRes.json()).users;
    assert.ok(users.some((u) => u.id === member.id));

    const blockRes = await fetch(`${ctx.baseUrl}/api/admin/users/${member.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ is_blocked: true }),
    });
    assert.equal(blockRes.status, 200);

    const blockedLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'oknum@example.com', password: 'password123' }),
    });
    assert.equal(blockedLogin.status, 403);
  } finally {
    await ctx.close();
  }
});

test('Deleted catalog and testimonials stay permanently deleted across server restarts', async () => {
  const ctx = await startTestServer();
  try {
    const loginRes = await fetch(`${ctx.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'aisspeed2026' }),
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const delProds = await fetch(`${ctx.baseUrl}/api/admin/products`, { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal(delProds.status, 200);
    const delTesti = await fetch(`${ctx.baseUrl}/api/admin/testimonials`, { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal(delTesti.status, 200);

    // Simulate Render Free waking up & calling seedInitialData again
    await seedInitialData(ctx.db);

    const prods = await (await fetch(`${ctx.baseUrl}/api/products`)).json();
    const testi = await (await fetch(`${ctx.baseUrl}/api/testimonials`)).json();
    assert.equal(prods.products.length, 0);
    assert.equal(testi.testimonials.length, 0);
  } finally {
    await ctx.close();
  }
});
