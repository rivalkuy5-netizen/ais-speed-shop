# Panduan Publikasi AIS Speed Shop (Handled by CV Hasil USA) ke Google

Website **AIS Speed Shop** sudah 100% dilengkapi pondasi SEO & produksi:
- `GET /robots.txt` (izinkan Googlebot, lindungi `/admin`)
- `GET /sitemap.xml` (otomatis daftar seluruh produk aktif untuk Google)
- Deep-link produk `/?produk=<id>`
- Meta SEO, Open Graph (preview WhatsApp/IG/Facebook), dan Schema JSON-LD `AutoPartsStore`
- `Dockerfile`, `render.yaml`, `GET /health`, dan fitur **Ganti Password Admin**

---

## Langkah 1 — Upload Proyek ke GitHub
1. Buat repository baru di GitHub (misal `ais-speed-shop`).
2. Ekstrak file `ais-speed-shop-production-ready.zip` lalu push ke GitHub (atau upload langsung).

## Langkah 2 — Deploy Online 24 Jam (Pilih Salah Satu)
### Opsi A: Railway.app / Render.com (Paling Mudah)
1. Daftar di [render.com](https://render.com) atau [railway.app](https://railway.app) pakai akun GitHub.
2. Pilih **New Web Service** → pilih repo `ais-speed-shop` → runtime otomatis terdeteksi **Docker** (`Dockerfile` sudah siap).
3. Tambahkan Persistent Disk/Volume di folder `/app/data` dan `/app/uploads` agar database SQLite & foto upload tetap aman saat restart.
4. Set Environment Variable:
   - `SITE_URL=https://domain-bos.id` (ganti dengan domain asli Bos nanti)
5. Klik **Deploy** → dalam 2 menit website sudah online dengan HTTPS!

### Opsi B: VPS Indonesia (Niagahoster / BiznetGio / DomaiNesia — ~Rp50rb/bln)
```bash
# Di VPS Ubuntu 24.04 dengan Node.js 22:
npm install --omit=dev
PORT=3456 SITE_URL=https://domain-bos.id node server/index.js
```
Gunakan `pm2` + Nginx reverse proxy + Certbot SSL agar berjalan 24 jam penuh.

## Langkah 3 — Sambungkan Domain Resmi (Biar Makin Dipercaya)
1. Beli domain `.id` / `.com` (misal `aisspeedshop.id` atau `aisspeed.com`) di DomaiNesia / Niagahoster / Rumahweb.
2. Arahkan DNS **CNAME / A Record** ke hosting Render/Railway/VPS Bos, aktifkan SSL gembok hijau (`https://`).

## Langkah 4 — Wajib Sebelum Promosi!
1. Login ke `https://domain-bos.id/admin` (`admin` / `aisspeed2026`).
2. Masuk tab **Pengaturan Rekening & Biaya**:
   - **Ganti Password Admin** ke password rahasia Bos!
   - Isi **No. Rekening Resmi CV Hasil USA**, **Upload QRIS**, dan **Nomor WA Admin** asli Bos.

## Langkah 5 — Daftarkan ke Google Search (Agar Muncul di Pencarian Google)
1. Buka [Google Search Console](https://search.google.com/search-console).
2. Klik **Add Property** → masukkan `https://domain-bos.id` → verifikasi kepemilikan DNS/HTML.
3. Di menu kiri klik **Sitemaps** → masukkan:
   ```
   sitemap.xml
   ```
   lalu klik **Submit**.
4. Dalam 1–7 hari, halaman utama & seluruh katalog sparepart **AIS Speed Shop by CV Hasil USA** otomatis terindeks dan bisa dicari di Google!
