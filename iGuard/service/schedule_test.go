package service

import (
	"strings"
	"testing"
)

func TestScheduleArgs(t *testing.T) {
	for hours, want := range map[int]string{
		0:  "/SC DAILY /MO 1",
		1:  "/SC HOURLY /MO 1",
		23: "/SC HOURLY /MO 23",
		24: "/SC DAILY /MO 1",
		72: "/SC DAILY /MO 3",
	} {
		if got := strings.Join(scheduleArgs(hours), " "); got != want {
			t.Errorf("scheduleArgs(%d) = %q, want %q", hours, got, want)
		}
	}
}
