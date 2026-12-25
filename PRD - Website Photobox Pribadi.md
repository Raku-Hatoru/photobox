# PRD: Website Photobox Pribadi

*Product Requirements Document — dibuat 25 Desember 2026*

## 1. Latar Belakang

Banyak layanan photobox digital (online photobooth) saat ini berbayar atau membatasi fitur di balik paywall. Produk ini dibuat untuk kebutuhan pribadi, sebagai alternatif photobox yang bisa dipakai sendiri atau untuk acara kecil yang berada dalam pengawasan pemilik, tanpa biaya langganan dan tanpa watermark.

Skala pemakaian: kurang dari 10 pengguna aktif dalam satu waktu, dioperasikan di server pribadi, dan dikelola oleh satu orang admin (pemilik produk itu sendiri).

## 2. Tujuan Produk

- Menyediakan pengalaman photobox berbasis web: pilih template, ambil foto lewat webcam, foto otomatis tergabung ke dalam template.
- Memberi kontrol penuh ke admin untuk membuat dan mengelola template sendiri melalui editor drag-and-drop.
- Hasil foto dapat diakses lewat link unik selama 14 hari sejak sesi dibuat, lalu otomatis nonaktif.
- Semua berjalan gratis (tanpa biaya ke pengguna) karena untuk konsumsi pribadi.

## 3. Ruang Lingkup

### 3.1 Termasuk (In Scope)

- Halaman pemilihan template (gallery dengan placeholder gambar default).
- Pengambilan foto via webcam browser, dengan countdown yang bisa diatur.
- Penempatan foto ke slot template, dengan kemampuan move/zoom/reset posisi.
- Export hasil akhir (gabungan) dan foto individual dalam format PNG.
- Sistem link unik dengan masa aktif 14 hari.
- Dashboard admin: autentikasi, manajemen sesi, manajemen template, drag-and-drop template editor.

### 3.2 Tidak Termasuk (Out of Scope)

- Sistem pembayaran / monetisasi.
- Watermark pada hasil foto.
- Filter atau efek foto.
- Dukungan multi-bahasa (hanya Bahasa Indonesia).
- Moderasi konten otomatis.
- Infrastruktur auto-scaling / cloud storage.
- Notifikasi otomatis sebelum link kedaluwarsa.
- Alur approval/review untuk template baru (hanya status draft).
- Fitur share langsung ke media sosial (hanya download manual).
- Backup otomatis untuk foto sesi aktif milik pengguna.

## 4. Peran Pengguna

### 4.1 Admin

Pemilik produk, satu akun. Mengelola template, memantau sesi aktif, menghapus/memperpanjang masa aktif foto, dan satu-satunya pihak yang bisa menambah atau mengedit template.

### 4.2 End User / Tamu

Pengguna yang mengakses situs untuk sesi foto (bisa pemilik sendiri atau tamu dalam pengawasan admin). Tidak memerlukan akun/login, cukup mengakses situs secara langsung untuk memulai sesi.

## 5. Alur Pengguna Utama (End-to-End)

1. User membuka situs dan melihat gallery template (ditampilkan dengan placeholder gambar default, bukan foto asli).
2. User memilih satu template.
3. User memilih slot foto pertama yang ingin diisi di dalam template.
4. Browser meminta izin akses kamera (jika ditolak/gagal, tampil pesan error yang jelas).
5. Preview webcam realtime ditampilkan.
6. Countdown berjalan (default 5 detik, durasi bisa diubah user, atau dimatikan sepenuhnya untuk ambil foto manual).
7. Foto diambil otomatis dari frame webcam.
8. User melihat hasil foto pada slot tersebut; bisa retake (ulangi proses dari preview realtime) tanpa batas jumlah percobaan.
9. User mengatur posisi foto di slot (move/zoom); bisa direset ke posisi semula dengan menekan ikon reset di pojok kanan atas foto yang sedang dipilih.
10. Ulangi langkah 3–9 untuk setiap slot foto yang tersedia di template, satu per satu.
11. Setelah semua slot terisi, user melakukan export: unduh hasil gabungan (PNG) dan/atau foto individual (PNG).
12. Sistem men-generate link unik untuk sesi tersebut, aktif selama 14 hari.
13. Selama link belum kedaluwarsa dan belum dinonaktifkan admin, foto dapat diakses ulang lewat link tersebut kapan saja.

