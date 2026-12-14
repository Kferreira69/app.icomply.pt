// Prose of the iGuard technical documentation. Commands and code samples stay in page.tsx.
export const iguardDocsPt = {
  copy: 'Copiar',
  copied: 'Copiado',
  nav: {
    overview: 'Visão Geral',
    install: 'Instalação',
    commands: 'Comandos',
    'server-mode': 'Modo Servidor',
    probes: 'Sondas de Rede',
    checks: 'Verificações',
    troubleshoot: 'Problemas Comuns',
  },
  sidebar: { install: 'Instalar iGuard', apiDocs: 'Documentação API', helpCenter: 'Centro de Ajuda' },
  header: {
    help: 'Ajuda',
    title: 'iGuard — Documentação Técnica',
    subtitle: 'Agente de conformidade de dispositivos e servidores da iComply.',
  },
  overview: {
    introBefore: 'O',
    introAfter: 'é um agente leve em Go que corre nos dispositivos da tua organização e envia relatórios de conformidade em tempo real para a plataforma iComply. Suporta dois modos de operação:',
    endpointTitle: 'Modo Endpoint',
    endpointText: 'Para portáteis e workstations de utilizadores. Verifica encriptação de disco, screen lock, antivírus, actualizações de SO e gestor de passwords.',
    serverTitle: 'Modo Servidor',
    serverText: 'Para servidores Linux/Windows. Verifica acesso SSH root, firewall activa, patches pendentes e portas abertas.',
  },
  install: {
    comments: {
      configureToken: 'Configurar (substitui TOKEN pelo token do painel iComply)',
      serviceMac: 'Instalar como serviço (LaunchAgent)',
      download: 'Descarregar (PowerShell como Administrador)',
      configure: 'Configurar',
      serviceWindows: 'Instalar como tarefa agendada do Windows',
      serverScript: 'Script de instalação (recomendado para servidores)',
      serverMode: 'Configurar em modo servidor',
      serviceSystemd: 'Instalar como systemd service',
    },
    linuxServerHeading: 'Linux Servidor (modo server)',
    windowsNoteBefore: 'No Windows, o SmartScreen pode alertar para ficheiros executáveis não assinados. Clica em',
    windowsNoteAction: 'Mais informações → Executar na mesma',
    windowsNoteAfter: '. O iGuard não contém malware — podes verificar o hash SHA256 em https://app.icomply.pt/downloads/SHA256SUMS.',
  },
  commands: {
    title: 'Referência de Comandos',
    flag: 'Flag',
    description: 'Descrição',
    setup: {
      desc: 'Configura o agente com token e URL da API.',
      flags: [
        ['--token TOKEN', 'Token de autenticação (obrigatório)'],
        ['--api URL', 'URL base da API iComply (obrigatório)'],
        ['--name NOME', 'Nome do dispositivo (default: hostname)'],
        ['--mode server', 'Configura em modo servidor'],
      ],
    },
    run: {
      desc: 'Executa verificações de conformidade e envia relatório.',
      flags: [
        ['--dry-run', 'Mostra resultados sem enviar à API'],
        ['--server', 'Força modo servidor nesta execução'],
      ],
    },
    status: { desc: 'Mostra configuração actual e último relatório.' },
    service: {
      desc: 'Gere o serviço em background (systemd / LaunchAgent / tarefa agendada do Windows).',
      flags: [
        ['install', 'Instala e activa o serviço'],
        ['uninstall', 'Remove o serviço'],
        ['start', 'Inicia o serviço'],
        ['stop', 'Para o serviço'],
      ],
    },
    version: { desc: 'Mostra a versão do agente.' },
  },
  serverMode: {
    title: 'Modo Servidor',
    intro: 'O modo servidor executa verificações específicas para infraestrutura, distintas das verificações de endpoint. É activado com',
    inSetupOr: 'no setup ou',
    inRun: 'no run.',
    checks: [
      { check: 'SSH Root Login', desc: 'Verifica se o login root por SSH está desactivado em /etc/ssh/sshd_config' },
      { check: 'Firewall Activa', desc: 'Detecta UFW, firewalld, iptables (Linux) ou Windows Defender Firewall' },
      { check: 'SO Actualizado', desc: 'Verifica se o sistema operativo tem as últimas actualizações de segurança' },
      { check: 'Patches Pendentes', desc: 'Conta patches de segurança por instalar (apt, yum, Windows Update)' },
    ],
    noteBefore: 'Em modo servidor, o score máximo é',
    noteStrong: '100 pontos',
    noteAfter: '(4 verificações × 25 pts cada). As portas abertas são registadas mas não afectam o score directamente — são visíveis no painel iGuard.',
  },
  probes: {
    title: 'Sondas de Rede',
    intro: 'As sondas de rede (Network Probes) procuram os equipamentos ligados a uma subnet, sem agente neles. São configuradas no painel iGuard → Rede.',
    flowTitle: 'Fluxo de funcionamento',
    steps: [
      'Cria uma sonda no painel iGuard → tab Rede → Nova sonda (define subnet CIDR ex: 192.168.1.0/24)',
      'Copia o token da sonda e corre o comando mostrado por baixo dela num computador Linux ou macOS dessa rede; não instala nada',
      'A sonda usa ping, a tabela ARP e um conjunto curto de portas e envia os equipamentos encontrados (IP, MAC, nome e portas abertas)',
      'Reconhece routers e impressoras; os restantes ficam sem categoria',
      'Cada execução é uma leitura: volta a correr o comando para atualizar',
    ],
  },
  checks: {
    title: 'Verificações por Plataforma',
    check: 'Verificação',
    points: 'Pontos',
    rows: {
      disk: 'Encriptação de disco',
      screenLock: 'Screen Lock',
      antivirus: 'Antivírus',
      osUpdated: 'SO actualizado',
      passwordManager: 'Gestor de passwords',
      sshRoot: 'SSH Root desactivado',
      firewall: 'Firewall activa',
      patches: 'Patches pendentes',
      ports: 'Portas abertas',
    },
  },
  troubleshoot: {
    title: 'Problemas Comuns',
    items: [
      {
        problem: '"permission denied" ao instalar em macOS/Linux',
        solution: 'O binário precisa de estar em /usr/local/bin com permissão de execução. Corre com sudo se necessário:\nsudo chmod +x /usr/local/bin/iguard',
      },
      {
        problem: 'Windows SmartScreen bloqueia o download',
        solution: 'Clica em "Mais informações" → "Executar na mesma". Isto acontece porque o executável não tem assinatura de código. O iGuard é seguro — podes verificar o hash SHA256. Se o Controlo Inteligente de Aplicações do Windows 11 estiver ativo, o ficheiro é bloqueado sem opção de executar: nesse computador o agente só poderá ser instalado quando o ficheiro for assinado. Não desligue essa proteção para o instalar.',
      },
      {
        problem: 'O agente não aparece no painel após setup',
        solution: 'Corre "iguard run --dry-run" para verificar se há erros de conectividade. Verifica que o token é válido e que o URL da API está correcto.',
      },
      {
        problem: '"Error: loading config" ao correr o agente',
        solution: 'O ficheiro de configuração não existe. Corre "iguard setup --token TOKEN --api URL" primeiro.',
      },
      {
        problem: 'Score sempre 0 em modo servidor',
        solution: 'Confirma que o agente foi configurado com --mode server. Corre "iguard status" para ver o modo actual.',
      },
    ],
    stillTitle: 'Ainda com problemas?',
    stillText: 'A equipa iComply responde em até 4 horas úteis.',
    contact: 'Contactar suporte',
  },
};

export type IGuardDocsContent = typeof iguardDocsPt;
