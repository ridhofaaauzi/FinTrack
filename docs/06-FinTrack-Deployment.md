# Panduan Deployment FinTrack
## Cloudflare Pages + Render + Neon PostgreSQL

**Tujuan:** Menjalankan FinTrack secara online tanpa menyewa VPS.

**Stack:**
- Frontend: React + TypeScript + Vite
- Backend: Golang (Modular Monolith)
- Database: PostgreSQL
- Frontend Hosting: Cloudflare Pages
- Backend Hosting: Render
- Database Hosting: Neon
- Source Code: GitHub

---

# 1. Persiapan Sebelum Deployment

Pastikan aplikasi sudah dapat dijalankan secara lokal.

## 1.1 Persyaratan

- [ ] Akun GitHub
- [ ] Akun Cloudflare
- [ ] Akun Render
- [ ] Akun Neon
- [ ] Git sudah terinstall
- [ ] Go sudah terinstall
- [ ] Node.js dan npm sudah terinstall
- [ ] PostgreSQL sudah dapat digunakan secara lokal
- [ ] Frontend berhasil dijalankan secara lokal
- [ ] Backend berhasil dijalankan secara lokal

## 1.2 Struktur Repository

Jika frontend dan backend berada dalam satu repository (monorepo), gunakan struktur seperti berikut:

```text
fintrack/
├── backend/
│   ├── cmd/
│   │   └── api/
│   │       └── main.go
│   ├── internal/
│   │   ├── modules/
│   │   │   ├── identity/
│   │   │   ├── profile/
│   │   │   ├── transaction/
│   │   │   ├── budget/
│   │   │   ├── category/
│   │   │   └── report/
│   │   ├── platform/
│   │   └── config/
│   ├── migrations/
│   ├── go.mod
│   └── go.sum│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   ├── vite.config.ts
│   └── .env.example
│
├── docs/
├── .gitignore
└── README.md
```

Struktur ini hanya contoh. Sesuaikan konfigurasi deployment dengan lokasi `go.mod`, `package.json`, dan entry point aplikasi yang sebenarnya.

## 1.3 Persiapkan GitHub

Buat repository bernama `fintrack`.

Jika belum menggunakan Git:

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/USERNAME/fintrack.git
git push -u origin main
```

Pastikan file `.env` tidak ikut masuk ke repository.

Contoh `.gitignore`:

```gitignore
.env
.env.*
!.env.example

node_modules/
dist/

*.log

backend/app
```

Jangan pernah mengunggah password database, JWT secret, atau API credentials ke GitHub.

---

# 2. Setup Database Menggunakan Neon

## 2.1 Membuat Database

1. Buka https://neon.com
2. Login atau buat akun.
3. Pilih Create Project.
4. Isi nama project: `fintrack`.
5. Pilih PostgreSQL version yang sesuai.
6. Pilih region yang paling sesuai dengan lokasi aplikasi dan ketersediaan paket.
7. Buat project.

## 2.2 Mengambil Database Connection String

Setelah project berhasil dibuat:

1. Buka project FinTrack.
2. Klik Connect.
3. Pilih database dan role.
4. Aktifkan Connection Pooling untuk memperoleh pooled connection string.
5. Salin connection string.

Contoh format:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST-pooler/DBNAME?sslmode=require
```

**Penting:**
- Gunakan pooled connection untuk koneksi aplikasi yang melayani request.
- Gunakan direct connection untuk menjalankan migration.
- Jangan mengubah hostname secara manual.
- Pertahankan `sslmode=require`.

Referensi: https://neon.com/docs/connect/connection-pooling

## 2.3 Menjalankan Migration

Sebelum aplikasi digunakan, struktur database harus dibuat.

Contoh jika menggunakan golang-migrate:

```bash
migrate \
  -path backend/db/migrations \
  -database "DIRECT_DATABASE_URL" \
  up
```

Sesuaikan perintah dengan migration tool yang digunakan di proyek.

