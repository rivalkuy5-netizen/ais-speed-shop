# Design Doc: AIS Speed by CV Hasil USA — Marketplace & Rekber Otomotif

**Tanggal:** 2026-12-30  
**Pemilik / Operator:** Bos (CV Hasil USA)  
**Status:** Draft untuk Review & Persetujuan

---

## 1. Intent & The Why

Di komunitas otomotif roda dua Indonesia, transaksi jual-beli sparepart motor (racing/copotan/OEM) dan apparel riding (helm, jaket, sarung tangan, jersey) sangat aktif, tetapi rawan penipuan (barang KW, tidak sesuai foto, atau penjual kabur setelah transfer).

**AIS Speed *by CV Hasil USA*** dibangun sebagai marketplace khusus otomotif dengan **sistem Rekber (Rekening Bersama) wajib lewat admin resmi CV Hasil USA**. Pengunjung bisa membeli stok resmi AIS Speed maupun barang titip jual dari sesama bikers, namun setiap rupiah melewati penengah resmi sehingga pembeli dan penjual sama-sama terlindungi.

---

## 2. Brand Identity & Visual Direction

- **Nama Toko:** **AIS Speed** *(subtitle resmi: `by CV Hasil USA`)*
- **Tema Visual:** **Gelap Paddock Motorsport**
  - **Palet Warna:**
    - Latar utama: Carbon Asphalt (`#0D0F12`) & Paddock Surface (`#15181E`)
    - Kartu / elevasi: Machined Slate (`#1C2028`) dengan border halus `rgba(255,255,255,0.08)`
    - Teks utama: Crisp Titanium White (`#F3F4F6`) & Muted Steel (`#9CA3AF`)
    - Aksen primer (CTA & racing identity): Racing Crimson (`#DC2626` / hover `#EF4444`)
    - Aksen sekunder (verified/escrow badge & highlights): Anodized Gold (`#D99B26`) & Safe Emerald (`#10B981`)
  - **Tipografi:** Google Fonts `Barlow Condensed` / `Chakra Petch` (tegas, karakter motorsport untuk judul & harga) dipadukan dengan `Plus Jakarta Sans` (bersih & sangat nyaman dibaca untuk deskripsi & UI).
  - **Visual Otomotif:** Banner hero sinematik bernuansa paddock/bengkel balap + foto produk otomotif asli yang digenerate khusus (bukan kotak placeholder abu-abu).
  - **Anti-Cliché:** Tanpa warna ungu/neon norak, tanpa pop-up diskon ala Shopee, tanpa grid garis ramai, ruang napas lega dan fokus pada foto barang & rasa aman.

---

## 3. Goals, Non-Goals & Anti-Goals

### Goals (Target V1)
1. **Langsung Terpercaya:** Pengunjung baru langsung melihat legalitas **CV Hasil USA**, alur Rekber 3 langkah, kalkulator biaya rekber transparan, statistik transaksi, testimoni asli, dan pelacakan order real-time pakai kode transaksi (`AIS-2026-XXX`).
2. **Katalog Otomotif Spesifik:** Filter berdasarkan Kategori (`Sparepart Mesin`, `Kaki-Kaki & Rem`, `Knalpot & Performa`, `Helm & Apparel`, `Aksesoris`), Tipe Motor (`Universal`, `Matic`, `Sport/Naked`, `Bebek/Underbone`, `Trail/Supermoto`), Kondisi (`Baru`, `Bekas Mulus`, `Copotan Original`), dan Sumber (`Stok Resmi AIS Speed` vs `Titip Jual Member`).
3. **Alur Titip Jual Terkurasi:** Siapa pun bisa mengajukan barang untuk dijual lewat form *Jual Barang* (upload foto, detail minus/kelengkapan, lokasi, nomor WA, rekening tujuan pencairan). Barang masuk status `PENDING` dan **wajib di-ACC Bos** di Panel Admin sebelum tampil di katalog.
4. **Alur Transaksi Rekber End-to-End:** Pembeli checkout → melihat total (Harga + Biaya Rekber otomatis) & info rekening/QRIS resmi satu nama **CV Hasil USA** → upload bukti transfer → mendapat Kode Tracking → Admin Bos verifikasi & update status (`MENUNGGU_BAYAR` → `DANA_DIAMANKAN` → `DIKIRIM` + nomor resi → `SELESAI_CAIR` atau `DIBATALKAN/REFUND`).
5. **Panel Admin Bos:** Dashboard kontrol terproteksi password/login khusus Bos untuk ACC/tolak barang titipan, tambah/edit/hapus stok resmi AIS Speed, verifikasi bukti transfer, input resi, mencairkan status transaksi, dan melihat ringkasan komisi rekber.
6. **Mudah Dikembangkan Kapan Saja:** Struktur modular (API terpisah, schema DB bersih, frontend terpisah) sehingga mudah ditambah fitur baru di masa depan.

