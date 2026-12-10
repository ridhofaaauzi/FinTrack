# Panduan Mengamankan Website dari Serangan Siber

**Jenis dokumen:** Panduan teknis untuk developer, DevOps, dan tim QA\
**Cakupan:** Aplikasi web, REST API, database, autentikasi, dan
infrastruktur\
**Tujuan:** Membantu tim mencegah, mendeteksi, menguji, dan merespons
kerentanan keamanan.

> Gunakan panduan ini hanya pada aplikasi, server, akun, dan lingkungan
> yang Anda miliki atau yang pengujiannya telah mendapat izin tertulis.
> Terapkan perubahan keamanan terlebih dahulu di development/staging,
> lalu lakukan pengujian regresi sebelum production.

------------------------------------------------------------------------

## Daftar Isi

1.  Prinsip dasar keamanan
2.  Pengamanan berdasarkan jenis serangan
3.  Pengamanan autentikasi dan sesi
4.  Pengamanan API dan business logic
5.  Pengamanan database dan data sensitif
6.  Pengamanan server dan infrastruktur
7.  Checklist keamanan sebelum production
8.  Rencana pengujian keamanan
9.  Penanganan insiden
10. Referensi

------------------------------------------------------------------------

## 1. Prinsip Dasar Keamanan

Keamanan tidak cukup ditangani di frontend. Semua keputusan keamanan
harus ditegakkan di backend dan infrastruktur karena request dapat
dikirim langsung tanpa melalui antarmuka aplikasi.

### 1.1 Terapkan defense in depth

Gunakan beberapa lapisan kontrol sehingga kegagalan satu kontrol tidak
langsung menyebabkan kompromi sistem:

-   Validasi input pada server.
-   Autentikasi dan otorisasi pada setiap endpoint.
-   Pembatasan akses database dan filesystem.
-   Enkripsi komunikasi dan data sensitif.
-   Rate limiting dan proteksi trafik.
-   Logging, alerting, backup, serta prosedur pemulihan.
-   Pembaruan dependency dan konfigurasi secara berkala.

### 1.2 Terapkan secure-by-default

-   Tolak akses secara default; berikan hanya permission yang
    diperlukan.
-   Jangan percaya data dari browser, header, query string, atau request
    body.
-   Jangan mengirim stack trace, SQL error, secret, atau detail internal
    kepada pengguna.
-   Pisahkan konfigurasi development, staging, dan production.
-   Simpan secret di secret manager atau environment yang terlindungi,
    bukan di repository.
-   Gunakan akun database dan service dengan hak akses minimum.

### 1.3 Klasifikasikan data

Tentukan data publik, internal, rahasia, dan sangat sensitif. Terapkan
aturan akses, retensi, enkripsi, dan audit sesuai klasifikasinya.
Hindari mengumpulkan data yang tidak diperlukan.

------------------------------------------------------------------------

## 2. Pengamanan Berdasarkan Jenis Serangan

### 2.1 SQL Injection (SQLi)

**Risiko:** Penyerang memanipulasi query database melalui input yang
tidak ditangani dengan aman.

**Pencegahan:**

1.  Gunakan prepared statement atau parameterized query.
2.  Gunakan ORM dengan parameter binding; ORM bukan jaminan otomatis
    jika developer menyusun raw SQL secara tidak aman.
3.  Jangan menggabungkan input pengguna langsung ke string SQL.
4.  Untuk nama kolom, tabel, atau arah sorting yang tidak dapat di-bind,
    gunakan allowlist nilai yang diperbolehkan.
5.  Batasi hak akses akun database aplikasi.
6.  Hindari menampilkan error database kepada pengguna.

**Contoh aman (konsep SQL):**

``` sql
SELECT id, name FROM users WHERE email = ?
```

Nilai email dikirim sebagai parameter terpisah, bukan digabungkan ke
query.

**Laravel:**

``` php
$user = DB::select(
    'SELECT id, name FROM users WHERE email = ?',
    [$email]
);

// Untuk pencarian sederhana, query builder juga melakukan binding.
$users = DB::table('users')
    ->where('email', $email)
    ->get();
```

**Golang (`database/sql`):**

``` go
row := db.QueryRowContext(
    ctx,
    "SELECT id, name FROM users WHERE email = ?",
    email,
)
```

Placeholder dapat berbeda sesuai driver database. Pastikan mengikuti
dokumentasi driver yang digunakan.

**Pengujian:** Periksa seluruh endpoint yang menerima filter, pencarian,
sorting, laporan, dan parameter query. Pastikan input diperlakukan
sebagai data, bukan bagian dari sintaks SQL.

### 2.2 Cross-Site Scripting (XSS)

**Risiko:** Konten berbahaya dieksekusi di browser pengguna melalui
halaman aplikasi.

**Pencegahan:**

