import { apiFetch, escHtml, formatRupiah, waLink, ORDER_STATUS_LABEL } from './api.js';

const state = {
  tab: 'orders',
  summary: null,
  products: [],
  orders: [],
  settings: null,
  testimonials: [],
  users: [],
  editKeepImages: [],
  catalogSearch: '',
  catalogSource: 'ALL',
  catalogStatus: 'ALL',
};

let toastTimer = null;
function showToast(msg, type = 'success') {
  const el = document.getElementById('adminToast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  el.style.background = type === 'error' ? '#dc2626' : '#059669';
  el.style.color = '#ffffff';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3200);
}

async function checkAuth() {
  try {
    await apiFetch('/api/admin/me');
    showDashboard();
  } catch {
    document.getElementById('loginSection').style.display = 'block';
    document.getElementById('dashboardSection').style.display = 'none';
    document.getElementById('btnLogout').style.display = 'none';
  }
}

async function showDashboard() {
  document.getElementById('loginSection').style.display = 'none';
  document.getElementById('dashboardSection').style.display = 'block';
  document.getElementById('btnLogout').style.display = 'inline-flex';
  await refreshAll();
}

async function refreshAll() {
  const [sumRes, prodRes, ordRes, setRes, testiRes, usersRes] = await Promise.all([
    apiFetch('/api/admin/summary'),
    apiFetch('/api/admin/products'),
    apiFetch('/api/admin/orders'),
    apiFetch('/api/admin/settings'),
    apiFetch('/api/admin/testimonials'),
    apiFetch('/api/admin/users'),
  ]);
  state.summary = sumRes.summary;
  state.products = prodRes.products;
  state.orders = ordRes.orders;
  state.settings = setRes.settings;
  state.testimonials = testiRes.testimonials || [];
  state.users = usersRes.users || [];

  renderKpis();
  renderTab();
}