### Non-Goals (Belum di V1, Bisa Ditambah Nanti)
- Payment gateway otomatis (Midtrans/Xendit) — V1 pakai transfer bank/QRIS resmi CV Hasil USA + upload bukti transfer agar 0% hambatan setup & langsung jalan.
- Chat internal real-time antar pembeli & penjual — V1 pakai tombol WhatsApp resmi admin AIS Speed (justru mencegah transaksi "lompat rekber" di luar pengawasan Bos).
- Sistem lelang atau multi-gudang ongkir API (RajaOngkir) — V1 input ongkir/kesepakatan pengiriman sederhana di checkout & catatan resi.

### Anti-Goals (Yang Tidak Boleh Terjadi)
- Barang titip jual langsung tayang tanpa persetujuan Bos (rawan spam/penipuan).
- Tampilan ramai, penuh banner berkedip, atau terasa murahan seperti kloningan marketplace generik.
- Pembeli bingung uangnya ke mana atau status pesanannya sampai di mana.

---

## 4. Constraints & Modularity (Fleksibilitas Pengembangan)

- **Teknologi:** Node.js (Express) + SQLite (`better-sqlite3` atau `sqlite3`) + Multer (upload foto produk & bukti transfer ke folder `uploads/`) + Vanilla HTML/CSS/JS modern.
- **Kenapa Mudah Diubah/Dikembangkan Kapan Saja:**
  - **Frontend terpisah** (`public/`): Mau ganti warna, tambah halaman blog/event touring, atau ubah layout katalog tinggal edit CSS/JS tanpa sentuh database.
  - **API REST terstruktur** (`server/routes/`): Mau tambah fitur baru (misal Midtrans, bot notif WA, voucher promo, atau aplikasi mobile nanti) tinggal tambah route baru tanpa merusak fitur lama.
  - **Database relasional standar** (`products`, `orders`, `testimonials`, `settings`, `admin_users`): Saat trafik membesar, migrasi dari SQLite ke PostgreSQL/Supabase tinggal ganti layer koneksi DB.

---

## 5. Approaches Considered

| Opsi | Deskripsi | Trade-off | Status |
|---|---|---|---|
| **Opsi 1** | **Full-Stack Node.js + SQLite + Vanilla HTML/CSS/JS Modern** | Langsung jalan full-stack dengan database permanen & panel admin asli tanpa perlu daftar akun cloud dulu; mudah di-deploy ke VPS/Render/Railway & mudah dikembangkan kapan saja. | **Dipilih Bos** |
| Opsi 2 | Frontend Prototype Only (LocalStorage) | Cepat untuk preview visual, tapi data tidak tersimpan di server & belum bisa dipakai transaksi nyata lintas user. | Ditolak |
| Opsi 3 | Next.js + Supabase Cloud | Siap skala ribuan user langsung, tapi butuh setup akun Supabase & API key eksternal terlebih dahulu. | Bisa jadi jalur upgrade V2 |

---

## 6. Functional Architecture & User Flows

### A. Halaman Publik (Pengunjung / Pembeli / Penjual)
1. **Home / Katalog Utama:**
   - Top Bar: Logo **AIS Speed *by CV Hasil USA***, pencarian instan, tombol **Lacak Pesanan**, tombol **Jual Barang**, dan tombol **Admin**.
   - Hero Motorsport Paddock: Visual otomotif gelap sinematik, headline kuat tentang jual-beli part & apparel motor 100% aman via Rekber resmi CV Hasil USA, plus 3 angka trust stats (Transaksi Aman, Barang Terkurasi, Garansi Uang Kembali).
   - **Strip 3 Langkah Rekber** (visual ringkas & jelas).
   - **Filter Bar Otomotif:** Filter kategori, tipe motor, kondisi, sumber (`Official AIS` / `Titip Jual`), dan urutkan harga/terbaru.
   - **Grid Katalog Produk:** Foto tajam, badge sumber (`OFFICIAL AIS` warna emas / `TITIP JUAL TERVERIFIKASI` warna hijau), kondisi, kecocokan motor, harga tegas, dan klik untuk buka Detail Produk.
   - **Seksi Testimoni & Bukti Transaksi Sukses:** Daftar ulasan asli pembeli/penjual lengkap dengan barang yang dibeli & badge *Verified Rekber*.
   - **Footer Resmi CV Hasil USA:** Info rekening resmi satu nama, jam operasional pencairan dana, lokasi, dan tombol WhatsApp Admin.