-   Lakukan output encoding sesuai konteks HTML, atribut, URL, atau
    JavaScript.
-   Hindari memasukkan input pengguna ke `innerHTML` atau mekanisme HTML
    mentah.
-   Jika rich text memang diperlukan, gunakan HTML sanitizer yang
    terpelihara dengan konfigurasi allowlist.
-   Terapkan Content Security Policy (CSP) secara bertahap; mulai dari
    `Report-Only`, evaluasi laporan, lalu enforce.
-   Gunakan cookie `HttpOnly` untuk session/token berbasis cookie.
-   Jangan mengandalkan validasi frontend sebagai satu-satunya
    perlindungan.

**React:**

-   Render teks dengan interpolasi normal: `{userContent}`.
-   Hindari `dangerouslySetInnerHTML`.
-   Jika harus menampilkan HTML, sanitasi dengan library yang tepercaya
    sebelum dirender.

**Contoh CSP awal (sesuaikan dengan kebutuhan aplikasi):**

``` http
Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'
```

Kebijakan CSP yang terlalu ketat dapat memutus script, font, atau
resource yang sah. Uji dahulu dan tambahkan sumber yang benar-benar
dibutuhkan.

### 2.3 Cross-Site Request Forgery (CSRF)

**Risiko:** Browser pengguna yang sedang login terdorong mengirim
request yang tidak diinginkan ke aplikasi.

**Pencegahan:**

-   Untuk autentikasi berbasis cookie, aktifkan perlindungan CSRF pada
    semua operasi yang mengubah state.
-   Gunakan token CSRF dan validasi token di server.
-   Atur cookie `SameSite=Lax` atau `Strict` bila sesuai alur aplikasi,
    serta `Secure` dan `HttpOnly`.
-   Validasi `Origin`/`Referer` sebagai lapisan tambahan, bukan
    pengganti token CSRF.
-   Jangan melakukan perubahan data melalui metode `GET`.
-   Untuk API dengan bearer token yang tidak dikirim otomatis oleh
    browser, evaluasi model ancamannya; CSRF tradisional berbeda, tetapi
    XSS dan pencurian token tetap harus ditangani.

**Laravel:** Jangan menonaktifkan middleware CSRF secara global. Untuk
SPA yang memakai Laravel Sanctum dengan cookie, ikuti konfigurasi
stateful domain dan alur CSRF resmi Sanctum.

### 2.4 Unrestricted File Upload

**Risiko:** File yang tidak aman diunggah, disimpan, atau diproses oleh
aplikasi.

**Pencegahan:**

1.  Allowlist tipe file yang memang dibutuhkan.
2.  Validasi ekstensi, MIME type, dan signature/magic bytes; jangan
    hanya mempercayai nama file atau `Content-Type` dari client.
3.  Batasi ukuran file, jumlah file, dan kuota per pengguna/organisasi.
4.  Buat nama file acak di server; jangan gunakan nama/path dari
    pengguna sebagai lokasi penyimpanan.
5.  Simpan file di object storage atau di luar web root.
6.  Jangan izinkan file upload dieksekusi sebagai program/script.
7.  Terapkan antivirus atau content disarm/reconstruction bila sesuai
    risiko.
8.  Batasi akses download dengan authorization dan URL bertanda tangan
    yang kedaluwarsa.
9.  Amankan proses ekstraksi arsip dari path traversal dan archive bomb.

**Pengujian:** Coba tipe file yang diizinkan dan ditolak, file berukuran
batas, nama file aneh, serta akses file oleh pengguna/tenant lain.
Lakukan di staging dengan file uji yang tidak berbahaya.

### 2.5 Remote Code Execution (RCE)

**Risiko:** Kode atau perintah yang tidak diinginkan dijalankan pada
server.

**Pencegahan:**

-   Jangan meneruskan input pengguna ke shell, `eval`, atau fungsi
    eksekusi kode.
-   Hindari membangun command string. Jika pemanggilan proses
    benar-benar diperlukan, gunakan API yang memisahkan executable dan
    argumen, allowlist executable/argumen, serta jalankan dengan hak
    minimum.
-   Perbarui runtime, framework, plugin, dan dependency.
-   Isolasi worker dan proses pemrosesan file.
-   Batasi akses filesystem dan jaringan dari proses aplikasi.
-   Jangan menjalankan aplikasi sebagai root/Administrator.
-   Matikan fitur debug dan endpoint diagnostik yang tidak diperlukan di
    production.

### 2.6 Brute Force Attack

**Risiko:** Percobaan password berulang untuk menebak kredensial.

**Pencegahan:**

-   Terapkan rate limit berdasarkan kombinasi akun, IP, dan sinyal
    risiko; hindari hanya mengandalkan IP.
-   Gunakan progressive delay atau temporary lockout yang tidak mudah
    disalahgunakan untuk mengunci akun korban.
