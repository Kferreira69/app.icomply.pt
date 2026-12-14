//go:build windows

package checks

func checkAntivirus() bool {
	// Primary: Windows Defender via Get-MpComputerStatus.
	out, err := powershell("(Get-MpComputerStatus).AntivirusEnabled")
	if err == nil && out == "True" {
		return true
	}

	// Fallback: WMI query for any registered antivirus product.
	out, err = powershell(`Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | Select-Object -ExpandProperty displayName`)
	return err == nil && out != ""
}
