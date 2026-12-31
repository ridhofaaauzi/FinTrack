package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	StatusFull    = "full"
	StatusHalf    = "half"
	StatusAbsent  = "absent"
	StatusHoliday = "holiday"
)

var (
	ErrInvalidAttendanceStatus = errors.New("attendance_status must be 'full', 'half', 'absent', or 'holiday'")
	ErrInvalidWorkDate         = errors.New("work_date must be a valid YYYY-MM-DD date")
	ErrInvalidOvertimeMinutes  = errors.New("overtime_minutes must be between 0 and 960")
	ErrNegativeOvertimeAmount  = errors.New("overtime_amount must be zero or greater")
	ErrNegativeDailyRate       = errors.New("daily_rate must be zero or greater")
	ErrWorkLogNotFound         = errors.New("work log not found")
	ErrProfileNotFound         = errors.New("financial profile not found")
	ErrPeriodNotFound          = errors.New("budget period not found")
	ErrPeriodAlreadySettled    = errors.New("this pay period has already been settled")
	ErrInvalidSettleAmount     = errors.New("settled_amount must be greater than zero")
	ErrInvalidIncomeCategory   = errors.New("category_id must reference an active income category")
	ErrInvalidBatchDates       = errors.New("dates must contain between 1 and 31 valid YYYY-MM-DD entries")
)

