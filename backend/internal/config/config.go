package config

import (
	"bufio"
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
	GeminiAPIKey       string
	GeminiModel        string
}

func Load() (Config, error) {
	// Load local .env files if present (never overwrites existing OS/Render env vars).
	loadDotEnvIfPresent(".env", "backend/.env", "../.env")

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
		GeminiAPIKey:       getEnv("GEMINI_API_KEY", ""),
		GeminiModel:        getEnv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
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

func loadDotEnvIfPresent(paths ...string) {
	for _, p := range paths {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			line = strings.TrimPrefix(line, "export ")
			idx := strings.IndexByte(line, '=')
			if idx <= 0 {
				continue
			}
			key := strings.TrimSpace(line[:idx])
			val := strings.TrimSpace(line[idx+1:])
			if len(val) >= 2 && ((val[0] == '"' && val[len(val)-1] == '"') || (val[0] == '\'' && val[len(val)-1] == '\'')) {
				val = val[1 : len(val)-1]
			}
			if key != "" && os.Getenv(key) == "" {
				_ = os.Setenv(key, val)
			}
		}
		_ = f.Close()
	}
}