-   Terapkan MFA untuk akun berisiko tinggi dan administrator.
-   Gunakan pesan login gagal yang tidak membocorkan apakah
    email/username terdaftar.
-   Beri notifikasi untuk aktivitas login yang mencurigakan.
-   Pantau pola kegagalan login dan lakukan alerting.
-   Sediakan mekanisme pemulihan akun yang aman.

### 2.7 Credential Stuffing

**Risiko:** Kredensial hasil kebocoran layanan lain dicoba pada
aplikasi.

**Pencegahan:**

-   Terapkan MFA/passkey jika memungkinkan.
-   Gunakan rate limit dan deteksi pola login otomatis.
-   Periksa password baru terhadap daftar password umum atau password
    yang diketahui bocor melalui layanan yang tepercaya.
-   Dorong password unik dan gunakan password manager.
-   Beri notifikasi ketika ada login baru atau anomali.
-   Jangan mengungkap keberadaan akun melalui pesan error atau alur
    reset password.

### 2.8 Session Hijacking

**Risiko:** Session pengguna dicuri atau disalahgunakan.

**Pencegahan:**

-   Wajibkan HTTPS di seluruh halaman dan endpoint.
-   Atur cookie session dengan `Secure`, `HttpOnly`, dan `SameSite` yang
    sesuai.
-   Regenerasi session ID setelah login dan perubahan hak akses.
-   Terapkan idle timeout dan absolute session lifetime.
-   Sediakan logout yang benar-benar menginvalidasi session di server.
-   Cabut session setelah reset password, perubahan kredensial penting,
    atau indikasi kompromi.
-   Jangan menaruh session ID di URL atau log.
-   Pertimbangkan notifikasi dan daftar sesi/perangkat aktif.

### 2.9 Token Theft

**Risiko:** Access token atau refresh token dicuri lalu digunakan untuk
mengakses API.

**Pencegahan:**

-   Gunakan HTTPS.
-   Tetapkan masa berlaku access token singkat sesuai risiko.
-   Terapkan refresh token rotation dan deteksi penggunaan ulang refresh
    token.
-   Sediakan revocation/logout untuk token dan sesi.
-   Validasi signature, issuer, audience, expiry, dan algoritma token
    sesuai spesifikasi.
-   Jangan menerima algoritma atau key dari input token secara
    sembarangan.
-   Simpan secret signing dengan aman dan rotasi key secara terencana.
-   Hindari menyimpan token jangka panjang di `localStorage` bila model
    ancamannya mencakup XSS; pertimbangkan cookie `HttpOnly` dengan
    perlindungan CSRF yang sesuai.
-   Jangan pernah mencatat token lengkap ke log.

### 2.10 Distributed Denial of Service (DDoS)

**Risiko:** Trafik berlebihan membuat layanan tidak tersedia.

**Pencegahan:**

-   Gunakan penyedia CDN/WAF/DDoS protection yang sesuai.
-   Terapkan rate limit, connection limit, dan request size limit.
-   Atur timeout pada reverse proxy, aplikasi, dan database.
-   Gunakan caching untuk konten yang aman di-cache.
-   Batasi endpoint mahal seperti pencarian kompleks, ekspor, dan
    pembuatan laporan.
-   Terapkan queue untuk pekerjaan berat.
-   Siapkan autoscaling dan kapasitas cadangan sesuai anggaran.
-   Buat prosedur eskalasi ke penyedia hosting/CDN.
-   Pantau latency, error rate, jumlah request, koneksi, dan penggunaan
    resource.

Rate limiting aplikasi membantu, tetapi tidak menggantikan proteksi DDoS
di jaringan/upstream.

### 2.11 Directory Traversal / Path Traversal

**Risiko:** Pengguna mengakses file di luar direktori yang diizinkan.

**Pencegahan:**

-   Jangan gunakan path mentah dari pengguna sebagai path filesystem.
-   Gunakan ID file yang dipetakan ke lokasi internal.
-   Lakukan canonicalization dan pastikan hasil akhirnya tetap berada di
    direktori dasar yang diizinkan.
-   Tolak path absolut dan pola traversal.
-   Batasi permission filesystem.
-   Jangan menyimpan file rahasia di direktori publik.

### 2.12 Security Misconfiguration

**Risiko:** Konfigurasi server atau aplikasi membuka akses yang tidak
semestinya.

**Checklist pencegahan:**

-   Matikan debug mode di production.
-   Jangan tampilkan directory listing.
-   Hapus halaman default, contoh aplikasi, dan endpoint diagnostik yang
    tidak diperlukan.
-   Batasi akses admin, database, Redis, dashboard monitoring, dan port
    internal.
