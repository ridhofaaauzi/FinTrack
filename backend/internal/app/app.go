package app

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/db"
	"fintrack/backend/internal/config"
	"fintrack/backend/internal/middleware"
	budgetApp "fintrack/backend/internal/modules/budget/application"
	budgetHTTP "fintrack/backend/internal/modules/budget/delivery/http"
	budgetInfra "fintrack/backend/internal/modules/budget/infrastructure"
	categoryApp "fintrack/backend/internal/modules/category/application"
	categoryHTTP "fintrack/backend/internal/modules/category/delivery/http"
	categoryInfra "fintrack/backend/internal/modules/category/infrastructure"
	identityApp "fintrack/backend/internal/modules/identity/application"
	identityHTTP "fintrack/backend/internal/modules/identity/delivery/http"
	identityInfra "fintrack/backend/internal/modules/identity/infrastructure"
	notifApp "fintrack/backend/internal/modules/notification/application"
	notifHTTP "fintrack/backend/internal/modules/notification/delivery/http"
	notifInfra "fintrack/backend/internal/modules/notification/infrastructure"
	profileApp "fintrack/backend/internal/modules/profile/application"
	profileHTTP "fintrack/backend/internal/modules/profile/delivery/http"
	profileInfra "fintrack/backend/internal/modules/profile/infrastructure"
	recurringApp "fintrack/backend/internal/modules/recurring/application"
	recurringHTTP "fintrack/backend/internal/modules/recurring/delivery/http"
	recurringInfra "fintrack/backend/internal/modules/recurring/infrastructure"
	reportApp "fintrack/backend/internal/modules/report/application"
	reportHTTP "fintrack/backend/internal/modules/report/delivery/http"
	reportInfra "fintrack/backend/internal/modules/report/infrastructure"
	savingsApp "fintrack/backend/internal/modules/savings/application"
	savingsHTTP "fintrack/backend/internal/modules/savings/delivery/http"
	savingsInfra "fintrack/backend/internal/modules/savings/infrastructure"
	txApp "fintrack/backend/internal/modules/transaction/application"
	txHTTP "fintrack/backend/internal/modules/transaction/delivery/http"
	txInfra "fintrack/backend/internal/modules/transaction/infrastructure"
	walletApp "fintrack/backend/internal/modules/wallet/application"
	walletHTTP "fintrack/backend/internal/modules/wallet/delivery/http"
	walletInfra "fintrack/backend/internal/modules/wallet/infrastructure"
	worklogApp "fintrack/backend/internal/modules/worklog/application"
	worklogHTTP "fintrack/backend/internal/modules/worklog/delivery/http"
	worklogInfra "fintrack/backend/internal/modules/worklog/infrastructure"
	"fintrack/backend/internal/platform/clock"
	"fintrack/backend/internal/platform/database"
)

type App struct {
	Config             config.Config
	Logger             *slog.Logger
	Clock              clock.Clock
	DB                 *pgxpool.Pool
	Router             http.Handler
	tokenVerifier      middleware.TokenVerifier
	identityHandler    *identityHTTP.Handler
	profileHandler     *profileHTTP.Handler
	categoryHandler    *categoryHTTP.Handler
	transactionHandler *txHTTP.Handler
	budgetHandler      *budgetHTTP.Handler
	reportHandler      *reportHTTP.Handler
	savingsHandler     *savingsHTTP.Handler
	recurringHandler   *recurringHTTP.Handler
	notifHandler       *notifHTTP.Handler
	worklogHandler     *worklogHTTP.Handler
	walletHandler      *walletHTTP.Handler
}

func New(ctx context.Context, cfg config.Config, log *slog.Logger) (*App, error) {
	pool, err := database.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	if err := database.RunMigrations(ctx, pool, db.MigrationsFS, log); err != nil {
		pool.Close()
		return nil, err
	}
	return NewWithPool(cfg, log, pool), nil
}