## 6. Fitur Sisi Pengguna (End User)

### 6.1 Pemilihan Template

- Menampilkan daftar template yang telah dibuat admin, masing-masing dengan preview berisi placeholder gambar default (bukan foto sungguhan) agar user tahu gambaran bentuk/layout template.
- Template dapat difilter/dicari berdasarkan tag kategori yang ditentukan admin.

### 6.2 Pengambilan Foto (Capture)

- Menggunakan Webcam/MediaDevices API browser (wajib koneksi HTTPS).
- Penanganan error eksplisit jika browser/izin kamera tidak tersedia, dengan pesan yang jelas ke user.
- Preview webcam realtime sebelum maupun saat retake.
- Countdown default 5 detik, dengan opsi user mengubah durasi atau mematikan countdown (ambil manual via klik).
- Alur pengambilan: user memilih satu slot dalam template terlebih dahulu, baru mengambil fotonya; dilakukan satu slot demi satu slot (bukan sekaligus semua slot).
- Fitur retake per-slot, tanpa batas jumlah pengulangan.

### 6.3 Penempatan & Edit Posisi Foto

- Setelah foto diambil, user dapat memindahkan (move) dan memperbesar/memperkecil (zoom) posisi foto di dalam slot template menggunakan canvas editor berbasis library (lihat bagian 8).
- Tombol reset pada pojok kanan atas foto terpilih mengembalikan posisi foto ke kondisi default/semula.
- Tidak ada batas minimum/maksimum zoom yang dipaksakan sistem; kualitas hasil menjadi tanggung jawab user.

### 6.4 Export Hasil

- Format output: PNG, dengan resolusi/ukuran fixed sesuai konfigurasi masing-masing template (ditentukan admin saat membuat template).
- Dua jenis output tersedia dan dapat diunduh: (1) hasil gabungan foto + template, dan (2) foto individual per slot.
- Proses compositing (penggabungan foto ke template) sepenuhnya diproses di sisi client/browser menggunakan Canvas, hasil akhir baru dikirim dan disimpan ke server.
- Tidak ada watermark dan tidak ada filter/efek tambahan pada foto.
- Download bersifat manual (tidak ada integrasi share ke media sosial).

### 6.5 Akses via Link

- Setiap sesi menghasilkan satu link unik, dibentuk langsung dari timestamp (tanggal, jam, menit, detik) saat sesi/link digenerate — tanpa hashing tambahan.
- Link tidak memerlukan password; siapa pun yang memegang link dapat mengakses hasil foto selama link masih aktif.
- Masa aktif link: 14 hari sejak digenerate. Setelah lewat, status link menjadi nonaktif (foto tidak dihapus permanen secara otomatis, hanya diblok aksesnya).
- Jika browser user tertutup atau ter-refresh di tengah sesi (sebelum export/link selesai dibuat), progres sesi tersimpan sementara agar dapat dilanjutkan.

## 7. Fitur Sisi Admin

### 7.1 Autentikasi Admin

- Login menggunakan password (di-hash, tidak disimpan plain text).
- Halaman login berada di path URL unik/custom (tidak mudah ditebak oleh pengguna biasa), bukan di path umum seperti `/admin` atau `/login`.

### 7.2 Dashboard Sesi

