//go:build windows

package checks

func checkDiskEncryption() bool {
	out, err := powershell("(Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction Stop).ProtectionStatus")
	if err == nil && out != "" {
		return out == "On"
	}
	// Get-BitLockerVolume needs an administrator; the shell property of the drive does not (1 = protected).
	out, err = powershell(`(New-Object -ComObject Shell.Application).NameSpace($env:SystemDrive + '\').Self.ExtendedProperty('System.Volume.BitLockerProtection')`)
	return err == nil && out == "1"
}
