//go:build windows

package checks

import (
	"os/exec"
	"strings"
)

// powershell runs one command without the profile of the user, which could print its own text.
func powershell(command string) (string, error) {
	out, err := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", command).Output()
	return strings.TrimSpace(string(out)), err
}