function renderKpis() {
  const s = state.summary;
  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Omzet Official AIS Speed</div>
      <div class="kpi-val" style="color:#b45309;">${formatRupiah(s.officialRevenue)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Dana Member Ditahan Rekber</div>
      <div class="kpi-val" style="color:#059669;">${formatRupiah(s.memberEscrowHeld)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Estimasi Komisi Rekber</div>
      <div class="kpi-val">${formatRupiah(s.estimatedCommission)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Barang Menunggu ACC</div>
      <div class="kpi-val" style="color:${s.pendingListings > 0 ? '#dc2626' : '#111827'};">${s.pendingListings}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Order Rekber Aktif</div>
      <div class="kpi-val">${s.activeOrders}</div>
    </div>
  `;
}

function renderTab() {
  const box = document.getElementById('adminTabContent');
  if (state.tab === 'orders') renderOrdersTab(box);
  else if (state.tab === 'pending') renderPendingTab(box);
  else if (state.tab === 'catalog') renderCatalogTab(box);
  else if (state.tab === 'add') renderAddOfficialTab(box);
  else if (state.tab === 'users') renderUsersTab(box);
  else if (state.tab === 'testimonials') renderTestimonialsTab(box);
  else if (state.tab === 'settings') renderSettingsTab(box);
}

function openOrderInvoice(o) {
  const s = state.settings || {};
  const win = window.open('', '_blank', 'width=760,height=860');
  if (!win) return alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak invoice.');
  win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"/><title>Invoice Rekber ${escHtml(o.order_code)}</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;color:#111827;padding:28px;max-width:680px;margin:auto;}
    .head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #dc2626;padding-bottom:14px;margin-bottom:18px;}
    .head img{width:54px;height:54px;border-radius:10px;object-fit:cover;}
    .title{font-size:20px;font-weight:800;letter-spacing:0.5px;}
    .sub{font-size:12px;color:#4b5563;}
    .badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:700;font-size:12px;}
    table{width:100%;border-collapse:collapse;margin:14px 0;}
    th,td{padding:10px;border-bottom:1px solid #e5e7eb;text-align:left;font-size:13.5px;}
    .right{text-align:right;}
    .total{font-size:16px;font-weight:800;background:#f9fafb;}
    .box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;font-size:13px;margin-top:12px;}
    .print-btn{margin-top:18px;padding:10px 18px;background:#dc2626;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer;}
    @media print{.print-btn{display:none;}}
  </style></head><body>
    <div class="head">
      <div style="display:flex;gap:12px;align-items:center;">
        <img src="${window.location.origin}/assets/logo_ais_speed.jpg" alt="Logo"/>
        <div>
          <div class="title">AIS SPEED SHOP</div>
          <div class="sub">Rekening Bersama Resmi · Handled by ${escHtml(s.company_name || 'CV Hasil USA')}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-weight:800;color:#b45309;font-size:16px;">${escHtml(o.order_code)}</div>
        <div class="sub">${escHtml(o.created_at || '')}</div>
        <span class="badge">${escHtml(ORDER_STATUS_LABEL[o.status] || o.status)}</span>
      </div>
    </div>
    <div class="box">
      <strong>Pembeli:</strong> ${escHtml(o.buyer_name)} (${escHtml(o.buyer_wa)})<br/>
      <strong>Alamat:</strong> ${escHtml(o.buyer_address)}<br/>
      <strong>Penjual:</strong> ${escHtml(o.seller_name)} · Bank: ${escHtml(o.seller_bank_name)} ${escHtml(o.seller_bank_account)}<br/>
      <strong>Pengiriman:</strong> ${escHtml(o.courier || '-')} (${o.shipping_method === 'PICK_UP' ? 'Request Pick-Up' : 'Drop-off Gerai'}) · Resi: <strong>${escHtml(o.tracking_number || 'Belum diinput')}</strong>
    </div>
    <table>
      <thead><tr><th>Keterangan</th><th class="right">Nominal</th></tr></thead>
      <tbody>
        <tr><td>${escHtml(o.product_title)} (${o.product_source})</td><td class="right">${formatRupiah(o.item_price)}</td></tr>
        <tr><td>Biaya Rekber CV Hasil USA</td><td class="right">${formatRupiah(o.escrow_fee)}</td></tr>
        <tr class="total"><td>Total Dibayar Pembeli</td><td class="right">${formatRupiah(o.total_amount)}</td></tr>
        ${o.product_source === 'MEMBER' ? `
          <tr><td>Potongan Seller / Transfer Beda Bank</td><td class="right">-${formatRupiah((o.seller_fee || 0) + (o.interbank_fee || 0))}</td></tr>
          <tr class="total"><td>Dana Bersih Cair ke Penjual</td><td class="right" style="color:#059669;">${formatRupiah(o.seller_payout)}</td></tr>
        ` : ''}
      </tbody>
    </table>
    <div class="box">
      <strong>Rekening Resmi Rekber:</strong> ${escHtml(s.bank_name || 'BCA')} ${escHtml(s.bank_account || '')} a.n. ${escHtml(s.bank_holder || 'CV HASIL USA')}<br/>
      Dokumen ini adalah bukti transaksi resmi Rekening Bersama AIS Speed Shop (Handled by CV Hasil USA).
    </div>
    <button class="print-btn" onclick="window.print()">Cetak / Simpan PDF</button>
  </body></html>`);
  win.document.close();
}

function renderOrdersTab(box) {
  if (!state.orders.length) {
    box.innerHTML = `<div class="kpi-card">Belum ada transaksi Rekber.</div>`;
    return;
  }
  box.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Kode &amp; Barang</th>
            <th>Pembeli, Penjual &amp; WA 1-Klik</th>
            <th>Rincian Dana &amp; Pencairan</th>
            <th>Bukti Transfer, Cair &amp; Resi</th>
            <th>Status &amp; Aksi Admin</th>
          </tr>
        </thead>
        <tbody>
          ${state.orders.map((o) => `
            <tr>
              <td>
                <strong style="font-family:var(--font-display);color:#b45309;">${escHtml(o.order_code)}</strong><br/>
                <span>${escHtml(o.product_title)}</span><br/>
                <span class="badge ${o.product_source === 'OFFICIAL' ? 'badge-official' : 'badge-member'}" style="margin-top:4px;">${o.product_source}</span><br/>
                <button type="button" class="btn btn-ghost btn-sm btn-print-inv" data-code="${escHtml(o.order_code)}" style="margin-top:6px;">Cetak Invoice</button>
              </td>
              <td>
                <strong>Pembeli:</strong> ${escHtml(o.buyer_name)}<br/>
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;">
                  <a href="${waLink(o.buyer_wa, `Halo ${o.buyer_name}, dana pesanan ${o.order_code} (${o.product_title}) sudah kami terima di Rekber AIS Speed (CV Hasil USA). Barang segera diproses kirim ya!`)}" target="_blank" class="btn btn-ghost btn-sm" style="color:#059669;padding:3px 7px;font-size:11.5px;">WA Dana Masuk</a>
                  <a href="${waLink(o.buyer_wa, `Halo ${o.buyer_name}, pesanan ${o.order_code} (${o.product_title}) sudah DIKIRIM via ${o.courier || 'ekspedisi'} dengan resi: ${o.tracking_number || '-'}. Jika barang sudah sampai, silakan konfirmasi di website AIS Speed ya!`)}" target="_blank" class="btn btn-ghost btn-sm" style="color:#2563eb;padding:3px 7px;font-size:11.5px;">WA Kirim Resi</a>
                </div>
                <span style="font-size:12px;color:var(--text-secondary);">${escHtml(o.buyer_address)}</span><br/>
                <hr style="border:0;border-top:1px solid var(--border-subtle);margin:6px 0;" />
                <strong>Penjual:</strong> ${escHtml(o.seller_name)}<br/>
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;">
                  <a href="${waLink(o.seller_wa, `Halo ${o.seller_name}, order ${o.order_code} (${o.product_title}) sudah LUNAS di Rekber CV Hasil USA. Silakan kirim ke: ${o.buyer_name} — ${o.buyer_address} via ${o.courier || 'ekspedisi'} (${o.shipping_method}). Kirim foto resi ke sini ya!`)}" target="_blank" class="btn btn-ghost btn-sm" style="color:#b45309;padding:3px 7px;font-size:11.5px;">WA Suruh Kirim</a>
                  <a href="${waLink(o.seller_wa, `Halo ${o.seller_name}, pembeli sudah konfirmasi barang diterima untuk order ${o.order_code}. Dana bersih ${formatRupiah(o.seller_payout)} sudah kami cairkan ke ${o.seller_bank_name} ${o.seller_bank_account}. Terima kasih!`)}" target="_blank" class="btn btn-ghost btn-sm" style="color:#059669;padding:3px 7px;font-size:11.5px;">WA Dana Cair</a>
                </div>
                <span style="font-size:12px;color:var(--text-secondary);">Bank: ${escHtml(o.seller_bank_name)} · ${escHtml(o.seller_bank_account)}</span>
              </td>
              <td>
                Harga: <strong>${formatRupiah(o.item_price)}</strong><br/>
                Biaya Rekber: <strong>${formatRupiah(o.escrow_fee)}</strong><br/>
                Total Masuk: <strong style="color:#111827;">${formatRupiah(o.total_amount)}</strong><br/>
                ${o.product_source === 'MEMBER' ? `
                  <div style="margin-top:6px;padding:6px 8px;background:var(--bg-slate);border:1px solid var(--border-subtle);border-radius:6px;font-size:12px;">
                    Potongan Seller: -${formatRupiah(o.seller_fee)}<br/>
                    Beda Bank: ${o.interbank_fee > 0 ? `<span style="color:#dc2626;font-weight:600;">-${formatRupiah(o.interbank_fee)}</span>` : '<span style="color:#059669;font-weight:600;">Gratis (Sesama Bank)</span>'}<br/>
                    <strong style="color:#059669;">Cair ke Penjual: ${formatRupiah(o.seller_payout)}</strong>
                  </div>
                ` : '<div style="margin-top:6px;font-size:12px;color:#b45309;font-weight:600;">Stok Official (Masuk CV Hasil USA)</div>'}
              </td>
              <td>
                ${o.payment_proof_url
                  ? `<a href="${escHtml(o.payment_proof_url)}" target="_blank" class="btn btn-secondary btn-sm" style="margin-bottom:6px;">Lihat Bukti Bayar</a>`
                  : `<span style="color:var(--text-muted);font-size:12px;">Belum upload bukti bayar</span>`}
                ${o.payout_proof_url
                  ? `<br/><a href="${escHtml(o.payout_proof_url)}" target="_blank" class="btn btn-emerald btn-sm" style="margin-bottom:6px;">Lihat Bukti Cair</a>`
                  : ''}
                <div style="margin-top:6px;">
                  <div style="font-size:11.5px;color:var(--text-secondary);">Upload Bukti Cair (Opsional):</div>
                  <input type="file" class="ord-payout-proof" data-code="${escHtml(o.order_code)}" accept="image/jpeg,image/png,image/webp" style="width:170px;font-size:11px;margin:3px 0 6px;" />
                  <div style="font-size:12px;color:var(--text-secondary);">Metode: <strong>${o.shipping_method === 'PICK_UP' ? 'Request Pick-Up' : 'Drop-off Gerai'}</strong></div>
                  <input class="ord-courier" data-code="${escHtml(o.order_code)}" value="${escHtml(o.courier || '')}" placeholder="Kurir (J&T Cargo/JNE)" style="width:165px;margin-top:4px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px 8px;font-size:12px;" /><br/>
                  <input class="ord-resi" data-code="${escHtml(o.order_code)}" value="${escHtml(o.tracking_number || '')}" placeholder="Nomor Resi" style="width:165px;margin-top:4px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px 8px;font-size:12px;" />
                </div>
              </td>
              <td>
                <select class="ord-status" data-code="${escHtml(o.order_code)}" style="width:185px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:7px 8px;font-size:12px;margin-bottom:8px;">
                  ${Object.entries(ORDER_STATUS_LABEL).map(([val, lbl]) => `
                    <option value="${val}" ${o.status === val ? 'selected' : ''}>${lbl}</option>
                  `).join('')}
                </select><br/>
                <button class="btn btn-primary btn-sm btn-save-order" data-code="${escHtml(o.order_code)}">Simpan Update</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  box.querySelectorAll('.btn-print-inv').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ord = state.orders.find((x) => x.order_code === btn.dataset.code);
      if (ord) openOrderInvoice(ord);
    });
  });

  box.querySelectorAll('.btn-save-order').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.dataset.code;
      const status = box.querySelector(`.ord-status[data-code="${code}"]`).value;
      const courier = box.querySelector(`.ord-courier[data-code="${code}"]`).value;
      const tracking_number = box.querySelector(`.ord-resi[data-code="${code}"]`).value;
      const proofFile = box.querySelector(`.ord-payout-proof[data-code="${code}"]`)?.files?.[0];
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        if (proofFile) {
          const fd = new FormData();
          fd.append('status', status);
          fd.append('courier', courier);
          fd.append('tracking_number', tracking_number);
          fd.append('payout_proof', proofFile);
          await apiFetch(`/api/admin/orders/${encodeURIComponent(code)}`, {
            method: 'PATCH',
            body: fd,
          });
        } else {
          await apiFetch(`/api/admin/orders/${encodeURIComponent(code)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, courier, tracking_number }),
          });
        }
        showToast(`Order ${code} berhasil diperbarui!`);
        await refreshAll();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Simpan Update';
      }
    });
  });
}