-   Gunakan firewall dan private network.
-   Atur CORS hanya untuk origin yang diperlukan.
-   Terapkan security headers yang relevan.
-   Lindungi file `.env`, backup, log, source map, dan konfigurasi.
-   Gunakan konfigurasi terpisah per environment.
-   Audit permission file, service account, dan bucket/object storage.

### 2.13 Man-in-the-Middle (MITM)

**Risiko:** Komunikasi antara client dan server disadap atau
dimanipulasi.

**Pencegahan:**

-   Gunakan HTTPS/TLS untuk seluruh komunikasi.
-   Redirect HTTP ke HTTPS.
-   Aktifkan HSTS setelah HTTPS dipastikan berjalan di seluruh subdomain
    yang relevan.
-   Perbarui sertifikat sebelum kedaluwarsa.
-   Nonaktifkan protokol dan cipher suite usang melalui konfigurasi
    platform yang terpelihara.
-   Validasi sertifikat pada integrasi server-to-server.
-   Jangan mengirim password, token, atau data sensitif melalui URL.

### 2.14 Broken Access Control / IDOR

**Risiko:** Pengguna mengakses data atau tindakan yang bukan haknya,
misalnya dengan mengganti ID resource.

**Pencegahan:**

-   Lakukan authorization pada setiap request dan setiap resource.
-   Periksa kepemilikan resource atau keanggotaan organisasi di backend.
-   Jangan mengandalkan ID yang sulit ditebak sebagai kontrol akses.
-   Terapkan policy/permission di sisi server.
-   Pastikan akses berlaku untuk operasi baca, ubah, hapus, ekspor,
    download, dan aksi khusus.
-   Gunakan query yang sudah dibatasi scope tenant bila sesuai desain.
-   Terapkan deny-by-default.

**Contoh konsep multi-tenant:**

``` sql
SELECT *
FROM purchase_requests
WHERE id = ?
  AND organization_id = ?
```

`organization_id` harus berasal dari konteks identitas/keanggotaan yang
telah diverifikasi server, bukan dipercaya begitu saja dari request
body.

**Pengujian:** Buat dua organisasi uji. Pastikan user organisasi A tidak
dapat membaca, mengubah, menghapus, menyetujui, atau mengekspor resource
organisasi B meskipun mengetahui ID-nya.

### 2.15 Mass Assignment

**Risiko:** Field internal yang tidak semestinya dapat diubah pengguna
ikut diproses dari request.

**Pencegahan:**

-   Gunakan allowlist field yang dapat diubah untuk setiap use case.
-   Pisahkan DTO/request model dari model database.
-   Jangan melakukan bind seluruh request body langsung ke entity.
-   Lindungi field seperti `role`, `is_admin`, `organization_id`,
    `owner_id`, `subscription_status`, `approved_at`, dan `balance`.
-   Uji bahwa field terlarang ditolak atau diabaikan dengan aman.

### 2.16 API Abuse

**Risiko:** Endpoint digunakan secara berlebihan atau di luar pola
penggunaan yang sah.

**Pencegahan:**

-   Terapkan rate limit per user, tenant, API key, dan IP sesuai
    konteks.
-   Terapkan kuota untuk operasi mahal.
-   Batasi pagination maksimum dan ukuran request.
-   Terapkan timeout dan batas kompleksitas query.
-   Gunakan idempotency key untuk operasi yang dapat terulang, seperti
    pembuatan transaksi atau pembayaran.
-   Validasi API key dan scope.
-   Pantau pola penggunaan dan buat alert.
-   Terapkan proteksi bot bila diperlukan.

### 2.17 Business Logic Abuse

**Risiko:** Pengguna mengeksploitasi urutan proses atau aturan bisnis
yang tidak divalidasi dengan benar.

**Pencegahan:**

-   Definisikan state machine dan transisi status yang sah di backend.
-   Validasi prasyarat setiap aksi pada saat aksi dilakukan.
-   Jangan percaya harga, diskon, saldo, status approval, atau total
    dari frontend.
-   Gunakan transaksi database untuk operasi yang harus atomik.
-   Cegah replay dan double submission dengan idempotency/unique
    constraint.
-   Catat siapa melakukan aksi, kapan, dan perubahan apa.
-   Pisahkan pembuat, pemeriksa, dan penyetuju jika kebijakan bisnis
    mengharuskannya.
-   Uji skenario bersamaan (race condition), pengulangan request, dan
    perubahan status yang tidak berurutan.

**Contoh:** Purchase Order tidak boleh dibuat hanya karena frontend
menampilkan tombol aktif. Backend harus memeriksa status Purchase
Request, hasil approval, hak akses, batas anggaran, dan aturan
organisasi pada saat pembuatan.

### 2.18 Sensitive Data Exposure / Cryptographic Failures

**Risiko:** Informasi sensitif bocor atau perlindungan kriptografinya
lemah.