Pastikan migration berhasil dan tabel-tabel FinTrack sudah terbentuk.

**Catatan:** Untuk tahap awal, jalankan migration secara manual dari lingkungan lokal yang aman. Jangan menjalankan migration otomatis setiap kali aplikasi menerima request.

---

# 3. Setup Backend Golang Menggunakan Render

## 3.1 Persiapan Backend

Backend harus mendengarkan port yang diberikan oleh environment variable `PORT` dari Render.

Contoh:

```go
port := os.Getenv("PORT")

if port == "" {
    port = "8080"
}

server := &http.Server{
    Addr:    ":" + port,
    Handler: router,
}

log.Fatal(server.ListenAndServe())
```

Pastikan server menggunakan alamat `:PORT`, bukan hanya `localhost:PORT`, agar dapat menerima koneksi dari luar container.

## 3.2 Tambahkan Health Check

Sediakan endpoint:

```http
GET /health
```

Contoh response:

```json
{
  "status": "ok"
}
```

Endpoint ini digunakan untuk memastikan backend dapat menerima request.

Jika memungkinkan, sediakan endpoint readiness terpisah yang juga memeriksa koneksi database.

## 3.3 Membuat Web Service

1. Buka https://render.com
2. Login menggunakan GitHub.
3. Klik New.
4. Pilih Web Service.
5. Hubungkan repository `fintrack`.
6. Atur konfigurasi berikut.

| Konfigurasi | Nilai |
|---|---|
| Name | fintrack-api |
| Language | Go |
| Branch | main |
| Root Directory | backend |
| Build Command | `go build -o app ./cmd/api` |
| Start Command | `./app` |
| Instance Type | Free |

Konfigurasi di atas mengasumsikan `go.mod` berada di dalam folder `backend` dan entry point ada di `backend/cmd/api`.

Jika `go.mod` berada di root repository, sesuaikan Root Directory dan perintah build.

## 3.4 Environment Variables Backend

Buka bagian Environment pada dashboard Render.

Tambahkan variabel berikut:

```env
APP_ENV=production
PORT=10000

DATABASE_URL=YOUR_NEON_POOLED_CONNECTION_STRING

JWT_SECRET=YOUR_STRONG_RANDOM_SECRET

CORS_ALLOWED_ORIGINS=https://YOUR-FRONTEND.pages.dev
```

Nama variabel harus disesuaikan dengan konfigurasi aplikasi Go.

Jika aplikasi menggunakan konfigurasi terpisah untuk database, JWT, dan CORS, pastikan seluruh variabel yang dibutuhkan sudah tersedia.

**Keamanan:**
- Jangan commit `.env`.
- Jangan menggunakan JWT secret development di production.
- Jangan menampilkan connection string dalam log.
- Jangan menggunakan nilai rahasia yang sama untuk seluruh environment.

## 3.5 Health Check Configuration

Pada pengaturan Render, isi:

```text
Health Check Path: /health
```

Kemudian klik Deploy Web Service.

Jika deployment berhasil, Render akan memberikan URL seperti:

```text
https://fintrack-api.onrender.com
```

Uji endpoint:

```text
https://fintrack-api.onrender.com/health
```

Jika response menunjukkan status sehat, backend sudah dapat diakses.

Dokumentasi:
https://render.com/docs/deploy-go-nethttp

---

# 4. Setup Frontend Menggunakan Cloudflare Pages

## 4.1 Persiapan Environment Frontend

Buat file `.env.production` jika diperlukan untuk proses build lokal, atau masukkan variabel langsung melalui dashboard Cloudflare Pages.

Contoh:

```env
VITE_API_BASE_URL=https://fintrack-api.onrender.com
```

Pastikan frontend membaca environment variable tersebut.

Contoh:

```typescript
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
```

Jangan memasukkan database credentials, JWT signing secret, atau private API key ke dalam environment variable frontend. Variabel `VITE_` dapat terekspos di browser.

## 4.2 Membuat Project Cloudflare Pages

