package config

import (
	"fmt"
	"os"
	"strings"
	"time"
)

type Config struct {
	AppEnv             string
	AppPort            string
	AppTimezone        string
	DatabaseURL        string
	AuthJWTSecret      string
	AuthAccessTokenTTL time.Duration
	AuthRefreshTTL     time.Duration
	CORSAllowedOrigins []string
}

func Load() (Config, error) {
	accessTTL, err := parseDurationEnv("AUTH_ACCESS_TOKEN_TTL", 15*time.Minute)
	if err != nil {
		return Config{}, err
	}

	refreshTTL, err := parseDurationEnv("AUTH_REFRESH_TOKEN_TTL", 720*time.Hour)
	if err != nil {
		return Config{}, err
	}

	originsRaw := getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:5173")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		if trimmed := strings.TrimRight(strings.TrimSpace(o), "/"); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	port := getEnv("PORT", getEnv("APP_PORT", "8080"))
	jwtSecret := getEnv("AUTH_JWT_SECRET", getEnv("JWT_SECRET", "dev-secret-change-in-production"))

	cfg := Config{
		AppEnv:             getEnv("APP_ENV", "development"),
		AppPort:            port,
		AppTimezone:        getEnv("APP_TIMEZONE", "Asia/Jakarta"),
		DatabaseURL:        getEnv("DATABASE_URL", "postgres://fintrack:fintrack_dev_password@localhost:5432/fintrack?sslmode=disable"),
		AuthJWTSecret:      jwtSecret,
		AuthAccessTokenTTL: accessTTL,
		AuthRefreshTTL:     refreshTTL,
		CORSAllowedOrigins: origins,
	}

	// Production security guard: refuse to boot with weak or default JWT secret.
	if cfg.AppEnv == "production" {
		if len(cfg.AuthJWTSecret) < 32 || strings.Contains(strings.ToLower(cfg.AuthJWTSecret), "change-me") || strings.Contains(strings.ToLower(cfg.AuthJWTSecret), "dev-secret") {
			return Config{}, fmt.Errorf("AUTH_JWT_SECRET must be a strong random secret (>= 32 chars) in production")
		}
	}

	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func parseDurationEnv(key string, fallback time.Duration) (time.Duration, error) {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return 0, fmt.Errorf("invalid duration for %s: %w", key, err)
	}
	return d, nil
}
