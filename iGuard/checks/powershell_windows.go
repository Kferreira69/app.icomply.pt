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

// powershell runs one command without the profile of the user, which could print its own text.
func powershell(command string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), powershellTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-Command", command)
	cmd.WaitDelay = 10 * time.Second
	out, err := cmd.Output()
	return strings.TrimSpace(string(out)), err
}
