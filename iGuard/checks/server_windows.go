//go:build windows

package checks

import (
	"fmt"
	"strconv"
	"strings"
)

// checkSSHRootLoginDisabled is not applicable on Windows Server.
// We return true if the OpenSSH server is not running (port 22 not exposed).
func checkSSHRootLoginDisabled() bool {
	// Written this way, a missing service gives an empty answer and no error: an error means "not checked".
	out, err := powershell(`$s = Get-Service -Name sshd -ErrorAction SilentlyContinue; "$($s.Status)"`)
	if err != nil {
		return false // what was not verified does not count
	}
	return !strings.Contains(strings.ToLower(out), "running") // not installed = not exposed
}

// checkFirewall returns true if Windows Firewall is on in at least one profile.
// The text of netsh is translated with the system, so it is not read.
func checkFirewall() bool {
	out, err := powershell("@(Get-NetFirewallProfile | Where-Object { $_.Enabled -eq 'True' }).Count")
	if err != nil {
		return false
	}
	n, err := strconv.Atoi(out)
	return err == nil && n >= 1
}

// checkPendingPatches returns the number of pending Windows Updates.
func checkPendingPatches() int {
	out, err := powershellWithin(updateSearchTimeout, `(New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().Search("IsInstalled=0 and Type='Software'").Updates.Count`)
	if err != nil {
		return -1
	}
	n, err := strconv.Atoi(out)
	if err != nil {
		return -1
	}
	return n
}

// checkOpenPorts returns the listening TCP ports.
func checkOpenPorts() []string {
	out, err := powershell("Get-NetTCPConnection -State Listen | Select-Object -ExpandProperty LocalPort | Sort-Object -Unique")
	if err != nil {
		return nil
	}

	ports := []string{}
	for _, port := range strings.Fields(out) {
		if _, err := strconv.Atoi(port); err == nil && port != "0" {
			ports = append(ports, fmt.Sprintf("%s/tcp", port))
		}
	}
	return ports
}
