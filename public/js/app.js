import { apiFetch, escHtml, formatRupiah, waLink, ORDER_STATUS_LABEL } from './api.js';

const state = {
  settings: null,
  products: [],
  user: null,
  userOrders: [],
  userListings: [],
  filters: {
    q: '',
    source_type: 'ALL',
    category: 'ALL',
    bike_type: 'ALL',
    condition: 'ALL',
    sort: 'newest',
  },
};

function openModal(id) {
  document.getElementById(id).classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  document.body.style.overflow = '';
}

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});
document.querySelectorAll('.modal-backdrop').forEach((bg) => {
  bg.addEventListener('click', (e) => {
    if (e.target === bg) closeModal(bg.id);
  });
});

async function loadCurrentUser() {
  try {
    const data = await apiFetch('/api/auth/me');
    state.user = data.user;
    state.userOrders = data.orders || [];
    state.userListings = data.listings || [];
  } catch {
    state.user = null;
    state.userOrders = [];
    state.userListings = [];
  }
  const btn = document.getElementById('btnOpenAccount');
  if (state.user) {
    const shortName = state.user.name.split(/\s+/)[0];
    btn.textContent = `Akun: ${shortName}`;
  } else {
    btn.textContent = 'Masuk / Daftar';
  }
}

function prefillSellForm() {
  if (!state.user) return;
  const f = document.getElementById('sellForm');
  if (!f) return;
  if (!f.seller_name.value) f.seller_name.value = state.user.name || '';
  if (!f.seller_wa.value) f.seller_wa.value = state.user.phone_wa || '';
  if (!f.location.value) f.location.value = state.user.city || '';
  if (!f.seller_bank_name.value) f.seller_bank_name.value = state.user.bank_name || '';
  if (!f.seller_bank_account.value) f.seller_bank_account.value = state.user.bank_account || '';
}