**Pencegahan:**

-   Gunakan TLS untuk data in transit.
-   Hash password dengan algoritma khusus password seperti Argon2id atau
    bcrypt melalui library tepercaya.
-   Jangan mengenkripsi password untuk kemudian didekripsi; password
    harus di-hash.
-   Enkripsi data sensitif saat tersimpan bila sesuai model risiko dan
    regulasi.
-   Kelola encryption key terpisah dari database dan rotasi secara
    terencana.
-   Terapkan least privilege pada data dan endpoint.
-   Masking data sensitif di UI, log, dan laporan.
-   Jangan mengembalikan field yang tidak dibutuhkan API.
-   Terapkan retensi dan penghapusan data.
-   Jangan menyimpan secret, token, atau password di source code.

### 2.19 XML External Entity (XXE)

**Risiko:** Parser XML memproses external entity yang dapat mengakses
resource yang tidak semestinya.

**Pencegahan:**

-   Nonaktifkan DTD dan external entity jika tidak dibutuhkan.
-   Gunakan parser XML yang aman dan versi terbaru.
-   Batasi ukuran dan kompleksitas dokumen XML.
-   Hindari memproses XML dari sumber tidak tepercaya bila tidak
    diperlukan.
-   Uji konfigurasi parser melalui test keamanan yang aman.

### 2.20 Server-Side Request Forgery (SSRF)

**Risiko:** Server dimanipulasi untuk mengakses alamat internal atau
resource yang tidak seharusnya.

**Pencegahan:**

-   Hindari menerima URL bebas dari pengguna jika fitur tidak
    memerlukannya.
-   Gunakan allowlist hostname/domain dan skema yang diperbolehkan.
-   Blokir loopback, private IP, link-local, alamat metadata cloud, dan
    tujuan internal yang tidak diperlukan.
-   Validasi hasil DNS dan waspadai DNS rebinding.
-   Nonaktifkan redirect otomatis atau validasi ulang setiap tujuan
    redirect.
-   Terapkan egress firewall/network policy.
-   Batasi timeout, ukuran response, dan tipe konten.
-   Jangan mengirim credential internal pada request yang dipicu
    pengguna.

### 2.21 Insecure Deserialization

**Risiko:** Data serialisasi yang tidak tepercaya diproses menjadi objek
dengan efek yang tidak diinginkan.

**Pencegahan:**

-   Jangan melakukan deserialisasi objek kompleks dari input tidak
    tepercaya.
-   Pilih format data sederhana seperti JSON dengan schema yang
    tervalidasi.
-   Gunakan DTO dan allowlist field.
-   Validasi tipe, ukuran, kedalaman, dan struktur data.
-   Perbarui library serialisasi.
-   Jangan menganggap data aman hanya karena berasal dari cookie atau
    token yang dapat dimodifikasi client.

------------------------------------------------------------------------

## 3. Pengamanan Autentikasi dan Sesi

### 3.1 Password

-   Hash password dengan Argon2id atau bcrypt menggunakan parameter yang
    sesuai kemampuan server.
-   Gunakan password minimum yang wajar dan blokir password umum/bocor.
-   Jangan memaksa pergantian password berkala tanpa indikasi kompromi;
    minta reset ketika ada alasan keamanan.
-   Jangan pernah mencatat password ke log.
-   Terapkan reset password dengan token acak, sekali pakai, dan
    kedaluwarsa.
-   Jangan mengungkap apakah akun ada pada proses login/reset.

### 3.2 Multi-Factor Authentication

Prioritaskan MFA untuk:

-   Superadmin dan administrator.
-   Pengguna yang mengelola billing/subscription.
-   Pengguna yang dapat mengekspor atau mengakses data sensitif.
-   Akses dari perangkat/lokasi yang tidak biasa.

Sediakan recovery code yang disimpan aman dan proses pemulihan akun yang
terverifikasi.

### 3.3 Siklus hidup sesi dan token

-   Login: regenerasi session atau terbitkan token baru.
-   Logout: invalidasi session/token sesuai mekanisme.
-   Reset password: cabut sesi/token yang relevan.
-   Perubahan role/permission: pastikan perubahan berlaku segera atau
    dalam batas waktu yang jelas.
-   Akun dinonaktifkan: tolak autentikasi dan cabut sesi aktif sesuai
    kebijakan.
-   Simpan metadata sesi seperlunya untuk investigasi, tanpa menyimpan
    secret token.

------------------------------------------------------------------------

## 4. Pengamanan API dan Business Logic

### 4.1 Validasi request

Validasi di backend mencakup:

-   Tipe data dan format.
-   Panjang string dan ukuran payload.
-   Nilai minimum/maksimum.
-   Enum/status yang diperbolehkan.
-   Relasi antar-field.
-   Kepemilikan resource dan scope organisasi.
-   Batas pagination, sorting, dan filter.