function renderPendingTab(box) {
  const pending = state.products.filter((p) => p.status === 'PENDING');
  if (!pending.length) {
    box.innerHTML = `<div class="kpi-card">Semua barang titip jual member sudah beres dicek. Tidak ada antrean PENDING.</div>`;
    return;
  }
  box.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Foto &amp; Barang</th>
            <th>Detail &amp; Harga</th>
            <th>Penjual &amp; Bank Pencairan</th>
            <th>Aksi Moderasi</th>
          </tr>
        </thead>
        <tbody>
          ${pending.map((p) => `
            <tr>
              <td style="width:160px;">
                <img src="${escHtml(p.image_url)}" alt="${escHtml(p.title)}" style="width:140px;aspect-ratio:4/3;object-fit:cover;border-radius:8px;" />
              </td>
              <td>
                <strong>${escHtml(p.title)}</strong><br/>
                <span style="color:#f6c453;font-family:var(--font-display);font-size:16px;font-weight:700;">${formatRupiah(p.price)}</span><br/>
                <span style="font-size:12px;color:#9ca3af;">${escHtml(p.category)} · ${escHtml(p.bike_type)} · ${escHtml(p.condition)}</span>
                <p style="font-size:12.5px;margin-top:6px;color:#d1d5db;">${escHtml(p.description)}</p>
              </td>
              <td>
                <strong>${escHtml(p.seller_name)}</strong> (${escHtml(p.location)})<br/>
                <a href="${waLink(p.seller_wa, `Halo ${p.seller_name}, terkait pengajuan titip jual "${p.title}" di AIS Speed.`)}" target="_blank" style="color:#10b981;">WA: ${escHtml(p.seller_wa)}</a><br/>
                <span style="font-size:12px;color:#9ca3af;">Bank: ${escHtml(p.seller_bank_name)} · ${escHtml(p.seller_bank_account)}</span>
              </td>
              <td>
                <button class="btn btn-emerald btn-sm btn-approve" data-id="${p.id}" style="margin-bottom:6px;width:100%;">ACC Tayang</button><br/>
                <button class="btn btn-primary btn-sm btn-edit-prod" data-id="${p.id}" style="margin-bottom:6px;width:100%;">Edit Dulu</button><br/>
                <button class="btn btn-secondary btn-sm btn-reject" data-id="${p.id}" style="width:100%;">Tolak</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  box.querySelectorAll('.btn-approve').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch(`/api/admin/products/${btn.dataset.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'APPROVED' }),
      });
      showToast('Barang disetujui & tayang di katalog!');
      await refreshAll();
    });
  });

  box.querySelectorAll('.btn-edit-prod').forEach((btn) => {
    btn.addEventListener('click', () => openEditProductModal(Number(btn.dataset.id)));
  });

  box.querySelectorAll('.btn-reject').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const reason = prompt('Alasan penolakan (opsional):', 'Foto kurang jelas / deskripsi tidak lengkap') || '';
      await apiFetch(`/api/admin/products/${btn.dataset.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED', reject_reason: reason }),
      });
      showToast('Barang ditolak.', 'error');
      await refreshAll();
    });
  });
}

function renderEditGalleryStrip() {
  const strip = document.getElementById('editGalleryStrip');
  const countEl = document.getElementById('editGalleryCount');
  const fileInput = document.getElementById('editImagesInput');
  const newFiles = Array.from(fileInput?.files || []);
  const slotsLeft = Math.max(0, 6 - state.editKeepImages.length);
  const previewNew = newFiles.slice(0, slotsLeft);
  const totalCount = state.editKeepImages.length + previewNew.length;

  if (countEl) countEl.textContent = `${totalCount} / 6 foto`;
  if (!strip) return;

  const existingHtml = state.editKeepImages.map((url, idx) => `
    <div style="position:relative;width:72px;height:72px;border-radius:8px;overflow:hidden;border:2px solid ${idx === 0 ? '#dc2626' : 'var(--border-strong)'};">
      <img src="${escHtml(url)}" style="width:100%;height:100%;object-fit:cover;" />
      <button type="button" class="btn-rm-gallery-img" data-idx="${idx}" title="Hapus foto ini" style="position:absolute;top:2px;right:2px;background:rgba(220,38,38,0.9);color:#fff;border:0;width:20px;height:20px;border-radius:50%;font-size:13px;line-height:1;cursor:pointer;">&times;</button>
      <span style="position:absolute;bottom:2px;left:2px;background:rgba(15,23,42,0.75);color:#fff;font-size:10px;padding:1px 4px;border-radius:4px;">${idx === 0 ? 'Cover' : idx + 1}</span>
    </div>
  `).join('');

  const newHtml = previewNew.map((f, idx) => `
    <div style="position:relative;width:72px;height:72px;border-radius:8px;overflow:hidden;border:2px dashed #059669;">
      <img src="${URL.createObjectURL(f)}" style="width:100%;height:100%;object-fit:cover;" />
      <span style="position:absolute;bottom:2px;left:2px;background:#059669;color:#fff;font-size:9.5px;padding:1px 4px;border-radius:4px;">Baru ${idx + 1}</span>
    </div>
  `).join('');

  strip.innerHTML = existingHtml + newHtml || '<span style="font-size:12px;color:var(--text-muted);">Belum ada foto dipilih.</span>';

  strip.querySelectorAll('.btn-rm-gallery-img').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      state.editKeepImages.splice(idx, 1);
      renderEditGalleryStrip();
    });
  });
}

function openEditProductModal(productId) {
  const p = state.products.find((item) => item.id === productId);
  if (!p) return;
  const modal = document.getElementById('editProductModal');
  const form = document.getElementById('editProductForm');
  const alertEl = document.getElementById('editProdAlert');
  alertEl.className = 'form-alert';
  alertEl.textContent = '';

  form.reset();
  form.elements.id.value = p.id;
  form.elements.title.value = p.title || '';
  form.elements.category.value = p.category || 'Knalpot & Performa';
  form.elements.bike_type.value = p.bike_type || 'Universal';
  form.elements.condition.value = p.condition || 'Baru';
  form.elements.source_type.value = p.source_type || 'OFFICIAL';
  form.elements.price.value = p.price || 10000;
  form.elements.stock.value = p.stock ?? 0;
  form.elements.status.value = p.status || 'APPROVED';
  form.elements.location.value = p.location || '';
  form.elements.description.value = p.description || '';
  form.elements.seller_name.value = p.seller_name || '';
  form.elements.seller_wa.value = p.seller_wa || '';
  form.elements.seller_bank_name.value = p.seller_bank_name || '';
  form.elements.seller_bank_account.value = p.seller_bank_account || '';

  state.editKeepImages = Array.isArray(p.images) && p.images.length
    ? [...p.images].slice(0, 6)
    : (p.image_url ? [p.image_url] : []);
  renderEditGalleryStrip();
  document.getElementById('editModalTitle').textContent = `Edit Postingan #${p.id}`;

  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeEditProductModal() {
  const modal = document.getElementById('editProductModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

function renderCatalogTab(box) {
  const q = state.catalogSearch.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    if (state.catalogSource !== 'ALL' && p.source_type !== state.catalogSource) return false;
    if (state.catalogStatus !== 'ALL' && p.status !== state.catalogStatus) return false;
    if (q) {
      const hay = `${p.title} ${p.category} ${p.bike_type} ${p.seller_name} ${p.location}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  box.innerHTML = `
    <div class="kpi-card" style="margin-bottom:14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1;">
        <input id="catSearchInput" value="${escHtml(state.catalogSearch)}" placeholder="Cari judul, kategori, penjual..." style="min-width:220px;flex:1;max-width:320px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:8px;padding:8px 12px;font-size:13.5px;" />
        <select id="catSourceFilter" style="background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:8px;padding:8px 10px;font-size:13px;">
          <option value="ALL" ${state.catalogSource === 'ALL' ? 'selected' : ''}>Semua Sumber</option>
          <option value="OFFICIAL" ${state.catalogSource === 'OFFICIAL' ? 'selected' : ''}>OFFICIAL</option>
          <option value="MEMBER" ${state.catalogSource === 'MEMBER' ? 'selected' : ''}>MEMBER</option>
        </select>
        <select id="catStatusFilter" style="background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:8px;padding:8px 10px;font-size:13px;">
          <option value="ALL" ${state.catalogStatus === 'ALL' ? 'selected' : ''}>Semua Status</option>
          ${['APPROVED', 'PENDING', 'RESERVED', 'SOLD', 'REJECTED'].map((st) => `
            <option value="${st}" ${state.catalogStatus === st ? 'selected' : ''}>${st}</option>
          `).join('')}
        </select>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <span style="font-size:13px;color:var(--text-secondary);">Menampilkan <strong>${filtered.length}</strong> dari ${state.products.length} postingan</span>
        ${state.products.length ? '<button type="button" id="btnDelAllProducts" class="btn btn-ghost btn-sm" style="color:#dc2626;border:1px solid #fecaca;">Hapus Semua Katalog</button>' : ''}
      </div>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Barang</th>
            <th>Sumber</th>
            <th>Harga (Rp)</th>
            <th>Stok</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.length ? filtered.map((p) => `
            <tr>
              <td style="min-width:260px;">
                <div style="display:flex;gap:10px;align-items:flex-start;">
                  <img src="${escHtml(p.image_url)}" class="btn-edit-prod" data-id="${p.id}" style="width:62px;height:48px;object-fit:cover;border-radius:6px;border:1px solid var(--border-subtle);cursor:pointer;flex-shrink:0;" title="Klik untuk edit postingan" />
                  <div>
                    <strong class="btn-edit-prod" data-id="${p.id}" style="cursor:pointer;color:#111827;text-decoration:underline;text-decoration-color:#d1d5db;">${escHtml(p.title)}</strong><br/>
                    <span style="font-size:12px;color:var(--text-secondary);">${escHtml(p.category)} · ${escHtml(p.bike_type)} · ${escHtml(p.condition)}</span><br/>
                    <span style="font-size:11.5px;color:var(--text-muted);">${escHtml(p.location)}</span>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
                      <button type="button" class="btn btn-primary btn-sm btn-edit-prod" data-id="${p.id}">Edit Postingan</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-dup-prod" data-id="${p.id}">Duplikat</button>
                      <a href="/?produk=${p.id}" target="_blank" class="btn btn-ghost btn-sm">Lihat</a>
                      <button type="button" class="btn btn-ghost btn-sm btn-del-prod" data-id="${p.id}" style="color:#dc2626;">Hapus</button>
                    </div>
                  </div>
                </div>
              </td>
              <td><span class="badge ${p.source_type === 'OFFICIAL' ? 'badge-official' : 'badge-member'}">${p.source_type}</span></td>
              <td><input type="number" class="cat-price" data-id="${p.id}" value="${p.price}" style="width:118px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px;" /></td>
              <td><input type="number" class="cat-stock" data-id="${p.id}" value="${p.stock}" min="0" style="width:68px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px;" /></td>
              <td>
                <select class="cat-status" data-id="${p.id}" style="background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px;">
                  ${['APPROVED', 'PENDING', 'RESERVED', 'SOLD', 'REJECTED'].map((st) => `
                    <option value="${st}" ${p.status === st ? 'selected' : ''}>${st}</option>
                  `).join('')}
                </select>
              </td>
              <td style="white-space:nowrap;">
                <button type="button" class="btn btn-emerald btn-sm btn-save-prod" data-id="${p.id}" title="Simpan cepat harga, stok &amp; status">Simpan Cepat</button>
              </td>
            </tr>
          `).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:24px;">Tidak ada postingan yang cocok dengan filter.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;

  const searchInput = document.getElementById('catSearchInput');
  searchInput.addEventListener('input', (e) => {
    state.catalogSearch = e.target.value;
    renderCatalogTab(box);
    const nextInput = document.getElementById('catSearchInput');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    }
  });
  document.getElementById('catSourceFilter').addEventListener('change', (e) => {
    state.catalogSource = e.target.value;
    renderCatalogTab(box);
  });
  document.getElementById('catStatusFilter').addEventListener('change', (e) => {
    state.catalogStatus = e.target.value;
    renderCatalogTab(box);
  });

  document.getElementById('btnDelAllProducts')?.addEventListener('click', async () => {
    if (!confirm('Hapus SEMUA postingan katalog permanen? (Data yang sudah terhapus tidak akan muncul lagi)')) return;
    const res = await apiFetch('/api/admin/products', { method: 'DELETE' });
    showToast(res.message || 'Semua katalog berhasil dihapus permanen!');
    await refreshAll();
  });

  box.querySelectorAll('.btn-save-prod').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const price = Number(box.querySelector(`.cat-price[data-id="${id}"]`).value);
      const stock = Number(box.querySelector(`.cat-stock[data-id="${id}"]`).value);
      const status = box.querySelector(`.cat-status[data-id="${id}"]`).value;
      btn.disabled = true;
      try {
        await apiFetch(`/api/admin/products/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ price, stock, status }),
        });
        showToast('Harga, stok & status berhasil disimpan!');
        await refreshAll();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  box.querySelectorAll('.btn-edit-prod').forEach((btn) => {
    btn.addEventListener('click', () => openEditProductModal(Number(btn.dataset.id)));
  });

  box.querySelectorAll('.btn-dup-prod').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await apiFetch(`/api/admin/products/${btn.dataset.id}/duplicate`, { method: 'POST' });
        showToast('Postingan berhasil diduplikat! Klik Edit Lengkap untuk ubah detailnya.');
        await refreshAll();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  box.querySelectorAll('.btn-del-prod').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Hapus barang ini dari katalog?')) return;
      try {
        const res = await apiFetch(`/api/admin/products/${btn.dataset.id}`, { method: 'DELETE' });
        showToast(res.message || 'Barang berhasil dihapus dari katalog.');
        await refreshAll();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderAddOfficialTab(box) {
  box.innerHTML = `
    <div class="kpi-card" style="max-width:720px;">
      <h3 style="font-family:var(--font-display);font-size:20px;margin-bottom:14px;">Tambah Stok Resmi AIS Speed</h3>
      <div id="addAlert" class="form-alert"></div>
      <form id="addOfficialForm" class="form-grid">
        <div class="form-group full">
          <label>Nama Produk *</label>
          <input name="title" required placeholder="Contoh: Velg Forged AIS Pro Ring 17" />
        </div>
        <div class="form-group">
          <label>Kategori *</label>
          <select name="category">
            <option value="Knalpot & Performa">Knalpot &amp; Performa</option>
            <option value="Kaki-Kaki & Rem">Kaki-Kaki &amp; Rem</option>
            <option value="Sparepart Mesin">Sparepart Mesin</option>
            <option value="Helm & Apparel">Helm &amp; Apparel</option>
            <option value="Aksesoris">Aksesoris</option>
          </select>
        </div>
        <div class="form-group">
          <label>Tipe Motor *</label>
          <select name="bike_type">
            <option value="Universal">Universal</option>
            <option value="Matic">Matic</option>
            <option value="Sport / Naked">Sport / Naked</option>
            <option value="Bebek / Underbone">Bebek / Underbone</option>
            <option value="Trail / Supermoto">Trail / Supermoto</option>
          </select>
        </div>
        <div class="form-group">
          <label>Kondisi *</label>
          <select name="condition">
            <option value="Baru">Baru</option>
            <option value="Bekas Mulus">Bekas Mulus</option>
            <option value="Copotan Original">Copotan Original</option>
          </select>
        </div>
        <div class="form-group">
          <label>Harga (Rp) *</label>
          <input name="price" type="number" min="10000" required />
        </div>
        <div class="form-group">
          <label>Jumlah Stok *</label>
          <input name="stock" type="number" min="1" value="5" required />
        </div>
        <div class="form-group">
          <label>Lokasi Gudang / Workshop</label>
          <input name="location" value="Workshop AIS Speed, Bekasi" placeholder="Contoh: Workshop AIS Speed, Bekasi" />
        </div>
        <div class="form-group full">
          <label>Foto Produk (Maksimal 6 Foto — JPG/PNG/WEBP, maks 5MB/foto)</label>
          <input name="images" id="addOfficialImages" type="file" accept="image/jpeg,image/png,image/webp" multiple />
          <div id="addOfficialPreviewStrip" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;"></div>
        </div>
        <div class="form-group full">
          <label>Deskripsi Lengkap *</label>
          <textarea name="description" rows="3" required></textarea>
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary">Simpan &amp; Tayangkan Stok Official</button>
        </div>
      </form>
    </div>
  `;

  const addImgsInput = document.getElementById('addOfficialImages');
  addImgsInput.addEventListener('change', (e) => {
    const strip = document.getElementById('addOfficialPreviewStrip');
    const files = Array.from(e.target.files || []);
    if (files.length > 6) {
      showToast('Maksimal 6 foto per produk. Hanya 6 foto pertama yang dipakai.', 'error');
    }
    strip.innerHTML = files.slice(0, 6).map((f, idx) => `
      <div style="position:relative;width:68px;height:68px;border-radius:8px;overflow:hidden;border:1px solid var(--border-strong);">
        <img src="${URL.createObjectURL(f)}" style="width:100%;height:100%;object-fit:cover;" />
        <span style="position:absolute;bottom:2px;left:2px;background:rgba(15,23,42,0.75);color:#fff;font-size:10px;padding:1px 4px;border-radius:4px;">${idx === 0 ? 'Cover' : idx + 1}</span>
      </div>
    `).join('');
  });

  document.getElementById('addOfficialForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('addAlert');
    const fd = new FormData(e.target);
    const files = Array.from(addImgsInput.files || []);
    if (files.length > 6) {
      fd.delete('images');
      files.slice(0, 6).forEach((f) => fd.append('images', f));
    }
    try {
      await apiFetch('/api/admin/products', { method: 'POST', body: fd });
      alertEl.textContent = 'Stok resmi AIS Speed berhasil ditambahkan ke katalog!';
      alertEl.className = 'form-alert success';
      showToast('Stok resmi berhasil ditambahkan!');
      e.target.reset();
      document.getElementById('addOfficialPreviewStrip').innerHTML = '';
      await refreshAll();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
  });
}

function renderUsersTab(box) {
  if (!state.users.length) {
    box.innerHTML = `<div class="kpi-card">Belum ada member yang mendaftar akun. (Pembeli tetap bisa belanja tanpa login.)</div>`;
    return;
  }
  box.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Member</th>
            <th>WA &amp; Kota</th>
            <th>Aktivitas</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${state.users.map((u) => `
            <tr>
              <td>
                <strong>${escHtml(u.name)}</strong><br/>
                <span style="font-size:12px;color:var(--text-secondary);">${escHtml(u.email)}</span>
              </td>
              <td>
                <a href="${waLink(u.phone_wa, `Halo ${u.name}, dari Admin AIS Speed (CV Hasil USA).`)}" target="_blank" style="color:#059669;font-weight:700;">${escHtml(u.phone_wa)}</a><br/>
                <span style="font-size:12px;color:var(--text-secondary);">${escHtml(u.city || '-')} · Bank: ${escHtml(u.bank_name || '-')}</span>
              </td>
              <td>
                Order: <strong>${u.order_count}</strong> · Titip Jual: <strong>${u.listing_count}</strong>
              </td>
              <td>
                ${u.is_blocked
                  ? '<span class="badge" style="background:#fee2e2;color:#dc2626;">DIBLOKIR</span>'
                  : '<span class="badge badge-official" style="background:#dcfce7;color:#059669;">AKTIF</span>'}
              </td>
              <td>
                <button type="button" class="btn btn-sm ${u.is_blocked ? 'btn-emerald' : 'btn-secondary'} btn-toggle-block" data-id="${u.id}" data-blocked="${u.is_blocked ? '1' : '0'}">
                  ${u.is_blocked ? 'Aktifkan Kembali' : 'Blokir Member'}
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  box.querySelectorAll('.btn-toggle-block').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const nextBlocked = btn.dataset.blocked !== '1';
      if (!confirm(nextBlocked ? 'Blokir akun member ini agar tidak bisa login?' : 'Aktifkan kembali akun member ini?')) return;
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_blocked: nextBlocked }),
      });
      showToast(nextBlocked ? 'Member diblokir.' : 'Member diaktifkan kembali.');
      await refreshAll();
    });
  });
}

