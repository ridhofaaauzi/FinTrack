package domain

import (
	"time"
)

// PeriodBounds represents [Start, End) in calendar dates (UTC midnight representing local dates).
type PeriodBounds struct {
	Start time.Time // Inclusive start date (payday)
	End   time.Time // Exclusive end date (next payday)
}

// ClampDayOfMonth returns a valid calendar date for (year, month, day),
// clamping day to the last day of the month when the month has fewer days
// (e.g. day 31 in February -> Feb 28 or Feb 29 in leap years).
func ClampDayOfMonth(year int, month time.Month, day int) time.Time {
	lastDay := daysInMonth(year, month)
	if day > lastDay {
		day = lastDay
	}
	if day < 1 {
		day = 1
	}
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

func daysInMonth(year int, month time.Month) int {
	// Day 0 of next month is the last day of `month`.
	return time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

// ResolvePeriodBounds determines the active payday period [Start, End) containing todayLocal.
// Rule (PRD 4.7.5 & SDD 9.4):
// - A period begins on payday (inclusive) and ends on the next payday (exclusive).
// - If today IS payday, the new period begins today.
// - If nextPaydayOverride is set and strictly after today, it acts as End (next payday).
func ResolvePeriodBounds(todayLocal time.Time, paydayDay *int16, nextPaydayOverride *time.Time) (PeriodBounds, error) {
	today := time.Date(todayLocal.Year(), todayLocal.Month(), todayLocal.Day(), 0, 0, 0, 0, time.UTC)

	if paydayDay != nil && (*paydayDay < 1 || *paydayDay > 31) {
		return PeriodBounds{}, ErrInvalidPaydayDay
	}

	// Case 1: Explicit next_payday_override in the future
	if nextPaydayOverride != nil {
		override := time.Date(nextPaydayOverride.Year(), nextPaydayOverride.Month(), nextPaydayOverride.Day(), 0, 0, 0, 0, time.UTC)
		if override.After(today) {
			var start time.Time
			if paydayDay != nil {
				start = mostRecentPaydayOnOrBefore(today, int(*paydayDay))
			} else {
				// Irregular schedule without payday_day: start from 1 month before override, or today if later
				candidate := override.AddDate(0, -1, 0)
				if candidate.After(today) {
					start = today
				} else {
					start = candidate
				}
			}
			if !override.After(start) {
				start = today
			}
			return PeriodBounds{Start: start, End: override}, nil
		}
	}

	// Case 2: Recurring payday_day
	if paydayDay == nil {
		return PeriodBounds{}, ErrPaydayNotConfigured
	}

	day := int(*paydayDay)
	// End-of-month payday (day == 31): align to full calendar month [YYYY-MM-01, next-month-01)
	// so the active period covers 1st through 28/29/30/31 and only rolls over on the 1st of next month.
	if day == 31 {
		start := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
		end := start.AddDate(0, 1, 0)
		return PeriodBounds{Start: start, End: end}, nil
	}

	thisMonthPayday := ClampDayOfMonth(today.Year(), today.Month(), day)

	if !today.Before(thisMonthPayday) {
		// today >= thisMonthPayday -> new period started on thisMonthPayday
		nextMonth := today.Month() + 1
		nextYear := today.Year()
		if nextMonth > time.December {
			nextMonth = time.January
			nextYear++
		}
		end := ClampDayOfMonth(nextYear, nextMonth, day)
		return PeriodBounds{Start: thisMonthPayday, End: end}, nil
	}

	// today < thisMonthPayday -> period started on previous month's payday
	prevMonth := today.Month() - 1
	prevYear := today.Year()
	if prevMonth < time.January {
		prevMonth = time.December
		prevYear--
	}
	start := ClampDayOfMonth(prevYear, prevMonth, day)
	return PeriodBounds{Start: start, End: thisMonthPayday}, nil
}

func mostRecentPaydayOnOrBefore(today time.Time, day int) time.Time {
	thisMonthPayday := ClampDayOfMonth(today.Year(), today.Month(), day)
	if !today.Before(thisMonthPayday) {
		return thisMonthPayday
	}
	prevMonth := today.Month() - 1
	prevYear := today.Year()
	if prevMonth < time.January {
		prevMonth = time.December
		prevYear--
	}
	return ClampDayOfMonth(prevYear, prevMonth, day)
}

// RemainingDays counts calendar days from todayLocal (inclusive) to periodEnd (exclusive).
// Returns ErrInvalidRemainingDays if <= 0 to prevent division by zero.
func RemainingDays(todayLocal, periodEnd time.Time) (int, error) {
	today := time.Date(todayLocal.Year(), todayLocal.Month(), todayLocal.Day(), 0, 0, 0, 0, time.UTC)
	end := time.Date(periodEnd.Year(), periodEnd.Month(), periodEnd.Day(), 0, 0, 0, 0, time.UTC)
	days := int(end.Sub(today).Hours() / 24)
	if days <= 0 {
		return 0, ErrInvalidRemainingDays
	}
	return days, nil
}

// LocalDayUTCBounds returns [startUTC, endUTC) for the user's local calendar day.
func LocalDayUTCBounds(nowUTC time.Time, tz string) (time.Time, time.Time, time.Time) {
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	localNow := nowUTC.In(loc)
	localStart := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, loc)
	localEnd := localStart.AddDate(0, 0, 1)
	return localStart.UTC(), localEnd.UTC(), localStart
}