1. Buka https://dash.cloudflare.com
2. Login ke akun Cloudflare.
3. Pilih Workers & Pages.
4. Klik Create.
5. Pilih Pages.
6. Pilih Connect to Git.
7. Hubungkan repository GitHub `fintrack`.
8. Pilih branch `main`.

## 4.3 Konfigurasi Build

Jika repository menggunakan struktur monorepo:

| Konfigurasi | Nilai |
|---|---|
| Project Name | fintrack |
| Production Branch | main |
| Root Directory | `frontend` |
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Build Output Directory | `dist` |

Jika frontend menggunakan root repository sendiri, sesuaikan Root Directory menjadi direktori yang benar.

## 4.4 Environment Variables

Pada konfigurasi Cloudflare Pages, tambahkan:

```env
VITE_API_BASE_URL=https://fintrack-api.onrender.com
```

Kemudian klik Save and Deploy.

Jika deployment berhasil, Cloudflare akan memberikan URL:

```text
https://fintrack.pages.dev
```

Dokumentasi:
https://developers.cloudflare.com/pages/

## 4.5 Konfigurasi React Router

Jika FinTrack menggunakan React Router dengan mode SPA, pastikan navigasi langsung ke URL seperti:

```text
https://fintrack.pages.dev/dashboard
```

tidak menghasilkan 404.

Salah satu cara untuk konfigurasi fallback SPA pada Cloudflare Pages adalah membuat file:

```text
frontend/public/_redirects
```

Dengan isi:

```text
/* /index.html 200
```

Pastikan file tersebut ikut disalin ke direktori hasil build.

---

# 5. Konfigurasi CORS

CORS diperlukan karena frontend dan backend memiliki domain berbeda.

Contoh:

```text
Frontend:
https://fintrack.pages.dev

Backend:
https://fintrack-api.onrender.com
```

Backend harus mengizinkan origin frontend tersebut.

Contoh konfigurasi konseptual:

```go
allowedOrigins := []string{
    "https://fintrack.pages.dev",
}
```

Sesuaikan dengan middleware CORS yang digunakan.

Hal yang perlu diperhatikan:

- Izinkan hanya origin yang dipercaya.
- Izinkan HTTP methods yang diperlukan.
- Atur allowed headers sesuai kebutuhan.
- Jangan menggunakan wildcard `*` jika menggunakan cookie credentials.
- Jika menggunakan cookie untuk autentikasi lintas domain, periksa pengaturan `Secure`, `SameSite`, dan kebijakan browser.

---

# 6. Pengujian Setelah Deployment

Setelah frontend dan backend berhasil online, lakukan pengujian berikut.

## 6.1 Backend

- [ ] Backend dapat diakses melalui URL publik.
- [ ] Endpoint `/health` mengembalikan status sehat.
- [ ] Backend dapat terhubung ke Neon.
- [ ] Endpoint API tidak mengalami internal server error.
- [ ] Environment production berhasil dibaca.
- [ ] Log tidak menampilkan password atau secret.

## 6.2 Frontend

- [ ] Halaman utama dapat dibuka.
- [ ] Login dapat dilakukan.
- [ ] Dashboard dapat ditampilkan.
- [ ] Data dari backend berhasil ditampilkan.
- [ ] Form transaksi dapat digunakan.
- [ ] Halaman tidak mengalami 404 ketika di-refresh.
- [ ] API request menggunakan URL backend production.

## 6.3 Database

- [ ] Seluruh migration berhasil.
- [ ] Tabel database sudah terbentuk.
- [ ] Data transaksi berhasil disimpan.
- [ ] Data transaksi dapat dibaca kembali.
- [ ] Relasi antar tabel berjalan dengan benar.
- [ ] Data antar pengguna tidak dapat saling diakses tanpa otorisasi.

## 6.4 Security Testing