Validasi format bukan pengganti authorization. Data yang valid secara
format tetap dapat tidak boleh diakses oleh pengguna tersebut.

### 4.2 CORS

-   Izinkan hanya origin frontend yang benar-benar digunakan.
-   Hindari wildcard origin jika menggunakan credential/cookie.
-   Batasi method dan header yang diperlukan.
-   CORS bukan mekanisme autentikasi atau authorization.

### 4.3 Response API

-   Kembalikan hanya field yang dibutuhkan.
-   Gunakan status code yang tepat tanpa detail internal.
-   Jangan mengirim stack trace atau query database.
-   Konsisten dalam format error.
-   Pastikan endpoint ekspor, download, dan pencarian menerapkan
    authorization yang sama dengan endpoint detail.

### 4.4 Multi-tenant isolation

Untuk aplikasi SaaS:

1.  Identifikasi tenant melalui membership/context yang diverifikasi
    backend.
2.  Pastikan semua query data tenant memiliki scope yang benar.
3.  Validasi akses pada setiap resource, bukan hanya saat membuka
    dashboard.
4.  Pisahkan data cache, file, job queue, dan object storage per tenant.
5.  Pastikan background job membawa tenant context yang benar.
6.  Jangan menerima `organization_id` dari client sebagai bukti hak
    akses.
7.  Uji kebocoran lintas tenant pada API, export, attachment, search,
    dan laporan.
8.  Audit perubahan membership, role, dan permission.

------------------------------------------------------------------------

## 5. Pengamanan Database dan Data Sensitif

### 5.1 Database

-   Jangan expose database ke internet publik.
-   Gunakan private network dan firewall allowlist.
-   Buat akun database terpisah untuk aplikasi, migrasi, reporting, dan
    administrasi.
-   Berikan hak minimum yang dibutuhkan.
-   Gunakan TLS untuk koneksi database bila didukung dan relevan.
-   Terapkan backup terenkripsi dan uji restore.
-   Aktifkan audit/monitoring untuk aktivitas penting.
-   Hindari menyimpan data sensitif yang tidak diperlukan.

### 5.2 Backup dan pemulihan

-   Tentukan RPO dan RTO.
-   Jadwalkan backup otomatis.
-   Simpan salinan backup terpisah dari server utama.
-   Enkripsi backup dan batasi akses.
-   Uji pemulihan secara berkala.
-   Lindungi backup dari penghapusan atau perubahan tidak sah.

### 5.3 Logging

Catat peristiwa keamanan seperti:

-   Login berhasil/gagal dan logout.
-   Reset password dan perubahan MFA.
-   Perubahan role/permission.
-   Akses ditolak pada resource sensitif.
-   Perubahan konfigurasi dan billing.
-   Aksi approval dan transaksi penting.
-   Aktivitas ekspor/download data sensitif.

Jangan catat password, token lengkap, session ID, secret, atau data
pribadi yang tidak diperlukan. Lindungi log dari perubahan, batasi
akses, tetapkan retensi, dan sinkronkan waktu server.

------------------------------------------------------------------------

## 6. Pengamanan Server dan Infrastruktur

### 6.1 Sistem operasi dan jaringan

-   Patch OS, runtime, web server, database, dan container image secara
    rutin.
-   Tutup port yang tidak diperlukan.
-   Gunakan SSH key dan batasi akses administratif.
-   Nonaktifkan login root langsung melalui SSH bila sesuai.
-   Terapkan firewall dan segmentasi jaringan.
-   Pisahkan service publik dan internal.
-   Pantau penggunaan CPU, memori, disk, koneksi, dan error.

### 6.2 Web server dan TLS

-   Redirect HTTP ke HTTPS.
-   Gunakan sertifikat TLS yang valid dan perpanjangan otomatis.
-   Aktifkan HSTS setelah seluruh alur HTTPS siap.
-   Atur request body limit, timeout, dan header forwarding secara
    benar.
-   Jangan meneruskan header identitas dari client tanpa validasi oleh
    trusted proxy.
-   Nonaktifkan directory listing dan versi server yang tidak perlu
    ditampilkan.

### 6.3 Docker dan container

-   Gunakan image resmi/minimal dan pin versi atau digest.
-   Scan image dan dependency.
-   Jalankan container sebagai non-root.
-   Hindari privileged container.
-   Jangan mount Docker socket ke aplikasi tanpa kebutuhan yang kuat.
-   Batasi Linux capabilities dan filesystem write access.
-   Jangan menaruh secret di Dockerfile atau image layer.
-   Terapkan network policy dan resource limits.
-   Perbarui base image secara teratur.

### 6.4 Dependency dan supply chain