function openAccountModal(defaultMode = 'login') {
  const titleEl = document.getElementById('accountModalTitle');
  const body = document.getElementById('accountModalBody');

  if (!state.user) {
    titleEl.textContent = 'Masuk / Daftar Akun Member';
    body.innerHTML = `
      <div class="notice-box notice-emerald">
        <strong>100% Opsional:</strong> Melihat katalog &amp; beli barang tetap bisa langsung <strong>tanpa login</strong>. Punya akun cuma bikin alamat/rekening otomatis terisi &amp; riwayat transaksi Rekber tersimpan rapi.
      </div>
      <div style="display:flex;gap:8px;margin-bottom:16px;">
        <button class="tab-pill ${defaultMode === 'login' ? 'active' : ''}" id="accTabLogin">Masuk</button>
        <button class="tab-pill ${defaultMode === 'register' ? 'active' : ''}" id="accTabRegister">Daftar Akun Baru</button>
      </div>
      <div id="accAlert" class="form-alert"></div>
      <div id="accFormSlot"></div>
    `;
    const renderLogin = () => {
      document.getElementById('accTabLogin').classList.add('active');
      document.getElementById('accTabRegister').classList.remove('active');
      document.getElementById('accFormSlot').innerHTML = `
        <form id="memberLoginForm" class="form-grid" style="grid-template-columns:1fr;">
          <div class="form-group">
            <label>Email *</label>
            <input name="email" type="email" required placeholder="nama@email.com" />
          </div>
          <div class="form-group">
            <label>Password *</label>
            <input name="password" type="password" required placeholder="Minimal 6 karakter" />
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Masuk Akun</button>
        </form>
      `;
      document.getElementById('memberLoginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const alertEl = document.getElementById('accAlert');
        const fd = new FormData(e.target);
        try {
          await apiFetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') }),
          });
          await loadCurrentUser();
          openAccountModal();
        } catch (err) {
          alertEl.textContent = err.message;
          alertEl.className = 'form-alert error';
        }
      });
    };

    const renderRegister = () => {
      document.getElementById('accTabRegister').classList.add('active');
      document.getElementById('accTabLogin').classList.remove('active');
      document.getElementById('accFormSlot').innerHTML = `
        <form id="memberRegForm" class="form-grid">
          <div class="form-group">
            <label>Nama Lengkap *</label>
            <input name="name" required placeholder="Nama Anda" />
          </div>
          <div class="form-group">
            <label>Nomor WhatsApp *</label>
            <input name="phone_wa" required placeholder="0812xxxxxxxx" />
          </div>
          <div class="form-group">
            <label>Email *</label>
            <input name="email" type="email" required placeholder="nama@email.com" />
          </div>
          <div class="form-group">
            <label>Password (min 6 karakter) *</label>
            <input name="password" type="password" minlength="6" required />
          </div>
          <div class="form-group">
            <label>Kota Domisili (opsional)</label>
            <input name="city" placeholder="Contoh: Bekasi" />
          </div>
          <div class="form-group">
            <label>Bank Pencairan (opsional)</label>
            <input name="bank_name" placeholder="BCA / BRI / Mandiri" />
          </div>
          <div class="form-group full">
            <label>Alamat Pengiriman Default (opsional)</label>
            <input name="address" placeholder="Supaya checkout nanti langsung otomatis terisi" />
          </div>
          <div class="form-group full">
            <label>No. Rekening &amp; Atas Nama (opsional)</label>
            <input name="bank_account" placeholder="Supaya titip jual nanti langsung otomatis terisi" />
          </div>
          <div class="form-group full">
            <button type="submit" class="btn btn-primary" style="width:100%;">Daftar Akun Sekarang</button>
          </div>
        </form>
      `;
      document.getElementById('memberRegForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const alertEl = document.getElementById('accAlert');
        const fd = new FormData(e.target);
        try {
          await apiFetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(fd.entries())),
          });
          await loadCurrentUser();
          openAccountModal();
        } catch (err) {
          alertEl.textContent = err.message;
          alertEl.className = 'form-alert error';
        }
      });
    };

    document.getElementById('accTabLogin').addEventListener('click', renderLogin);
    document.getElementById('accTabRegister').addEventListener('click', renderRegister);
    if (defaultMode === 'register') renderRegister();
    else renderLogin();
  } else {
    const u = state.user;
    titleEl.textContent = `Akun Member — ${u.name}`;
    body.innerHTML = `
      <div class="calc-box" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
        <div>
          <strong style="font-size:16px;">${escHtml(u.name)}</strong> (${escHtml(u.email)})<br/>
          <span style="font-size:13px;color:var(--text-secondary);">WA: ${escHtml(u.phone_wa)} · ${escHtml(u.city || 'Kota belum diisi')} · Bank: ${escHtml(u.bank_name || '-')}</span>
        </div>
        <button class="btn btn-secondary btn-sm" id="btnMemberLogout">Keluar Akun</button>
      </div>

      <h3 style="font-family:var(--font-display);font-size:17px;margin:16px 0 8px;">Riwayat Pesanan Rekber Saya (${state.userOrders.length})</h3>
      ${state.userOrders.length ? `
        <div class="table-wrap" style="margin-bottom:16px;">
          <table>
            <thead><tr><th>Kode</th><th>Barang</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              ${state.userOrders.map((o) => `
                <tr>
                  <td><strong style="color:#b45309;font-family:var(--font-display);">${escHtml(o.order_code)}</strong></td>
                  <td>${escHtml(o.product_title)}</td>
                  <td>${formatRupiah(o.total_amount)}</td>
                  <td>${escHtml(ORDER_STATUS_LABEL[o.status] || o.status)}</td>
                  <td><button class="btn btn-ghost btn-sm btn-quick-track" data-code="${escHtml(o.order_code)}">Lacak</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : `<p style="font-size:13px;color:var(--text-secondary);margin-bottom:16px;">Belum ada pesanan Rekber di akun ini.</p>`}

      <h3 style="font-family:var(--font-display);font-size:17px;margin:16px 0 8px;">Barang Titip Jual Saya (${state.userListings.length})</h3>
      ${state.userListings.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Barang</th><th>Harga</th><th>Status Moderasi</th></tr></thead>
            <tbody>
              ${state.userListings.map((p) => `
                <tr>
                  <td><strong>${escHtml(p.title)}</strong></td>
                  <td>${formatRupiah(p.price)}</td>
                  <td><span class="badge badge-soft">${escHtml(p.status)}</span> ${p.reject_reason ? `<div style="font-size:12px;color:#dc2626;">${escHtml(p.reject_reason)}</div>` : ''}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : `<p style="font-size:13px;color:var(--text-secondary);">Belum ada barang titip jual. Klik <strong>+ Jual Barang</strong> untuk mulai jualan gratis potongan 0%!</p>`}
    `;

    document.getElementById('btnMemberLogout').addEventListener('click', async () => {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      await loadCurrentUser();
      closeModal('modalAccount');
    });

    body.querySelectorAll('.btn-quick-track').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal('modalAccount');
        document.getElementById('trackCodeInput').value = btn.dataset.code;
        openModal('modalTrack');
        trackOrder(btn.dataset.code);
      });
    });
  }

  openModal('modalAccount');
}

async function loadPublicSettings() {
  const { settings, stats } = await apiFetch('/api/settings/public');
  state.settings = settings;

  document.getElementById('statTx').textContent = String(stats.total_transactions ?? 0);
  document.getElementById('statDone').textContent = String(stats.completed_transactions ?? 0);
  document.getElementById('footerHours').textContent = `Jam Operasional: ${settings.operating_hours}`;
  document.getElementById('footerBankAcct').textContent = `${settings.bank_name} · ${settings.bank_account}`;
  document.getElementById('footerBankHolder').textContent = `a.n. ${settings.bank_holder}`;
  document.getElementById('sellMainBankName').textContent = settings.bank_name;

  const waHref = waLink(
    settings.admin_wa,
    `Halo Admin ${settings.brand_name} (${settings.company_name}), saya mau tanya soal katalog / rekber.`
  );
  document.getElementById('floatingWa').href = waHref;

  const sellerFeeText = settings.seller_fee_percent > 0
    ? `${settings.seller_fee_percent}%`
    : '0% (GRATIS sementara)';

  document.getElementById('feeSummaryBar').innerHTML = `
    <span><strong>Aturan Biaya Transparan:</strong> Stok Official AIS <strong>${settings.official_free_fee ? 'GRATIS Rekber' : 'Standar'}</strong> · Titip Jual Member <strong>${settings.fee_low_percent}%</strong> (&lt; ${formatRupiah(settings.fee_threshold)}, min ${formatRupiah(settings.fee_min)}) &amp; <strong>${settings.fee_high_percent}%</strong> (&ge; ${formatRupiah(settings.fee_threshold)}) · Potongan Penjual <strong>${sellerFeeText}</strong>.</span>
    <span>Pencairan Dana: <strong>Sesama ${escHtml(settings.bank_name)} Gratis</strong> / Beda Bank <strong>-${formatRupiah(settings.interbank_fee)}</strong> (ditanggung penerima).</span>
  `;

  const promoEl = document.getElementById('promoBannerBar');
  if (promoEl) {
    if (settings.promo_banner && settings.promo_banner.trim()) {
      promoEl.textContent = settings.promo_banner.trim();
      promoEl.style.display = 'block';
    } else {
      promoEl.style.display = 'none';
    }
  }

  const socEl = document.getElementById('footerSocials');
  if (socEl) {
    const links = [];
    if (settings.social_instagram) links.push(`<a href="${escHtml(settings.social_instagram)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Instagram</a>`);
    if (settings.social_tiktok) links.push(`<a href="${escHtml(settings.social_tiktok)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">TikTok</a>`);
    if (settings.social_youtube) links.push(`<a href="${escHtml(settings.social_youtube)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">YouTube</a>`);
    socEl.innerHTML = links.join('');
  }

  initPaddockBgm(settings);
}

