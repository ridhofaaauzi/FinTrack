# FinTrack --- API Documentation

**Version:** 1.0  
**Base URL (Local):** `http://localhost:8080/api/v1`  
**OpenAPI Spec:** [backend/api/openapi.yaml](../backend/api/openapi.yaml)

---

## 1. Konvensi Umum

- **Format:** JSON (`Content-Type: application/json`). Field tidak dikenal pada request body akan ditolak (`400 INVALID_JSON`) untuk mencegah *mass assignment*.
- **Mata Uang:** Semua nominal uang adalah **integer IDR** (`int64`, tanpa desimal/floating-point). Contoh: `Rp120.000` dikirim dan dikembalikan sebagai `120000`.
- **Timestamp & Timezone:** Semua timestamp disimpan & dikirim dalam format **RFC3339 UTC** (contoh: `2026-12-10T06:00:00Z`). Pengelompokan hari & batas periode gajian dihitung berdasarkan IANA timezone pada `financial_profiles` user (default `Asia/Jakarta`).
- **Request ID:** Setiap response menyertakan header `X-Request-ID` dan field `error.request_id` saat terjadi error.

### Format Error Standar

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "amount must be greater than zero",
    "request_id": "req_9f2a1d3e-..."
  }
}
```

| HTTP Status | Kode Umum | Keterangan |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_ID` | Input tidak valid atau melanggar aturan domain |
| `401` | `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `INVALID_TOKEN` | Token tidak ada, kedaluwarsa, atau kredensial salah |
| `403` | `FORBIDDEN` | Aksi dilarang (mis. mengubah/mengarsip kategori default sistem) |
| `404` | `NOT_FOUND` | Resource tidak ditemukan (atau milik user lain — anti-IDOR) |
| `409` | `EMAIL_CONFLICT`, `CATEGORY_CONFLICT`, `PERIOD_CLOSED` | Konflik data atau periode sudah berstatus `closed` |
| `429` | `RATE_LIMITED` | Melebihi batas rate limit endpoint autentikasi |

---

## 2. Autentikasi & Keamanan

- **Access Token:** JWT HS256 berumur pendek (default `15m`), dikirim melalui header:
  ```http
  Authorization: Bearer <access_token>
  ```
- **Refresh Token:** Token acak ber-entropi tinggi yang disimpan sebagai **HttpOnly cookie** (`fintrack_refresh_token`, `SameSite=Lax`, `Path=/api/v1/auth`). Setiap pemanggilan `POST /auth/refresh` merotasi token; penggunaan ulang token lama (*reuse detection*) otomatis mencabut seluruh token family.
- **Rate Limiting:** Endpoint `/auth/*` dibatasi per-IP untuk mencegah *brute force*.

---

## 3. Health Endpoints (Root)

| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/healthz` | Liveness check (`{"status":"ok"}`) |
| `GET` | `/readyz` | Readiness check termasuk ping PostgreSQL (`{"status":"ready"}`) |
| `GET` | `/api/v1/ping` | Ping service API |

---

## 4. Identity & Authentication (`/auth`, `/me`)

### 4.1 Register — `POST /api/v1/auth/register`

Membuat akun user sekaligus `financial_profiles` default (`IDR`, `Asia/Jakarta`, `opening_balance: 0`) secara atomik.

**Request:**
```json
{
  "email": "budi@example.com",
  "password": "SecurePassword123!",
  "display_name": "Budi Santoso"
}
```

**Response (`201 Created` + Set-Cookie `fintrack_refresh_token`):**
```json
{
  "user": {
    "id": "954fe2bd-02f6-47c9-8559-38158c4157b2",
    "email": "budi@example.com",
    "display_name": "Budi Santoso",
    "created_at": "2026-12-10T06:00:00Z",
    "updated_at": "2026-12-10T06:00:00Z"
  },
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "expires_at": "2026-12-10T06:15:00Z"
}
```

### 4.2 Login — `POST /api/v1/auth/login`

**Request:** `{ "email": "budi@example.com", "password": "SecurePassword123!" }`  
**Response (`200 OK`):** Sama seperti Register + Set-Cookie refresh token.

### 4.3 Refresh Token — `POST /api/v1/auth/refresh`

Menggunakan cookie `fintrack_refresh_token` (atau fallback body `{ "refresh_token": "..." }`). Mengembalikan `access_token` baru dan merotasi cookie refresh token.

### 4.4 Logout — `POST /api/v1/auth/logout`

Mencabut refresh token di database dan menghapus cookie. Response: `204 No Content`.

### 4.5 User Profile — `GET /api/v1/me` & `PATCH /api/v1/me` (Auth)

`PATCH /api/v1/me` menerima `display_name`, `email`, `current_password`, `new_password` (opsional). Perubahan password otomatis mencabut seluruh refresh token aktif user.

---

## 5. Financial Profile (`/financial-profile`)

### 5.1 Read Profile — `GET /api/v1/financial-profile` (Auth)
### 5.2 Update Profile — `PUT /api/v1/financial-profile` (Auth)

**Request:**
```json
{
  "currency_code": "IDR",
  "timezone": "Asia/Jakarta",
  "payday_day": 25,
  "next_payday_override": null,
  "opening_balance": 5000000
}
```

> Minimal salah satu dari `payday_day` (1–31) atau `next_payday_override` (`YYYY-MM-DD`) wajib diisi.

---

## 6. Categories (`/categories`)

| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/categories` | Daftar kategori default sistem + kustom user. Query: `?type=income\|expense&include_archived=false` |
| `POST` | `/api/v1/categories` | Buat kategori kustom (`{"name": "Coffee", "category_type": "expense"}`) |
| `PATCH` | `/api/v1/categories/{id}` | Ubah nama kategori kustom (`{"name": "Coffee & Snacks"}`) |
| `DELETE` | `/api/v1/categories/{id}` | **Arsip** kategori kustom (`is_archived = true`). Kategori default sistem mengembalikan `403`. |

---

## 7. Transactions (`/transactions`)

### 7.1 List — `GET /api/v1/transactions` (Auth)

Query parameters:
- `type`: `income` | `expense`
- `category_id`: UUID
- `payment_method`: `cash` | `debit` | `credit` | `transfer` | `e-wallet` | `qris` | `other`
- `from`, `to`: `YYYY-MM-DD` atau RFC3339
- `page` (default `1`), `page_size` (default `20`, maks `100`)
- `sort`: `occurred_at_desc` (default) | `occurred_at_asc` | `amount_desc` | `amount_asc`

### 7.2 Create — `POST /api/v1/transactions` (Auth)

Mendukung header `Idempotency-Key` (atau field `idempotency_key`) untuk mencegah duplikasi saat retry jaringan. Retry dengan key yang sama mengembalikan `200 OK` beserta transaksi yang sudah ada.

**Request:**
```json
{
  "transaction_type": "expense",
  "amount": 45000,
  "category_id": "uuid-kategori-expense",
  "description": "Es kopi susu",
  "payment_method": "e-wallet",
  "occurred_at": "2026-12-10T06:30:00Z",
  "counts_toward_variable_budget": true
}
```

> Aturan validasi: `amount > 0`, `category_type` wajib cocok dengan `transaction_type`, kategori terarsip ditolak, dan transaksi `income` selalu memiliki `counts_toward_variable_budget = false`.

### 7.3 Detail, Update, Delete (Auth)

- `GET /api/v1/transactions/{id}`
- `PATCH /api/v1/transactions/{id}` (bila `occurred_at` berubah, `budget_period_id` otomatis disesuaikan ulang)
- `DELETE /api/v1/transactions/{id}` (soft delete `deleted_at = now()`, mengembalikan `204 No Content`)

---

## 8. Budget Periods & Plan Snapshots (`/budget-periods`)

| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/budget-periods/current` | Resolve/buat periode aktif berdasarkan payday profile + kalkulasi live (`remaining_days`, `remaining_variable_budget`, `daily_safe_limit`, `today_spending_status`) |
| `GET` | `/api/v1/budget-periods` | Daftar seluruh periode budget milik user |
| `GET` | `/api/v1/budget-periods/{id}/plan` | Detail plan snapshot, alokasi, dan metrik periode |
| `PUT` | `/api/v1/budget-periods/{id}/plan` | Buat/ubah plan snapshot & alokasi secara atomik (periode `closed` mengembalikan `409 PERIOD_CLOSED`) |

**Request `PUT /api/v1/budget-periods/{id}/plan`:**
```json
{
  "planned_income": 6500000,
  "calculation_basis": "planned_income",
  "confirm": true,
  "allocations": [
    { "allocation_type": "fixed", "name": "Kos & Internet", "amount": 1050000 },
    { "allocation_type": "savings", "name": "Tabungan Bulanan", "amount": 1500000 },
    { "allocation_type": "other", "name": "Keluarga", "amount": 250000 }
  ]
}
```

---

## 9. Dashboard & Reports (`/dashboard`, `/reports/*`)

### 9.1 Dashboard — `GET /api/v1/dashboard` (Auth)

Mengembalikan ringkasan lengkap dalam satu request:
- `period`: tanggal periode aktif, `next_payday`, `remaining_days`
- `cash_position`: `opening_balance`, `cumulative_income`, `cumulative_expenses`, `available_cash` *(kas aktual)*
- `income`: `planned` vs `actual`
- `allocations`: `fixed`, `savings`, `other`, `exceeds_income`
- `budget`: `variable`, `actual_variable_spend`, `remaining_variable`, `daily_safe_limit`, `is_over_budget`
- `today`: `expense_total`, `status` (`safe` | `warning` | `exceeded`), `warning_threshold_percent`
- `category_breakdown` & `recent_transactions` (5 terakhir)
- `metadata`: `currency`, `timezone`, `calculated_at`

### 9.2 Reports (Auth)

| Endpoint | Query Parameters | Deskripsi |
| :--- | :--- | :--- |
| `GET /api/v1/reports/overview` | `granularity=daily\|weekly\|monthly`, `mode=payday_period\|calendar_month\|custom`, `period_id`, `month=YYYY-MM`, `from`, `to` | Gabungan `summary`, `expenses_by_category`, dan `trends` dalam 1 request (resolusi periode sekali) |
| `GET /api/v1/reports/summary` | `mode=payday_period\|calendar_month\|custom`, `period_id`, `month=YYYY-MM`, `from`, `to` | Ringkasan pemasukan, pengeluaran, variable expense, net cash flow, dan `income_by_source` |
| `GET /api/v1/reports/expenses-by-category` | Sama seperti summary | Total pengeluaran per kategori + jumlah transaksi |
| `GET /api/v1/reports/trends` | `granularity=daily\|weekly\|monthly` + parameter range | Tren pemasukan, pengeluaran, dan net cash flow per hari/minggu/bulan sesuai timezone user |

---

## 10. Savings Goals & Multi-Instrument Contributions (Phase 2 — Sprint 2.1)

Semua endpoint di bawah ini memerlukan autentikasi Bearer token dan menerapkan isolasi ketat per `user_id` (composite FK anti-IDOR). Setoran tabungan bersifat **cost-basis** (nilai rupiah yang disetor/dicairkan) dan **tidak** mengurangi `variable_budget` maupun `daily_safe_limit`.

| Endpoint | Method | Deskripsi |
| :--- | :--- | :--- |
| `/api/v1/savings-goals` | `GET` | Daftar target tabungan (`?include_archived=true` opsional), `summary_by_instrument`, `total_collected`, dan `total_target` |
| `/api/v1/savings-goals` | `POST` | Buat target baru (`name`, `instrument_type`: `cash\|bank\|reksadana\|emas\|deposito\|other`, `platform_name`, `target_amount`, `current_estimated_value`, `target_date`) |
| `/api/v1/savings-goals/{id}` | `GET` | Detail 1 target beserta daftar riwayat `contributions` |
| `/api/v1/savings-goals/{id}` | `PATCH` | Perbarui metadata target, update manual `current_estimated_value`, atau arsipkan (`status: "archived"`) |
| `/api/v1/savings-goals/{id}/contributions` | `POST` | Catat `deposit` atau `withdrawal` (otomatis menolak pencairan melebihi saldo terkumpul & auto-transisi status `active` ↔ `completed`) |
| `/api/v1/savings-goals/{id}/contributions/{contribution_id}` | `DELETE` | Hapus riwayat kontribusi tertentu dan hitung ulang saldo serta status target |

---

## 11. Category Budgets per Periode (Phase 2 — Sprint 2.2)

Category Budgets adalah **subdivisi pemantauan** dari `variable_budget` pada periode gajian aktif dan **tidak** mengurangi `daily_safe_limit` dua kali.

| Endpoint | Method | Deskripsi |
| :--- | :--- | :--- |
| `/api/v1/budget-periods/{id}/category-budgets` | `GET` | Daftar batas kategori, `actual_spend`, `remaining_amount`, `utilization_percent`, `status` (`safe\|warning\|exceeded`), serta flag `exceeds_variable_budget` |
| `/api/v1/budget-periods/{id}/category-budgets` | `PUT` | Simpan/ganti seluruh daftar batas kategori pengeluaran periode secara atomik dalam 1 transaksi DB (`items: [{ category_id, limit_amount, warning_threshold_percent }]`) |

---

## 12. Recurring Income & Expenses (Phase 2 — Sprint 2.3)

Template transaksi rutin mendukung frekuensi `monthly` (dengan clamping tanggal 31 di bulan pendek), `weekly`, dan `biweekly`, serta proteksi anti-duplikasi `UNIQUE (template_id, scheduled_date)`.

| Endpoint | Method | Deskripsi |
| :--- | :--- | :--- |
| `/api/v1/recurring-templates` | `GET` | Daftar seluruh template transaksi rutin beserta `last_generated_date` dan `generated_count` |
| `/api/v1/recurring-templates` | `POST` | Buat template rutin baru (`income` atau `expense`) |
| `/api/v1/recurring-templates/{id}` | `PATCH` | Perbarui nominal, jadwal, kategori, atau jeda/aktifkan (`is_active`) |
| `/api/v1/recurring-templates/{id}` | `DELETE` | Hapus template (transaksi yang sudah pernah tercatat tetap dipertahankan) |
| `/api/v1/recurring-templates/{id}/generate-now` | `POST` | Catat transaksi untuk `next_run_date` sekarang dan majukan jadwal ke siklus berikutnya (idempoten/anti-duplikasi) |
| `/api/v1/recurring-templates/process-due` | `POST` | Proses seluruh template aktif yang jatuh tempo (`next_run_date <= hari ini` sesuai timezone user) |

---

## 13. In-App Notifications & Batch CSV Import (Phase 2 — Sprint 2.4)

| Endpoint | Method | Deskripsi |
| :--- | :--- | :--- |
| `/api/v1/notifications` | `GET` | Sinkronisasi alert otomatis anti-duplikasi (tagihan rutin H-3, batas kategori warning/exceeded, target tabungan tercapai) + daftar notifikasi & `unread_count` (`?unread_only=true&limit=30`) |
| `/api/v1/notifications/{id}/read` | `PATCH` | Tandai 1 notifikasi sebagai sudah dibaca |
| `/api/v1/notifications/read-all` | `POST` | Tandai seluruh notifikasi belum dibaca sebagai sudah dibaca |
| `/api/v1/transactions/import` | `POST` | Import batch hingga 200 transaksi secara atomik dalam 1 transaksi DB dengan dedup `idempotency_key` |

---

## 14. Forgot Password & Transaction Audit Trail (Phase 2 — Sprint 2.5)

| Endpoint | Method | Deskripsi |
| :--- | :--- | :--- |
| `/api/v1/auth/forgot-password` | `POST` | Minta token reset password acak sekali pakai (hash SHA-256 di DB, TTL 30 menit, anti-enumerasi selalu return `200`). Mendukung env `RESEND_API_KEY`, `MAIL_FROM`, `FRONTEND_BASE_URL` |
| `/api/v1/auth/reset-password` | `POST` | Pakai token reset untuk ganti password baru sekaligus merevokasi seluruh refresh session aktif |
| `/api/v1/transactions/audit-logs` | `GET` | Riwayat audit perubahan (`update`) dan penghapusan (`delete`) transaksi milik user beserta snapshot `before_json` dan `after_json` (`?limit=30`) |