function renderTestimonialsTab(box) {
  box.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;align-items:start;">
      <div class="kpi-card">
        <h3 style="font-family:var(--font-display);font-size:18px;margin-bottom:10px;">Tambah Testimoni Pembeli</h3>
        <div id="testiAlert" class="form-alert"></div>
        <form id="addTestiForm" class="form-grid" style="grid-template-columns:1fr;">
          <div class="form-group">
            <label>Nama Pembeli *</label>
            <input name="buyer_name" required placeholder="Contoh: Raka Pratama" />
          </div>
          <div class="form-group">
            <label>Kota</label>
            <input name="city" placeholder="Contoh: Bandung" />
          </div>
          <div class="form-group">
            <label>Barang yang Dibeli</label>
            <input name="item_name" placeholder="Contoh: Knalpot Akrapovic R25" />
          </div>
          <div class="form-group">
            <label>Rating (1-5)</label>
            <select name="rating">
              <option value="5">★★★★★ (5)</option>
              <option value="4">★★★★☆ (4)</option>
              <option value="3">★★★☆☆ (3)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Isi Testimoni *</label>
            <textarea name="comment" rows="3" required placeholder="Pengalaman transaksi Rekber di AIS Speed..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary">Simpan Testimoni</button>
        </form>
      </div>

      <div class="kpi-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <h3 style="font-family:var(--font-display);font-size:18px;margin:0;">Testimoni Tayang (${state.testimonials.length})</h3>
          ${state.testimonials.length ? '<button type="button" id="btnDelAllTesti" class="btn btn-ghost btn-sm" style="color:#dc2626;border:1px solid #fecaca;">Hapus Semua</button>' : ''}
        </div>
        ${state.testimonials.length ? state.testimonials.map((t) => `
          <div style="padding:12px;border:1px solid var(--border-subtle);border-radius:10px;margin-bottom:10px;background:var(--bg-slate);display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
            <div>
              <strong>${escHtml(t.buyer_name)}</strong> <span style="font-size:12px;color:var(--text-secondary);">· ${escHtml(t.city)} · ${escHtml(t.item_name)}</span><br/>
              <span style="color:#f59e0b;font-size:13px;">${'★'.repeat(t.rating || 5)}</span>
              <p style="font-size:13px;margin-top:4px;color:var(--text-primary);">"${escHtml(t.comment)}"</p>
            </div>
            <button class="btn btn-ghost btn-sm btn-del-testi" data-id="${t.id}" style="color:#dc2626;">Hapus</button>
          </div>
        `).join('') : '<p style="font-size:13px;color:var(--text-secondary);">Belum ada testimoni.</p>'}
      </div>
    </div>
  `;

  document.getElementById('btnDelAllTesti')?.addEventListener('click', async () => {
    if (!confirm('Hapus SEMUA testimoni permanen?')) return;
    const res = await apiFetch('/api/admin/testimonials', { method: 'DELETE' });
    showToast(res.message || 'Semua testimoni berhasil dihapus permanen!');
    await refreshAll();
  });

  document.getElementById('addTestiForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('testiAlert');
    const fd = new FormData(e.target);
    try {
      await apiFetch('/api/admin/testimonials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyer_name: fd.get('buyer_name'),
          city: fd.get('city'),
          item_name: fd.get('item_name'),
          rating: Number(fd.get('rating')),
          comment: fd.get('comment'),
        }),
      });
      showToast('Testimoni baru berhasil ditambahkan!');
      e.target.reset();
      await refreshAll();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
  });

  box.querySelectorAll('.btn-del-testi').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Hapus testimoni ini?')) return;
      await apiFetch(`/api/admin/testimonials/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Testimoni dihapus.');
      await refreshAll();
    });
  });
}