let bgmInitialized = false;
function initPaddockBgm(settings) {
  if (bgmInitialized) return;
  bgmInitialized = true;
  const audio = document.getElementById('paddockBgm');
  const btn = document.getElementById('bgmToggle');
  const lbl = document.getElementById('bgmLabel');
  if (!audio || !btn || !settings.bgm_enabled || !settings.bgm_url) return;

  audio.src = settings.bgm_url;
  audio.volume = 0.25;
  btn.style.display = 'inline-flex';

  const syncUi = () => {
    const playing = !audio.paused && !audio.muted;
    btn.classList.toggle('playing', playing);
    lbl.textContent = playing ? 'Musik: ON' : 'Musik: OFF';
  };

  const userMuted = localStorage.getItem('ais_bgm_muted') === '1';

  const tryStart = async () => {
    if (localStorage.getItem('ais_bgm_muted') === '1') {
      syncUi();
      return;
    }
    try {
      await audio.play();
      syncUi();
      cleanupUnlock();
    } catch {
      syncUi();
    }
  };

  const unlockHandler = () => tryStart();
  const cleanupUnlock = () => {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  };

  if (!userMuted) {
    tryStart();
    window.addEventListener('pointerdown', unlockHandler, { passive: true });
    window.addEventListener('keydown', unlockHandler, { passive: true });
  } else {
    syncUi();
  }

  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    cleanupUnlock();
    if (audio.paused) {
      localStorage.setItem('ais_bgm_muted', '0');
      try { await audio.play(); } catch {}
    } else {
      audio.pause();
      localStorage.setItem('ais_bgm_muted', '1');
    }
    syncUi();
  });
}