-   Gunakan dependency dari sumber tepercaya.
-   Kunci versi dependency melalui lockfile.
-   Jalankan vulnerability scanning di CI.
-   Hapus dependency yang tidak digunakan.
-   Tinjau perubahan dependency penting.
-   Lindungi pipeline CI/CD dan secret deployment.
-   Batasi siapa yang dapat membuat release dan mengubah konfigurasi
    production.

------------------------------------------------------------------------

## 7. Checklist Keamanan Sebelum Production

Gunakan checklist berikut sebagai gerbang sebelum rilis.

### Aplikasi dan API

-   [ ] Debug mode nonaktif.
-   [ ] Validasi input dilakukan di backend.
-   [ ] Query database menggunakan parameter binding.
-   [ ] Authorization diperiksa pada setiap endpoint dan resource.
-   [ ] Pengujian akses lintas pengguna dan lintas tenant lulus.
-   [ ] Mass assignment dicegah dengan allowlist/DTO.
-   [ ] Rate limit diterapkan pada login, OTP, reset password, dan
    endpoint mahal.
-   [ ] Upload file dibatasi, divalidasi, dan disimpan aman.
-   [ ] Error response tidak membocorkan detail internal.
-   [ ] CORS dibatasi ke origin yang diperlukan.
-   [ ] CSRF dilindungi bila autentikasi menggunakan cookie.
-   [ ] Security headers ditinjau dan diuji.

### Autentikasi dan data

-   [ ] Password di-hash dengan algoritma yang sesuai.
-   [ ] MFA tersedia untuk akun berisiko tinggi.
-   [ ] Cookie memiliki atribut yang tepat.
-   [ ] Token memiliki expiry, validasi, dan revocation yang sesuai.
-   [ ] Secret tidak berada di repository atau log.
-   [ ] Data sensitif diminimalkan dan dilindungi.
-   [ ] Proses reset password aman.
-   [ ] Logout dan pencabutan sesi bekerja.

### Infrastruktur dan operasional

-   [ ] HTTPS aktif di seluruh layanan publik.
-   [ ] Database dan service internal tidak terbuka ke publik.
-   [ ] Firewall dan akses administratif dibatasi.
-   [ ] OS, runtime, framework, dan dependency diperbarui.
-   [ ] Container berjalan dengan hak minimum.
-   [ ] Backup terenkripsi tersedia dan restore pernah diuji.
-   [ ] Logging dan alerting untuk kejadian penting aktif.
-   [ ] Ada prosedur incident response.
-   [ ] CI/CD melindungi secret dan akses deployment.

------------------------------------------------------------------------

## 8. Rencana Pengujian Keamanan

Pengujian harus dilakukan pada sistem yang dimiliki atau telah mendapat
izin. Utamakan staging dengan data sintetis.

### 8.1 Tahapan pengujian

1.  **Asset inventory:** daftar domain, subdomain, API, server,
    database, bucket, dan dependency.
2.  **Threat modeling:** identifikasi aset penting, aktor, trust
    boundary, dan dampak jika kontrol gagal.
3.  **Configuration review:** periksa konfigurasi aplikasi, server,
    cloud, dan database.
4.  **Dependency scanning:** cari dependency yang memiliki vulnerability
    diketahui.
5.  **Static analysis:** analisis source code untuk pola berisiko.
6.  **Dynamic testing:** uji aplikasi yang berjalan dengan akun dan data
    uji.
7.  **Authorization testing:** uji akses antar-role, antar-user, dan
    antar-tenant.
8.  **Regression testing:** pastikan perbaikan tidak merusak fungsi yang
    sah.
9.  **Retest:** verifikasi bahwa temuan benar-benar tertutup.
10. **Reporting:** catat bukti, dampak, tingkat risiko, pemilik
    perbaikan, dan status.

### 8.2 Tools yang dapat dipertimbangkan

  -----------------------------------------------------------------------
  Tool                                Kegunaan
  ----------------------------------- -----------------------------------
  OWASP ZAP                           Dynamic web application security
                                      testing

  Burp Suite                          Analisis HTTP, API, session, dan
                                      pengujian manual

  Nmap                                Inventarisasi host, port, dan
                                      service pada aset yang diizinkan

  Trivy                               Scan container, dependency, dan
                                      konfigurasi

  Semgrep                             Static analysis source code

  Dependabot / Renovate               Pemantauan dan pembaruan dependency

  Secret scanning                     Mendeteksi secret yang tidak
                                      sengaja masuk repository
  -----------------------------------------------------------------------

Tools otomatis tidak menjamin aplikasi aman. Hasil scan perlu
diverifikasi dan dilengkapi pengujian manual, terutama untuk
authorization dan business logic.

### 8.3 Format laporan temuan

Untuk setiap temuan, dokumentasikan:

