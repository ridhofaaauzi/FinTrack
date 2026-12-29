# FinTrack — Phase 3 Technical Plan: Skema Gaji Harian & Lembur (*Daily Wage & Overtime*)

**Version:** 3.0 (Draft)  
**Status:** Planned  
**Prasyarat:** Phase 2 (Sprints 2.1–2.5) & Polish UX/Performance selesai  
**Referensi:** [01-FinTrack-PRD.md](01-FinTrack-PRD.md), [03-FinTrack-ERD.md](03-FinTrack-ERD.md), [10-FinTrack-Phase2-Roadmap.md](10-FinTrack-Phase2-Roadmap.md)

---

## 1. Latar Belakang & Tujuan

FinTrack v1–v2 mengasumsikan pengguna memiliki pemasukan bulanan tetap yang dimasukkan langsung sebagai satu angka `planned_income`. Namun di lapangan, banyak pekerja (kontrak harian, shift pabrik, F&B, pekerja proyek, magang harian, hingga *freelancer* berbasis *daily rate*) dibayar berdasarkan **jumlah hari masuk kerja × tarif harian + lembur (*overtime*)** dalam satu periode gajian.

**Tujuan Phase 3:**
1. Mendukung skema **Gaji Harian + Lembur** secara **opsional (*opt-in*)** tanpa mengganggu pengalaman pengguna bergaji bulanan tetap.
2. Menyediakan pencatatan kehadiran & lembur harian yang cepat (1-klik) untuk menghitung **estimasi gaji terkumpul (*accrued pay*)** dan **proyeksi akhir periode** secara akurat dalam integer Rupiah (`BIGINT`).
3. Menghubungkan hasil rekap gaji harian & lembur langsung ke **Rencana Budget (`planned_income`)** dan pencatatan **Transaksi Pemasukan saat gajian cair** tanpa risiko pencatatan ganda (*double-counting*).

---

## 2. Aturan Bisnis & Rumus Perhitungan

Seluruh perhitungan uang tetap dilakukan di backend menggunakan **integer IDR (`int64` / `BIGINT`)** — tanpa floating-point untuk nominal uang.

### 2.1 Skema Gaji pada Profil Finansial
- `pay_scheme`:
  - `'monthly'` *(default)* — perilaku FinTrack saat ini, tidak ada perubahan UI bagi user lama.
  - `'daily'` — mengaktifkan fitur Kehadiran & Lembur di sidebar, Dashboard, dan Rencana Budget.
- Pengaturan default untuk `'daily'`:
  - `daily_rate` (`BIGINT >= 0`): tarif per 1 hari masuk penuh (contoh: `220000`).
  - `overtime_hourly_rate` (`BIGINT >= 0`): tarif lembur per jam (opsional, contoh: `35000`).
  - `target_work_days` (`SMALLINT`, 1–31, default `22`): target hari kerja dalam 1 periode gajian.

### 2.2 Perhitungan Harian (`work_logs`)
Setiap tanggal (`work_date`) hanya boleh memiliki **maksimal 1 catatan per user** (`UNIQUE (user_id, work_date)`).

| Status Kehadiran | Bobot Hari | Rumus `base_pay_amount` |
| :--- | :---: | :--- |
| `full` (Masuk Penuh) | `1.0` | `daily_rate_snapshot` |
| `half` (Setengah Hari) | `0.5` | `daily_rate_snapshot / 2` *(integer division)* |
| `absent` (Libur / Izin / Tidak Masuk) | `0.0` | `0` |

- **Snapshot Tarif (`daily_rate_snapshot`):** Tarif harian disalin saat hari tersebut dicatat. Jika bulan depan tarif naik dari Rp 220.000 menjadi Rp 250.000, riwayat bulan lalu tetap akurat dan tidak berubah.
- **Lembur (*Overtime*):** Mendukung dua cara input (saling melengkapi):
  1. **Berdasarkan durasi (`overtime_minutes`):** jika `overtime_amount` tidak diisi manual, backend menghitung:
     `overtime_amount = (overtime_minutes * overtime_hourly_rate) / 60`
  2. **Nominal manual (`overtime_amount`):** user langsung memasukkan nominal lembur hari tersebut (misal lembur flat / uang makan lembur `Rp 75.000`).
- **Total Harian:** `daily_total = base_pay_amount + overtime_amount`.

### 2.3 Rekap & Proyeksi per Periode Gajian
Untuk periode gajian aktif (`budget_periods.start_date` s/d `end_date`):
- `worked_days_tenths` (integer, misal `145` = `14.5` hari): `SUM(full ? 10 : half ? 5 : 0)`
- `accrued_base_pay` = `SUM(base_pay_amount)`
- `accrued_overtime_pay` = `SUM(overtime_amount)`
- `accrued_total_pay` = `accrued_base_pay + accrued_overtime_pay`
- `remaining_target_days_tenths` = `max(0, target_work_days * 10 - worked_days_tenths)`
- `projected_total_pay` = `accrued_total_pay + (remaining_target_days_tenths * daily_rate) / 10`

