package application

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"fintrack/backend/internal/modules/identity/domain"
)

const passwordResetTTL = 30 * time.Minute

// RequestPasswordReset generates a one-time random reset token (30-min TTL) for existing users.
// Unknown emails succeed silently to prevent account enumeration.
func (s *Service) RequestPasswordReset(ctx context.Context, rawEmail string) (string, error) {
	email, err := domain.NormalizeEmail(rawEmail)
	if err != nil {
		return "", err
	}

	user, err := s.repo.FindUserByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, domain.ErrUserNotFound) {
			return "", nil
		}
		return "", err
	}

	rawBytes := make([]byte, 32)
	if _, err := rand.Read(rawBytes); err != nil {
		return "", fmt.Errorf("generate reset token: %w", err)
	}
	rawToken := base64.RawURLEncoding.EncodeToString(rawBytes)
	tokenHash := hashResetToken(rawToken)

	expiresAt := s.clock.Now().Add(passwordResetTTL)
	if err := s.repo.CreatePasswordResetToken(ctx, user.ID, tokenHash, expiresAt); err != nil {
		return "", err
	}

	s.dispatchResetEmail(ctx, user.Email, user.DisplayName, rawToken)
	return rawToken, nil
}

func (s *Service) ResetPassword(ctx context.Context, rawToken, newPassword string) error {
	trimmed := strings.TrimSpace(rawToken)
	if len(trimmed) < 16 {
		return domain.ErrInvalidToken
	}
	if err := domain.ValidatePassword(newPassword); err != nil {
		return err
	}

	hash, err := s.hasher.Hash(newPassword)
	if err != nil {
		return fmt.Errorf("hash new password: %w", err)
	}

	return s.repo.ConsumePasswordResetToken(ctx, hashResetToken(trimmed), hash, s.clock.Now())
}

func hashResetToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func (s *Service) dispatchResetEmail(ctx context.Context, toEmail, displayName, rawToken string) {
	apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("FRONTEND_BASE_URL")), "/")
	if baseURL == "" {
		baseURL = "http://localhost:5173"
	}
	resetURL := fmt.Sprintf("%s/auth?mode=reset&token=%s", baseURL, rawToken)

	if apiKey == "" {
		// In non-production without Resend configured, log info without failing.
		if os.Getenv("APP_ENV") != "production" {
			s.logger.Info("password reset link generated (no RESEND_API_KEY configured)",
				slog.String("email", toEmail),
				slog.String("reset_url", resetURL),
			)
		}
		return
	}

	from := strings.TrimSpace(os.Getenv("MAIL_FROM"))
	if from == "" {
		from = "FinTrack <onboarding@resend.dev>"
	}

	bodyBytes, _ := json.Marshal(map[string]any{
		"from":    from,
		"to":      []string{toEmail},
		"subject": "Reset Password FinTrack",
		"html": fmt.Sprintf(
			"<p>Halo %s,</p><p>Klik tautan berikut untuk mengatur ulang password FinTrack Anda (berlaku 30 menit):</p><p><a href=\"%s\">Reset Password</a></p><p>Jika Anda tidak meminta reset password, abaikan email ini.</p>",
			displayName, resetURL,
		),
	})

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(bodyBytes))
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 8 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		s.logger.Error("failed sending password reset email via Resend", slog.Any("error", err))
		return
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		s.logger.Error("Resend rejected password reset email",
			slog.Int("status_code", resp.StatusCode),
			slog.String("response", string(respBody)),
		)
		return
	}

	s.logger.Info("password reset email dispatched via Resend", slog.String("email", toEmail))
}
