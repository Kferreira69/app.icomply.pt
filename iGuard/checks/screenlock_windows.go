//go:build windows

package checks

import "strconv"

func checkScreenLock() (bool, int) {
	// ScreenSaverIsSecure == "1" means screen saver requires password on resume.
	secureOut, err := powershell(`(Get-ItemProperty 'HKCU:\Control Panel\Desktop').ScreenSaverIsSecure`)
	if err != nil {
		return false, 0
	}
	enabled := secureOut == "1"

	// ScreenSaveTimeOut is in seconds.
	timeoutOut, err := powershell(`(Get-ItemProperty 'HKCU:\Control Panel\Desktop').ScreenSaveTimeOut`)
	if err != nil {
		return enabled, 0
	}
	secs, err := strconv.Atoi(timeoutOut)
	if err != nil || secs <= 0 {
		return enabled, 0
	}
	minutes := secs / 60
	if minutes == 0 {
		minutes = 1
	}
	return enabled, minutes
}
