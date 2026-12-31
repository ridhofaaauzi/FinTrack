package db

import "embed"

// MigrationsFS embeds all SQL "up" migration files so the API binary can apply
// pending schema migrations automatically on startup with zero external CLI tools.
//
//go:embed migrations/*.up.sql
var MigrationsFS embed.FS
