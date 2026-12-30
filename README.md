# AIS Speed Shop — Handled by CV Hasil USA

Marketplace jual-beli **sparepart motor & apparel riding** dengan sistem **Rekber (Rekening Bersama) resmi oleh CV Hasil USA**.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/rivalkuy5-netizen/ais-speed-shop)

## Fitur Utama
- **Katalog Otomotif & Filter Lengkap:** Official AIS Speed + Titip Jual Member terkurasi (filter kategori, tipe motor, kondisi, pencarian instan).
- **Sistem Rekber Resmi CV Hasil USA:**
  - Stok Official AIS Speed: **Rp0** (bebas biaya rekber).
  - Titip Jual Member: **`2%`** (`< Rp500.000`, min `Rp10.000`) dan **`3%`** (`>= Rp500.000`).
  - Potongan Penjual: sementara **`0%`** (bisa diubah kapan saja dari Panel Admin).
  - Transfer Pencairan Beda Bank: **`-Rp6.500`** ditanggung penerima (**Gratis `Rp0`** sesama bank).
- **Anti Double-Buy:** Stok 1-of-1 langsung dikunci secara atomik (`RESERVED`) saat checkout.
- **Lacak Pesanan Transparan:** Kode unik acak (`AIS-2026-XXXXXX`), data sensitif disamarkan, dan konfirmasi terima barang diverifikasi dengan 4 digit akhir WA pembeli.
- **Akun Member Opsional:** Pengunjung tetap bisa melihat katalog & membeli tanpa login; member yang daftar mendapat auto-fill alamat/rekening & riwayat pesanan.
- **Panel Admin Bos (`/admin`):** Moderasi barang titip jual, kelola stok, verifikasi bukti transfer, kalkulator pencairan bersih, pengaturan rekening/QRIS/WA/tarif, ganti lagu backsound MP3, dan ganti password admin.
- **Siap Indeks Google (SEO):** `/robots.txt`, dynamic `/sitemap.xml`, deep-link `/?produk=<id>`, Open Graph preview, dan JSON-LD `AutoPartsStore`.

## Cara Deploy 1-Klik ke Render (Gratis / HTTPS)
1. Klik tombol **Deploy to Render** di atas (atau buka [render.com](https://render.com) → **New +** → **Blueprint** → pilih repo `ais-speed-shop`).
2. Setelah online, login ke `https://<url-bos>/admin` (`admin` / `aisspeed2026`) → tab **Pengaturan Rekening & Biaya** → **ganti password admin**, isi rekening resmi **CV Hasil USA**, upload QRIS, dan masukkan nomor WA Bos.
3. Sambungkan domain resmi Bos (misal `aisspeedshop.id`) di Render Settings → **Custom Domains**.
4. Daftarkan domain ke [Google Search Console](https://search.google.com/search-console) dan submit `sitemap.xml` agar langsung terindeks di Google!

Panduan lengkap lainnya ada di [`README_DEPLOY_GOOGLE.md`](./README_DEPLOY_GOOGLE.md).
