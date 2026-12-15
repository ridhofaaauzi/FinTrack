package http

import (
	"errors"
	"net/http"
	"time"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/identity/application"
	"fintrack/backend/internal/modules/identity/domain"
	"fintrack/backend/internal/platform/httpx"
)

const refreshCookieName = "fintrack_refresh_token"

type Handler struct {
	service      *application.Service
	secureCookie bool
}

func NewHandler(service *application.Service, secureCookie bool) *Handler {
	return &Handler{
		service:      service,
		secureCookie: secureCookie,
	}
}

type registerRequest struct {
	Email       string `json:"email"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type updateMeRequest struct {
	DisplayName     *string `json:"display_name"`
	Email           *string `json:"email"`
	CurrentPassword *string `json:"current_password"`
	NewPassword     *string `json:"new_password"`
}

type authResponse struct {
	User        domain.User `json:"user"`
	AccessToken string      `json:"access_token"`
	ExpiresAt   time.Time   `json:"expires_at"`
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	var req registerRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	res, err := h.service.Register(r.Context(), application.RegisterInput{
		Email:       req.Email,
		Password:    req.Password,
		DisplayName: req.DisplayName,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	h.setRefreshCookie(w, res.Tokens.RefreshToken, res.Tokens.RefreshExpiresAt)
	httpx.JSON(w, http.StatusCreated, authResponse{
		User:        res.User,
		AccessToken: res.Tokens.AccessToken,
		ExpiresAt:   res.Tokens.AccessExpiresAt,
	})
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	var req loginRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	res, err := h.service.Login(r.Context(), application.LoginInput{
		Email:    req.Email,
		Password: req.Password,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	h.setRefreshCookie(w, res.Tokens.RefreshToken, res.Tokens.RefreshExpiresAt)
	httpx.JSON(w, http.StatusOK, authResponse{
		User:        res.User,
		AccessToken: res.Tokens.AccessToken,
		ExpiresAt:   res.Tokens.AccessExpiresAt,
	})
}

func (h *Handler) Refresh(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	rawToken := h.extractRefreshToken(r)
	if rawToken == "" {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Refresh token is required.", reqID)
		return
	}

	res, err := h.service.Refresh(r.Context(), rawToken)
	if err != nil {
		h.clearRefreshCookie(w)
		h.handleError(w, reqID, err)
		return
	}

	h.setRefreshCookie(w, res.Tokens.RefreshToken, res.Tokens.RefreshExpiresAt)
	httpx.JSON(w, http.StatusOK, authResponse{
		User:        res.User,
		AccessToken: res.Tokens.AccessToken,
		ExpiresAt:   res.Tokens.AccessExpiresAt,
	})
}

func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	rawToken := h.extractRefreshToken(r)

	if err := h.service.Logout(r.Context(), rawToken); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to log out.", reqID)
		return
	}

	h.clearRefreshCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) GetMe(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	user, err := h.service.GetMe(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"user": user})
}

func (h *Handler) UpdateMe(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req updateMeRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	user, err := h.service.UpdateMe(r.Context(), userID, application.UpdateMeInput{
		DisplayName:     req.DisplayName,
		Email:           req.Email,
		CurrentPassword: req.CurrentPassword,
		NewPassword:     req.NewPassword,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"user": user})
}

type forgotPasswordRequest struct {
	Email string `json:"email"`
}

type resetPasswordRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"new_password"`
}

func (h *Handler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())

	var req forgotPasswordRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	if _, err := h.service.RequestPasswordReset(r.Context(), req.Email); err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]string{
		"message": "Jika email terdaftar, tautan reset password telah dikirim.",
	})
}

func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())

	var req resetPasswordRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	if err := h.service.ResetPassword(r.Context(), req.Token, req.NewPassword); err != nil {
		h.handleError(w, reqID, err)
		return
	}

	h.clearRefreshCookie(w)
	httpx.JSON(w, http.StatusOK, map[string]string{
		"message": "Password berhasil diperbarui. Silakan masuk kembali.",
	})
}

func (h *Handler) extractRefreshToken(r *http.Request) string {
	if cookie, err := r.Cookie(refreshCookieName); err == nil && cookie.Value != "" {
		return cookie.Value
	}
	var req refreshRequest
	if err := decodeStrictJSON(r, &req); err == nil && req.RefreshToken != "" {
		return req.RefreshToken
	}
	return ""
}

func (h *Handler) cookieSameSite() http.SameSite {
	// Production cross-domain setup (e.g. Cloudflare Pages -> Render) requires SameSite=None + Secure.
	if h.secureCookie {
		return http.SameSiteNoneMode
	}
	return http.SameSiteLaxMode
}

func (h *Handler) setRefreshCookie(w http.ResponseWriter, token string, expiresAt time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     refreshCookieName,
		Value:    token,
		Path:     "/api/v1/auth",
		Expires:  expiresAt,
		HttpOnly: true,
		Secure:   h.secureCookie,
		SameSite: h.cookieSameSite(),
	})
}

func (h *Handler) clearRefreshCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     refreshCookieName,
		Value:    "",
		Path:     "/api/v1/auth",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.secureCookie,
		SameSite: h.cookieSameSite(),
	})
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidEmail),
		errors.Is(err, domain.ErrInvalidPassword),
		errors.Is(err, domain.ErrInvalidDisplayName):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrEmailAlreadyExists):
		httpx.Error(w, http.StatusConflict, "EMAIL_CONFLICT", err.Error(), reqID)
	case errors.Is(err, domain.ErrInvalidCredentials):
		httpx.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password.", reqID)
	case errors.Is(err, domain.ErrInvalidToken),
		errors.Is(err, domain.ErrTokenReused):
		httpx.Error(w, http.StatusUnauthorized, "INVALID_TOKEN", "Invalid or expired refresh token.", reqID)
	case errors.Is(err, domain.ErrUserNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", "User not found.", reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}

func decodeStrictJSON(r *http.Request, dst any) error {
	return httpx.DecodeStrictJSON(r, dst)
}
