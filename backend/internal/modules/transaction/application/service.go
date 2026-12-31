package application

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/transaction/domain"
	"fintrack/backend/internal/modules/transaction/infrastructure"
)

type Repository interface {
	FindAccessibleCategory(ctx context.Context, userID, categoryID uuid.UUID) (infrastructure.CategoryInfo, error)
	ResolveBudgetPeriodForTimestamp(ctx context.Context, userID uuid.UUID, occurredAt time.Time) (*uuid.UUID, error)
	FindByIdempotencyKey(ctx context.Context, userID uuid.UUID, key string) (domain.Transaction, bool, error)
	Create(ctx context.Context, p infrastructure.CreateParams) (domain.Transaction, error)
	FindByID(ctx context.Context, userID, txID uuid.UUID) (domain.Transaction, error)
	List(ctx context.Context, f domain.ListFilter) (domain.ListResult, error)
	Update(ctx context.Context, p infrastructure.UpdateParams) (domain.Transaction, error)
	SoftDelete(ctx context.Context, userID, txID uuid.UUID) error
	BatchCreate(ctx context.Context, items []infrastructure.CreateParams) (infrastructure.BatchImportCounts, error)
	RecordAuditLog(ctx context.Context, userID, txID uuid.UUID, action string, beforeTx domain.Transaction, afterTx *domain.Transaction) error
	ListAuditLogs(ctx context.Context, userID uuid.UUID, limit int) ([]infrastructure.AuditLogEntry, error)
	ListActiveCategoriesForScan(ctx context.Context, userID uuid.UUID) ([]infrastructure.ActiveCategoryOption, error)
}

type ReceiptScanner interface {
	Scan(ctx context.Context, imageBase64, mimeType string, categories []infrastructure.ActiveCategoryOption) (infrastructure.ScannedReceipt, error)
}

type Service struct {
	repo    Repository
	scanner ReceiptScanner
}

func NewService(repo Repository, scanner ...ReceiptScanner) *Service {
	var sc ReceiptScanner
	if len(scanner) > 0 {
		sc = scanner[0]
	}
	return &Service{repo: repo, scanner: sc}
}

func (s *Service) ScanReceipt(ctx context.Context, userID uuid.UUID, imageBase64, mimeType string) (infrastructure.ScannedReceipt, error) {
	if s.scanner == nil {
		return infrastructure.ScannedReceipt{}, infrastructure.ErrScannerNotConfigured
	}
	cats, err := s.repo.ListActiveCategoriesForScan(ctx, userID)
	if err != nil {
		return infrastructure.ScannedReceipt{}, err
	}
	return s.scanner.Scan(ctx, imageBase64, mimeType, cats)
}

type CreateInput struct {
	UserID                     uuid.UUID
	CategoryID                 *uuid.UUID
	WalletID                   *uuid.UUID
	DestinationWalletID        *uuid.UUID
	TransactionType            string
	Amount                     int64
	AdminFee                   int64
	Description                *string
	OccurredAt                 time.Time
	PaymentMethod              *string
	CountsTowardVariableBudget *bool
	IdempotencyKey             string
}

