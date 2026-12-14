package checks

import (
	"testing"
	"time"
)

func TestAptSummary(t *testing.T) {
	for out, want := range map[string]bool{
		"Reading package lists...\n0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.\n":  true,
		"Reading package lists...\n10 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.\n": false,
		"Reading package lists...\n3 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.\n":  false,
		"": false,
	} {
		if got := aptHasNothingToUpgrade(out); got != want {
			t.Errorf("aptHasNothingToUpgrade(%q) = %v", out, got)
		}
	}
}

func TestInstalledRecently(t *testing.T) {
	now := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	for date, want := range map[string]bool{
		"2026-12-01\r\n": true,
		"2026-10-01":     false,
		"01/12/2026":     false,
		"":               false,
	} {
		if got := installedRecently(date, now); got != want {
			t.Errorf("installedRecently(%q) = %v", date, got)
		}
	}
}

func TestPermitRootLogin(t *testing.T) {
	value, ok := permitRootLogin("# PermitRootLogin yes\nPort 22\npermitrootlogin without-password\n")
	if !ok || !rootLoginDisabled(value) {
		t.Errorf("got %q %v", value, ok)
	}
	if _, ok := permitRootLogin("Port 22\n"); ok {
		t.Error("found a setting that is not there")
	}
	if rootLoginDisabled("yes") {
		t.Error("yes must not pass")
	}
}