async function loadProducts() {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(state.filters)) {
    if (v && v !== 'ALL') params.set(k, v);
  }
  const { products } = await apiFetch(`/api/products?${params.toString()}`);
  state.products = products;

  document.getElementById('catalogCount').textContent = `${products.length} Barang Tersedia`;
  const grid = document.getElementById('productGrid');

  if (!products.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px 20px;background:#ffffff;border:1px solid var(--border-subtle);border-radius:12px;color:var(--text-secondary);">Belum ada barang yang cocok dengan filter ini. Coba reset filter atau cari kata kunci lain.</div>`;
    return;
  }

  grid.innerHTML = products.map((p) => {
    const isReserved = p.status === 'RESERVED' || p.stock < 1;
    const srcBadge = p.source_type === 'OFFICIAL'
      ? '<span class="badge badge-official">Official AIS</span>'
      : '<span class="badge badge-member">Titip Jual Verified</span>';
    const rightBadge = isReserved
      ? '<span class="badge badge-reserved">Dibooking</span>'
      : `<span class="badge badge-soft">${escHtml(p.condition)}</span>`;

    return `
      <article class="product-card" data-id="${p.id}">
        <div class="product-media">
          <img src="${escHtml(p.image_url)}" alt="${escHtml(p.title)}" loading="lazy" />
          <div class="card-badges">
            ${srcBadge}
            ${rightBadge}
          </div>
        </div>
        <div class="product-body">
          <div class="product-meta-row">
            <span>${escHtml(p.category)}</span>
            <span>&bull;</span>
            <span>${escHtml(p.bike_type)}</span>
          </div>
          <h3 class="product-title">${escHtml(p.title)}</h3>
          <div class="product-price">${formatRupiah(p.price)}</div>
          <div class="product-foot">
            <span>${escHtml(p.location)}</span>
            <span>${isReserved ? 'Sedang Rekber' : `Stok: ${p.stock}`}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');

  grid.querySelectorAll('.product-card').forEach((card) => {
    card.addEventListener('click', () => openProductDetail(Number(card.dataset.id)));
  });
}

async function openProductDetail(id) {
  const { product: p } = await apiFetch(`/api/products/${id}`);
  const s = state.settings;
  const f = p.fee_preview;
  const isReserved = p.status !== 'APPROVED' || p.stock < 1;

  document.getElementById('detailModalTitle').textContent = p.source_type === 'OFFICIAL'
    ? 'Stok Resmi AIS Speed (CV Hasil USA)'
    : 'Barang Titip Jual Terverifikasi';

  const images = (Array.isArray(p.images) && p.images.length ? p.images : [p.image_url]).slice(0, 6);
  const prodUrl = `${window.location.origin}/?produk=${p.id}`;
  const askWaHref = waLink(
    s.admin_wa,
    `Halo Admin ${s.brand_name} (${s.company_name}), saya mau tanya / nego soal part ini:\n- Produk: ${p.title}\n- Harga: ${formatRupiah(p.price)}\n- Link: ${prodUrl}`
  );

  const body = document.getElementById('detailModalBody');
  body.innerHTML = `
    <div class="detail-grid">
      <div>
        <div class="detail-img" style="position:relative;cursor:zoom-in;" id="detailMainImgWrap" title="Klik untuk perbesar foto">
          <img id="detailMainImg" src="${escHtml(images[0])}" alt="${escHtml(p.title)}" />
          <span id="detailImgCounter" style="position:absolute;bottom:10px;right:10px;background:rgba(15,23,42,0.75);color:#fff;font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:999px;">
            ${images.length > 1 ? `1 / ${images.length} · Klik Zoom` : 'Klik Zoom'}
          </span>
        </div>
        ${images.length > 1 ? `
          <div id="detailThumbStrip" style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:8px;">
            ${images.map((url, idx) => `
              <button type="button" class="detail-thumb-btn" data-idx="${idx}" data-url="${escHtml(url)}" style="padding:0;border:2px solid ${idx === 0 ? '#dc2626' : '#e2e8f0'};border-radius:8px;overflow:hidden;background:#fff;cursor:pointer;aspect-ratio:1/1;">
                <img src="${escHtml(url)}" alt="Foto ${idx + 1}" style="width:100%;height:100%;object-fit:cover;display:block;" />
              </button>
            `).join('')}
          </div>
        ` : ''}
        <div class="notice-box notice-emerald" style="margin-top:12px;">
          <strong>Garansi Rekber CV Hasil USA:</strong> Uang Anda aman 100% di rekening resmi perusahaan. Penjual baru dibayar setelah barang diterima sesuai deskripsi.
        </div>
      </div>
      <div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          ${p.source_type === 'OFFICIAL'
            ? '<span class="badge badge-official">Official AIS Speed</span>'
            : '<span class="badge badge-member">Titip Jual Lolos Cek Admin</span>'}
          <span class="badge badge-soft">${escHtml(p.condition)}</span>
          <span class="badge badge-soft">${escHtml(p.bike_type)}</span>
        </div>
        <h3 style="font-family:var(--font-display);font-size:21px;margin-bottom:6px;color:var(--text-primary);">${escHtml(p.title)}</h3>
        <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">
          Penjual: <strong style="color:var(--text-primary);">${escHtml(p.seller_name)}</strong> · ${escHtml(p.location)} · Stok: <strong>${p.stock}</strong>
        </div>
        <p style="font-size:13.5px;color:var(--text-secondary);white-space:pre-line;">${escHtml(p.description)}</p>

        <div class="calc-box">
          <div class="calc-row">
            <span>Harga Barang</span>
            <strong>${formatRupiah(f.itemPrice)}</strong>
          </div>
          <div class="calc-row">
            <span>Biaya Rekber CV Hasil USA ${p.source_type === 'OFFICIAL' && s.official_free_fee ? '(Official Gratis)' : (f.itemPrice >= s.fee_threshold ? `(${s.fee_high_percent}%)` : `(${s.fee_low_percent}%, min ${formatRupiah(s.fee_min)})`)}</span>
            <strong>${f.escrowFee === 0 ? 'GRATIS (Rp0)' : formatRupiah(f.escrowFee)}</strong>
          </div>
          <div class="calc-row total">
            <span>Total Transfer Rekber</span>
            <span>${formatRupiah(f.totalAmount)}</span>
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:6px;">
            * Belum termasuk ongkir — tarif kurir (J&amp;T Cargo / JNE / dll.) disepakati bersama Admin via WA setelah order.
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;">
          ${isReserved
            ? `<button class="btn btn-secondary" disabled style="width:100%;opacity:0.65;cursor:not-allowed;">Barang Sedang Dibooking Pembeli Lain</button>`
            : `<button class="btn btn-primary" id="btnStartCheckout" style="width:100%;">Beli Aman via Rekber (${formatRupiah(f.totalAmount)})</button>`
          }
          <a href="${askWaHref}" target="_blank" rel="noopener" class="btn btn-emerald" style="width:100%;text-align:center;">
            Tanya Admin / Nego via WhatsApp
          </a>
        </div>
      </div>
    </div>
    <div id="checkoutContainer" style="margin-top:20px;"></div>
  `;

  openModal('modalDetail');

  const mainImg = document.getElementById('detailMainImg');
  const counterEl = document.getElementById('detailImgCounter');
  document.getElementById('detailMainImgWrap').addEventListener('click', () => {
    const lb = document.getElementById('imgLightbox');
    const target = document.getElementById('imgLightboxTarget');
    if (lb && target) {
      target.src = mainImg.src;
      lb.style.display = 'flex';
    }
  });

  body.querySelectorAll('.detail-thumb-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      mainImg.src = btn.dataset.url;
      counterEl.textContent = `${idx + 1} / ${images.length} · Klik Zoom`;
      body.querySelectorAll('.detail-thumb-btn').forEach((b) => {
        b.style.borderColor = Number(b.dataset.idx) === idx ? '#dc2626' : '#e2e8f0';
      });
    });
  });

  const btnCheckout = document.getElementById('btnStartCheckout');
  if (btnCheckout) {
    btnCheckout.addEventListener('click', () => renderCheckoutForm(p));
  }
}

function renderCheckoutForm(p) {
  const wrap = document.getElementById('checkoutContainer');
  const u = state.user;
  wrap.innerHTML = `
    <div style="border-top:1px solid var(--border-strong);padding-top:18px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <h3 style="font-family:var(--font-display);font-size:18px;">Data Pembeli &amp; Pilihan Pengiriman</h3>
        <span style="font-size:12px;color:var(--accent-emerald);font-weight:600;">${u ? `Auto-fill dari akun ${escHtml(u.name)}` : 'Langsung beli tanpa perlu login'}</span>
      </div>
      <div id="checkoutAlert" class="form-alert"></div>
      <form id="checkoutForm" class="form-grid">
        <div class="form-group">
          <label>Nama Lengkap Pembeli *</label>
          <input name="buyer_name" required value="${escHtml(u?.name || '')}" placeholder="Nama Anda" />
        </div>
        <div class="form-group">
          <label>Nomor WhatsApp Aktif *</label>
          <input name="buyer_wa" required value="${escHtml(u?.phone_wa || '')}" placeholder="0812xxxxxxxx" />
        </div>
        <div class="form-group">
          <label>Ekspedisi Pilihan *</label>
          <select name="courier">
            <option value="J&T Cargo">J&amp;T Cargo (Cocok Part Berat)</option>
            <option value="JNE Trucking (JTR)">JNE Trucking (JTR)</option>
            <option value="JNE Reguler">JNE Reguler</option>
            <option value="J&T Express">J&amp;T Express</option>
            <option value="SiCepat">SiCepat</option>
            <option value="Indah Cargo">Indah Cargo</option>
          </select>
        </div>
        <div class="form-group">
          <label>Metode Serah Paket Penjual *</label>
          <select name="shipping_method">
            <option value="DROP_OFF">Penjual Antar ke Gerai (Drop-off)</option>
            <option value="PICK_UP">Request Pick-Up Kurir ke Penjual</option>
          </select>
        </div>
        <div class="form-group full">
          <label>Alamat Pengiriman Lengkap *</label>
          <textarea name="buyer_address" rows="2" required placeholder="Jalan, RT/RW, Kecamatan, Kota, Kode Pos">${escHtml(u?.address || '')}</textarea>
        </div>
        <div class="form-group full">
          <label>Catatan (Ukuran Helm/Jaket, Tipe Motor, dll.)</label>
          <input name="notes" placeholder="Opsional — misal: ukuran L / motor NMAX 2022" />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary" style="width:100%;">Kunci Stok &amp; Buat Transaksi Rekber</button>
        </div>
      </form>
    </div>
  `;

  wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  document.getElementById('checkoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('checkoutAlert');
    alertEl.className = 'form-alert';
    const fd = new FormData(e.target);
    try {
      const data = await apiFetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: p.id,
          buyer_name: fd.get('buyer_name'),
          buyer_wa: fd.get('buyer_wa'),
          buyer_address: fd.get('buyer_address'),
          notes: fd.get('notes'),
          courier: fd.get('courier'),
          shipping_method: fd.get('shipping_method'),
        }),
      });
      loadProducts();
      loadPublicHistory();
      loadPublicSettings();
      if (state.user) loadCurrentUser();
      renderPaymentInstructions(data.order, data.payment, p);
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
  });
}

function renderPaymentInstructions(order, payment, product) {
  const body = document.getElementById('detailModalBody');
  const waConfirmUrl = waLink(
    payment.admin_wa,
    `Halo Admin AIS Speed (CV Hasil USA), saya sudah buat order Rekber:\nKode: ${order.order_code}\nBarang: ${product.title}\nTotal Transfer: ${formatRupiah(order.total_amount)}\nMohon info konfirmasi & ongkir ya Bos.`
  );

  body.innerHTML = `
    <div class="notice-box notice-emerald">
      <strong>Stok Berhasil Dikunci!</strong> Simpan kode tracking di bawah ini untuk memantau status Rekber Anda.
    </div>

    <div class="calc-box">
      <div class="calc-row">
        <span>Kode Transaksi Rekber</span>
        <strong style="font-family:var(--font-display);font-size:18px;color:#b45309;">${escHtml(order.order_code)}</strong>
      </div>
      <div class="calc-row">
        <span>Barang</span>
        <strong>${escHtml(product.title)}</strong>
      </div>
      <div class="calc-row total">
        <span>Total Transfer ke Rekber</span>
        <span>${formatRupiah(order.total_amount)}</span>
      </div>
    </div>

    <div class="bank-official-card" style="margin-bottom:16px;">
      <div style="font-size:12px;color:var(--text-secondary);">Transfer Resmi HANYA ke Rekening CV Hasil USA:</div>
      <div class="acct">${escHtml(payment.bank_name)} · ${escHtml(payment.bank_account)}</div>
      <div style="font-size:14px;font-weight:700;color:#b45309;">a.n. ${escHtml(payment.bank_holder)}</div>
      ${payment.qris_image_url ? `<div style="margin-top:12px;"><img src="${escHtml(payment.qris_image_url)}" alt="QRIS Resmi CV Hasil USA" style="max-width:220px;border-radius:8px;border:1px solid var(--border-strong);" /></div>` : ''}
    </div>

    <div id="proofAlert" class="form-alert"></div>
    <form id="proofForm" class="form-grid" style="margin-bottom:14px;">
      <div class="form-group full">
        <label>Upload Bukti Transfer (JPG/PNG/WEBP) *</label>
        <input type="file" name="proof" accept="image/jpeg,image/png,image/webp" required />
      </div>
      <div class="form-group full" style="display:flex;flex-direction:row;gap:10px;flex-wrap:wrap;">
        <button type="submit" class="btn btn-primary" style="flex:1;">Kirim Bukti Transfer</button>
        <a href="${waConfirmUrl}" target="_blank" rel="noopener" class="btn btn-emerald" style="flex:1;">Konfirmasi ke WA Admin</a>
      </div>
    </form>
  `;

  document.getElementById('proofForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('proofAlert');
    const fd = new FormData(e.target);
    try {
      const res = await apiFetch(`/api/orders/${order.order_code}/proof`, {
        method: 'POST',
        body: fd,
      });
      alertEl.textContent = res.message;
      alertEl.className = 'form-alert success';
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
  });
}

async function loadPublicHistory() {
  const data = await apiFetch('/api/orders/public-history');
  const sum = data.summary;
  const badge = document.getElementById('publicTxBadge');
  if (badge) {
    badge.textContent = `${sum.total_transactions} Total · ${sum.ongoing_transactions} Berjalan · ${sum.completed_transactions} Selesai`;
  }
  const box = document.getElementById('publicHistoryContainer');
  if (!box) return;

  if (!data.transactions.length) {
    box.innerHTML = `
      <div class="kpi-card" style="text-align:center;padding:32px 20px;">
        <div style="font-family:var(--font-display);font-size:18px;color:var(--text-primary);margin-bottom:6px;">Belum Ada Transaksi Tercatat (0)</div>
        <p style="font-size:13.5px;color:var(--text-secondary);max-width:560px;margin:0 auto;">
          Riwayat transaksi sengaja dimulai dari kosong agar 100% real &amp; transparan. Setiap transaksi Rekber baru akan langsung tercatat otomatis di sini.
        </p>
      </div>
    `;
    return;
  }

  box.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Kode Rekber</th>
            <th>Barang</th>
            <th>Pembeli</th>
            <th>Nominal</th>
            <th>Ekspedisi</th>
            <th>Status Real-Time</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${data.transactions.map((t) => `
            <tr>
              <td><strong style="font-family:var(--font-display);color:#b45309;">${escHtml(t.order_code)}</strong><br/><span style="font-size:11.5px;color:var(--text-muted);">${escHtml(String(t.created_at || '').slice(0, 16))}</span></td>
              <td>
                <strong>${escHtml(t.product_title)}</strong><br/>
                <span class="badge ${t.product_source === 'OFFICIAL' ? 'badge-official' : 'badge-member'}" style="margin-top:3px;">${t.product_source === 'OFFICIAL' ? 'Official AIS' : 'Titip Jual'}</span>
              </td>
              <td>${escHtml(t.buyer_name_masked)}</td>
              <td><strong>${formatRupiah(t.total_amount)}</strong></td>
              <td>${escHtml(t.courier || '-')}</td>
              <td><span class="badge badge-soft">${escHtml(ORDER_STATUS_LABEL[t.status] || t.status)}</span></td>
              <td><button class="btn btn-ghost btn-sm btn-pub-track" data-code="${escHtml(t.order_code)}">Lacak</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  box.querySelectorAll('.btn-pub-track').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('trackCodeInput').value = btn.dataset.code;
      openModal('modalTrack');
      trackOrder(btn.dataset.code);
    });
  });
}

