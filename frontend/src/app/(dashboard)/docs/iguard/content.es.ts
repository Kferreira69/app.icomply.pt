import type { IGuardDocsContent } from './content.pt';

export const iguardDocsEs: IGuardDocsContent = {
  copy: 'Copiar',
  copied: 'Copiado',
  nav: {
    overview: 'Visión General',
    install: 'Instalación',
    commands: 'Comandos',
    'server-mode': 'Modo Servidor',
    probes: 'Sondas de Red',
    checks: 'Comprobaciones',
    troubleshoot: 'Problemas Frecuentes',
  },
  sidebar: { install: 'Instalar iGuard', apiDocs: 'Documentación de la API', helpCenter: 'Centro de Ayuda' },
  header: {
    help: 'Ayuda',
    title: 'iGuard — Documentación Técnica',
    subtitle: 'Agente de cumplimiento de dispositivos y servidores de iComply.',
  },
  overview: {
    introBefore: '',
    introAfter: 'es un agente ligero en Go que se ejecuta en los dispositivos de su organización y envía informes de cumplimiento en tiempo real a la plataforma iComply. Admite dos modos de funcionamiento:',
    endpointTitle: 'Modo Endpoint',
    endpointText: 'Para portátiles y estaciones de trabajo de los usuarios. Comprueba el cifrado de disco, el bloqueo de pantalla, el antivirus, las actualizaciones del sistema operativo y el gestor de contraseñas.',
    serverTitle: 'Modo Servidor',
    serverText: 'Para servidores Linux/Windows. Comprueba el acceso root por SSH, el cortafuegos activo, los parches pendientes y los puertos abiertos.',
  },
  install: {
    comments: {
      configureToken: 'Configurar (sustituya TOKEN por el token del panel de iComply)',
      serviceMac: 'Instalar como servicio (LaunchAgent)',
      download: 'Descargar (PowerShell como Administrador)',
      configure: 'Configurar',
      serviceWindows: 'Instalar como tarea programada de Windows',
      serverScript: 'Script de instalación (recomendado para servidores)',
      serverMode: 'Configurar en modo servidor',
      serviceSystemd: 'Instalar como servicio systemd',
    },
    linuxServerHeading: 'Linux Server (modo server)',
    windowsNoteBefore: 'En Windows, SmartScreen puede advertir sobre ejecutables sin firmar. Haga clic en',
    windowsNoteAction: 'Más información → Ejecutar de todas formas',
    windowsNoteAfter: '. iGuard no contiene malware — puede verificar el hash SHA256 en https://app.icomply.pt/downloads/SHA256SUMS.',
  },
  commands: {
    title: 'Referencia de Comandos',
    flag: 'Opción',
    description: 'Descripción',
    setup: {
      desc: 'Configura el agente con el token y la URL de la API.',
      flags: [
        ['--token TOKEN', 'Token de autenticación (obligatorio)'],
        ['--api URL', 'URL base de la API de iComply (obligatorio)'],
        ['--name NOMBRE', 'Nombre del dispositivo (por defecto: hostname)'],
        ['--mode server', 'Configura en modo servidor'],
      ],
    },
    run: {
      desc: 'Ejecuta las comprobaciones de cumplimiento y envía un informe.',
      flags: [
        ['--dry-run', 'Muestra los resultados sin enviarlos a la API'],
        ['--server', 'Fuerza el modo servidor en esta ejecución'],
      ],
    },
    status: { desc: 'Muestra la configuración actual y el último informe.' },
    service: {
      desc: 'Gestiona el servicio en segundo plano (systemd / LaunchAgent / tarea programada de Windows).',
      flags: [
        ['install', 'Instala y activa el servicio'],
        ['uninstall', 'Elimina el servicio'],
        ['start', 'Inicia el servicio'],
        ['stop', 'Detiene el servicio'],
      ],
    },
    version: { desc: 'Muestra la versión del agente.' },
  },
  serverMode: {
    title: 'Modo Servidor',
    intro: 'El modo servidor ejecuta comprobaciones específicas de infraestructura, distintas de las comprobaciones de endpoint. Se activa con',
    inSetupOr: 'en setup o',
    inRun: 'en run.',
    checks: [
      { check: 'Inicio de sesión root por SSH', desc: 'Comprueba que el inicio de sesión root por SSH está desactivado en /etc/ssh/sshd_config' },
      { check: 'Cortafuegos activo', desc: 'Detecta UFW, firewalld, iptables (Linux) o Windows Defender Firewall' },
      { check: 'SO actualizado', desc: 'Comprueba que el sistema operativo tiene las últimas actualizaciones de seguridad' },
      { check: 'Parches pendientes', desc: 'Cuenta los parches de seguridad por instalar (apt, yum, Windows Update)' },
    ],
    noteBefore: 'En modo servidor, la puntuación máxima es de',
    noteStrong: '100 puntos',
    noteAfter: '(4 comprobaciones × 25 pts cada una). Los puertos abiertos se registran pero no afectan directamente a la puntuación — se ven en el panel iGuard.',
  },
  probes: {
    title: 'Sondas de Red',
    intro: 'Las sondas de red (Network Probes) buscan los equipos conectados a una subred, sin agente en ellos. Se configuran en el panel iGuard → Red.',
    flowTitle: 'Cómo funciona',
    steps: [
      'Cree una sonda en el panel iGuard → pestaña Red → Nueva sonda (defina la subred CIDR, p. ej. 192.168.1.0/24)',
      'Copie el token de la sonda y ejecute el comando que aparece debajo en un ordenador Linux o macOS de esa red; no se instala nada',
      'La sonda usa ping, la tabla ARP y un conjunto reducido de puertos, y envía los equipos encontrados (IP, MAC, nombre y puertos abiertos)',
      'Reconoce routers e impresoras; los demás quedan sin categoría',
      'Cada ejecución es una lectura: vuelva a ejecutar el comando para actualizar',
    ],
  },
  checks: {
    title: 'Comprobaciones por Plataforma',
    check: 'Comprobación',
    points: 'Puntos',
    rows: {
      disk: 'Cifrado de disco',
      screenLock: 'Bloqueo de pantalla',
      antivirus: 'Antivirus',
      osUpdated: 'SO actualizado',
      passwordManager: 'Gestor de contraseñas',
      sshRoot: 'Root por SSH desactivado',
      firewall: 'Cortafuegos activo',
      patches: 'Parches pendientes',
      ports: 'Puertos abiertos',
    },
  },
  troubleshoot: {
    title: 'Problemas Frecuentes',
    items: [
      {
        problem: '"permission denied" al instalar en macOS/Linux',
        solution: 'El binario debe estar en /usr/local/bin con permiso de ejecución. Ejecute con sudo si es necesario:\nsudo chmod +x /usr/local/bin/iguard',
      },
      {
        problem: 'Windows SmartScreen bloquea la descarga',
        solution: 'Haga clic en "Más información" → "Ejecutar de todas formas". Ocurre porque el ejecutable no tiene firma de código. iGuard es seguro — puede verificar el hash SHA256. Si el Control inteligente de aplicaciones de Windows 11 está activado, el archivo se bloquea sin opción de ejecutarlo: en ese equipo el agente solo podrá instalarse cuando el archivo esté firmado. No desactive esa protección para instalarlo.',
      },
      {
        problem: 'El agente no aparece en el panel después del setup',
        solution: 'Ejecute "iguard run --dry-run" para comprobar si hay errores de conectividad. Verifique que el token es válido y que la URL de la API es correcta.',
      },
      {
        problem: '"Error: loading config" al ejecutar el agente',
        solution: 'El fichero de configuración no existe. Ejecute primero "iguard setup --token TOKEN --api URL".',
      },
      {
        problem: 'Puntuación siempre 0 en modo servidor',
        solution: 'Confirme que el agente se configuró con --mode server. Ejecute "iguard status" para ver el modo actual.',
      },
    ],
    stillTitle: '¿Sigue con problemas?',
    stillText: 'El equipo de iComply responde en un máximo de 4 horas laborables.',
    contact: 'Contactar con soporte',
  },
};