- [ ] Endpoint private tidak dapat diakses tanpa autentikasi.
- [ ] User hanya dapat mengakses data miliknya.
- [ ] Validasi input dilakukan di backend.
- [ ] Password disimpan menggunakan hashing yang aman.
- [ ] JWT memiliki masa berlaku.
- [ ] CORS tidak mengizinkan origin sembarangan.
- [ ] Secret tidak tersimpan di repository.
- [ ] Database hanya diakses melalui kredensial yang sesuai.

---

# 7. Alur CI/CD

Dengan menghubungkan GitHub ke Cloudflare Pages dan Render, deployment dapat berjalan otomatis.

Alur sederhananya:

```text
Developer
    |
    v
Local Development
    |
    v
Git Commit & Push
    |
    v
GitHub Repository
    |
    +----------------------+
    |                      |
    v                      v
Cloudflare Pages         Render
    |                      |
    v                      v
Build Frontend           Build Backend
    |                      |
    v                      v
Deploy Frontend          Deploy API
    |                      |
    +----------+-----------+
               |
               v
         FinTrack Online
               |
               v
          Neon PostgreSQL
```

Contoh workflow:

```bash
git add .
git commit -m "feat: add transaction module"
git push origin main
```

Setelah push, masing-masing layanan akan melakukan build dan deployment sesuai konfigurasi repository.

Sebaiknya gunakan branch terpisah untuk development dan production agar perubahan yang belum diuji tidak langsung masuk ke production.

---

# 8. Keterbatasan Free Tier

| Layanan | Keterbatasan yang perlu diperhatikan |
|---|---|
| Cloudflare Pages | Batas build dan penggunaan mengikuti kuota paket |
| Render Free | Backend sleep setelah 15 menit tanpa trafik |
| Render Free | Filesystem bersifat ephemeral |
| Neon Free | Batas storage dan compute sesuai kuota paket |

Render Free membutuhkan waktu sekitar satu menit untuk aktif kembali setelah sleep. Karena itu, request pertama bisa terasa lambat.

Jangan menyimpan file upload, SQLite database, atau data penting di filesystem lokal Render. Gunakan database atau object storage yang sesuai.

Neon juga perlu diperhatikan dari sisi kuota, backup, dan kebijakan penyimpanan data.

Sumber:
- https://render.com/docs/free
- https://neon.com/pricing
- https://developers.cloudflare.com/pages/

---

# 9. Urutan Implementasi yang Direkomendasikan

Agar proses deployment tidak membingungkan, lakukan secara bertahap:

| Tahap | Aktivitas | Status |
|---|---|---|
| 1 | Persiapkan repository GitHub | Belum |
| 2 | Pastikan frontend dan backend berjalan lokal | Belum |
| 3 | Buat database Neon | Belum |
| 4 | Hubungkan backend ke Neon | Belum |
| 5 | Jalankan database migration | Belum |
| 6 | Deploy backend ke Render | Belum |
| 7 | Uji endpoint backend | Belum |
| 8 | Deploy frontend ke Cloudflare Pages | Belum |
| 9 | Konfigurasi CORS | Belum |
| 10 | Uji integrasi end-to-end | Belum |
| 11 | Lakukan security testing | Belum |

---

# 10. Target Akhir

Setelah seluruh tahapan selesai, FinTrack diharapkan memiliki tiga komponen berikut:

| Komponen | Target URL |
|---|---|
| Frontend | `https://fintrack.pages.dev` |
| Backend API | `https://fintrack-api.onrender.com` |
| Database | Neon PostgreSQL |

URL di atas merupakan contoh nama layanan, bukan URL deployment yang sudah dibuat.

**Kesimpulan:** Dengan arsitektur ini, FinTrack dapat dipublikasikan tanpa VPS. Modular Monolith tetap dipertahankan sebagai satu aplikasi backend Go, sedangkan frontend dan database ditempatkan pada layanan cloud terpisah.

Panduan ini ditujukan untuk deployment awal dan portofolio. Sebelum digunakan untuk data keuangan sungguhan, pastikan backup, pemulihan database, autentikasi, isolasi data pengguna, dan monitoring sudah memadai.