// Create inserts a transaction and returns (transaction, createdNew, error).
// If an idempotency key already exists for the user, it returns the existing record with createdNew=false.
func (s *Service) Create(ctx context.Context, in CreateInput) (domain.Transaction, bool, error) {
	txType, err := domain.ValidateType(in.TransactionType)
	if err != nil {
		return domain.Transaction{}, false, err
	}
	if err := domain.ValidateAmount(in.Amount); err != nil {
		return domain.Transaction{}, false, err
	}
	if in.AdminFee < 0 {
		return domain.Transaction{}, false, domain.ErrInvalidAdminFee
	}
	adminFee := in.AdminFee
	if txType != domain.TypeExpense && txType != domain.TypeTransfer {
		adminFee = 0
	}
	var destWalletID *uuid.UUID
	if txType == domain.TypeTransfer {
		if in.WalletID == nil || in.DestinationWalletID == nil || *in.WalletID == *in.DestinationWalletID {
			return domain.Transaction{}, false, domain.ErrInvalidTransferWallets
		}
		destWalletID = in.DestinationWalletID
	}
	if in.OccurredAt.IsZero() {
		return domain.Transaction{}, false, domain.ErrInvalidOccurredAt
	}
	desc, err := domain.NormalizeDescription(in.Description)
	if err != nil {
		return domain.Transaction{}, false, err
	}
	pm, err := domain.ValidatePaymentMethod(in.PaymentMethod)
	if err != nil {
		return domain.Transaction{}, false, err
	}
	idemKey, err := domain.NormalizeIdempotencyKey(in.IdempotencyKey)
	if err != nil {
		return domain.Transaction{}, false, err
	}

	if idemKey != nil {
		existing, found, err := s.repo.FindByIdempotencyKey(ctx, in.UserID, *idemKey)
		if err != nil {
			return domain.Transaction{}, false, err
		}
		if found {
			return existing, false, nil
		}
	}

	categoryID := in.CategoryID
	if txType == domain.TypeTransfer {
		categoryID = nil
	} else if categoryID != nil {
		cat, err := s.repo.FindAccessibleCategory(ctx, in.UserID, *categoryID)
		if err != nil {
			return domain.Transaction{}, false, err
		}
		if cat.IsArchived {
			return domain.Transaction{}, false, domain.ErrCategoryArchived
		}
		if cat.CategoryType != txType {
			return domain.Transaction{}, false, domain.ErrCategoryMismatch
		}
	}

	countsTowardVariable := false
	if txType == domain.TypeExpense {
		countsTowardVariable = true
		if in.CountsTowardVariableBudget != nil {
			countsTowardVariable = *in.CountsTowardVariableBudget
		}
	}

	periodID, err := s.repo.ResolveBudgetPeriodForTimestamp(ctx, in.UserID, in.OccurredAt)
	if err != nil {
		return domain.Transaction{}, false, err
	}

	created, err := s.repo.Create(ctx, infrastructure.CreateParams{
		UserID:                     in.UserID,
		BudgetPeriodID:             periodID,
		CategoryID:                 categoryID,
		WalletID:                   in.WalletID,
		DestinationWalletID:        destWalletID,
		TransactionType:            txType,
		Amount:                     in.Amount,
		AdminFee:                   adminFee,
		Description:                desc,
		OccurredAt:                 in.OccurredAt,
		PaymentMethod:              pm,
		CountsTowardVariableBudget: countsTowardVariable,
		IdempotencyKey:             idemKey,
	})
	if err != nil {
		return domain.Transaction{}, false, err
	}
	return created, true, nil
}

func (s *Service) GetByID(ctx context.Context, userID, txID uuid.UUID) (domain.Transaction, error) {
	return s.repo.FindByID(ctx, userID, txID)
}

func (s *Service) List(ctx context.Context, filter domain.ListFilter) (domain.ListResult, error) {
	if filter.TransactionType != "" {
		validated, err := domain.ValidateType(filter.TransactionType)
		if err != nil {
			return domain.ListResult{}, err
		}
		filter.TransactionType = validated
	}
	if filter.PaymentMethod != "" {
		pm := filter.PaymentMethod
		validated, err := domain.ValidatePaymentMethod(&pm)
		if err != nil {
			return domain.ListResult{}, err
		}
		if validated != nil {
			filter.PaymentMethod = *validated
		}
	}
	sortBy, err := domain.ValidateSort(filter.Sort)
	if err != nil {
		return domain.ListResult{}, err
	}
	filter.Sort = sortBy

	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.PageSize < 1 {
		filter.PageSize = 20
	}
	if filter.PageSize > 100 {
		filter.PageSize = 100
	}

	return s.repo.List(ctx, filter)
}

type UpdateInput struct {
	UserID                     uuid.UUID
	TransactionID              uuid.UUID
	CategoryID                 *uuid.UUID
	ClearCategory              bool
	WalletID                   *uuid.UUID
	ClearWallet                bool
	DestinationWalletID        *uuid.UUID
	Amount                     *int64
	AdminFee                   *int64
	Description                *string
	OccurredAt                 *time.Time
	PaymentMethod              *string
	CountsTowardVariableBudget *bool
}