- Menampilkan daftar seluruh sesi/foto yang pernah dibuat beserta sisa masa aktifnya.
- Dilengkapi fitur pencarian/filter sesi, misalnya berdasarkan tanggal pembuatan.
- Admin dapat menghapus foto/sesi yang sudah usang atau ingin dibersihkan lebih awal sebelum 14 hari berakhir.
- Admin dapat memperpanjang masa aktif sebuah link/sesi secara manual (hanya admin yang memiliki kewenangan ini; user tidak bisa memperpanjang sendiri).

### 7.3 Manajemen Template

- Admin dapat membuat template baru dan menyimpannya sebagai draft (tidak ada alur approval/review — begitu disimpan, template langsung bisa dipakai atau tetap sebagai draft sesuai keputusan admin).
- Template yang sudah dibuat dapat diedit ulang kapan saja (ukuran, posisi slot, background, dll).
- Admin menentukan secara bebas per template: jumlah slot foto, ukuran/bentuk tiap slot, dan resolusi/ukuran akhir output — seluruhnya mengikuti ukuran piksel dari gambar background yang diunggah admin.

### 7.4 Template Editor (Drag-and-Drop)

- Dibangun menggunakan library canvas editor siap pakai (lihat bagian 8.1), bukan dibangun dari nol.
- Admin mengunggah gambar background/latar template sendiri (custom image upload).
- Admin menata posisi dan ukuran tiap slot foto secara visual melalui drag-and-drop di atas kanvas.

### 7.5 Manajemen Tag Template

- Semua kategori/tag template tersedia secara default (tema ulang tahun, wedding, dsb.) dan admin dapat menambahkan tag baru sesuai kebutuhan.
- Tag digunakan user untuk memudahkan pencarian template di galeri.

## 8. Spesifikasi Teknis Fitur Utama

### 8.1 Template, Slot Foto & Canvas Editor

- Editor drag-and-drop (admin) dan fitur move/zoom/reset (user) dibangun di atas library canvas yang sama, sehingga satu library dipakai untuk dua kebutuhan — mengurangi duplikasi effort development.
- Direkomendasikan menggunakan **Fabric.js** sebagai library utama karena mendukung manipulasi objek (drag, resize, scale) secara out-of-the-box dan cocok dipakai baik di editor admin maupun di halaman capture user.

### 8.2 Compositing Foto ke Template

- Seluruh proses penggabungan foto ke dalam template dilakukan di sisi browser (client-side) menggunakan Canvas/Fabric.js.
- Hasil akhir (PNG) baru dikirim ke server untuk disimpan setelah proses compositing selesai di browser.

### 8.3 Sistem Link & Masa Aktif Foto

- Link unik dibentuk langsung dari timestamp pembuatan sesi (format tanggal-jam-menit-detik), tanpa enkripsi/hash tambahan.
- Risiko tabrakan (collision) antar-link pada detik yang sama diterima sebagai risiko yang dapat diabaikan, mengingat skala pemakaian kecil (di bawah 10 sesi bersamaan).
- Mekanisme penjadwalan otomatis (misal cron job) memeriksa dan menonaktifkan akses ke sesi yang telah melewati 14 hari; file foto tetap ada di server sampai dihapus manual oleh admin.

### 8.4 Penyimpanan Sesi Sementara

- Jika user menutup atau me-refresh browser di tengah proses pengambilan foto (sebelum sesi final/export selesai), progres sesi (foto yang sudah diambil, posisi yang sudah diatur) disimpan sementara agar bisa dilanjutkan.

## 9. Non-Functional Requirements

