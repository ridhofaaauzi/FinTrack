# FinTrack --- Phase 2 Product & Engineering Roadmap

**Version:** 2.0 (Draft)  
**Status:** Planned  
**Prasyarat:** MVP v1.0 (Tahap 1–9 selesai & live di Cloudflare Workers + Render + Neon PostgreSQL)  
**Referensi:** [01-FinTrack-PRD.md](01-FinTrack-PRD.md), [02-FinTrack-System-Design-Document.md](02-FinTrack-System-Design-Document.md), [03-FinTrack-ERD.md](03-FinTrack-ERD.md), [04-FinTrack-Security.md](04-FinTrack-Security.md)

---

## 1. Tujuan Phase 2

Setelah MVP berhasil membantu pengguna mencatat transaksi harian, menyusun rencana budget siklus gajian, dan memantau *dynamic daily safe limit*, **Phase 2** berfokus pada empat kebutuhan lanjutan pengguna:

1. **Disiplin menabung terukur:** melacak target tabungan (*Savings Goals*) dan riwayat setoran secara terpisah dari pengeluaran konsumsi.
2. **Kontrol anggaran per pos:** menetapkan batas pengeluaran per kategori (*Category Budgets*) tanpa menghitung ganda pengurangan dari `variable_budget`.
3. **Otomatisasi pemasukan & tagihan rutin:** mengurangi input manual berulang lewat *Recurring Transactions*.
4. **Visibilitas & portabilitas data:** notifikasi in-app, import CSV mutasi, serta export laporan siap cetak (PDF & Excel `.xlsx`).

---

## 2. Ruang Lingkup Fitur Phase 2

| # | Fitur | Prioritas | Migrasi DB Baru | Modul Backend |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Savings Goals & Contribution History** | P1 (Utama) | `000006_create_savings_tables` | `internal/modules/savings` |
| 2 | **Category Budgets (Per Periode)** | P1 (Utama) | `000007_create_category_budgets` | `internal/modules/budget` |
| 3 | **Recurring Income & Expenses** | P2 | `000008_create_recurring_transactions` | `internal/modules/recurring` |
| 4 | **In-App Notifications & Alerts** | P2 | `000009_create_notifications` | `internal/modules/notification` |
| 5 | **CSV Import & PDF/Excel Export** | P3 | *(tanpa tabel baru)* | `transaction` & `report` |
| 6 | **Forgot Password & Audit Trail** | P3 | `000010_password_resets_and_audit` | `identity` & `transaction` |

---

## 3. Spesifikasi Detail per Fitur

### 3.1 Savings Goals & Contribution History (P1)

**Aturan Bisnis (PRD 4.10 & ERD 5.8–5.9):**
- Memisahkan dengan tegas antara **alokasi tabungan** (`budget_plans.savings_allocation`), **setoran/pencairan aktual** (`savings_contributions`), dan **saldo target** (akumulasi `deposit` dikurangi `withdrawal`).
- Mendukung beragam instrumen penyimpanan uang yang umum dipakai pengguna (mis. **Reksadana/SBN di Bibit**, **Emas di Pegadaian/Pluang/fisik**, **Deposito**, **Tabungan Bank**).
- Setoran tabungan/pembelian emas/top-up Bibit **bukan pengeluaran konsumsi** — tidak mengurangi `variable_budget` dan tidak muncul pada grafik pengeluaran konsumsi.
- **Batasan (Cost-Basis, bukan Live Portfolio Tracker):** FinTrack mencatat modal Rupiah yang disisihkan/dicairkan (`BIGINT` IDR) agar fokus tetap pada cash-flow & payday budgeting, tanpa pelacakan harga pasar live harian. Pengguna tetap dapat mengisi estimasi nilai pasar terkini secara manual melalui field opsional `current_estimated_value`.