async function loadTestimonials() {
  const { testimonials } = await apiFetch('/api/testimonials');
  const grid = document.getElementById('testiGrid');
  grid.innerHTML = testimonials.map((t) => `
    <div class="testi-card">
      <div class="testi-stars">${'★'.repeat(t.rating || 5)}</div>
      <p class="testi-text">"${escHtml(t.comment)}"</p>
      <div class="testi-author">
        <strong>${escHtml(t.buyer_name)} · ${escHtml(t.city)}</strong>
        <span>${escHtml(t.item_name)}</span><br/>
        <span style="color:#059669;font-weight:700;">Verified Rekber: ${escHtml(t.verified_code)}</span>
      </div>
    </div>
  `).join('');
}

async function trackOrder(code) {
  const alertEl = document.getElementById('trackAlert');
  const resultEl = document.getElementById('trackResult');
  alertEl.className = 'form-alert';
  resultEl.innerHTML = '';

  try {
    const { order: o } = await apiFetch(`/api/orders/${encodeURIComponent(code.trim().toUpperCase())}`);
    const steps = [
      { key: 'WAITING_PAYMENT', label: '1. Order Dibuat — Menunggu Pembayaran' },
      { key: 'PROOF_UPLOADED', label: '2. Bukti Transfer Diterima — Verifikasi Admin' },
      { key: 'FUNDS_HELD', label: '3. Dana Diamankan di Rekber CV Hasil USA' },
      { key: 'SHIPPED', label: '4. Barang Dikirim Ekspedisi' },
      { key: 'BUYER_CONFIRMED', label: '5. Pembeli Konfirmasi Aman — Proses Pencairan Admin' },
      { key: 'COMPLETED', label: '6. Selesai — Dana Cair ke Penjual' },
    ];
    const orderIdx = steps.findIndex((st) => st.key === o.status);

    resultEl.innerHTML = `
      <div class="calc-box">
        <div class="calc-row"><span>Kode Rekber</span><strong style="color:#b45309;font-family:var(--font-display);">${escHtml(o.order_code)}</strong></div>
        <div class="calc-row"><span>Barang</span><strong>${escHtml(o.product_title)}</strong></div>
        <div class="calc-row"><span>Pembeli</span><span>${escHtml(o.buyer_name_masked)} (${escHtml(o.buyer_wa_masked)})</span></div>
        <div class="calc-row"><span>Total Rekber</span><strong>${formatRupiah(o.total_amount)}</strong></div>
        <div class="calc-row"><span>Ekspedisi / Metode</span><span>${escHtml(o.courier || '-')} (${o.shipping_method === 'PICK_UP' ? 'Request Pick-Up' : 'Drop-off Gerai'})</span></div>
        <div class="calc-row"><span>Nomor Resi</span><strong>${escHtml(o.tracking_number || 'Menunggu pengiriman')}</strong></div>
        <div class="calc-row"><span>Status Saat Ini</span><strong style="color:#059669;">${escHtml(ORDER_STATUS_LABEL[o.status] || o.status)}</strong></div>
      </div>

      ${o.status === 'CANCELLED'
        ? `<div class="form-alert error">Transaksi ini dibatalkan / direfund oleh Admin AIS Speed.</div>`
        : `<div class="timeline">
            ${steps.map((st, idx) => {
              const cls = idx < orderIdx ? 'done' : idx === orderIdx ? 'current' : '';
              return `<div class="tl-item ${cls}"><span class="tl-dot"></span><span>${st.label}</span></div>`;
            }).join('')}
          </div>`
      }

      ${o.status === 'SHIPPED' ? `
        <div class="calc-box" style="border-color:#6ee7b7;background:#ecfdf5;">
          <h4 style="font-family:var(--font-display);margin-bottom:8px;color:#065f46;">Barang Sudah Sampai &amp; Sesuai?</h4>
          <p style="font-size:12.5px;color:#047857;margin-bottom:10px;">Masukkan <strong>4 digit terakhir nomor WA pembeli</strong> untuk verifikasi agar Admin AIS Speed bisa mencairkan dana ke penjual.</p>
          <div id="confirmAlert" class="form-alert"></div>
          <form id="buyerConfirmForm" style="display:flex;gap:10px;flex-wrap:wrap;">
            <input id="waLast4Input" maxlength="4" pattern="[0-9]{4}" required placeholder="4 digit akhir WA" style="width:170px;background:#ffffff;border:1px solid var(--border-strong);border-radius:8px;padding:9px 12px;" />
            <button type="submit" class="btn btn-emerald">Konfirmasi Barang Aman</button>
          </form>
        </div>
      ` : ''}
    `;

    const confirmForm = document.getElementById('buyerConfirmForm');
    if (confirmForm) {
      confirmForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cAlert = document.getElementById('confirmAlert');
        try {
          const res = await apiFetch(`/api/orders/${encodeURIComponent(o.order_code)}/confirm`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ wa_last4: document.getElementById('waLast4Input').value }),
          });
          cAlert.textContent = res.message;
          cAlert.className = 'form-alert success';
          setTimeout(() => trackOrder(o.order_code), 900);
        } catch (err) {
          cAlert.textContent = err.message;
          cAlert.className = 'form-alert error';
        }
      });
    }
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.className = 'form-alert error';
  }
}

