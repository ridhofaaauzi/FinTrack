# FinTrack Guidebook (Panduan Pengguna & Developer)

**FinTrack** adalah aplikasi manajemen keuangan pribadi berbasis **Payday-First Budgeting** (anggaran mengikuti siklus gajian), lengkap dengan **Limit Aman Harian dinamis**, **AI Scan Struk**, **Biaya Admin terintegrasi**, **Gaji Bulanan maupun Harian + Lembur**, **Target Tabungan Multi-Instrumen**, **Laporan Excel & PDF berwarna**, **Dark Mode**, serta **Dwi-Bahasa (ID / EN)**.

---

## Bagian 1 — Panduan Pengguna (User Guide)

### 1. Mulai Cepat (4 Langkah)
1. **Atur Profil & Gajian (`/onboarding`)**:
   - Isi **Tanggal Gajian Rutin (1–31)** (atau pakai *Override Gajian Berikutnya* jika bulan ini berbeda).
   - Masukkan **Saldo Kas Awal** dan pilih **Zona Waktu**.
   - Pilih **Skema Perhitungan Gaji**: *Gaji Bulanan Tetap* atau *Gaji Harian + Lembur*.
2. **Susun Rencana Budget (`/budget`)**:
   - Isi **Rencana Pendapatan** periode ini.
   - Tambahkan **Alokasi Terproteksi** (Tagihan Tetap seperti kos/listrik/internet dan Tabungan).
   - Simpan & konfirmasi plan — **Variable Budget** dan **Limit Aman Harian** langsung terhitung otomatis.
3. **Catat atau Scan Transaksi (`/transactions`)**:
   - Input manual (termasuk kolom **Biaya Admin / Layanan** opsional untuk pengeluaran), atau klik **Scan Struk** untuk mengisi form otomatis dari foto kamera / screenshot QRIS & m-banking.
4. **Pantau Dashboard & Laporan (`/`, `/reports`)**:
   - Cek **Limit Aman Harian** setiap hari di Dashboard.
   - Ekspor **Excel (`.xlsx`) berwarna** atau **PDF** kapan saja.

### 2. Memahami 3 Angka Utama di Dashboard
| Metrik | Rumus | Makna |
|---|---|---|
| **Saldo Kas Aktual** | `Saldo Awal + Pemasukan Aktual − Pengeluaran Aktual` | Uang riil yang Anda pegang saat ini. |
| **Sisa Variable Budget** | `Variable Budget − Pengeluaran Variabel Periode Ini` | Sisa jatah belanja fleksibel hingga gajian berikutnya. |
| **Limit Aman Harian** | `Sisa Variable Budget ÷ Sisa Hari Menuju Gajian` | Rekomendasi batas belanja hari ini agar tidak jebol sebelum gajian. |

> **Tips:** Saat membayar tagihan tetap yang sudah Anda masukkan ke *Alokasi Terproteksi*, hapus centang **"Hitung dalam Variable Budget harian"** agar tidak memotong jatah belanja harian dua kali.

### 3. Transaksi, Biaya Admin & AI Scan Struk
- **Biaya Admin / Layanan**: Tersedia sejajar di form pengeluaran. Total terpotong = `Nominal + Biaya Admin`, tersimpan rapi dalam 1 transaksi dan otomatis masuk ke perhitungan saldo, budget, grafik kategori, serta Export Excel.
- **AI Scan Struk**:
  - Mendukung **Ambil Foto (Kamera HP)**, **Pilih Gambar/Screenshot**, **Drag & Drop**, dan **Ctrl+V** (tempel screenshot langsung).
  - Gambar otomatis dikompres di browser sebelum dikirim ke backend (`Gemini Vision`) agar cepat dan hemat kuota.
  - Hasil scan otomatis mengisi Nominal, Biaya Admin, Tanggal, Metode Bayar, Catatan, dan Kategori aktif Anda untuk ditinjau sebelum disimpan.
- **Import CSV & Export Excel**:
  - Di modal **Import CSV**, klik **Unduh Template CSV** untuk file siap isi (maks. 200 baris/batch, anti-duplikat).
  - **Export Excel (`.xlsx`)** menghasilkan workbook berwarna emerald dengan lebar kolom otomatis, format `Rp`, ringkasan arus kas, dan baris **TOTAL**.

