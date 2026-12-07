//go:build linux

package service

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// install runs Install with a fake systemctl and returns the service unit and the calls made.
func install(t *testing.T, root bool) (unit, calls, home string) {
	t.Helper()
	bin, units := t.TempDir(), t.TempDir()
	home = t.TempDir()
	log := filepath.Join(bin, "calls")
	script := "#!/bin/sh\necho \"$@\" >> '" + log + "'\n"
	if err := os.WriteFile(filepath.Join(bin, "systemctl"), []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin)
	t.Setenv("HOME", home)

	wasRoot, wasDir := asRoot, systemUnitDir
	asRoot, systemUnitDir = root, units
	t.Cleanup(func() { asRoot, systemUnitDir = wasRoot, wasDir })

	if err := Install(24); err != nil {
		t.Fatal(err)
	}
	dir := units
	if !root {
		dir = filepath.Join(home, ".config", "systemd", "user")
	}
	data, err := os.ReadFile(filepath.Join(dir, "iguard.service"))
	if err != nil {
		t.Fatal(err)
	}
	done, err := os.ReadFile(log)
	if err != nil {
		t.Fatal(err)
	}
	return string(data), string(done), home
}

func TestInstallAsRootUsesSystemUnits(t *testing.T) {
	unit, calls, home := install(t, true)
	if !strings.Contains(unit, `Environment="HOME=`+home+`"`) {
		t.Errorf("the unit does not say where the configuration is:\n%s", unit)
	}
	if strings.Contains(calls, "--user") {
		t.Errorf("root has no user session:\n%s", calls)
	}
	if !strings.Contains(calls, "enable --now iguard.timer") {
		t.Errorf("timer not enabled:\n%s", calls)
	}
}

func TestInstallAsUserUsesUserUnits(t *testing.T) {
	_, calls, _ := install(t, false)
	if !strings.Contains(calls, "--user enable --now iguard.timer") {
		t.Errorf("timer not enabled for the user:\n%s", calls)
	}
}
