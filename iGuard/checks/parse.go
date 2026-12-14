package checks

import (
	"regexp"
	"strings"
	"time"
)

// The output of system tools is read here, apart from the files of each system, so that it can be tested anywhere.

var noUpgrade = regexp.MustCompile(`(?m)^0 (upgraded|to upgrade)`)

// aptHasNothingToUpgrade reads the summary line of "apt-get --just-print upgrade" run with LC_ALL=C.
// A plain search for "0 upgraded" also matched "10 upgraded".
func aptHasNothingToUpgrade(out string) bool {
	return noUpgrade.MatchString(out)
}

// installedRecently reads a date written as yyyy-MM-dd: the default format depends on the language of the system.
func installedRecently(date string, now time.Time) bool {
	t, err := time.Parse("2006-01-02", strings.TrimSpace(date))
	return err == nil && now.Sub(t) < 30*24*time.Hour
}

// rootLoginDisabled reads one value of PermitRootLogin.
func rootLoginDisabled(value string) bool {
	switch strings.ToLower(value) {
	case "no", "prohibit-password", "without-password":
		return true
	}
	return false
}

// permitRootLogin returns the first PermitRootLogin of a sshd configuration, and whether there is one.
func permitRootLogin(config string) (string, bool) {
	for _, line := range strings.Split(config, "\n") {
		fields := strings.Fields(line)
		if len(fields) >= 2 && strings.EqualFold(fields[0], "PermitRootLogin") {
			return fields[1], true
		}
	}
	return "", false
}