function renderSettingsTab(box) {
  const s = state.settings;
  box.innerHTML = `
    <div class="kpi-card" style="max-width:760px;">
      <h3 style="font-family:var(--font-display);font-size:20px;margin-bottom:6px;">Pengaturan Rekening, QRIS &amp; Aturan Biaya Rekber</h3>
      <p style="font-size:13px;color:var(--text-secondary);margin-bottom:16px;">Semua perubahan di sini langsung aktif di katalog &amp; kalkulator checkout tanpa perlu ubah kode.</p>
      <div id="setAlert" class="form-alert"></div>
      <form id="settingsForm" class="form-grid">
        <div class="form-group">
          <label>Nama Bank Utama CV Hasil USA</label>
          <input name="bank_name" value="${escHtml(s.bank_name)}" required />
        </div>
        <div class="form-group">
          <label>No. Rekening Resmi</label>
          <input name="bank_account" value="${escHtml(s.bank_account)}" required />
        </div>
        <div class="form-group">
          <label>Atas Nama Rekening</label>
          <input name="bank_holder" value="${escHtml(s.bank_holder)}" required />
        </div>
        <div class="form-group">
          <label>Nomor WhatsApp Admin (format 628xxx)</label>
          <input name="admin_wa" value="${escHtml(s.admin_wa)}" required />
        </div>
        <div class="form-group full">
          <label>Upload / Ganti Gambar QRIS Resmi CV Hasil USA (Opsional)</label>
          <input name="qris_image" type="file" accept="image/jpeg,image/png,image/webp" />
          ${s.qris_image_url ? `<img src="${escHtml(s.qris_image_url)}" style="max-width:160px;margin-top:8px;border-radius:8px;border:1px solid var(--border-strong);" />` : ''}
        </div>
        <div class="form-group">
          <label>Biaya Rekber &lt; Batas (%)</label>
          <input name="fee_low_percent" type="number" step="0.5" value="${escHtml(s.fee_low_percent)}" required />
        </div>
        <div class="form-group">
          <label>Biaya Rekber &ge; Batas (%)</label>
          <input name="fee_high_percent" type="number" step="0.5" value="${escHtml(s.fee_high_percent)}" required />
        </div>
        <div class="form-group">
          <label>Batas Tier Harga (Rp)</label>
          <input name="fee_threshold" type="number" value="${escHtml(s.fee_threshold)}" required />
        </div>
        <div class="form-group">
          <label>Biaya Rekber Minimum (Rp)</label>
          <input name="fee_min" type="number" value="${escHtml(s.fee_min)}" required />
        </div>
        <div class="form-group">
          <label>Biaya Transfer Beda Bank (Rp)</label>
          <input name="interbank_fee" type="number" value="${escHtml(s.interbank_fee)}" required />
        </div>
        <div class="form-group">
          <label>Potongan Titip Jual Seller (%) — sementara 0%</label>
          <input name="seller_fee_percent" type="number" step="0.5" value="${escHtml(s.seller_fee_percent)}" required />
        </div>
        <div class="form-group full">
          <label>Stok Official AIS Speed Bebas Biaya Rekber?</label>
          <select name="official_free_fee">
            <option value="1" ${s.official_free_fee === '1' ? 'selected' : ''}>Ya — Stok Official Gratis Biaya Rekber (Rp0)</option>
            <option value="0" ${s.official_free_fee === '0' ? 'selected' : ''}>Tidak — Kenakan Biaya Rekber Standar</option>
          </select>
        </div>
        <div class="form-group">
          <label>Musik Backsound Website</label>
          <select name="bgm_enabled">
            <option value="1" ${s.bgm_enabled !== '0' ? 'selected' : ''}>Aktif (Putar Otomatis + Tombol Mute)</option>
            <option value="0" ${s.bgm_enabled === '0' ? 'selected' : ''}>Nonaktif (Matikan Musik)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Ganti Lagu Backsound (MP3/M4A/WAV, maks 10MB)</label>
          <input name="bgm_file" type="file" accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4" />
        </div>
        <div class="form-group full">
          <label>Banner Pengumuman / Promo Atas Website (kosongkan jika tidak perlu)</label>
          <input name="promo_banner" value="${escHtml(s.promo_banner || '')}" placeholder="Contoh: PROMO MINGGU INI — Gratis Biaya Rekber untuk Stok Official!" />
        </div>
        <div class="form-group">
          <label>Link Instagram Resmi (Opsional)</label>
          <input name="social_instagram" value="${escHtml(s.social_instagram || '')}" placeholder="https://instagram.com/aisspeedshop" />
        </div>
        <div class="form-group">
          <label>Link TikTok Resmi (Opsional)</label>
          <input name="social_tiktok" value="${escHtml(s.social_tiktok || '')}" placeholder="https://tiktok.com/@aisspeedshop" />
        </div>
        <div class="form-group full">
          <label>Link YouTube Resmi (Opsional)</label>
          <input name="social_youtube" value="${escHtml(s.social_youtube || '')}" placeholder="https://youtube.com/@aisspeedshop" />
        </div>
        <div class="form-group">
          <label>Telegram Bot Token (Notif Order Instan — Opsional)</label>
          <input name="telegram_bot_token" value="${escHtml(s.telegram_bot_token || '')}" placeholder="Dari @BotFather" />
        </div>
        <div class="form-group">
          <label>Telegram Chat ID Admin (Opsional)</label>
          <input name="telegram_chat_id" value="${escHtml(s.telegram_chat_id || '')}" placeholder="Contoh: 123456789" />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary">Simpan Pengaturan Toko</button>
        </div>
      </form>
    </div>

    <div class="kpi-card" style="max-width:760px;margin-top:20px;">
      <h3 style="font-family:var(--font-display);font-size:18px;margin-bottom:6px;">Keamanan: Ganti Password Admin</h3>
      <p style="font-size:13px;color:var(--text-secondary);margin-bottom:14px;">Wajib ganti password default sebelum website dipublikasikan ke Google.</p>
      <div id="pwAlert" class="form-alert"></div>
      <form id="changePwForm" class="form-grid">
        <div class="form-group">
          <label>Password Lama *</label>
          <input name="current_password" type="password" required />
        </div>
        <div class="form-group">
          <label>Password Baru (min 6 karakter) *</label>
          <input name="new_password" type="password" minlength="6" required />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-secondary">Ubah Password Admin</button>
        </div>
      </form>
    </div>
  `;

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('setAlert');
    const fd = new FormData(e.target);
    try {
      await apiFetch('/api/admin/settings', { method: 'PUT', body: fd });
      alertEl.textContent = 'Pengaturan rekening & biaya Rekber berhasil diperbarui!';
      alertEl.className = 'form-alert success';
      await refreshAll();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
  });

  document.getElementById('changePwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('pwAlert');
    const fd = new FormData(e.target);
    try {
      const res = await apiFetch('/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: fd.get('current_password'),
          new_password: fd.get('new_password'),
        }),
      });
      alertEl.textContent = res.message;
      alertEl.className = 'form-alert success';
      e.target.reset();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
  });
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const alertEl = document.getElementById('loginAlert');
  const fd = new FormData(e.target);
  try {
    await apiFetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: fd.get('username'),
        password: fd.get('password'),
      }),
    });
    await showDashboard();
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.className = 'form-alert error';
  }
});

