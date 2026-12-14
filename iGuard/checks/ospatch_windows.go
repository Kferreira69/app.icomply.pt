//go:build windows

package checks

import "time"

func getOSVersion() string {
	out, err := powershell("[System.Environment]::OSVersion.Version.ToString()")
	if err != nil {
		return "unknown"
	}
	return out
}

func checkOSPatch() bool {
	// Date of the most recent hotfix, written in a fixed format.
	out, err := powershell(`(Get-HotFix | Where-Object InstalledOn | Sort-Object InstalledOn -Descending | Select-Object -First 1).InstalledOn.ToString('yyyy-MM-dd', [cultureinfo]::InvariantCulture)`)
	return err == nil && installedRecently(out, time.Now())
}
