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
	"html"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/mail"
	"net/smtp"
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

func sanitizeHeaderValue(v string) string {
	v = strings.ReplaceAll(v, "\r", "")
	v = strings.ReplaceAll(v, "\n", "")
	return strings.TrimSpace(v)
}

func (s *Service) dispatchResetEmail(ctx context.Context, toEmail, displayName, rawToken string) {
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("FRONTEND_BASE_URL")), "/")
	if baseURL == "" {
		baseURL = "http://localhost:5173"
	}
	resetURL := fmt.Sprintf("%s/auth?mode=reset&token=%s", baseURL, rawToken)
	safeName := html.EscapeString(strings.TrimSpace(displayName))
	if safeName == "" {
		safeName = "Pengguna FinTrack"
	}
	htmlBody := fmt.Sprintf(
		`<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;color:#132a23;line-height:1.6">
  <h2 style="color:#059669;margin-bottom:8px">Reset Password FinTrack</h2>
  <p>Halo <strong>%s</strong>,</p>
  <p>Kami menerima permintaan untuk mengatur ulang password akun FinTrack Anda. Klik tombol di bawah ini (tautan berlaku selama 30 menit):</p>
  <p style="margin:24px 0"><a href="%s" style="background:#059669;color:#ffffff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600;display:inline-block">Atur Ulang Password</a></p>
  <p style="font-size:12px;color:#5b736b">Jika tombol tidak berfungsi, salin tautan ini ke browser Anda:<br/>%s</p>
  <p style="font-size:12px;color:#5b736b">Jika Anda tidak merasa meminta reset password, abaikan email ini.</p>
</div>`,
		safeName, resetURL, resetURL,
	)

	// 1. Prefer Brevo HTTP API (HTTPS port 443 — works on Render Free Tier & sends to any Gmail)
	brevoKey := strings.TrimSpace(os.Getenv("BREVO_API_KEY"))
	if brevoKey != "" {
		s.sendViaBrevo(ctx, brevoKey, toEmail, htmlBody)
		return
	}

	// 2. Fallback to SMTP (e.g. Gmail SMTP on local/VPS; note Render Free blocks outbound port 587)
	smtpHost := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	smtpUser := strings.TrimSpace(os.Getenv("SMTP_USER"))
	smtpPass := strings.TrimSpace(os.Getenv("SMTP_PASS"))
	if smtpHost != "" && smtpUser != "" && smtpPass != "" {
		s.sendViaSMTP(smtpHost, smtpUser, smtpPass, toEmail, htmlBody)
		return
	}

	// 3. Fallback to Resend HTTP API when configured
	apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
	if apiKey != "" {
		s.sendViaResend(ctx, apiKey, toEmail, htmlBody)
		return
	}

	// 4. Non-production local dev fallback: log reset link to terminal
	if os.Getenv("APP_ENV") != "production" {
		s.logger.Info("password reset link generated (no email provider configured)",
			slog.String("email", toEmail),
			slog.String("reset_url", resetURL),
		)
	}
}

func (s *Service) sendViaBrevo(ctx context.Context, apiKey, toEmail, htmlBody string) {
	fromRaw := sanitizeHeaderValue(os.Getenv("MAIL_FROM"))
	if fromRaw == "" {
		fromRaw = sanitizeHeaderValue(os.Getenv("SMTP_USER"))
	}
	senderName := "FinTrack"
	senderEmail := fromRaw
	if parsed, err := mail.ParseAddress(fromRaw); err == nil && parsed.Address != "" {
		senderEmail = parsed.Address
		if parsed.Name != "" {
			senderName = parsed.Name
		}
	}

	bodyBytes, _ := json.Marshal(map[string]any{
		"sender":      map[string]string{"name": senderName, "email": senderEmail},
		"to":          []map[string]string{{"email": sanitizeHeaderValue(toEmail)}},
		"subject":     "Reset Password FinTrack",
		"htmlContent": htmlBody,
	})

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.brevo.com/v3/smtp/email", bytes.NewReader(bodyBytes))
	if err != nil {
		return
	}
	req.Header.Set("api-key", apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	client := &http.Client{Timeout: 8 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		s.logger.Error("failed sending password reset email via Brevo", slog.Any("error", err))
		return
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		s.logger.Error("Brevo rejected password reset email",
			slog.Int("status_code", resp.StatusCode),
			slog.String("response", string(respBody)),
		)
		return
	}

	s.logger.Info("password reset email dispatched via Brevo", slog.String("email", toEmail))
}

func (s *Service) sendViaSMTP(host, user, pass, toEmail, htmlBody string) {
	port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if port == "" {
		port = "587"
	}

	// Quick TCP reachability check with 5s timeout so blocked SMTP ports (e.g. Render Free) fail fast
	probe, err := net.DialTimeout("tcp", net.JoinHostPort(host, port), 5*time.Second)
	if err != nil {
		s.logger.Error("SMTP port unreachable (Render Free Tier blocks outbound SMTP; use BREVO_API_KEY instead)",
			slog.String("smtp_host", host),
			slog.String("smtp_port", port),
			slog.Any("error", err),
		)
		return
	}
	_ = probe.Close()

	fromHeader := sanitizeHeaderValue(os.Getenv("MAIL_FROM"))
	if fromHeader == "" {
		fromHeader = fmt.Sprintf("FinTrack <%s>", sanitizeHeaderValue(user))
	}
	envelopeFrom := sanitizeHeaderValue(user)
	if parsed, err := mail.ParseAddress(fromHeader); err == nil && parsed.Address != "" {
		envelopeFrom = parsed.Address
	}

	cleanTo := sanitizeHeaderValue(toEmail)
	msg := strings.Join([]string{
		"From: " + fromHeader,
		"To: " + cleanTo,
		"Subject: Reset Password FinTrack",
		"MIME-Version: 1.0",
		`Content-Type: text/html; charset="UTF-8"`,
		"",
		htmlBody,
	}, "\r\n")

	auth := smtp.PlainAuth("", user, pass, host)
	if err := smtp.SendMail(host+":"+port, auth, envelopeFrom, []string{cleanTo}, []byte(msg)); err != nil {
		s.logger.Error("failed sending password reset email via SMTP",
			slog.String("smtp_host", host),
			slog.String("smtp_port", port),
			slog.Any("error", err),
		)
		return
	}

	s.logger.Info("password reset email dispatched via SMTP", slog.String("email", cleanTo))
}

func (s *Service) sendViaResend(ctx context.Context, apiKey, toEmail, htmlBody string) {
	from := strings.TrimSpace(os.Getenv("MAIL_FROM"))
	if from == "" {
		from = "FinTrack <onboarding@resend.dev>"
	}

	bodyBytes, _ := json.Marshal(map[string]any{
		"from":    from,
		"to":      []string{toEmail},
		"subject": "Reset Password FinTrack",
		"html":    htmlBody,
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
