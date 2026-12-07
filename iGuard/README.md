# iGuard

iGuard is the iComply endpoint compliance monitoring agent. It runs silently in the background on employee laptops, checks device security posture every 24 hours, and reports results to the iComply API.

## What it checks

| Check | macOS | Windows | Linux |
|-------|-------|---------|-------|
| Disk encryption | FileVault (`fdesetup`) | BitLocker (`Get-BitLockerVolume`) | LUKS (`lsblk`) |
| Screen lock | `com.apple.screensaver` defaults | `HKCU:\Control Panel\Desktop` | gsettings / xset |
| Antivirus | XProtect (built-in) + known AV apps | Windows Defender / SecurityCenter2 | clamd, falcond, etc. |
| OS up-to-date | `softwareupdate -l` (macOS 13+) | Last hotfix < 30 days | apt/dnf security updates |
| Password manager | `/Applications` scan | Program Files + registry | dpkg/rpm + PATH |

iGuard is **read-only** — it never modifies system settings.

## Installation

There is no installer: download the binary of the system from `https://app.icomply.pt/downloads/`
(`iguard-darwin-arm64`, `iguard-darwin-amd64`, `iguard-linux-amd64`, `iguard-linux-arm64`,
`iguard-windows-amd64.exe`; `SHA256SUMS` lists their hashes). The screen *iGuard > Install* shows the
commands with the token filled in. The binaries are not code-signed yet.

## Setup

```bash
iguard setup --token <DEVICE_TOKEN> --api https://api.icomply.pt/api/v1
```

The token is provided by your IT administrator from the iComply dashboard.

## Usage

```bash
# Run checks once (submit to API)
iguard run

# Dry run — print results, no submission
iguard run --dry-run

# Show current config and last report
iguard status

# Install background service (runs every 24h)
iguard service install

# Manage the service
iguard service start
iguard service stop
iguard service uninstall
```

## Compliance score

Each of the 5 checks is worth 20 points. A score of 100 means fully compliant.

## Network probe

`probe.sh` lists the equipment of a private network (/22 to /32) with ping, the ARP table and a short
list of ports, and sends it to iComply. Linux and macOS, no root, nothing installed.

```bash
bash probe.sh --api https://api.icomply.pt/api/v1 --subnet 192.168.1.0/24   # asks for the probe token
bash probe.sh --subnet 192.168.1.0/24 --dry-run                             # sends nothing
```

## Release

Run the workflow *iGuard — Build & Deploy Binaries* by hand. It tests, builds, copies the files to
the server and checks that the public address serves exactly them. A merge does not publish.

## Build from source

Requires Go 1.22+. No external dependencies.

```bash
cd iGuard
make build          # builds all 4 platform binaries into dist/
make run            # local dry-run test
```

## Uninstall

```bash
iguard service uninstall
rm -rf ~/.iguard
rm $(which iguard)
```

## Config file

Stored at `~/.iguard/config.json` with permissions `0600`.

```json
{
  "device_token": "…",
  "api_url": "https://api.icomply.pt/api/v1",
  "device_name": "Alice's MacBook Pro",
  "hostname": "alices-mbp.local",
  "report_every_hours": 24
}
```