- **Responsif**: desain harus menyesuaikan ke berbagai ukuran layar (desktop, tablet, mobile) dan ditargetkan bisa diakses dari semua browser umum.
- **Kompatibilitas browser**: masalah kompatibilitas spesifik (contoh: keterbatasan akses kamera di Safari iOS) ditangani secara reaktif — diperbaiki saat benar-benar ditemukan error, bukan diantisipasi di awal.
- **Keamanan koneksi**: situs wajib berjalan di atas HTTPS (disyaratkan juga oleh Webcam/MediaDevices API browser).
- **Keamanan server**: tidak ada firewall/rate limiting khusus di tahap awal; akan ditambahkan reaktif jika server mengalami abuse.
- **Moderasi konten**: tidak ada mekanisme moderasi otomatis; pengawasan penggunaan sepenuhnya menjadi tanggung jawab admin/pemilik karena skala pemakaian yang personal dan terbatas.
- **Skalabilitas**: tidak dirancang untuk concurrency tinggi; diasumsikan kurang dari 10 pengguna aktif bersamaan.
- **Orientasi foto**: tidak dipaksakan oleh sistem (tidak ada deteksi otomatis portrait/landscape); user menyesuaikan sendiri lewat fitur move/zoom setelah foto diambil.

## 10. Tech Stack

| Layer | Teknologi | Keterangan |
| --- | --- | --- |
| Frontend | React + Tailwind CSS | SPA, responsive by default |
| Canvas / Drag-drop editor | Fabric.js | Dipakai di editor admin dan halaman capture user |
| Capture kamera | MediaDevices.getUserMedia (native browser API) | Wajib HTTPS |
| Backend | Node.js + Express (atau Next.js full-stack) | Routing API, auth, cron job pembersihan link |
| Scheduler | node-cron | Menonaktifkan sesi yang sudah lewat 14 hari |
| Database | SQLite | Single-file DB, cukup untuk skala kecil & admin tunggal |
| Penyimpanan foto | Filesystem server (folder per sesi) | Tidak memakai cloud storage |
| Autentikasi admin | express-session / JWT + bcrypt | Password di-hash, path login custom/unik |
| Web server | Nginx (reverse proxy) | — |
| HTTPS | Let’s Encrypt / Certbot | Gratis, wajib untuk akses kamera |
| Hosting | Server pribadi (VPS atau mesin/NAS pribadi) | Jika mesin pribadi, perlu port forwarding + Dynamic DNS (mis. DuckDNS) |

## 11. Risiko & Keterbatasan yang Disadari

Hal-hal berikut telah didiskusikan dan secara sadar diterima sebagai keterbatasan produk pada versi ini (bukan oversight):

- Link akses tidak memakai password — siapa pun yang punya link bisa membuka hasil foto; keamanan link sepenuhnya mengandalkan kerahasiaan link itu sendiri.
- Tidak ada notifikasi sebelum foto/link kedaluwarsa; user harus menyadari sendiri masa aktif 14 hari.
- Tidak ada moderasi konten; pengawasan manual oleh admin/pemilik saat produk dipakai orang lain.
- Tidak ada backup otomatis untuk foto sesi aktif milik user (backup hanya berlaku untuk data template/draft admin).
- Potensi tabrakan link jika dua sesi dibuat pada detik yang identik, diterima sebagai risiko minor karena skala pemakaian kecil.
- Keamanan server (firewall, rate limiting) belum disiapkan di awal, akan ditangani reaktif jika terjadi penyalahgunaan.
- Kompatibilitas penuh di semua browser (termasuk Safari iOS) belum diuji di awal, akan diperbaiki reaktif saat ditemukan masalah.

## 12. Lampiran: Ringkasan Keputusan Produk

| Aspek | Keputusan |
| --- | --- |
| Model bisnis | Gratis, penggunaan pribadi |
| Format foto | PNG, resolusi fixed per template |
| Watermark / Filter | Tidak ada |
| Countdown capture | Default 5 detik, bisa diatur user, bisa dimatikan |
| Retake | Per-slot, tanpa batas |
| Masa aktif link | 14 hari, lalu dinonaktifkan (bukan dihapus permanen) |
| Perpanjangan masa aktif | Hanya oleh admin |
| Autentikasi link | Tidak ada password |
| Autentikasi admin | Password + path login unik |
| Approval template | Tidak ada, hanya status draft |
| Bahasa | Bahasa Indonesia saja |
| Backup | Hanya untuk data template/draft admin, bukan foto sesi user |
