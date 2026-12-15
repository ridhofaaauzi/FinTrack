package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/identity/domain"
	"fintrack/backend/internal/modules/identity/infrastructure"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	CreateUserWithProfile(ctx context.Context, email, passwordHash, displayName, defaultTimezone string) (domain.User, error)
	FindUserByEmail(ctx context.Context, email string) (domain.User, error)
	FindUserByID(ctx context.Context, userID uuid.UUID) (domain.User, error)
	UpdateUser(ctx context.Context, userID uuid.UUID, email, displayName string, newPasswordHash *string) (domain.User, error)
	StoreRefreshToken(ctx context.Context, userID, familyID uuid.UUID, tokenHash string, expiresAt time.Time) (uuid.UUID, error)
	FindRefreshTokenByHash(ctx context.Context, tokenHash string) (domain.RefreshToken, error)
	RotateRefreshToken(ctx context.Context, oldTokenID, userID, familyID uuid.UUID, newTokenHash string, newExpiresAt time.Time) error
	RevokeTokenFamily(ctx context.Context, familyID uuid.UUID) error
	RevokeRefreshTokenByHash(ctx context.Context, tokenHash string) error
	CreatePasswordResetToken(ctx context.Context, userID uuid.UUID, tokenHash string, expiresAt time.Time) error
	ConsumePasswordResetToken(ctx context.Context, tokenHash, newPasswordHash string, now time.Time) error
}

type Service struct {
	repo            Repository
	hasher          *infrastructure.PasswordHasher
	tokens          *infrastructure.TokenManager
	clock           clock.Clock
	defaultTimezone string
	logger          *slog.Logger
}

func NewService(
	repo Repository,
	hasher *infrastructure.PasswordHasher,
	tokens *infrastructure.TokenManager,
	clk clock.Clock,
	defaultTimezone string,
	logger *slog.Logger,
) *Service {
	return &Service{
		repo:            repo,
		hasher:          hasher,
		tokens:          tokens,
		clock:           clk,
		defaultTimezone: defaultTimezone,
		logger:          logger,
	}
}

type RegisterInput struct {
	Email       string
	Password    string
	DisplayName string
}

func (s *Service) Register(ctx context.Context, input RegisterInput) (domain.AuthResult, error) {
	email, err := domain.NormalizeEmail(input.Email)
	if err != nil {
		return domain.AuthResult{}, err
	}
	if err := domain.ValidatePassword(input.Password); err != nil {
		return domain.AuthResult{}, err
	}
	displayName, err := domain.NormalizeDisplayName(input.DisplayName)
	if err != nil {
		return domain.AuthResult{}, err
	}

	hash, err := s.hasher.Hash(input.Password)
	if err != nil {
		return domain.AuthResult{}, fmt.Errorf("hash password: %w", err)
	}

	user, err := s.repo.CreateUserWithProfile(ctx, email, hash, displayName, s.defaultTimezone)
	if err != nil {
		return domain.AuthResult{}, err
	}

	pair, err := s.issueNewSession(ctx, user.ID)
	if err != nil {
		return domain.AuthResult{}, err
	}

	s.logger.Info("user registered", slog.String("user_id", user.ID.String()))
	return domain.AuthResult{User: user, Tokens: pair}, nil
}

type LoginInput struct {
	Email    string
	Password string
}

// dummyArgon2Hash is verified when a login email does not exist to equalize response timing.
const dummyArgon2Hash = "$argon2id$v=19$m=65536,t=3,p=2$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

func (s *Service) Login(ctx context.Context, input LoginInput) (domain.AuthResult, error) {
	email, err := domain.NormalizeEmail(input.Email)
	if err != nil || input.Password == "" {
		return domain.AuthResult{}, domain.ErrInvalidCredentials
	}

	user, err := s.repo.FindUserByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, domain.ErrUserNotFound) {
			_, _ = s.hasher.Verify(input.Password, dummyArgon2Hash)
			return domain.AuthResult{}, domain.ErrInvalidCredentials
		}
		return domain.AuthResult{}, err
	}

	ok, err := s.hasher.Verify(input.Password, user.PasswordHash)
	if err != nil || !ok {
		s.logger.Warn("failed login attempt", slog.String("user_id", user.ID.String()))
		return domain.AuthResult{}, domain.ErrInvalidCredentials
	}

	pair, err := s.issueNewSession(ctx, user.ID)
	if err != nil {
		return domain.AuthResult{}, err
	}

	s.logger.Info("user logged in", slog.String("user_id", user.ID.String()))
	return domain.AuthResult{User: user, Tokens: pair}, nil
}

