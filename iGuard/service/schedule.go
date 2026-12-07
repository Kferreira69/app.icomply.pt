package service

import "fmt"

// scheduleArgs gives the schtasks schedule for an interval in hours.
// "/SC HOURLY" only accepts 1 to 23: the default of 24 hours was refused.
func scheduleArgs(intervalHours int) []string {
	if intervalHours < 1 {
		intervalHours = 24
	}
	if intervalHours < 24 {
		return []string{"/SC", "HOURLY", "/MO", fmt.Sprint(intervalHours)}
	}
	return []string{"/SC", "DAILY", "/MO", fmt.Sprint(intervalHours / 24)}
}
