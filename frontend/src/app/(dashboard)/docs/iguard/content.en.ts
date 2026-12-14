import type { IGuardDocsContent } from './content.pt';

export const iguardDocsEn: IGuardDocsContent = {
  copy: 'Copy',
  copied: 'Copied',
  nav: {
    overview: 'Overview',
    install: 'Installation',
    commands: 'Commands',
    'server-mode': 'Server Mode',
    probes: 'Network Probes',
    checks: 'Checks',
    troubleshoot: 'Common Problems',
  },
  sidebar: { install: 'Install iGuard', apiDocs: 'API documentation', helpCenter: 'Help Centre' },
  header: {
    help: 'Help',
    title: 'iGuard — Technical Documentation',
    subtitle: 'The iComply compliance agent for devices and servers.',
  },
  overview: {
    introBefore: '',
    introAfter: 'is a lightweight agent written in Go that runs on your organisation’s devices and sends compliance reports to the iComply platform in real time. It supports two operating modes:',
    endpointTitle: 'Endpoint Mode',
    endpointText: 'For users’ laptops and workstations. Checks disk encryption, screen lock, antivirus, OS updates and password manager.',
    serverTitle: 'Server Mode',
    serverText: 'For Linux/Windows servers. Checks SSH root access, active firewall, pending patches and open ports.',
  },
  install: {
    comments: {
      configureToken: 'Configure (replace TOKEN with the token from the iComply panel)',
      serviceMac: 'Install as a service (LaunchAgent)',
      download: 'Download (PowerShell as Administrator)',
      configure: 'Configure',
      serviceWindows: 'Install as a Windows scheduled task',
      serverScript: 'Installation script (recommended for servers)',
      serverMode: 'Configure in server mode',
      serviceSystemd: 'Install as a systemd service',
    },
    linuxServerHeading: 'Linux Server (server mode)',
    windowsNoteBefore: 'On Windows, SmartScreen may warn about unsigned executable files. Click',
    windowsNoteAction: 'More info → Run anyway',
    windowsNoteAfter: '. iGuard contains no malware — you can check the SHA256 hash at https://app.icomply.pt/downloads/SHA256SUMS.',
  },
  commands: {
    title: 'Command Reference',
    flag: 'Flag',
    description: 'Description',
    setup: {
      desc: 'Configures the agent with the token and the API URL.',
      flags: [
        ['--token TOKEN', 'Authentication token (required)'],
        ['--api URL', 'Base URL of the iComply API (required)'],
        ['--name NAME', 'Device name (default: hostname)'],
        ['--mode server', 'Configures server mode'],
      ],
    },
    run: {
      desc: 'Runs the compliance checks and sends a report.',
      flags: [
        ['--dry-run', 'Shows the results without sending them to the API'],
        ['--server', 'Forces server mode for this run'],
      ],
    },
    status: { desc: 'Shows the current configuration and the last report.' },
    service: {
      desc: 'Manages the background service (systemd / LaunchAgent / Windows scheduled task).',
      flags: [
        ['install', 'Installs and enables the service'],
        ['uninstall', 'Removes the service'],
        ['start', 'Starts the service'],
        ['stop', 'Stops the service'],
      ],
    },
    version: { desc: 'Shows the agent version.' },
  },
  serverMode: {
    title: 'Server Mode',
    intro: 'Server mode runs infrastructure-specific checks, different from the endpoint checks. It is enabled with',
    inSetupOr: 'in setup or',
    inRun: 'in run.',
    checks: [
      { check: 'SSH Root Login', desc: 'Checks that SSH root login is disabled in /etc/ssh/sshd_config' },
      { check: 'Active Firewall', desc: 'Detects UFW, firewalld, iptables (Linux) or Windows Defender Firewall' },
      { check: 'OS Up to Date', desc: 'Checks that the operating system has the latest security updates' },
      { check: 'Pending Patches', desc: 'Counts security patches still to be installed (apt, yum, Windows Update)' },
    ],
    noteBefore: 'In server mode, the maximum score is',
    noteStrong: '100 points',
    noteAfter: '(4 checks × 25 pts each). Open ports are recorded but do not affect the score directly — they are shown in the iGuard panel.',
  },
  probes: {
    title: 'Network Probes',
    intro: 'Network Probes look for the devices connected to a subnet, with no agent on them. They are configured in the iGuard panel → Network.',
    flowTitle: 'How it works',
    steps: [
      'Create a probe in the iGuard panel → Network tab → New probe (define the CIDR subnet, e.g. 192.168.1.0/24)',
      'Copy the probe token and run the command shown below the probe on a Linux or macOS computer in that network; nothing is installed',
      'The probe uses ping, the ARP table and a short set of ports, and sends the devices it finds (IP, MAC, name and open ports)',
      'It recognises routers and printers; the others have no category',
      'Each run is one reading: run the command again to update',
    ],
  },
  checks: {
    title: 'Checks by Platform',
    check: 'Check',
    points: 'Points',
    rows: {
      disk: 'Disk encryption',
      screenLock: 'Screen lock',
      antivirus: 'Antivirus',
      osUpdated: 'OS up to date',
      passwordManager: 'Password manager',
      sshRoot: 'SSH root disabled',
      firewall: 'Active firewall',
      patches: 'Pending patches',
      ports: 'Open ports',
    },
  },
  troubleshoot: {
    title: 'Common Problems',
    items: [
      {
        problem: '"permission denied" when installing on macOS/Linux',
        solution: 'The binary must be in /usr/local/bin with execute permission. Run with sudo if necessary:\nsudo chmod +x /usr/local/bin/iguard',
      },
      {
        problem: 'Windows SmartScreen blocks the download',
        solution: 'Click "More info" → "Run anyway". This happens because the executable is not code-signed. iGuard is safe — you can check the SHA256 hash. If Smart App Control is on (Windows 11), the file is blocked with no option to run it: on that computer the agent can only be installed once the file is signed. Do not turn that protection off to install it.',
      },
      {
        problem: 'The agent does not appear in the panel after setup',
        solution: 'Run "iguard run --dry-run" to check for connectivity errors. Make sure the token is valid and the API URL is correct.',
      },
      {
        problem: '"Error: loading config" when running the agent',
        solution: 'The configuration file does not exist. Run "iguard setup --token TOKEN --api URL" first.',
      },
      {
        problem: 'Score always 0 in server mode',
        solution: 'Confirm that the agent was configured with --mode server. Run "iguard status" to see the current mode.',
      },
    ],
    stillTitle: 'Still having problems?',
    stillText: 'The iComply team replies within 4 business hours.',
    contact: 'Contact support',
  },
};
