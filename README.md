# Website Photobox Pribadi

Aplikasi photobox pribadi berbasis web tanpa watermark, tanpa biaya, dengan desain Bauhaus sesuai dokumen PRD dan 12 desain antarmuka.

## Fitur Utama

### Sisi Pengguna (Tanpa Login)
- **Galeri Template (`/`)**: filter berdasarkan tag dan pencarian nama/tag, menampilkan placeholder default, serta banner otomatis untuk melanjutkan/membuang sesi belum selesai.
- **Ambil Foto (`/sesi/:templateId`)**: pilih slot satu per satu, preview webcam realtime (`MediaDevices.getUserMedia`), hitung mundur (`Mati`, `3 detik`, `5 detik`, `10 detik`), retake tanpa batas, dan penanganan error izin kamera/HTTPS yang jelas.
- **Atur Posisi (Fabric.js)**: geser (drag), zoom bebas tanpa batas min/max (slider & scroll wheel), dan tombol reset di pojok kanan atas foto.
- **Export Client-Side & Link Unik (`/unduh/:code`)**: penggabungan PNG resolusi penuh sesuai background template dilakukan sepenuhnya di browser dengan Fabric.js (tanpa watermark/filter). Menyimpan hasil gabungan dan foto satuan ke server, membuat link timestamp (`YYYYMMDD-HHmmss`) aktif 14 hari.
- **Halaman Link (`/s/:code`)**: bisa dibuka siapa saja selama masa aktif belum lewat, menampilkan sisa hari aktif serta tombol unduh gabungan & foto satuan. Jika sudah lewat 14 hari atau dinonaktifkan, akses file otomatis diblokir dan tampil halaman **Link ini sudah tidak aktif**.
- **Penyimpanan Sesi Sementara**: foto yang sudah diambil dan posisinya disimpan sementara di IndexedDB agar aman saat browser di-refresh atau tertutup.

### Sisi Admin
- **Login Path Kustom**: default `/ruang-gelap-7f` (dapat diubah via `ADMIN_LOGIN_PATH` di `.env`). Path umum seperti `/admin` dan `/login` tidak tersedia (menampilkan 404).
- **Autentikasi Aman**: password di-hash dengan `bcrypt` (bukan plain text), sesi disimpan di SQLite dengan cookie `HttpOnly` dan `SameSite=Lax`.
- **Dashboard Sesi**: daftar seluruh sesi foto beserta sisa masa aktif, filter rentang tanggal, pratinjau/unduh (bahkan untuk sesi nonaktif), perpanjang masa aktif (+14 hari), dan hapus permanen beserta file di server.
- **Kelola Template & Tag**: tambah/hapus tag, lihat semua template (`Aktif` dan `Draft`), dan buat/edit template lewat **Editor Drag-and-Drop Fabric.js** dengan unggah background kustom (ukuran output mengikuti piksel asli background), input koordinat `X`, `Y`, `Lebar`, `Tinggi` dua arah, simpan draft, atau aktifkan langsung.
- **Auto-backup Template**: setiap perubahan template/draft/tag otomatis disimpan cadangannya ke `server/data/backups/templates-backup.json`.
- **Scheduler Kedaluwarsa (`node-cron`)**: memeriksa dan menonaktifkan sesi yang melewati 14 hari setiap 15 menit (file tetap disimpan sampai dihapus manual oleh admin).

## Menjalankan Secara Lokal

1. Salin file konfigurasi:
   ```bash
   cp .env.example .env
   ```
   Sesuaikan `ADMIN_LOGIN_PATH`, `ADMIN_PASSWORD`, dan `SESSION_SECRET`.
2. Install dependensi:
   ```bash
   npm install
   ```
3. Jalankan mode pengembangan (backend + frontend sekaligus):
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`
   - Login admin default: `http://localhost:5173/ruang-gelap-7f` (password default bila tidak diubah di `.env`: `photobox2026`)

## Pilihan Database (SQLite / MySQL via `.env`)

Aplikasi ini menggunakan database adapter tunggal ([dbAdapter.js](server/dbAdapter.js)), sehingga kamu bisa beralih antara **SQLite** (default untuk test lokal) dan **MySQL / MariaDB** cukup dengan mengubah `.env` tanpa menyentuh kode:

**SQLite (default lokal — tanpa setup server database)**
```env
DB_CLIENT=sqlite
DATA_DIR=./server/data
```

**MySQL / MariaDB**
1. Buat database kosong terlebih dahulu:
   ```sql
   CREATE DATABASE photobox CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
2. Ubah nilai di `.env`:
   ```env
   DB_CLIENT=mysql
   MYSQL_HOST=127.0.0.1
   MYSQL_PORT=3306
   MYSQL_USER=root
   MYSQL_PASSWORD=passwordmu
   MYSQL_DATABASE=photobox
   # Atau pakai URL koneksi langsung:
   # MYSQL_URL=mysql://root:passwordmu@127.0.0.1:3306/photobox
   ```
3. Jalankan server (`npm run dev` atau `npm start`). Tabel, password hash admin, tag default, dan template awal (termasuk 3 template koran) akan dibuat dan di-seed otomatis.

## Build & Produksi (VPS / Server Pribadi)

```bash
npm run build
NODE_ENV=production TRUST_PROXY=true COOKIE_SECURE=true npm start
```

Gunakan contoh konfigurasi Nginx + Let's Encrypt di [`deploy/nginx.conf.example`](deploy/nginx.conf.example). Koneksi **HTTPS wajib** agar fitur kamera browser (`getUserMedia`) bisa dipakai di domain publik.

## Pengujian Otomatis Backend

```bash
npm run test:e2e
```
