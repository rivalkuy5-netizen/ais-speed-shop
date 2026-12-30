import { apiFetch, escHtml, formatRupiah, waLink, ORDER_STATUS_LABEL } from './api.js';

const state = {
  tab: 'orders',
  summary: null,
  products: [],
  orders: [],
  settings: null,
};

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
  const [sumRes, prodRes, ordRes, setRes] = await Promise.all([
    apiFetch('/api/admin/summary'),
    apiFetch('/api/admin/products'),
    apiFetch('/api/admin/orders'),
    apiFetch('/api/admin/settings'),
  ]);
  state.summary = sumRes.summary;
  state.products = prodRes.products;
  state.orders = ordRes.orders;
  state.settings = setRes.settings;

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
  else if (state.tab === 'settings') renderSettingsTab(box);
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
            <th>Pembeli &amp; Penjual</th>
            <th>Rincian Dana &amp; Pencairan Bersih</th>
            <th>Bukti &amp; Pengiriman</th>
            <th>Status &amp; Aksi Admin</th>
          </tr>
        </thead>
        <tbody>
          ${state.orders.map((o) => `
            <tr>
              <td>
                <strong style="font-family:var(--font-display);color:#b45309;">${escHtml(o.order_code)}</strong><br/>
                <span>${escHtml(o.product_title)}</span><br/>
                <span class="badge ${o.product_source === 'OFFICIAL' ? 'badge-official' : 'badge-member'}" style="margin-top:4px;">${o.product_source}</span>
              </td>
              <td>
                <strong>Pembeli:</strong> ${escHtml(o.buyer_name)}<br/>
                <a href="${waLink(o.buyer_wa, `Halo ${o.buyer_name}, update pesanan ${o.order_code} di AIS Speed (CV Hasil USA).`)}" target="_blank" style="color:#059669;font-weight:700;">WA Pembeli (${escHtml(o.buyer_wa)})</a><br/>
                <span style="font-size:12px;color:var(--text-secondary);">${escHtml(o.buyer_address)}</span><br/>
                <hr style="border:0;border-top:1px solid var(--border-subtle);margin:6px 0;" />
                <strong>Penjual:</strong> ${escHtml(o.seller_name)}<br/>
                <a href="${waLink(o.seller_wa, `Halo ${o.seller_name}, order ${o.order_code} (${o.product_title}) di AIS Speed.`)}" target="_blank" style="color:#b45309;font-weight:700;">WA Penjual (${escHtml(o.seller_wa)})</a><br/>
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
                  ? `<a href="${escHtml(o.payment_proof_url)}" target="_blank" class="btn btn-secondary btn-sm" style="margin-bottom:8px;">Lihat Bukti Transfer</a>`
                  : `<span style="color:var(--text-muted);font-size:12px;">Belum upload bukti</span>`}
                <div style="margin-top:6px;">
                  <div style="font-size:12px;color:var(--text-secondary);">Metode: <strong>${o.shipping_method === 'PICK_UP' ? 'Request Pick-Up' : 'Drop-off Gerai'}</strong></div>
                  <input class="ord-courier" data-code="${escHtml(o.order_code)}" value="${escHtml(o.courier || '')}" placeholder="Kurir (J&T Cargo/JNE)" style="width:155px;margin-top:4px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px 8px;font-size:12px;" /><br/>
                  <input class="ord-resi" data-code="${escHtml(o.order_code)}" value="${escHtml(o.tracking_number || '')}" placeholder="Nomor Resi" style="width:155px;margin-top:4px;background:var(--bg-slate);border:1px solid var(--border-strong);border-radius:6px;padding:6px 8px;font-size:12px;" />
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

  box.querySelectorAll('.btn-save-order').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.dataset.code;
      const status = box.querySelector(`.ord-status[data-code="${code}"]`).value;
      const courier = box.querySelector(`.ord-courier[data-code="${code}"]`).value;
      const tracking_number = box.querySelector(`.ord-resi[data-code="${code}"]`).value;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        await apiFetch(`/api/admin/orders/${encodeURIComponent(code)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, courier, tracking_number }),
        });
        await refreshAll();
      } catch (err) {
        alert(err.message);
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
      await refreshAll();
    });
  });

  box.querySelectorAll('.btn-reject').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const reason = prompt('Alasan penolakan (opsional):', 'Foto kurang jelas / deskripsi tidak lengkap') || '';
      await apiFetch(`/api/admin/products/${btn.dataset.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED', reject_reason: reason }),
      });
      await refreshAll();
    });
  });
}

function renderCatalogTab(box) {
  box.innerHTML = `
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
          ${state.products.map((p) => `
            <tr>
              <td>
                <div style="display:flex;gap:10px;align-items:center;">
                  <img src="${escHtml(p.image_url)}" style="width:54px;height:42px;object-fit:cover;border-radius:6px;" />
                  <div>
                    <strong>${escHtml(p.title)}</strong><br/>
                    <span style="font-size:12px;color:#9ca3af;">${escHtml(p.category)} · ${escHtml(p.bike_type)}</span>
                  </div>
                </div>
              </td>
              <td><span class="badge ${p.source_type === 'OFFICIAL' ? 'badge-official' : 'badge-member'}">${p.source_type}</span></td>
              <td><input type="number" class="cat-price" data-id="${p.id}" value="${p.price}" style="width:120px;background:var(--bg-slate);border:1px solid var(--border-subtle);border-radius:6px;padding:6px;" /></td>
              <td><input type="number" class="cat-stock" data-id="${p.id}" value="${p.stock}" min="0" style="width:70px;background:var(--bg-slate);border:1px solid var(--border-subtle);border-radius:6px;padding:6px;" /></td>
              <td>
                <select class="cat-status" data-id="${p.id}" style="background:var(--bg-slate);border:1px solid var(--border-subtle);border-radius:6px;padding:6px;">
                  ${['APPROVED', 'PENDING', 'RESERVED', 'SOLD', 'REJECTED'].map((st) => `
                    <option value="${st}" ${p.status === st ? 'selected' : ''}>${st}</option>
                  `).join('')}
                </select>
              </td>
              <td style="white-space:nowrap;">
                <button class="btn btn-primary btn-sm btn-save-prod" data-id="${p.id}">Simpan</button>
                <button class="btn btn-ghost btn-sm btn-del-prod" data-id="${p.id}">Hapus</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  box.querySelectorAll('.btn-save-prod').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const price = Number(box.querySelector(`.cat-price[data-id="${id}"]`).value);
      const stock = Number(box.querySelector(`.cat-stock[data-id="${id}"]`).value);
      const status = box.querySelector(`.cat-status[data-id="${id}"]`).value;
      await apiFetch(`/api/admin/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price, stock, status }),
      });
      await refreshAll();
    });
  });

  box.querySelectorAll('.btn-del-prod').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Hapus barang ini dari katalog?')) return;
      await apiFetch(`/api/admin/products/${btn.dataset.id}`, { method: 'DELETE' });
      await refreshAll();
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
          <label>Foto Produk (JPG/PNG/WEBP)</label>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" />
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

  document.getElementById('addOfficialForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('addAlert');
    const fd = new FormData(e.target);
    try {
      await apiFetch('/api/admin/products', { method: 'POST', body: fd });
      alertEl.textContent = 'Stok resmi AIS Speed berhasil ditambahkan ke katalog!';
      alertEl.className = 'form-alert success';
      e.target.reset();
      await refreshAll();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'form-alert error';
    }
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

checkAuth();
