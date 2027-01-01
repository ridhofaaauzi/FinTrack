package app

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/platform/httpx"
)

func (a *App) newRouter() http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.Recovery(a.Logger))
	r.Use(chiMiddleware.Timeout(25 * time.Second))
	r.Use(middleware.AccessLog(a.Logger))
	r.Use(middleware.SecurityHeaders)
	r.Use(chiMiddleware.Compress(5))
	r.Use(middleware.MaxBodySize(1 << 20)) // 1 MiB max JSON body
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   a.Config.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Request-ID", "Idempotency-Key"},
		ExposedHeaders:   []string{"X-Request-ID"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Health endpoints (liveness & readiness)
	healthHandler := func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
	r.Get("/health", healthHandler)
	r.Get("/healthz", healthHandler)

	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := a.DB.Ping(ctx); err != nil {
			httpx.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not ready.", middleware.GetRequestID(r.Context()))
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]string{"status": "ready"})
	})

	authRateLimiter := middleware.NewRateLimiter(20, 10)
	importRateLimiter := middleware.NewRateLimiter(10, 5)
	receiptScanRateLimiter := middleware.NewRateLimiter(6, 3)

	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/ping", func(w http.ResponseWriter, r *http.Request) {
			httpx.JSON(w, http.StatusOK, map[string]string{
				"service": "fintrack-api",
				"status":  "ok",
			})
		})

		// Public auth routes (rate-limited; cookie endpoints enforce trusted Origin against CSRF)
		trustedOrigin := middleware.RequireTrustedOrigin(a.Config.CORSAllowedOrigins)
		api.Route("/auth", func(auth chi.Router) {
			auth.Use(authRateLimiter.Middleware)
			auth.Post("/register", a.identityHandler.Register)
			auth.Post("/login", a.identityHandler.Login)
			auth.Post("/forgot-password", a.identityHandler.ForgotPassword)
			auth.Post("/reset-password", a.identityHandler.ResetPassword)
			auth.With(trustedOrigin).Post("/refresh", a.identityHandler.Refresh)
			auth.With(trustedOrigin).Post("/logout", a.identityHandler.Logout)
		})

		// Protected routes (require valid Bearer access token)
		api.Group(func(protected chi.Router) {
			protected.Use(middleware.Auth(a.tokenVerifier))

			protected.Get("/me", a.identityHandler.GetMe)
			protected.Patch("/me", a.identityHandler.UpdateMe)

			protected.Get("/financial-profile", a.profileHandler.GetProfile)
			protected.Put("/financial-profile", a.profileHandler.UpdateProfile)

			protected.Route("/categories", func(cat chi.Router) {
				cat.Get("/", a.categoryHandler.List)
				cat.Post("/", a.categoryHandler.Create)
				cat.Patch("/{id}", a.categoryHandler.Update)
				cat.Delete("/{id}", a.categoryHandler.Archive)
			})

			protected.Route("/wallets", func(w chi.Router) {
				w.Get("/", a.walletHandler.List)
				w.Post("/", a.walletHandler.Create)
				w.Patch("/{id}", a.walletHandler.Update)
				w.Post("/{id}/reconcile", a.walletHandler.Reconcile)
				w.Delete("/{id}", a.walletHandler.Archive)
			})

			protected.Route("/transactions", func(tx chi.Router) {
				tx.Get("/", a.transactionHandler.List)
				tx.Post("/", a.transactionHandler.Create)
				tx.With(importRateLimiter.Middleware).Post("/import", a.transactionHandler.BatchImport)
				tx.With(receiptScanRateLimiter.MiddlewareByUserOrIP).Post("/scan-receipt", a.transactionHandler.ScanReceipt)
				tx.Get("/audit-logs", a.transactionHandler.ListAuditLogs)
				tx.Get("/{id}", a.transactionHandler.GetByID)
				tx.Patch("/{id}", a.transactionHandler.Update)
				tx.Delete("/{id}", a.transactionHandler.Delete)
			})

			protected.Route("/budget-periods", func(bp chi.Router) {
				bp.Get("/current", a.budgetHandler.GetCurrentPeriod)
				bp.Get("/", a.budgetHandler.ListPeriods)
				bp.Get("/{id}/plan", a.budgetHandler.GetPeriodPlan)
				bp.Put("/{id}/plan", a.budgetHandler.UpsertPeriodPlan)
				bp.Get("/{id}/category-budgets", a.budgetHandler.GetCategoryBudgets)
				bp.Put("/{id}/category-budgets", a.budgetHandler.ReplaceCategoryBudgets)
			})

			protected.Get("/dashboard", a.reportHandler.GetDashboard)
			protected.Route("/reports", func(rep chi.Router) {
				rep.Get("/summary", a.reportHandler.GetSummary)
				rep.Get("/overview", a.reportHandler.GetOverview)
				rep.Get("/expenses-by-category", a.reportHandler.GetExpensesByCategory)
				rep.Get("/trends", a.reportHandler.GetTrends)
			})

			protected.Route("/savings-goals", func(sg chi.Router) {
				sg.Get("/", a.savingsHandler.ListGoals)
				sg.Post("/", a.savingsHandler.CreateGoal)
				sg.Get("/{id}", a.savingsHandler.GetGoalDetail)
				sg.Patch("/{id}", a.savingsHandler.UpdateGoal)
				sg.Post("/{id}/contributions", a.savingsHandler.AddContribution)
				sg.Delete("/{id}/contributions/{contribution_id}", a.savingsHandler.DeleteContribution)
			})

			protected.Route("/recurring-templates", func(rt chi.Router) {
				rt.Get("/", a.recurringHandler.List)
				rt.Post("/", a.recurringHandler.Create)
				rt.Post("/process-due", a.recurringHandler.ProcessDue)
				rt.Patch("/{id}", a.recurringHandler.Update)
				rt.Delete("/{id}", a.recurringHandler.Delete)
				rt.Post("/{id}/generate-now", a.recurringHandler.GenerateNow)
			})

			protected.Route("/notifications", func(nt chi.Router) {
				nt.Get("/", a.notifHandler.List)
				nt.Post("/read-all", a.notifHandler.MarkAllRead)
				nt.Patch("/{id}/read", a.notifHandler.MarkRead)
			})

			protected.Route("/work-logs", func(wl chi.Router) {
				wl.Get("/summary", a.worklogHandler.GetSummary)
				wl.Post("/batch", a.worklogHandler.BatchUpsertLogs)
				wl.Put("/{date}", a.worklogHandler.UpsertLog)
				wl.Delete("/{date}", a.worklogHandler.DeleteLog)
				wl.Post("/settle", a.worklogHandler.SettlePeriod)
			})
		})
	})

	return r
}