**Contoh Kasus (Tarif Rp 220.000/hari, Target 22 hari, Lembur Rp 35.000/jam):**
- Sudah masuk 14 hari penuh (`Rp 3.080.000`) + lembur 6 jam (`Rp 210.000`)
- **Gaji Terkumpul Saat Ini:** `Rp 3.290.000`
- **Proyeksi Jika Penuh 22 Hari:** `Rp 3.290.000 + (8 × Rp 220.000) = Rp 5.050.000`

### 2.4 Sinkronisasi ke Budget & Pencairan Gaji (*Settlement*)
1. **Sync ke `planned_income` (di Rencana Budget):** User dapat memilih 1 klik:
   - *Gunakan Gaji Terkumpul* (`accrued_total_pay`) — paling konservatif/aman.
   - *Gunakan Proyeksi Periode* (`projected_total_pay`) — untuk merencanakan alokasi penuh 1 bulan.
2. **Catat Gaji Cair (`POST /api/v1/work-logs/settle`):**
   - Membuat 1 transaksi `income` di tabel `transactions` pada kategori pemasukan (misal *Gaji*) dengan nominal `settled_amount` (default `accrued_total_pay`, dapat disesuaikan jika ada potongan BPJS/pajak/bonus).
   - Mencatat bukti cair di tabel `work_period_settlements` dengan constraint `UNIQUE (user_id, budget_period_id)` agar 1 periode **tidak bisa dicairkan dua kali**.

---

## 3. Desain Database (`000011_add_daily_wage_and_work_logs`)

### 3.1 Perubahan `financial_profiles`
```sql
ALTER TABLE financial_profiles
  ADD COLUMN pay_scheme VARCHAR(16) NOT NULL DEFAULT 'monthly'
    CHECK (pay_scheme IN ('monthly', 'daily')),
  ADD COLUMN daily_rate BIGINT NOT NULL DEFAULT 0
    CHECK (daily_rate >= 0),
  ADD COLUMN overtime_hourly_rate BIGINT NOT NULL DEFAULT 0
    CHECK (overtime_hourly_rate >= 0),
  ADD COLUMN target_work_days SMALLINT NOT NULL DEFAULT 22
    CHECK (target_work_days BETWEEN 1 AND 31);
```

### 3.2 Tabel Baru `work_logs`
```sql
CREATE TABLE work_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_date           DATE NOT NULL,
  attendance_status   VARCHAR(16) NOT NULL CHECK (attendance_status IN ('full', 'half', 'absent')),
  daily_rate_snapshot BIGINT NOT NULL CHECK (daily_rate_snapshot >= 0),
  base_pay_amount     BIGINT NOT NULL CHECK (base_pay_amount >= 0),
  overtime_minutes    INTEGER NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0 AND overtime_minutes <= 960),
  overtime_amount     BIGINT NOT NULL DEFAULT 0 CHECK (overtime_amount >= 0),
  note                TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, work_date)
);

CREATE INDEX idx_work_logs_user_date ON work_logs (user_id, work_date DESC);
```

### 3.3 Tabel Baru `work_period_settlements`
```sql
CREATE TABLE work_period_settlements (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  budget_period_id   UUID NOT NULL REFERENCES budget_periods(id) ON DELETE CASCADE,
  transaction_id     UUID REFERENCES transactions(id) ON DELETE SET NULL,
  worked_days_tenths INTEGER NOT NULL CHECK (worked_days_tenths >= 0),
  total_base_pay     BIGINT NOT NULL CHECK (total_base_pay >= 0),
  total_overtime_pay BIGINT NOT NULL CHECK (total_overtime_pay >= 0),
  settled_amount     BIGINT NOT NULL CHECK (settled_amount > 0),
  settled_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, budget_period_id)
);
```

---

## 4. Arsitektur Backend (Go)

Mengikuti standar Clean Architecture modular monolith FinTrack:

```text
backend/internal/modules/worklog/
├── domain/
│   ├── worklog.go          # Entity WorkLog, PeriodWorkSummary, Settlement + pure math
│   └── worklog_test.go     # Unit test perhitungan base pay, half day, overtime, proyeksi
├── application/
│   └── service.go          # UpsertWorkLog, DeleteWorkLog, GetPeriodSummary, SettlePeriod
├── infrastructure/
│   └── repository.go       # Query pgx parameterized (UPSERT ON CONFLICT user_id, work_date)
└── delivery/http/
    └── handler.go          # REST handlers + validasi payload
```

### Kontrak API Endpoints
Semua endpoint berada di bawah grup terautentikasi (`Authorization: Bearer <token>`):

| Method | Endpoint | Fungsi |
| :--- | :--- | :--- |
| `PUT` | `/api/v1/financial-profile` | Diperluas menerima `pay_scheme`, `daily_rate`, `overtime_hourly_rate`, `target_work_days`. |
| `GET` | `/api/v1/work-logs/summary?period_id=...` | Mengambil rekap periode aktif (atau periode tertentu): `worked_days`, `target_work_days`, `accrued_base_pay`, `accrued_overtime_pay`, `accrued_total_pay`, `projected_total_pay`, status `settlement`, serta daftar `logs[]`. |
| `PUT` | `/api/v1/work-logs/{date}` | Upsert kehadiran & lembur untuk tanggal `YYYY-MM-DD`. |
| `DELETE` | `/api/v1/work-logs/{date}` | Menghapus catatan kehadiran pada tanggal tersebut. |
| `POST` | `/api/v1/work-logs/settle` | Mencatat gaji cair periode aktif menjadi 1 transaksi `income` + menyimpan `work_period_settlements` (ditolak `409 Conflict` jika sudah pernah dicairkan). |