**Skema Database (`000006`):**
- `savings_goals`:
  - `id`, `user_id`, `name`, `instrument_type ('cash' | 'bank' | 'reksadana' | 'emas' | 'deposito' | 'other')`, `platform_name (VARCHAR(80), NULL — mis. 'Bibit', 'Pegadaian', 'Pluang', 'Emas Fisik')`, `target_amount (> 0)`, `current_estimated_value (BIGINT, NULL — opsional update manual)`, `target_date (DATE, NULL)`, `status ('active' | 'completed' | 'archived')`, `created_at`, `updated_at`.
- `savings_contributions`:
  - `id`, `savings_goal_id`, `user_id`, `transaction_id (NULL)`, `contribution_type ('deposit' | 'withdrawal')`, `amount (> 0)`, `contribution_date`, `note`, `created_at`.

**API Endpoints:**
- `GET /api/v1/savings-goals` — daftar target + total modal terkumpul (`SUM(deposit) - SUM(withdrawal)`) + ringkasan per instrumen/platform + persentase progres.
- `POST /api/v1/savings-goals` — buat target baru (termasuk `instrument_type` & `platform_name`).
- `PATCH /api/v1/savings-goals/{id}` — ubah nama, instrumen/platform, target nominal, estimasi nilai terkini, target tanggal, atau arsipkan.
- `POST /api/v1/savings-goals/{id}/contributions` — catat `deposit` (setor/beli emas/top-up Bibit) atau `withdrawal` (pencairan; otomatis ubah status menjadi `completed` saat `collected >= target_amount`).
- `DELETE /api/v1/savings-goals/{id}/contributions/{contribution_id}` — hapus entri kontribusi.

**UI Frontend:**
- Halaman baru `/savings`: ringkasan total dana tersimpan per instrumen (mis. *Bibit / Reksadana*, *Emas*, *Bank*), kartu target dengan progress bar, estimasi setoran per bulan hingga `target_date`, tombol *Catat Setoran / Pencairan*, dan riwayat kontribusi.

---

### 3.2 Category Budgets (P1)

**Aturan Bisnis (PRD 4.9):**
- Pengguna dapat menetapkan batas anggaran per kategori pengeluaran (mis. *Food & Beverage* Rp1.500.000) untuk suatu periode gajian.
- **Aturan Kritis:** Category budget adalah **subdivisi** dari `variable_budget` — **tidak boleh** dikurangi dua kali dari perhitungan `daily_safe_limit`.
- Menampilkan peringatan jika total seluruh category budgets melebihi `variable_budget` periode tersebut.

**Skema Database (`000007`):**
- `category_budgets`: `id`, `user_id`, `budget_period_id`, `category_id`, `limit_amount (> 0)`, `warning_threshold_percent (default 80)`, `created_at`, `updated_at`.
- Unique constraint: `(budget_period_id, category_id)` + composite FK `(budget_period_id, user_id)` untuk isolasi lintas user.

**API Endpoints:**
- `GET /api/v1/budget-periods/{id}/category-budgets` — daftar batas kategori + realisasi aktual + sisa + utilisasi (%).
- `PUT /api/v1/budget-periods/{id}/category-budgets` — simpan/perbarui daftar batas kategori secara atomik dalam 1 transaksi DB.

**UI Frontend:**
- Tab **Anggaran per Kategori** di halaman `/budget`, plus widget ringkasan kategori yang mendekati/melewati batas di Dashboard.

---

### 3.3 Recurring Income & Expenses (P2)

**Aturan Bisnis (ERD 11.2):**
- Mendukung template pemasukan rutin (Gaji bulanan) dan pengeluaran tetap (Kos, Listrik, Internet, Langganan).
- Mendukung frekuensi `monthly`, `weekly`, dan `biweekly` dengan penanganan tanggal 31 di bulan pendek (memakai `ClampDayOfMonth` yang sudah ada di modul `budget`).
- Transaksi yang dihasilkan terhubung ke `template_id` dan dijaga dengan unique constraint `(template_id, scheduled_date)` agar **tidak pernah terduplikasi**.

