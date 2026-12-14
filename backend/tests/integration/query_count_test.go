package integration

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/app"
	"fintrack/backend/internal/config"
	"fintrack/backend/internal/platform/database"
	"fintrack/backend/internal/platform/logger"
)

// queryCounter counts SQL statements sent to PostgreSQL (BEGIN/COMMIT/ROLLBACK excluded).
type queryCounter struct {
	n atomic.Int64
}

func (c *queryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	sql := strings.ToLower(strings.TrimSpace(data.SQL))
	if strings.HasPrefix(sql, "begin") || strings.HasPrefix(sql, "commit") || strings.HasPrefix(sql, "rollback") {
		return ctx
	}
	c.n.Add(1)
	return ctx
}

func (c *queryCounter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// TestQueryCountPerRequest measures how many SQL statements each read endpoint issues,
// so that optimizations can be compared with numbers instead of assumptions.
func TestQueryCountPerRequest(t *testing.T) {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://fintrack:fintrack_dev_password@localhost:5432/fintrack?sslmode=disable"
	}

	cfg := config.Config{
		AppEnv:             "test",
		AppPort:            "8080",
		AppTimezone:        "Asia/Jakarta",
		DatabaseURL:        dbURL,
		AuthJWTSecret:      "integration-test-secret-key-32-bytes",
		AuthAccessTokenTTL: 15 * time.Minute,
		AuthRefreshTTL:     24 * time.Hour,
		CORSAllowedOrigins: []string{"http://localhost:5173"},
	}

	counter := &queryCounter{}
	ctx := context.Background()
	pool, err := database.NewPool(ctx, dbURL, func(c *pgxpool.Config) {
		c.ConnConfig.Tracer = counter
	})
	if err != nil {
		t.Fatalf("create pool: %v", err)
	}
	application := app.NewWithPool(cfg, logger.New("test"), pool)
	defer application.Close()

	if err := application.DB.Ping(ctx); err != nil {
		t.Skipf("PostgreSQL not reachable: %v", err)
	}

	email := fmt.Sprintf("qcount-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) = lower($1)", email)
	})
	token := registerUserForTest(t, application.Router, email, "Query Count User")

	// Setup: payday profile, confirmed plan with allocations, and some transactions.
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code": "IDR", "timezone": "Asia/Jakarta", "payday_day": 25, "opening_balance": 1000000,
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("profile setup failed (%d): %s", resp.Code, resp.Body.String())
	}
	cur := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, token, nil)
	if cur.Code != http.StatusOK {
		t.Fatalf("current period failed (%d): %s", cur.Code, cur.Body.String())
	}
	periodID := jsonField(t, cur.Body.Bytes(), "period", "id")
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/plan", map[string]any{
		"planned_income": 6500000, "calculation_basis": "planned_income", "confirm": true,
		"allocations": []map[string]any{
			{"allocation_type": "fixed", "name": "Sewa", "amount": 1050000},
			{"allocation_type": "savings", "name": "Tabungan", "amount": 1500000},
		},
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("plan setup failed (%d): %s", resp.Code, resp.Body.String())
	}
	now := time.Now().UTC().Format(time.RFC3339)
	for i := 0; i < 3; i++ {
		if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
			"transaction_type": "expense", "amount": 25000 + i, "occurred_at": now, "payment_method": "qris",
		}, token, nil); resp.Code != http.StatusCreated {
			t.Fatalf("tx setup failed (%d): %s", resp.Code, resp.Body.String())
		}
	}

	measure := func(paths ...string) int64 {
		counter.n.Store(0)
		for _, p := range paths {
			if resp := doJSONRequest(t, application.Router, http.MethodGet, p, nil, token, nil); resp.Code != http.StatusOK {
				t.Fatalf("GET %s failed (%d): %s", p, resp.Code, resp.Body.String())
			}
		}
		return counter.n.Load()
	}

	scenarios := []struct {
		name  string
		paths []string
	}{
		{"dashboard", []string{"/api/v1/dashboard"}},
		{"report summary (payday_period)", []string{"/api/v1/reports/summary?mode=payday_period"}},
		{"report summary (calendar_month)", []string{"/api/v1/reports/summary?mode=calendar_month"}},
		{"reports page: 3 separate calls (payday_period)", []string{
			"/api/v1/reports/summary?mode=payday_period",
			"/api/v1/reports/expenses-by-category?mode=payday_period",
			"/api/v1/reports/trends?granularity=daily&mode=payday_period",
		}},
		{"reports page: 1 overview call (payday_period)", []string{
			"/api/v1/reports/overview?granularity=daily&mode=payday_period",
		}},
		{"reports page: 1 overview call (calendar_month)", []string{
			"/api/v1/reports/overview?granularity=daily&mode=calendar_month",
		}},
	}

	for _, sc := range scenarios {
		got := measure(sc.paths...)
		t.Logf("QUERIES %-50s = %d", sc.name, got)
	}

	for _, p := range []string{"/api/v1/transactions?page_size=15", "/api/v1/categories"} {
		resp := doJSONRequest(t, application.Router, http.MethodGet, p, nil, token, nil)
		if resp.Code != http.StatusOK {
			t.Fatalf("GET %s failed (%d): %s", p, resp.Code, resp.Body.String())
		}
		t.Logf("PAYLOAD %-40s = %d bytes", p, resp.Body.Len())
	}
}