2. **Modal / Halaman Detail Produk & Checkout Rekber:**
   - Galeri foto, deskripsi, catatan kondisi/kelengkapan, kompatibilitas motor, stok tersedia, lokasi penjual, dan **Kalkulator Biaya Rekber Otomatis**:
     - **Stok Resmi AIS Speed (`OFFICIAL`):** Bebas biaya rekber (`Rp0`) — bisa diubah dari Admin Settings.
     - **Titip Jual Member (`MEMBER`):**
       - Harga `< Rp500.000`: **`2%`** (minimum `Rp10.000`).
       - Harga `>= Rp500.000`: **`3%`**.
       - **Potongan Titip Jual (Seller):** Sementara **`0%` (GRATIS)** selama masa pertumbuhan — tersedia setting `seller_fee_percent` di Panel Admin agar Bos bisa langsung mengaktifkan potongan (misal 2%) kapan saja saat statistik sudah ramai.
       - **Biaya Transfer Pencairan Beda Bank:** Ditanggung penerima dana (**`-Rp6.500`** jika rekening penjual beda bank dengan rekening utama CV Hasil USA; **GRATIS `Rp0`** jika sesama bank). Ditampilkan jelas di form Jual Barang, ringkasan Rekber, dan di kalkulator pencairan Panel Admin Bos.
   - **Ongkir (V1):** Ditampilkan jelas *"Belum termasuk ongkir — tarif kurir disepakati bersama Admin via WA setelah order"* (biaya rekber dihitung murni dari harga barang).
   - Tombol **"Beli Aman via Rekber"** → Form checkout (Nama Pembeli, No. WA, Alamat Pengiriman, Catatan) → Stok langsung dikunci secara atomik (`stock - 1`; jika 0 berubah ke `RESERVED` agar tidak ada dua pembeli transfer untuk part copotan yang sama; jika dibatalkan Admin, stok otomatis balik) → Muncul layar **Instruksi Transfer Resmi CV Hasil USA (Rekening + QRIS opsional)** + Kode Tracking Acak (`AIS-2026-XXXXXX`) + Form Upload Bukti Transfer + Tombol Konfirmasi ke WA Admin.

3. **Modal / Halaman "Jual Barang" (Titip Jual Member):**
   - Form: Nama Barang, Kategori, Kecocokan Motor, Kondisi (`Baru`/`Bekas Mulus`/`Copotan Ori`), Harga, Lokasi, Deskripsi & Catatan Minus, Upload Foto Produk, Nama Penjual, No. WA, serta **Nama Bank & No. Rekening Pencairan Penjual** (otomatis menampilkan info *"Sesama bank gratis / Beda bank dipotong Rp6.500 saat pencairan"*).
   - Submit → tersimpan di DB sebagai `PENDING` (`stock = 1`) → muncul konfirmasi *"Barang diterima, sedang dicek Admin AIS Speed sebelum tayang di katalog"*.

4. **Modal / Halaman "Lacak Pesanan" (Transparansi & Privasi Rekber):**
   - Masukkan kode transaksi acak (`AIS-2026-XXXXXX`) → menampilkan timeline status visual (alamat lengkap & nomor WA disamarkan demi privasi):
     1. Order Dibuat & Menunggu Pembayaran (`WAITING_PAYMENT`)
     2. Bukti Transfer Diterima — Verifikasi Admin (`PROOF_UPLOADED`)
     3. **Dana Diamankan di Rekber CV Hasil USA** — Penjual diminta kirim (`FUNDS_HELD`)
     4. Barang Dikirim — menampilkan Kurir & Nomor Resi (`SHIPPED`)
     5. Pembeli Konfirmasi Barang Aman — Menunggu Pencairan Admin (`BUYER_CONFIRMED`)
     6. Dana Cair ke Penjual / Selesai (`COMPLETED`)
   - Tombol **"Konfirmasi Barang Sudah Diterima & Sesuai"** mewajibkan input **4 digit terakhir nomor WA pembeli** agar tidak bisa diklik sembarang orang, lalu memindahkan status ke `BUYER_CONFIRMED` (Bos tetap memegang kendali final untuk mencairkan dana & menandai `COMPLETED`).