**Skema Database (`000008`):**
- `recurring_templates`: `id`, `user_id`, `category_id`, `transaction_type`, `amount`, `description`, `payment_method`, `counts_toward_variable_budget`, `frequency`, `day_of_month`, `next_run_date`, `is_active`, `created_at`, `updated_at`.
- `recurring_occurrences`: `id`, `template_id`, `transaction_id`, `scheduled_date`, `status ('generated' | 'skipped')`, `created_at`.

**API Endpoints:**
- `GET /api/v1/recurring-templates`
- `POST /api/v1/recurring-templates`
- `PATCH /api/v1/recurring-templates/{id}`
- `POST /api/v1/recurring-templates/{id}/generate-now` *(aksi manual + dukungan auto-generate saat user membuka dashboard)*

---

### 3.4 In-App Notifications & Alerts (P2)

**Jenis Notifikasi:**
- Pengeluaran hari ini mencapai ≥ 80% atau melewati `daily_safe_limit`.
- Kategori tertentu mencapai ≥ 80% atau melewati `category_budget`.
- Pengingat H-3 sebelum tagihan `recurring_template` jatuh tempo.
- Target tabungan (`savings_goal`) tercapai 100%.

**Skema Database (`000009`):**
- `notifications`: `id`, `user_id`, `type`, `title`, `message`, `is_read`, `created_at`.

**API Endpoints:**
- `GET /api/v1/notifications?unread_only=true`
- `PATCH /api/v1/notifications/{id}/read`
- `POST /api/v1/notifications/read-all`

---

### 3.5 CSV Import & PDF / Excel Export (P3)

- **CSV Import:** Upload file CSV (maks 2 MB, validasi MIME & isi di backend sesuai [04-FinTrack-Security.md](04-FinTrack-Security.md) Bagian 2.4) → langkah **Preview & Mapping Kolom** di UI → simpan batch dalam 1 transaksi DB dengan dedup `idempotency_key`.
- **PDF Report Export:** Laporan bulanan / periode gajian siap cetak (ringkasan arus kas, breakdown kategori, dan tabel transaksi).

---

### 3.6 Keamanan & Operasional Lanjutan (P3)

- **Forgot Password / Reset Password:** Token acak sekali pakai (hash SHA-256 di DB, TTL 30 menit) + integrasi SMTP/Resend.
- **Transaction Audit Logs (`transaction_audit_logs`):** Mencatat snapshot `before_json` / `after_json` setiap edit atau hapus transaksi penting.
- **Upgrade `zod` v3 → v4** di frontend untuk menutup advisory `GHSA-mrhx-c7xc-m3w5`.

---

## 4. Urutan Implementasi yang Direkomendasikan

1. **Sprint 2.1 — Savings Goals & Contributions** (`000006` + backend module + halaman `/savings` + integration tests).
2. **Sprint 2.2 — Category Budgets** (`000007` + integrasi di `/budget` & Dashboard + unit/integration tests).
3. **Sprint 2.3 — Recurring Transactions** (`000008` + halaman `/recurring` + anti-duplicate tests).
4. **Sprint 2.4 — In-App Notifications & CSV Import / PDF Export** (`000009` + bell icon di header + import preview flow).
5. **Sprint 2.5 — Forgot Password, Audit Trail & Dependency Upgrade** (`000010` + `zod` v4).

---

## 5. Kriteria Penerimaan (Phase 2 Acceptance Criteria)

- [x] Setiap tabel baru menerapkan isolasi `user_id` + composite FK dan diuji lintas user (anti-IDOR).
- [x] Seluruh nominal uang tetap menggunakan `BIGINT` / `int64` IDR tanpa floating point.
- [x] Kontribusi tabungan tidak terhitung sebagai pengeluaran konsumsi maupun pengurang `variable_budget`.
- [x] Category budgets tidak mengurangi `variable_budget` dua kali.
- [x] Recurring transaction tidak pernah menghasilkan transaksi ganda untuk tanggal jadwal yang sama.
- [x] Seluruh migrasi (`000006`–`000010`) memiliki file `.up.sql` & `.down.sql` yang reversible serta lulus GitHub Actions CI.
