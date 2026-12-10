Panduan Optimasi Query Golang & PostgreSQL
Dokumen ini membahas strategi dan teknik optimasi performa query database PostgreSQL pada aplikasi backend yang dikembangkan menggunakan Golang. Tujuan utamanya adalah meningkatkan kecepatan akses data, mengurangi waktu eksekusi query, meminimalkan beban database, serta memastikan aplikasi tetap responsif ketika diakses oleh banyak pengguna secara bersamaan.

Pembahasan berfokus pada analisis query, pemilihan indexing yang tepat, optimasi struktur SQL, pengelolaan koneksi database, serta penerapan teknik caching untuk mengurangi beban akses langsung ke database.

Selain optimasi pada sisi database, dokumen ini juga membahas bagaimana implementasi backend Golang dapat dioptimalkan melalui pengelolaan connection pool, context timeout, transaksi database, batch processing, dan penggunaan library seperti pgx.

Tujuan utama
1. Mempercepat waktu eksekusi query PostgreSQL.
2. Mengurangi penggunaan resource CPU dan memory database.
3. Mengoptimalkan penggunaan index agar pencarian data lebih efisien.
4. Mengurangi jumlah query yang tidak diperlukan, termasuk masalah N+1 Query.
5. Mengoptimalkan pagination untuk tabel dengan jumlah data besar.
6. Mengelola koneksi database agar lebih stabil ketika terjadi concurrent request.
7. Menerapkan caching untuk data yang sering diakses.
8. Meningkatkan scalability backend ketika jumlah pengguna bertambah.
9. Memastikan optimasi tidak mengorbankan konsistensi dan keamanan data.

Hasil yang diharapkan
Setelah menerapkan panduan ini, diharapkan aplikasi memiliki:
- Response time API yang lebih cepat.
- Query database yang lebih efisien.
- Penggunaan resource database yang lebih optimal.
- Kemampuan menangani concurrent users dengan lebih baik.
- Risiko bottleneck database yang lebih rendah.
- Performa aplikasi yang lebih stabil dan scalable.

Prinsip utama: Jangan melakukan optimasi berdasarkan asumsi. Identifikasi bottleneck menggunakan monitoring dan EXPLAIN ANALYZE, lakukan perubahan secara terukur, kemudian bandingkan hasil sebelum dan sesudah optimasi.


---

## Implementasi Optimasi pada FinTrack

Berikut optimasi terukur yang sudah diterapkan pada backend FinTrack (`Go + pgx/v5 + PostgreSQL 16`):

1. **Indexing Terarah ([000005_optimize_query_indexes.up.sql](../backend/db/migrations/000005_optimize_query_indexes.up.sql)):**
   - `ix_budget_allocations_plan_id` pada `budget_allocations (budget_plan_id)` untuk mencegah sequential scan saat membaca rincian alokasi plan.
   - `ix_transactions_user_type_occurred` (partial index `WHERE deleted_at IS NULL AND status = 'posted'`) untuk mempercepat filter tipe transaksi & agregasi `GetBreakdownByCategory`.
   - `ix_transactions_user_unassigned` (partial index `WHERE budget_period_id IS NULL AND deleted_at IS NULL`) untuk mempercepat backfill periode transaksi.
2. **Fast Read Path pada `EnsureActivePeriod` ([budget/infrastructure/repository.go](../backend/internal/modules/budget/infrastructure/repository.go)):**
   - Menghindari pembukaan transaksi tulis (`BEGIN` + `UPDATE` + `INSERT ON CONFLICT`) pada setiap `GET /dashboard` dan `GET /budget-periods/current` ketika periode aktif sudah tersedia (cukup 1 `SELECT` terindeks).
3. **Batch Processing dengan `pgx.Batch` ([budget/infrastructure/repository.go](../backend/internal/modules/budget/infrastructure/repository.go)):**
   - `UpsertPlanWithAllocations` mengirim seluruh `INSERT INTO budget_allocations` dalam 1 round-trip jaringan melalui `tx.SendBatch`.
4. **Parallel Independent Read Queries (`errgroup`) ([report/application/service.go](../backend/internal/modules/report/application/service.go)):**
   - `GetDashboard` menjalankan `GetCashPosition`, `GetBreakdownByCategory`, dan `GetRecentTransactions` secara paralel sehingga latensi ke Neon PostgreSQL turun dari `3 × RTT` menjadi `1 × RTT`.
5. **Connection Pool & Timeout ([postgres.go](../backend/internal/platform/database/postgres.go), [routes.go](../backend/internal/app/routes.go)):**
   - `pgx.QueryExecModeExec` (kompatibel penuh dengan Neon PgBouncer pooler), `MinConns = 0` (memungkinkan Neon Free compute auto-suspend saat idle), `ConnectTimeout = 10s`, `HealthCheckPeriod = 1m`, serta request context timeout `25s`.

### Contoh Verifikasi `EXPLAIN ANALYZE`

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT t.category_id, COALESCE(c.name, 'Uncategorized'), SUM(t.amount), COUNT(*)
FROM transactions t
LEFT JOIN categories c ON c.id = t.category_id
WHERE t.user_id = '<USER_UUID>'
  AND t.transaction_type = 'expense'
  AND t.occurred_at >= '2026-11-30T00:00:00Z'
  AND t.occurred_at < '2026-12-31T00:00:00Z'
  AND t.status = 'posted'
  AND t.deleted_at IS NULL
GROUP BY t.category_id, COALESCE(c.name, 'Uncategorized');
```