document.getElementById('btnLogout').addEventListener('click', async () => {
  await apiFetch('/api/admin/logout', { method: 'POST' });
  checkAuth();
});

document.querySelectorAll('.admin-tabs .tab-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.admin-tabs .tab-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.tab = btn.dataset.tab;
    renderTab();
  });
});

document.getElementById('btnCloseEditModal').addEventListener('click', closeEditProductModal);
document.getElementById('btnCancelEditModal').addEventListener('click', closeEditProductModal);
document.getElementById('editProductModal').addEventListener('click', (e) => {
  if (e.target.id === 'editProductModal') closeEditProductModal();
});

document.getElementById('editImagesInput').addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  const slotsLeft = Math.max(0, 6 - state.editKeepImages.length);
  if (files.length > slotsLeft) {
    showToast(`Maksimal 6 foto total. Hanya ${slotsLeft} foto tambahan yang akan dimasukkan.`, 'error');
  }
  renderEditGalleryStrip();
});

document.getElementById('editProductForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const id = form.elements.id.value;
  const alertEl = document.getElementById('editProdAlert');
  const submitBtn = document.getElementById('btnSubmitEditProd');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Menyimpan...';
  try {
    const fd = new FormData(form);
    fd.delete('id');
    fd.delete('images');
    fd.append('keep_images', JSON.stringify(state.editKeepImages));
    const fileInput = document.getElementById('editImagesInput');
    const slotsLeft = Math.max(0, 6 - state.editKeepImages.length);
    const newFiles = Array.from(fileInput?.files || []).slice(0, slotsLeft);
    newFiles.forEach((f) => fd.append('images', f));

    await apiFetch(`/api/admin/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: fd,
    });
    closeEditProductModal();
    showToast('Postingan produk berhasil diperbarui!');
    await refreshAll();
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.className = 'form-alert error';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Simpan Perubahan';
  }
});

checkAuth();