// NewWithPool wires the application around an existing pool (lets tests supply an instrumented pool).
func NewWithPool(cfg config.Config, log *slog.Logger, pool *pgxpool.Pool) *App {
	clk := clock.NewSystemClock()

	// Identity module
	passwordHasher := identityInfra.NewPasswordHasher()
	tokenManager := identityInfra.NewTokenManager(cfg.AuthJWTSecret, cfg.AuthAccessTokenTTL, cfg.AuthRefreshTTL, clk)
	identityRepo := identityInfra.NewRepository(pool)
	identitySvc := identityApp.NewService(identityRepo, passwordHasher, tokenManager, clk, cfg.AppTimezone, log)
	identityHandler := identityHTTP.NewHandler(identitySvc, cfg.AppEnv == "production")

	// Financial profile module
	profileRepo := profileInfra.NewRepository(pool)
	profileSvc := profileApp.NewService(profileRepo, clk)
	profileHandler := profileHTTP.NewHandler(profileSvc)

	// Category module
	categoryRepo := categoryInfra.NewRepository(pool)
	categorySvc := categoryApp.NewService(categoryRepo)
	categoryHandler := categoryHTTP.NewHandler(categorySvc)

	// Transaction module
	txRepo := txInfra.NewRepository(pool)
	receiptScanner := txInfra.NewReceiptScanner(cfg.GeminiAPIKey, cfg.GeminiModel)
	txSvc := txApp.NewService(txRepo, receiptScanner)
	txHandler := txHTTP.NewHandler(txSvc)

	// Budget & Payday module
	budgetRepo := budgetInfra.NewRepository(pool)
	budgetSvc := budgetApp.NewService(budgetRepo, clk)
	budgetHandler := budgetHTTP.NewHandler(budgetSvc)

	// Dashboard & Reporting module
	reportRepo := reportInfra.NewRepository(pool)
	reportSvc := reportApp.NewService(reportRepo, budgetSvc, clk)
	reportHandler := reportHTTP.NewHandler(reportSvc)

	// Savings Goals module
	savingsRepo := savingsInfra.NewRepository(pool)
	savingsSvc := savingsApp.NewService(savingsRepo)
	savingsHandler := savingsHTTP.NewHandler(savingsSvc)

	// Recurring Transactions module
	recurringRepo := recurringInfra.NewRepository(pool)
	recurringSvc := recurringApp.NewService(recurringRepo, clk)
	recurringHandler := recurringHTTP.NewHandler(recurringSvc)

	// Notifications module
	notifRepo := notifInfra.NewRepository(pool)
	notifSvc := notifApp.NewService(notifRepo, clk)
	notifHandler := notifHTTP.NewHandler(notifSvc)

	// Daily Wage & Work Logs module
	worklogRepo := worklogInfra.NewRepository(pool)
	worklogSvc := worklogApp.NewService(worklogRepo, budgetSvc, clk)
	worklogHandler := worklogHTTP.NewHandler(worklogSvc)

	// Multi-Wallet & Accounts module
	walletRepo := walletInfra.NewRepository(pool)
	walletSvc := walletApp.NewService(walletRepo)
	walletHandler := walletHTTP.NewHandler(walletSvc)

	a := &App{
		Config:             cfg,
		Logger:             log,
		Clock:              clk,
		DB:                 pool,
		tokenVerifier:      tokenManager,
		identityHandler:    identityHandler,
		profileHandler:     profileHandler,
		categoryHandler:    categoryHandler,
		transactionHandler: txHandler,
		budgetHandler:      budgetHandler,
		reportHandler:      reportHandler,
		savingsHandler:     savingsHandler,
		recurringHandler:   recurringHandler,
		notifHandler:       notifHandler,
		worklogHandler:     worklogHandler,
		walletHandler:      walletHandler,
	}
	a.Router = a.newRouter()

	return a
}

func (a *App) Close() {
	if a.DB != nil {
		a.DB.Close()
	}
}