type WorkLog struct {
	ID                uuid.UUID `json:"id"`
	UserID            uuid.UUID `json:"user_id"`
	WorkDate          string    `json:"work_date"`
	AttendanceStatus  string    `json:"attendance_status"`
	DailyRateSnapshot int64     `json:"daily_rate_snapshot"`
	BasePayAmount     int64     `json:"base_pay_amount"`
	OvertimeMinutes   int       `json:"overtime_minutes"`
	OvertimeAmount    int64     `json:"overtime_amount"`
	DailyTotalAmount  int64     `json:"daily_total_amount"`
	Note              *string   `json:"note"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type Settlement struct {
	ID               uuid.UUID  `json:"id"`
	UserID           uuid.UUID  `json:"user_id"`
	BudgetPeriodID   uuid.UUID  `json:"budget_period_id"`
	TransactionID    *uuid.UUID `json:"transaction_id"`
	WorkedDaysTenths int        `json:"worked_days_tenths"`
	WorkedDays       float64    `json:"worked_days"`
	TotalBasePay     int64      `json:"total_base_pay"`
	TotalOvertimePay int64      `json:"total_overtime_pay"`
	SettledAmount    int64      `json:"settled_amount"`
	SettledAt        time.Time  `json:"settled_at"`
}

type SummaryTotals struct {
	WorkedDaysTenths   int     `json:"worked_days_tenths"`
	WorkedDays         float64 `json:"worked_days"`
	FullDaysCount      int     `json:"full_days_count"`
	HalfDaysCount      int     `json:"half_days_count"`
	AbsentDaysCount    int     `json:"absent_days_count"`
	HolidayDaysCount   int     `json:"holiday_days_count"`
	TotalOvertimeMins  int     `json:"total_overtime_minutes"`
	AccruedBasePay     int64   `json:"accrued_base_pay"`
	AccruedOvertimePay int64   `json:"accrued_overtime_pay"`
	AccruedTotalPay    int64   `json:"accrued_total_pay"`
	ProjectedTotalPay  int64   `json:"projected_total_pay"`
}

type PeriodWorkSummary struct {
	PeriodID           uuid.UUID     `json:"period_id"`
	PeriodStart        string        `json:"period_start"`
	PeriodEnd          string        `json:"period_end"`
	PayScheme          string        `json:"pay_scheme"`
	DailyRate          int64         `json:"daily_rate"`
	OvertimeHourlyRate int64         `json:"overtime_hourly_rate"`
	TargetWorkDays     int16         `json:"target_work_days"`
	WorkDaysSchedule   string        `json:"work_days_schedule"`
	Currency           string        `json:"currency"`
	Totals             SummaryTotals `json:"totals"`
	Settlement         *Settlement   `json:"settlement"`
	Logs               []WorkLog     `json:"logs"`
}

// ResolveTargetWorkDays computes the effective target working days for [startInclusive, endExclusive)
// based on the user's work schedule ('mon_fri', 'mon_sat', or 'manual').
func ResolveTargetWorkDays(startInclusive, endExclusive time.Time, schedule string, manualTarget int16) int16 {
	if schedule == "manual" {
		if manualTarget < 1 {
			return 22
		}
		return manualTarget
	}

	var count int16
	for d := startInclusive; d.Before(endExclusive); d = d.AddDate(0, 0, 1) {
		wd := d.Weekday()
		switch schedule {
		case "mon_sat":
			if wd >= time.Monday && wd <= time.Saturday {
				count++
			}
		default: // "mon_fri" (default automatic schedule)
			if wd >= time.Monday && wd <= time.Friday {
				count++
			}
		}
	}
	if count < 1 {
		return 1
	}
	return count
}

// ResolveEffectiveTargetWorkDays computes the target working days for [startInclusive, endExclusive)
// and subtracts any logged 'holiday' days that fall on scheduled working days so national/company
// holidays automatically reduce the monthly target (e.g., Jan 2027 Mon-Fri: 21 -> 20).
func ResolveEffectiveTargetWorkDays(
	startInclusive, endExclusive time.Time,
	schedule string,
	manualTarget int16,
	logs []WorkLog,
) int16 {
	base := ResolveTargetWorkDays(startInclusive, endExclusive, schedule, manualTarget)
	var holidayOnWorkday int16
	for _, l := range logs {
		if l.AttendanceStatus != StatusHoliday {
			continue
		}
		if schedule == "manual" {
			holidayOnWorkday++
			continue
		}
		d, _, err := ParseWorkDate(l.WorkDate)
		if err != nil {
			continue
		}
		wd := d.Weekday()
		if schedule == "mon_sat" {
			if wd >= time.Monday && wd <= time.Saturday {
				holidayOnWorkday++
			}
		} else {
			if wd >= time.Monday && wd <= time.Friday {
				holidayOnWorkday++
			}
		}
	}
	effective := base - holidayOnWorkday
	if effective < 1 {
		return 1
	}
	return effective
}

func NormalizeAttendanceStatus(raw string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch s {
	case StatusFull, StatusHalf, StatusAbsent, StatusHoliday:
		return s, nil
	default:
		return "", ErrInvalidAttendanceStatus
	}
}

func ParseWorkDate(raw string) (time.Time, string, error) {
	trimmed := strings.TrimSpace(raw)
	t, err := time.Parse("2006-01-02", trimmed)
	if err != nil {
		return time.Time{}, "", ErrInvalidWorkDate
	}
	return t, t.Format("2006-01-02"), nil
}

func ComputeBasePay(status string, dailyRate int64) (int64, error) {
	if dailyRate < 0 {
		return 0, ErrNegativeDailyRate
	}
	switch status {
	case StatusFull:
		return dailyRate, nil
	case StatusHalf:
		return dailyRate / 2, nil
	case StatusAbsent, StatusHoliday:
		return 0, nil
	default:
		return 0, ErrInvalidAttendanceStatus
	}
}

func ComputeOvertimePay(minutes int, hourlyRate int64, manualOverride *int64) (int64, error) {
	if minutes < 0 || minutes > 960 {
		return 0, ErrInvalidOvertimeMinutes
	}
	if manualOverride != nil {
		if *manualOverride < 0 {
			return 0, ErrNegativeOvertimeAmount
		}
		return *manualOverride, nil
	}
	if minutes == 0 || hourlyRate <= 0 {
		return 0, nil
	}
	return (int64(minutes) * hourlyRate) / 60, nil
}

func ComputeSummary(logs []WorkLog, dailyRate int64, targetWorkDays int16) SummaryTotals {
	var totals SummaryTotals
	for _, l := range logs {
		switch l.AttendanceStatus {
		case StatusFull:
			totals.WorkedDaysTenths += 10
			totals.FullDaysCount++
		case StatusHalf:
			totals.WorkedDaysTenths += 5
			totals.HalfDaysCount++
		case StatusAbsent:
			totals.AbsentDaysCount++
		case StatusHoliday:
			totals.HolidayDaysCount++
		}
		totals.TotalOvertimeMins += l.OvertimeMinutes
		totals.AccruedBasePay += l.BasePayAmount
		totals.AccruedOvertimePay += l.OvertimeAmount
	}

	totals.WorkedDays = float64(totals.WorkedDaysTenths) / 10.0
	totals.AccruedTotalPay = totals.AccruedBasePay + totals.AccruedOvertimePay

	targetTenths := int(targetWorkDays) * 10
	remainingTenths := targetTenths - totals.WorkedDaysTenths
	if remainingTenths < 0 {
		remainingTenths = 0
	}

	projectedRemainingPay := (int64(remainingTenths) * dailyRate) / 10
	totals.ProjectedTotalPay = totals.AccruedTotalPay + projectedRemainingPay
	return totals
}