### B. Panel Admin Bos (`/admin` atau Tab Admin Terproteksi Login)
- Login dengan username & password admin (default dibuatkan & bisa diganti).
- **Tab Ringkasan:** Terpisah jelas antara **Omzet Stok Resmi AIS Speed**, **Dana Member Sedang Ditahan Rekber**, **Estimasi Komisi Rekber**, dan **Jumlah Barang Menunggu ACC**.
- **Tab Moderasi Titip Jual:** Lihat daftar barang `PENDING` → **ACC Tayang** atau **Tolak** (dengan alasan).
- **Tab Kelola Katalog:** Tambah stok resmi **AIS Speed** baru (mendukung `stock >= 1`), edit harga/stok, tandai `TERJUAL`, atau hapus.
- **Tab Kelola Transaksi Rekber:** Lihat semua order, klik lihat **Bukti Transfer** yang diupload pembeli, tampilkan **Kalkulator Pencairan Bersih ke Penjual** (otomatis cek sesama bank = Rp0 vs beda bank = -Rp6.500 + potongan seller jika aktif), ubah status (`FUNDS_HELD`, input Kurir + No. Resi → `SHIPPED`, `COMPLETED`, atau `CANCELLED` yang otomatis mengembalikan stok), dan tombol cepat WA Pembeli / WA Penjual.
- **Tab Pengaturan Toko:** Ubah Bank & No. Rekening Resmi CV Hasil USA, upload/ganti gambar **QRIS Resmi**, No. WA Admin, persentase biaya Rekber (`< 500rb` & `>= 500rb`), biaya transfer beda bank (`Rp6.500`), serta potongan komisi titip jual seller (`0%` sementara, bisa diubah kapan saja) tanpa ubah kode!

---

## 7. Data Model (SQLite)

- **`products`**: `id`, `title`, `slug`, `category`, `bike_type`, `condition`, `price`, `stock` (`INTEGER DEFAULT 1`), `source_type` (`OFFICIAL` | `MEMBER`), `description`, `location`, `image_url`, `seller_name`, `seller_wa`, `seller_bank_name`, `seller_bank_account`, `status` (`PENDING` | `APPROVED` | `RESERVED` | `SOLD` | `REJECTED`), `created_at`
- **`orders`**: `id`, `order_code` (unik acak `AIS-2026-XXXXXX`), `product_id`, `buyer_name`, `buyer_wa`, `buyer_address`, `notes`, `item_price`, `escrow_fee`, `seller_fee`, `interbank_fee`, `seller_payout`, `total_amount`, `payment_proof_url`, `courier`, `tracking_number`, `status` (`WAITING_PAYMENT` | `PROOF_UPLOADED` | `FUNDS_HELD` | `SHIPPED` | `BUYER_CONFIRMED` | `COMPLETED` | `CANCELLED`), `created_at`, `updated_at`
- **`testimonials`**: `id`, `buyer_name`, `city`, `item_name`, `rating`, `comment`, `verified_code`, `created_at`
- **`settings`**: `key` (`bank_name`, `bank_account`, `bank_holder`, `qris_image_url`, `admin_wa`, `fee_low_percent`, `fee_high_percent`, `fee_threshold`, `fee_min`, `interbank_fee`, `seller_fee_percent`, `official_free_fee`), `value`
- **`admins`**: `id`, `username`, `password_hash`

---

## 8. Builder Decisions (Default yang Ditetapkan)

- **Seed Data Awal:** Akan diisi 8 produk otomotif realistis (campuran stok resmi AIS Speed & titip jual member: Knalpot Racing Full System, Kaliper Brembo 4P, Shockbreaker Ohlins/RCB, Helm Fullface Carbon, Jaket Riding Mesh, Sarung Tangan Touring, Velg Forged, Master Rem Radial) dengan gambar otomotif hasil generate + 4 testimoni awal + 2 contoh order rekber supaya Bos bisa langsung lihat wujud penuhnya saat dibuka.
- **Anti Double-Buy:** Saat checkout dibuat, stok langsung dikurangi secara atomik di transaksi SQLite; barang 1-of-1 langsung berstatus `RESERVED` agar tidak ada dua pembeli mentransfer dana untuk barang yang sama. Jika Admin membatalkan order belum bayar, stok otomatis dikembalikan.
- **Keamanan Lacak Pesanan:** Kode order dibuat acak (bukan urut 0001), data sensitif pembeli disamarkan di halaman publik, dan tombol konfirmasi barang diterima butuh verifikasi 4 digit terakhir WA pembeli serta tidak langsung melepas dana tanpa ACC final Bos.
- **Aturan Biaya Rekber (Disetujui Bos):**
  - Stok Resmi AIS Speed: `Rp0` (bebas biaya rekber).
  - Titip Jual Member `< Rp500.000`: `2%` (min `Rp10.000`).
  - Titip Jual Member `>= Rp500.000`: `3%`.
  - Potongan Titip Jual Seller: `0%` sementara (configurable dari Panel Admin).
  - Transfer Beda Bank saat pencairan: `Rp6.500` ditanggung penerima (sesama bank `Rp0`).
- **Auth Admin:** Session cookie `httpOnly` + password hashing bawaan Node (`crypto.scryptSync`) tanpa dependensi berat.
- **Pengujian:** Unit/integration test otomatis untuk API utama (hitung fee tier 2%/3%, beda bank Rp6.500 vs sesama bank Rp0, buat produk titip jual → moderasi admin → buat order rekber & cek lock stok → upload bukti → update status → verifikasi konfirmasi pembeli → lacak order) + uji visual browser langsung.
