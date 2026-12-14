//go:build windows

package checks

import (
	"context"
	"os/exec"
	"strings"
	"time"
)

// A check that does not answer must not stop the report: the search of Windows Update can hang.
const powershellTimeout = 5 * time.Minute

// The search of Windows Update is slow by itself: 518 seconds were measured on a Windows 11 computer.
const updateSearchTimeout = 20 * time.Minute

// powershell runs one command without the profile of the user, which could print its own text.
func powershell(command string) (string, error) {
	return powershellWithin(powershellTimeout, command)
}

func powershellWithin(timeout time.Duration, command string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-Command", command)
	cmd.WaitDelay = 10 * time.Second
	out, err := cmd.Output()
	return strings.TrimSpace(string(out)), err
}