func (s *Service) Update(ctx context.Context, in UpdateInput) (domain.Transaction, error) {
	existing, err := s.repo.FindByID(ctx, in.UserID, in.TransactionID)
	if err != nil {
		return domain.Transaction{}, err
	}

	amount := existing.Amount
	if in.Amount != nil {
		if err := domain.ValidateAmount(*in.Amount); err != nil {
			return domain.Transaction{}, err
		}
		amount = *in.Amount
	}

	adminFee := existing.AdminFee
	if existing.TransactionType != domain.TypeExpense && existing.TransactionType != domain.TypeTransfer {
		adminFee = 0
	} else if in.AdminFee != nil {
		if *in.AdminFee < 0 {
			return domain.Transaction{}, domain.ErrInvalidAdminFee
		}
		adminFee = *in.AdminFee
	}

	walletID := existing.WalletID
	if in.ClearWallet && existing.TransactionType != domain.TypeTransfer {
		walletID = nil
	} else if in.WalletID != nil {
		walletID = in.WalletID
	}

	destWalletID := existing.DestinationWalletID
	if existing.TransactionType == domain.TypeTransfer {
		if in.DestinationWalletID != nil {
			destWalletID = in.DestinationWalletID
		}
		if walletID == nil || destWalletID == nil || *walletID == *destWalletID {
			return domain.Transaction{}, domain.ErrInvalidTransferWallets
		}
	} else {
		destWalletID = nil
	}

	categoryID := existing.CategoryID
	if existing.TransactionType == domain.TypeTransfer || in.ClearCategory {
		categoryID = nil
	} else if in.CategoryID != nil {
		cat, err := s.repo.FindAccessibleCategory(ctx, in.UserID, *in.CategoryID)
		if err != nil {
			return domain.Transaction{}, err
		}
		if cat.IsArchived {
			return domain.Transaction{}, domain.ErrCategoryArchived
		}
		if cat.CategoryType != existing.TransactionType {
			return domain.Transaction{}, domain.ErrCategoryMismatch
		}
		categoryID = in.CategoryID
	}

	desc := existing.Description
	if in.Description != nil {
		normalized, err := domain.NormalizeDescription(in.Description)
		if err != nil {
			return domain.Transaction{}, err
		}
		desc = normalized
	}

	pm := existing.PaymentMethod
	if in.PaymentMethod != nil {
		normalized, err := domain.ValidatePaymentMethod(in.PaymentMethod)
		if err != nil {
			return domain.Transaction{}, err
		}
		pm = normalized
	}

	occurredAt := existing.OccurredAt
	periodID := existing.BudgetPeriodID
	if in.OccurredAt != nil {
		if in.OccurredAt.IsZero() {
			return domain.Transaction{}, domain.ErrInvalidOccurredAt
		}
		occurredAt = *in.OccurredAt
		resolved, err := s.repo.ResolveBudgetPeriodForTimestamp(ctx, in.UserID, occurredAt)
		if err != nil {
			return domain.Transaction{}, err
		}
		periodID = resolved
	}

	countsTowardVariable := existing.CountsTowardVariableBudget
	if existing.TransactionType == domain.TypeIncome || existing.TransactionType == domain.TypeTransfer {
		countsTowardVariable = false
	} else if in.CountsTowardVariableBudget != nil {
		countsTowardVariable = *in.CountsTowardVariableBudget
	}

	updated, err := s.repo.Update(ctx, infrastructure.UpdateParams{
		ID:                         existing.ID,
		UserID:                     in.UserID,
		BudgetPeriodID:             periodID,
		CategoryID:                 categoryID,
		WalletID:                   walletID,
		DestinationWalletID:        destWalletID,
		Amount:                     amount,
		AdminFee:                   adminFee,
		Description:                desc,
		OccurredAt:                 occurredAt,
		PaymentMethod:              pm,
		CountsTowardVariableBudget: countsTowardVariable,
	})
	if err != nil {
		return domain.Transaction{}, err
	}
	if auditErr := s.repo.RecordAuditLog(ctx, in.UserID, existing.ID, "update", existing, &updated); auditErr != nil {
		slog.Warn("failed to record transaction update audit log",
			slog.String("tx_id", existing.ID.String()),
			slog.Any("error", auditErr),
		)
	}
	return updated, nil
}

