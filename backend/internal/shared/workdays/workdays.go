package workdays

import "time"

const (
	ScheduleMonFri = "mon_fri"
	ScheduleMonSat = "mon_sat"
	ScheduleManual = "manual"
)

// IsScheduledDay reports whether a weekday is a working day under the given schedule.
// Unknown or empty schedules default to Monday–Friday.
func IsScheduledDay(wd time.Weekday, schedule string) bool {
	if schedule == ScheduleMonSat {
		return wd >= time.Monday && wd <= time.Saturday
	}
	return wd >= time.Monday && wd <= time.Friday
}

// CountInRange counts scheduled working days in [startInclusive, endExclusive).
// Always returns at least 1 so callers can safely divide by the result.
func CountInRange(startInclusive, endExclusive time.Time, schedule string) int16 {
	var count int16
	for d := startInclusive; d.Before(endExclusive); d = d.AddDate(0, 0, 1) {
		if IsScheduledDay(d.Weekday(), schedule) {
			count++
		}
	}
	if count < 1 {
		return 1
	}
	return count
}

// CountInMonth returns the number of scheduled working days in a calendar month.
func CountInMonth(year int, month time.Month, schedule string) int16 {
	start := time.Date(year, month, 1, 0, 0, 0, 0, time.UTC)
	end := start.AddDate(0, 1, 0)
	return CountInRange(start, end, schedule)
}
