package workdays

import (
	"testing"
	"time"
)

func TestCountInMonth(t *testing.T) {
	if got := CountInMonth(2027, time.January, ScheduleMonFri); got != 21 {
		t.Errorf("Jan 2027 mon_fri = %d, want 21", got)
	}
	if got := CountInMonth(2027, time.January, ScheduleMonSat); got != 26 {
		t.Errorf("Jan 2027 mon_sat = %d, want 26", got)
	}
	if got := CountInMonth(2027, time.February, ScheduleMonFri); got != 20 {
		t.Errorf("Feb 2027 mon_fri = %d, want 20", got)
	}
	if got := CountInMonth(2027, time.February, ScheduleMonSat); got != 24 {
		t.Errorf("Feb 2027 mon_sat = %d, want 24", got)
	}
	if got := CountInMonth(2027, time.March, ScheduleMonFri); got != 23 {
		t.Errorf("Mar 2027 mon_fri = %d, want 23", got)
	}
}

func TestIsScheduledDay(t *testing.T) {
	if !IsScheduledDay(time.Monday, ScheduleMonFri) {
		t.Errorf("Monday should be scheduled on mon_fri")
	}
	if IsScheduledDay(time.Saturday, ScheduleMonFri) {
		t.Errorf("Saturday should not be scheduled on mon_fri")
	}
	if !IsScheduledDay(time.Saturday, ScheduleMonSat) {
		t.Errorf("Saturday should be scheduled on mon_sat")
	}
	if IsScheduledDay(time.Sunday, ScheduleMonSat) {
		t.Errorf("Sunday should not be scheduled on mon_sat")
	}
}
