package app

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/config"
	"fintrack/backend/internal/platform/clock"
	"fintrack/backend/internal/platform/database"
)

type App struct {
	Config config.Config
	Logger *slog.Logger
	Clock  clock.Clock
	DB     *pgxpool.Pool
	Router http.Handler
}

func New(ctx context.Context, cfg config.Config, log *slog.Logger) (*App, error) {
	pool, err := database.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}

	a := &App{
		Config: cfg,
		Logger: log,
		Clock:  clock.NewSystemClock(),
		DB:     pool,
	}
	a.Router = a.newRouter()

	return a, nil
}

func (a *App) Close() {
	if a.DB != nil {
		a.DB.Close()
	}
}