// Event bindings
let searchTimer;
document.getElementById('searchInput').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.filters.q = e.target.value;
    loadProducts();
  }, 220);
});

document.querySelectorAll('.tab-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.filters.source_type = btn.dataset.source;
    loadProducts();
  });
});

['filterCategory', 'filterBike', 'filterCondition', 'filterSort'].forEach((id) => {
  const map = {
    filterCategory: 'category',
    filterBike: 'bike_type',
    filterCondition: 'condition',
    filterSort: 'sort',
  };
  document.getElementById(id).addEventListener('change', (e) => {
    state.filters[map[id]] = e.target.value;
    loadProducts();
  });
});

['btnOpenSell', 'btnHeroSell'].forEach((id) => {
  document.getElementById(id).addEventListener('click', () => {
    prefillSellForm();
    openModal('modalSell');
  });
});

['btnOpenTrack', 'btnHeroTrack', 'btnOpenTrackBottom'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', () => openModal('modalTrack'));
});

document.getElementById('btnOpenAccount').addEventListener('click', () => openAccountModal('login'));

document.getElementById('trackForm').addEventListener('submit', (e) => {
  e.preventDefault();
  trackOrder(document.getElementById('trackCodeInput').value);
});

document.getElementById('sellBankInput').addEventListener('input', (e) => {
  if (!state.settings) return;
  const val = e.target.value.trim().toLowerCase();
  const main = state.settings.bank_name.trim().toLowerCase();
  const notice = document.getElementById('sellBankNotice');
  if (val && val === main) {
    notice.className = 'notice-box notice-emerald';
    notice.innerHTML = `Mantap! Sesama bank <strong>${escHtml(state.settings.bank_name)}</strong> — pencairan dana <strong>GRATIS (Rp0)</strong> tanpa potongan transfer.`;
  } else if (val) {
    notice.className = 'notice-box';
    notice.innerHTML = `Rekening beda bank (${escHtml(e.target.value.trim().toUpperCase())} vs ${escHtml(state.settings.bank_name)}) — biaya transfer antarbank <strong>-${formatRupiah(state.settings.interbank_fee)}</strong> ditanggung penerima saat pencairan.`;
  }
});