---

## 5. Desain UI/UX Frontend (React + Tailwind)

1. **Pengaturan Skema Gaji ([OnboardingPage.tsx](file:///d:/Belajar/Pemrograman/FinTrack/frontend/src/features/financial-profile/OnboardingPage.tsx))**
   - Segmented toggle: **Gaji Bulanan Tetap** | **Gaji Harian + Lembur**.
   - Jika memilih **Harian + Lembur**, tampilkan input (`CurrencyInput`):
     - Tarif per Hari Masuk (misal `Rp 220.000`)
     - Target Hari Kerja per Periode (misal `22`)
     - Tarif Lembur per Jam *(opsional)*

2. **Menu & Halaman Baru: `/work-logs` ("Hari Kerja & Lembur")**
   - Hanya muncul di sidebar/mobile menu jika `financial_profile.pay_scheme === 'daily'`.
   - **Action Card Utama:** Tombol 1-klik **"Catat Masuk Hari Ini"** (otomatis simpan `full` untuk tanggal hari ini) + tombol **"Tambah Lembur / Ubah Tanggal"**.
   - **Kartu Ringkasan Periode:**
     - Progress bar hari masuk (`14 / 22 hari`)
     - Gaji Pokok Terkumpul (`Rp 3.080.000`)
     - Total Lembur (`Rp 210.000`)
     - Estimasi Gaji Cair (`Rp 3.290.000`) + Proyeksi penuh (`Rp 5.050.000`)
   - **Daftar / Grid Harian Periode:** Menampilkan riwayat tanggal masuk, badge `Penuh / ½ Hari / Libur`, durasi & nominal lembur, serta klik untuk edit/hapus.
   - **Tombol "Catat Gaji Cair":** Membuka modal konfirmasi dengan pre-fill nominal `accrued_total_pay`, pilihan kategori pemasukan (*Gaji*), dan catatan otomatis (misal `"Gaji 22 hari kerja + 6 jam lembur"`).

3. **Integrasi Ringan di Halaman Lain**
   - **Rencana Budget ([BudgetPlanPage.tsx](file:///d:/Belajar/Pemrograman/FinTrack/frontend/src/features/budget/BudgetPlanPage.tsx)):** Jika `pay_scheme === 'daily'`, tampilkan banner kecil di atas input `planned_income` dengan 2 tombol cepat: *"Pakai Terkumpul (Rp ...)"* dan *"Pakai Proyeksi (Rp ...)"*.
   - **Dashboard ([DashboardPage.tsx](file:///d:/Belajar/Pemrograman/FinTrack/frontend/src/features/dashboard/DashboardPage.tsx)):** Mini-card status hari kerja & estimasi gaji terkumpul + shortcut 1-klik ke `/work-logs` (hanya untuk user `daily`).
   - **Skeleton Loading:** Tambahkan `WorkLogsSkeleton` di [PageSkeleton.tsx](file:///d:/Belajar/Pemrograman/FinTrack/frontend/src/components/feedback/PageSkeleton.tsx) agar konsisten dengan halaman lain.

---

## 6. Rencana Implementasi Bertahap

| Sprint | Fokus | Output Utama |
| :---: | :--- | :--- |
| **Sprint 3.1** | **Database & Backend Core** | Migrasi `000011`, update modul `profile`, modul baru `worklog` (`domain`, `application`, `infrastructure`, `delivery`), unit test rumus perhitungan, dan endpoint `settle` anti-duplikat. |
| **Sprint 3.2** | **Frontend UI & Integrasi** | Toggle skema gaji di Profil, halaman `/work-logs` (1-klik absen + lembur + rekap + `WorkLogsSkeleton`), tombol sync di Rencana Budget, dan mini-card di Dashboard. |
| **Sprint 3.3** | **QA, Mobile Polish & Deploy** | Uji edge case (setengah hari, ubah tarif di tengah bulan, lembur manual vs jam, anti double-settle), test tampilan mobile, lalu merge ke `main` agar GitHub Actions auto-migrate Neon + deploy Cloudflare & Render. |

---

## 7. Pertanyaan / Keputusan Desain Sebelum Mulai
1. **Lembur:** Apakah cukup dengan **input jam lembur × tarif per jam** + opsi **override nominal manual**, atau butuh aturan lembur bertingkat Depnaker (jam ke-1 = 1,5×, jam ke-2+ = 2×)?
2. **Hari Kerja:** Apakah perlu opsi **potongan tetap** (misal BPJS/kasbon) langsung saat klik *"Catat Gaji Cair"*, atau cukup user menyesuaikan nominal akhir di modal pencairan?