func (s *Service) Refresh(ctx context.Context, rawRefreshToken string) (domain.AuthResult, error) {
	if rawRefreshToken == "" {
		return domain.AuthResult{}, domain.ErrInvalidToken
	}

	tokenHash := infrastructure.HashToken(rawRefreshToken)
	existing, err := s.repo.FindRefreshTokenByHash(ctx, tokenHash)
	if err != nil {
		return domain.AuthResult{}, domain.ErrInvalidToken
	}

	// Reuse detection: if an already-revoked token is presented, revoke the entire token family.
	if existing.RevokedAt != nil {
		_ = s.repo.RevokeTokenFamily(ctx, existing.FamilyID)
		s.logger.Warn("refresh token reuse detected; family revoked",
			slog.String("user_id", existing.UserID.String()),
			slog.String("family_id", existing.FamilyID.String()),
		)
		return domain.AuthResult{}, domain.ErrTokenReused
	}

	if !existing.ExpiresAt.After(s.clock.Now()) {
		return domain.AuthResult{}, domain.ErrInvalidToken
	}

	user, err := s.repo.FindUserByID(ctx, existing.UserID)
	if err != nil {
		return domain.AuthResult{}, domain.ErrInvalidToken
	}

	newRawRefresh, newRefreshHash, newRefreshExp, err := s.tokens.GenerateRefreshToken()
	if err != nil {
		return domain.AuthResult{}, err
	}

	if err := s.repo.RotateRefreshToken(ctx, existing.ID, user.ID, existing.FamilyID, newRefreshHash, newRefreshExp); err != nil {
		if errors.Is(err, domain.ErrTokenReused) {
			_ = s.repo.RevokeTokenFamily(ctx, existing.FamilyID)
			return domain.AuthResult{}, domain.ErrTokenReused
		}
		return domain.AuthResult{}, err
	}

	accessToken, accessExp, err := s.tokens.IssueAccessToken(user.ID)
	if err != nil {
		return domain.AuthResult{}, err
	}

	return domain.AuthResult{
		User: user,
		Tokens: domain.TokenPair{
			AccessToken:      accessToken,
			AccessExpiresAt:  accessExp,
			RefreshToken:     newRawRefresh,
			RefreshExpiresAt: newRefreshExp,
		},
	}, nil
}

func (s *Service) Logout(ctx context.Context, rawRefreshToken string) error {
	if rawRefreshToken == "" {
		return nil
	}
	tokenHash := infrastructure.HashToken(rawRefreshToken)
	return s.repo.RevokeRefreshTokenByHash(ctx, tokenHash)
}

func (s *Service) GetMe(ctx context.Context, userID uuid.UUID) (domain.User, error) {
	return s.repo.FindUserByID(ctx, userID)
}

type UpdateMeInput struct {
	DisplayName     *string
	Email           *string
	CurrentPassword *string
	NewPassword     *string
}

func (s *Service) UpdateMe(ctx context.Context, userID uuid.UUID, input UpdateMeInput) (domain.User, error) {
	current, err := s.repo.FindUserByID(ctx, userID)
	if err != nil {
		return domain.User{}, err
	}

	email := current.Email
	if input.Email != nil {
		normalized, err := domain.NormalizeEmail(*input.Email)
		if err != nil {
			return domain.User{}, err
		}
		email = normalized
	}

	displayName := current.DisplayName
	if input.DisplayName != nil {
		normalized, err := domain.NormalizeDisplayName(*input.DisplayName)
		if err != nil {
			return domain.User{}, err
		}
		displayName = normalized
	}

	var newHash *string
	if input.NewPassword != nil {
		if input.CurrentPassword == nil || *input.CurrentPassword == "" {
			return domain.User{}, domain.ErrInvalidCredentials
		}
		ok, err := s.hasher.Verify(*input.CurrentPassword, current.PasswordHash)
		if err != nil || !ok {
			return domain.User{}, domain.ErrInvalidCredentials
		}
		if err := domain.ValidatePassword(*input.NewPassword); err != nil {
			return domain.User{}, err
		}
		hashed, err := s.hasher.Hash(*input.NewPassword)
		if err != nil {
			return domain.User{}, fmt.Errorf("hash new password: %w", err)
		}
		newHash = &hashed
	}

	return s.repo.UpdateUser(ctx, userID, email, displayName, newHash)
}

func (s *Service) issueNewSession(ctx context.Context, userID uuid.UUID) (domain.TokenPair, error) {
	accessToken, accessExp, err := s.tokens.IssueAccessToken(userID)
	if err != nil {
		return domain.TokenPair{}, err
	}

	rawRefresh, refreshHash, refreshExp, err := s.tokens.GenerateRefreshToken()
	if err != nil {
		return domain.TokenPair{}, err
	}

	familyID := uuid.New()
	if _, err := s.repo.StoreRefreshToken(ctx, userID, familyID, refreshHash, refreshExp); err != nil {
		return domain.TokenPair{}, err
	}

	return domain.TokenPair{
		AccessToken:      accessToken,
		AccessExpiresAt:  accessExp,
		RefreshToken:     rawRefresh,
		RefreshExpiresAt: refreshExp,
	}, nil
}