const sellImagesInput = document.getElementById('sellImagesInput');
if (sellImagesInput) {
  sellImagesInput.addEventListener('change', (e) => {
    const strip = document.getElementById('sellImgPreviewStrip');
    const files = Array.from(e.target.files || []);
    if (files.length > 6) {
      alert('Maksimal 6 foto per produk. Hanya 6 foto pertama yang akan dipakai.');
    }
    const picked = files.slice(0, 6);
    strip.innerHTML = picked.map((f, idx) => `
      <div style="position:relative;width:64px;height:64px;border-radius:8px;overflow:hidden;border:1px solid var(--border-strong);">
        <img src="${URL.createObjectURL(f)}" style="width:100%;height:100%;object-fit:cover;" />
        <span style="position:absolute;bottom:2px;right:2px;background:rgba(15,23,42,0.75);color:#fff;font-size:10px;padding:1px 4px;border-radius:4px;">${idx + 1}</span>
      </div>
    `).join('');
  });
}

const imgLightbox = document.getElementById('imgLightbox');
if (imgLightbox) {
  const closeLb = () => { imgLightbox.style.display = 'none'; };
  imgLightbox.addEventListener('click', closeLb);
  document.getElementById('btnCloseLightbox')?.addEventListener('click', closeLb);
}

document.getElementById('sellForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const alertEl = document.getElementById('sellAlert');
  alertEl.className = 'form-alert';
  const fd = new FormData(e.target);
  const files = Array.from(sellImagesInput?.files || []);
  if (files.length > 6) {
    fd.delete('images');
    files.slice(0, 6).forEach((f) => fd.append('images', f));
  }
  try {
    const res = await apiFetch('/api/products/submit', { method: 'POST', body: fd });
    alertEl.textContent = res.message;
    alertEl.className = 'form-alert success';
    e.target.reset();
    const strip = document.getElementById('sellImgPreviewStrip');
    if (strip) strip.innerHTML = '';
    if (state.user) loadCurrentUser();
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.className = 'form-alert error';
  }
});

// Init
await Promise.all([loadPublicSettings(), loadCurrentUser()]);
await Promise.all([loadProducts(), loadPublicHistory(), loadTestimonials()]);

const deepProdId = new URLSearchParams(window.location.search).get('produk');
if (deepProdId && /^\d+$/.test(deepProdId)) {
  openProductDetail(Number(deepProdId)).catch(() => {});
}