-   **ID temuan:** nomor unik.
-   **Judul:** nama kerentanan.
-   **Aset terdampak:** domain, endpoint, service, atau komponen.
-   **Lingkungan:** staging/production.
-   **Severity:** Critical / High / Medium / Low / Informational.
-   **Deskripsi:** kondisi dan penyebab.
-   **Dampak:** risiko terhadap kerahasiaan, integritas, dan
    ketersediaan.
-   **Prasyarat:** role/akses yang diperlukan untuk mereproduksi.
-   **Bukti:** request/response atau log yang sudah disanitasi.
-   **Rekomendasi:** tindakan perbaikan yang spesifik.
-   **PIC dan target penyelesaian.**
-   **Status:** Open / In Progress / Fixed / Retest / Closed.
-   **Hasil retest:** bukti bahwa perbaikan berhasil.

Jangan memasukkan password, token aktif, data pribadi, atau secret ke
dalam laporan.

------------------------------------------------------------------------

## 9. Penanganan Insiden

Jika diduga terjadi kompromi:

1.  **Validasi dan klasifikasi:** pastikan alert bukan false positive
    dan tentukan sistem/data yang mungkin terdampak.
2.  **Containment:** batasi akses, isolasi host/container, nonaktifkan
    credential atau token yang terindikasi bocor. Hindari tindakan yang
    menghilangkan bukti.
3.  **Preservasi bukti:** amankan log, timestamp, snapshot, dan artefak
    yang relevan dengan akses terbatas.
4.  **Eradikasi:** hapus penyebab kompromi, patch kerentanan, dan rotasi
    secret yang terdampak.
5.  **Recovery:** pulihkan dari sumber tepercaya, verifikasi integritas,
    lalu aktifkan layanan secara bertahap.
6.  **Monitoring:** pantau indikator kompromi dan aktivitas berulang.
7.  **Komunikasi:** informasikan pihak internal dan pihak terdampak
    sesuai kewajiban hukum/kontrak.
8.  **Post-incident review:** dokumentasikan akar masalah, dampak,
    keputusan, dan tindakan pencegahan.

Jangan hanya menghapus file mencurigakan atau mengganti password tanpa
memahami jalur masuk dan cakupan insiden.

------------------------------------------------------------------------

## 10. Prioritas Implementasi

Untuk tim kecil atau aplikasi SaaS yang sedang berkembang, urutan
implementasi praktis:

### Prioritas 1 --- Kontrol fundamental

-   Authorization per resource dan isolasi tenant.
-   Parameterized query.
-   Password hashing, MFA admin, dan session/token lifecycle.
-   Validasi request dan mass assignment protection.
-   HTTPS dan pengelolaan secret.
-   Backup dan pemulihan.

### Prioritas 2 --- Penguatan aplikasi

-   CSRF, XSS, CSP, dan security headers.
-   Upload file aman.
-   Rate limit dan proteksi API abuse.
-   State transition dan idempotency untuk transaksi.
-   Logging dan alerting keamanan.

### Prioritas 3 --- Penguatan infrastruktur

-   WAF/CDN/DDoS protection.
-   Container hardening dan network segmentation.
-   Dependency scanning dan SAST/DAST di CI/CD.
-   Egress filtering untuk mengurangi risiko SSRF.
-   Incident response drill dan penetration test berkala.

Prioritas akhir harus disesuaikan dengan threat model, jenis data,
arsitektur, dan kewajiban regulasi aplikasi.

------------------------------------------------------------------------

## 11. Referensi Resmi

Gunakan dokumentasi berikut sebagai sumber utama dan periksa versi
terbarunya sebelum menerapkan konfigurasi:

-   OWASP Top 10: https://owasp.org/Top10/
-   OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
-   OWASP Web Security Testing Guide:
    https://owasp.org/www-project-web-security-testing-guide/
-   OWASP API Security Top 10:
    https://owasp.org/www-project-api-security/
-   OWASP ASVS:
    https://owasp.org/www-project-application-security-verification-standard/
-   PortSwigger Web Security Academy:
    https://portswigger.net/web-security
-   Laravel Security Documentation: https://laravel.com/docs
-   Go Security: https://go.dev/doc/security/
-   MDN Web Security:
    https://developer.mozilla.org/en-US/docs/Web/Security
-   NIST Cybersecurity Framework: https://www.nist.gov/cyberframework

------------------------------------------------------------------------

## Catatan Penutup

Keamanan website merupakan proses berkelanjutan, bukan pekerjaan sekali
selesai. Terapkan secure development lifecycle: threat modeling saat
desain, secure coding saat implementasi, automated checks di CI/CD,
security testing sebelum rilis, serta monitoring dan patching setelah
production.

Tidak ada satu tools, framework, atau checklist yang dapat menjamin
aplikasi bebas dari serangan. Kombinasikan kontrol teknis, proses
operasional, pengujian, dan respons insiden secara konsisten.