### 4. Mode Gaji Harian & Lembur (`/work-logs`)
- Aktif otomatis di navigasi jika Anda memilih skema **Gaji Harian + Lembur** di *Profil & Gajian*.
- **Catat Masuk Hari Ini**: absen 1 klik (Masuk Penuh).
- **Isi Banyak Tanggal**: pilih beberapa tanggal sekaligus dengan preset **Sen–Jum** atau **Sen–Sab** untuk mengejar tanggal yang sudah terlewat.
- **Catat Gaji Cair**: konversi akumulasi gaji pokok + lembur menjadi 1 transaksi Pemasukan, dengan opsi **Bonus / Tunjangan (+)** dan **Potongan (-)**.

### 5. Tabungan, Transaksi Rutin, Dark Mode & PWA
- **Tabungan (`/savings`)**: Kelola target di *Reksadana, Emas, Deposito, Bank/RDN, Tunai* terpisah dari limit harian.
- **Transaksi Rutin (`/recurring`)**: Template gaji & tagihan tetap yang bisa diproses dalam 1 klik saat jatuh tempo.
- **Bahasa & Tema**: Ganti **`ID` ↔ `EN`** dan **Light ↔ Dark Mode** kapan saja dari sidebar atau halaman login.
- **Install di HP (PWA)**:
  - *Android Chrome*: Menu (`⋮`) → **Install aplikasi / Tambahkan ke layar utama**.
  - *iOS Safari*: Tombol **Share (`↑`)** → **Add to Home Screen**.

---

## Bagian 2 — Panduan Developer & Deployment

### Arsitektur Ringkas
- **Backend (`backend/`)**: Go modular monolith (`identity`, `profile`, `category`, `transaction`, `budget`, `report`, `savings`, `recurring`, `notification`, `worklog`) dengan Chi, `pgx/v5`, PostgreSQL 16, auto-migration (`000001`–`000012`), Argon2id, JWT + rotating HttpOnly refresh token, dan Gemini Vision REST client.
- **Frontend (`frontend/`)**: React 19 + TypeScript + Vite + Tailwind CSS v4 + TanStack Query + `i18next` (`id`/`en`) + Recharts + Motion + NumberFlow + `write-excel-file` + `jspdf`.

### Environment Variables Backend (`backend/.env` / Render)
| Variabel | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | Ya | PostgreSQL connection string (Neon / lokal Docker). |
| `AUTH_JWT_SECRET` | Ya (Prod) | Secret acak minimal 32 karakter untuk signing JWT. |
| `CORS_ALLOWED_ORIGINS` | Ya (Prod) | Daftar origin frontend dipisah koma (tanpa trailing slash, mis. `https://fintrack.example.com`). |
| `GEMINI_API_KEY` | Opsional | API Key gratis dari [Google AI Studio](https://aistudio.google.com/apikey) untuk fitur **AI Scan Struk**. |
| `GEMINI_MODEL` | Opsional | Default `gemini-3.5-flash-lite`. |
| `BREVO_API_KEY` | Opsional | API Key Brevo HTTP API untuk email reset password di production. |
| `MAIL_FROM` | Opsional | Alamat pengirim email terverifikasi (mis. `FinTrack <noreply@domain.com>`). |
| `FRONTEND_BASE_URL` | Opsional | URL frontend untuk tautan reset password. |

### Menjalankan Lokal
```powershell
# 1. Jalankan PostgreSQL lokal
docker compose up -d --wait postgres

# 2. Jalankan Backend Go (auto-load backend/.env & auto-migrate)
cd backend
go run ./cmd/api   # atau: air

# 3. Jalankan Frontend Vite
cd frontend
npm install
npm run dev
```

### Verifikasi Build & Test
```powershell
# Backend (unit + PostgreSQL integration tests)
cd backend; go test ./...

# Frontend (typecheck + Vitest + production build)
cd frontend; npm run typecheck; npm run test; npm run build
```
