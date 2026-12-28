package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/budget/domain"
	identityInfra "fintrack/backend/internal/modules/identity/infrastructure"
	"fintrack/backend/internal/platform/database"
)

const (
	demoEmail    = "demo@fintrack.local"
	demoPassword = "DemoFinTrack2026!"
	demoName     = "Ridho Demo"
)

func main() {
	if os.Getenv("APP_ENV") == "production" {
		fmt.Fprintln(os.Stderr, "REFUSED: seed command cannot run when APP_ENV=production")
		os.Exit(1)
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://fintrack:fintrack_dev_password@localhost:5432/fintrack?sslmode=disable"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := database.NewPool(ctx, dbURL)
	if err != nil {
		fmt.Fprintf(os.Stderr, "connect db: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	// Clean previous demo user so re-running seed is idempotent
	if _, err := pool.Exec(ctx, `DELETE FROM users WHERE lower(email) = lower($1)`, demoEmail); err != nil {
		fmt.Fprintf(os.Stderr, "cleanup old demo user: %v\n", err)
		os.Exit(1)
	}

	hasher := identityInfra.NewPasswordHasher()
	pwHash, err := hasher.Hash(demoPassword)
	if err != nil {
		fmt.Fprintf(os.Stderr, "hash password: %v\n", err)
		os.Exit(1)
	}

	// 1. User & Financial Profile
	var userID uuid.UUID
	if err := pool.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, display_name)
		VALUES ($1, $2, $3)
		RETURNING id
	`, demoEmail, pwHash, demoName).Scan(&userID); err != nil {
		fmt.Fprintf(os.Stderr, "insert user: %v\n", err)
		os.Exit(1)
	}

	payday := int16(25)
	if _, err := pool.Exec(ctx, `
		INSERT INTO financial_profiles (user_id, currency_code, timezone, payday_day, opening_balance, setup_completed_at)
		VALUES ($1, 'IDR', 'Asia/Jakarta', $2, 4500000, now())
	`, userID, payday); err != nil {
		fmt.Fprintf(os.Stderr, "insert profile: %v\n", err)
		os.Exit(1)
	}

	// 2. Active Budget Period & Confirmed Plan
	loc, _ := time.LoadLocation("Asia/Jakarta")
	nowLocal := time.Now().In(loc)
	todayLocal := time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, loc)
	bounds, err := domain.ResolvePeriodBounds(todayLocal, &payday, nil)
	if err != nil {
		fmt.Fprintf(os.Stderr, "resolve bounds: %v\n", err)
		os.Exit(1)
	}

	var periodID uuid.UUID
	if err := pool.QueryRow(ctx, `
		INSERT INTO budget_periods (user_id, period_start, period_end, status)
		VALUES ($1, $2::date, $3::date, 'active')
		RETURNING id
	`, userID, bounds.Start.Format("2006-01-02"), bounds.End.Format("2006-01-02")).Scan(&periodID); err != nil {
		fmt.Fprintf(os.Stderr, "insert period: %v\n", err)
		os.Exit(1)
	}

	var planID uuid.UUID
	if err := pool.QueryRow(ctx, `
		INSERT INTO budget_plans (
			budget_period_id, planned_income, fixed_allocations_total,
			savings_allocation, other_allocations_total, variable_budget,
			calculation_basis, confirmed_at
		)
		VALUES ($1, 9500000, 2150000, 2000000, 350000, 5000000, 'planned_income', now())
		RETURNING id
	`, periodID).Scan(&planID); err != nil {
		fmt.Fprintf(os.Stderr, "insert plan: %v\n", err)
		os.Exit(1)
	}

	allocs := []struct {
		t, name string
		amt     int64
	}{
		{"fixed", "Kos & Listrik", 1800000},
		{"fixed", "Internet & Pulsa", 350000},
		{"savings", "Tabungan & Investasi (Bibit/Emas)", 2000000},
		{"other", "Dana Sosial & Keluarga", 350000},
	}
	for _, a := range allocs {
		_, _ = pool.Exec(ctx, `
			INSERT INTO budget_allocations (budget_plan_id, allocation_type, name, amount, is_active)
			VALUES ($1, $2, $3, $4, true)
		`, planID, a.t, a.name, a.amt)
	}

	// Lookup default system categories by name
	catIDs := make(map[string]uuid.UUID)
	rows, err := pool.Query(ctx, `SELECT id, name FROM categories WHERE user_id IS NULL AND is_archived = false`)
	if err == nil {
		for rows.Next() {
			var id uuid.UUID
			var name string
			if rows.Scan(&id, &name) == nil {
				catIDs[name] = id
			}
		}
		rows.Close()
	}

	catPtr := func(name string) *uuid.UUID {
		if id, ok := catIDs[name]; ok {
			return &id
		}
		return nil
	}

	// 3. Category Budgets (safe, warning, exceeded variety)
	cbSeed := []struct {
		cat   string
		limit int64
	}{
		{"Food & Beverage", 1500000},
		{"Transportation", 600000},
		{"Shopping", 800000},
		{"Entertainment", 400000},
	}
	for _, cb := range cbSeed {
		if cid := catPtr(cb.cat); cid != nil {
			_, _ = pool.Exec(ctx, `
				INSERT INTO category_budgets (user_id, budget_period_id, category_id, limit_amount, warning_threshold_percent)
				VALUES ($1, $2, $3, $4, 80)
			`, userID, periodID, *cid, cb.limit)
		}
	}

	// 4. Realistic Transactions within active period
	dayOffset := func(daysAgo int) time.Time {
		d := nowLocal.AddDate(0, 0, -daysAgo)
		if d.Before(bounds.Start) {
			d = bounds.Start.Add(12 * time.Hour)
		}
		return time.Date(d.Year(), d.Month(), d.Day(), 12, 0, 0, 0, loc).UTC()
	}

	txSeed := []struct {
		txType   string
		cat      string
		amount   int64
		desc     string
		method   *string
		variable bool
		daysAgo  int
	}{
		{"income", "Salary", 9500000, "Gaji Bulanan", nil, false, 10},
		{"income", "Freelance", 1250000, "Project Landing Page", nil, false, 4},
		{"expense", "Bills", 1800000, "Bayar Kos & Listrik", strPtr("transfer"), false, 9},
		{"expense", "Bills", 350000, "Tagihan Internet Fiber", strPtr("transfer"), false, 8},
		{"expense", "Food & Beverage", 285000, "Belanja Bahan Masak Mingguan", strPtr("qris"), true, 8},
		{"expense", "Food & Beverage", 165000, "Makan Malam Bareng Teman", strPtr("qris"), true, 7},
		{"expense", "Transportation", 150000, "Isi Bensin Pertamax", strPtr("e-wallet"), true, 6},
		{"expense", "Shopping", 680000, "Sepatu Lari Diskon", strPtr("debit"), true, 6},
		{"expense", "Food & Beverage", 240000, "Ngopi & Brunch Weekend", strPtr("qris"), true, 5},
		{"expense", "Entertainment", 186000, "Langganan Netflix & Spotify", strPtr("debit"), true, 5},
		{"expense", "Transportation", 195000, "Grab & Parkir Kantor", strPtr("e-wallet"), true, 4},
		{"expense", "Food & Beverage", 310000, "Restoran Jepang", strPtr("qris"), true, 3},
		{"expense", "Entertainment", 260000, "Nonton Bioskop IMAX + Popcorn", strPtr("qris"), true, 2},
		{"expense", "Food & Beverage", 175000, "Makan Siang & Kopi Susu", strPtr("qris"), true, 1},
		{"expense", "Transportation", 145000, "Gojek & Tol Dalam Kota", strPtr("e-wallet"), true, 1},
		{"expense", "Shopping", 215000, "Skincare & Kebutuhan Mandi", strPtr("qris"), true, 0},
		{"expense", "Food & Beverage", 65000, "Kopi Pagi & Roti", strPtr("qris"), true, 0},
	}

	for _, tx := range txSeed {
		_, err := pool.Exec(ctx, `
			INSERT INTO transactions (
				user_id, budget_period_id, category_id, transaction_type, amount,
				description, occurred_at, payment_method, counts_toward_variable_budget
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, userID, periodID, catPtr(tx.cat), tx.txType, tx.amount, tx.desc, dayOffset(tx.daysAgo), tx.method, tx.variable)
		if err != nil {
			fmt.Fprintf(os.Stderr, "insert tx %q: %v\n", tx.desc, err)
			os.Exit(1)
		}
	}

	// 5. Multi-Instrument Savings Goals & Contributions
	type goalSeed struct {
		name, inst, platform, status string
		target, est                  int64
		targetDate                   string
		deposits                     []int64
	}
	goals := []goalSeed{
		{"Dana Darurat", "reksadana", "Bibit", "active", 15000000, 8780000, "2027-06-30", []int64{3000000, 3000000, 2500000}},
		{"Tabungan Emas 10 Gram", "emas", "Pegadaian", "active", 14000000, 6550000, "2027-12-31", []int64{3200000, 3000000}},
		{"Liburan Akhir Tahun", "bank", "SeaBank", "completed", 5000000, 5045000, "2026-12-20", []int64{2500000, 2500000}},
	}
	for _, g := range goals {
		var goalID uuid.UUID
		if err := pool.QueryRow(ctx, `
			INSERT INTO savings_goals (user_id, name, instrument_type, platform_name, target_amount, current_estimated_value, target_date, status)
			VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8)
			RETURNING id
		`, userID, g.name, g.inst, g.platform, g.target, g.est, g.targetDate, g.status).Scan(&goalID); err != nil {
			fmt.Fprintf(os.Stderr, "insert goal %q: %v\n", g.name, err)
			os.Exit(1)
		}
		for i, amt := range g.deposits {
			dt := nowLocal.AddDate(0, -(len(g.deposits) - i), 0).Format("2006-01-02")
			_, _ = pool.Exec(ctx, `
				INSERT INTO savings_contributions (savings_goal_id, user_id, contribution_type, amount, contribution_date, note)
				VALUES ($1, $2, 'deposit', $3, $4::date, $5)
			`, goalID, userID, amt, dt, fmt.Sprintf("Setoran rutin #%d", i+1))
		}
	}

	// 6. Recurring Templates (including 1 due today so Dashboard highlights it)
	todayStr := nowLocal.Format("2006-01-02")
	inTwoDays := nowLocal.AddDate(0, 0, 2).Format("2006-01-02")
	nextMonth25 := nowLocal.AddDate(0, 1, 0)
	nextPaydayStr := time.Date(nextMonth25.Year(), nextMonth25.Month(), 25, 0, 0, 0, 0, loc).Format("2006-01-02")

	recSeed := []struct {
		txType, cat, desc, freq, nextDate string
		amount                            int64
		method                            *string
		day                               int16
	}{
		{"income", "Salary", "Gaji Bulanan", "monthly", nextPaydayStr, 9500000, nil, 25},
		{"expense", "Bills", "Bayar Kos & Listrik", "monthly", todayStr, 1800000, strPtr("transfer"), int16(nowLocal.Day())},
		{"expense", "Bills", "Internet Fiber & Pulsa", "monthly", inTwoDays, 350000, strPtr("qris"), int16(nowLocal.AddDate(0, 0, 2).Day())},
	}
	for _, rc := range recSeed {
		_, _ = pool.Exec(ctx, `
			INSERT INTO recurring_templates (
				user_id, category_id, transaction_type, amount, description,
				payment_method, counts_toward_variable_budget, frequency, day_of_month, next_run_date, is_active
			)
			VALUES ($1, $2, $3, $4, $5, $6, false, $7, $8, $9::date, true)
		`, userID, catPtr(rc.cat), rc.txType, rc.amount, rc.desc, rc.method, rc.freq, rc.day, rc.nextDate)
	}

	fmt.Println("Demo data seeded successfully!")
	fmt.Printf("  Email    : %s\n", demoEmail)
	fmt.Printf("  Password : %s\n", demoPassword)
}

func strPtr(s string) *string { return &s }