func (s *Service) Delete(ctx context.Context, userID, txID uuid.UUID) error {
	existing, err := s.repo.FindByID(ctx, userID, txID)
	if err != nil {
		return err
	}
	if err := s.repo.SoftDelete(ctx, userID, txID); err != nil {
		return err
	}
	if auditErr := s.repo.RecordAuditLog(ctx, userID, txID, "delete", existing, nil); auditErr != nil {
		slog.Warn("failed to record transaction delete audit log",
			slog.String("tx_id", txID.String()),
			slog.Any("error", auditErr),
		)
	}
	return nil
}

func (s *Service) ListAuditLogs(ctx context.Context, userID uuid.UUID, limit int) ([]infrastructure.AuditLogEntry, error) {
	return s.repo.ListAuditLogs(ctx, userID, limit)
}

func (s *Service) BatchImport(ctx context.Context, userID uuid.UUID, inputs []CreateInput) (infrastructure.BatchImportCounts, error) {
	catCache := make(map[uuid.UUID]infrastructure.CategoryInfo)
	params := make([]infrastructure.CreateParams, 0, len(inputs))

	for _, in := range inputs {
		txType, err := domain.ValidateType(in.TransactionType)
		if err != nil {
			return infrastructure.BatchImportCounts{}, err
		}
		if err := domain.ValidateAmount(in.Amount); err != nil {
			return infrastructure.BatchImportCounts{}, err
		}
		if in.AdminFee < 0 {
			return infrastructure.BatchImportCounts{}, domain.ErrInvalidAdminFee
		}
		adminFee := in.AdminFee
		if txType != domain.TypeExpense {
			adminFee = 0
		}
		if in.OccurredAt.IsZero() {
			return infrastructure.BatchImportCounts{}, domain.ErrInvalidOccurredAt
		}
		desc, err := domain.NormalizeDescription(in.Description)
		if err != nil {
			return infrastructure.BatchImportCounts{}, err
		}
		pm, err := domain.ValidatePaymentMethod(in.PaymentMethod)
		if err != nil {
			return infrastructure.BatchImportCounts{}, err
		}
		idemKey, err := domain.NormalizeIdempotencyKey(in.IdempotencyKey)
		if err != nil {
			return infrastructure.BatchImportCounts{}, err
		}

		if in.CategoryID != nil {
			cat, ok := catCache[*in.CategoryID]
			if !ok {
				var catErr error
				cat, catErr = s.repo.FindAccessibleCategory(ctx, userID, *in.CategoryID)
				if catErr != nil {
					return infrastructure.BatchImportCounts{}, catErr
				}
				catCache[*in.CategoryID] = cat
			}
			if cat.IsArchived {
				return infrastructure.BatchImportCounts{}, domain.ErrCategoryArchived
			}
			if cat.CategoryType != txType {
				return infrastructure.BatchImportCounts{}, domain.ErrCategoryMismatch
			}
		}

		countsTowardVariable := false
		if txType == domain.TypeExpense {
			countsTowardVariable = true
			if in.CountsTowardVariableBudget != nil {
				countsTowardVariable = *in.CountsTowardVariableBudget
			}
		}

		periodID, err := s.repo.ResolveBudgetPeriodForTimestamp(ctx, userID, in.OccurredAt)
		if err != nil {
			return infrastructure.BatchImportCounts{}, err
		}

		params = append(params, infrastructure.CreateParams{
			UserID:                     userID,
			BudgetPeriodID:             periodID,
			CategoryID:                 in.CategoryID,
			TransactionType:            txType,
			Amount:                     in.Amount,
			AdminFee:                   adminFee,
			Description:                desc,
			OccurredAt:                 in.OccurredAt,
			PaymentMethod:              pm,
			CountsTowardVariableBudget: countsTowardVariable,
			IdempotencyKey:             idemKey,
		})
	}

	return s.repo.BatchCreate(ctx, params)
}
