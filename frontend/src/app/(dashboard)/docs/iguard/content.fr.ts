import type { IGuardDocsContent } from './content.pt';

export const iguardDocsFr: IGuardDocsContent = {
  copy: 'Copier',
  copied: 'Copié',
  nav: {
    overview: 'Vue d’ensemble',
    install: 'Installation',
    commands: 'Commandes',
    'server-mode': 'Mode Serveur',
    probes: 'Sondes Réseau',
    checks: 'Vérifications',
    troubleshoot: 'Problèmes Courants',
  },
  sidebar: { install: 'Installer iGuard', apiDocs: 'Documentation de l’API', helpCenter: 'Centre d’aide' },
  header: {
    help: 'Aide',
    title: 'iGuard — Documentation Technique',
    subtitle: 'L’agent de conformité des appareils et des serveurs d’iComply.',
  },
  overview: {
    introBefore: '',
    introAfter: 'est un agent léger écrit en Go qui s’exécute sur les appareils de votre organisation et envoie en temps réel des rapports de conformité à la plateforme iComply. Il propose deux modes de fonctionnement :',
    endpointTitle: 'Mode Endpoint',
    endpointText: 'Pour les ordinateurs portables et postes de travail des utilisateurs. Vérifie le chiffrement du disque, le verrouillage de l’écran, l’antivirus, les mises à jour du système et le gestionnaire de mots de passe.',
    serverTitle: 'Mode Serveur',
    serverText: 'Pour les serveurs Linux/Windows. Vérifie l’accès root en SSH, le pare-feu actif, les correctifs en attente et les ports ouverts.',
  },
  install: {
    comments: {
      configureToken: 'Configurer (remplacez TOKEN par le jeton du panneau iComply)',
      serviceMac: 'Installer comme service (LaunchAgent)',
      download: 'Télécharger (PowerShell en tant qu’administrateur)',
      configure: 'Configurer',
      serviceWindows: 'Installer comme tâche planifiée Windows',
      serverScript: 'Script d’installation (recommandé pour les serveurs)',
      serverMode: 'Configurer en mode serveur',
      serviceSystemd: 'Installer comme service systemd',
    },
    linuxServerHeading: 'Serveur Linux (mode server)',
    windowsNoteBefore: 'Sous Windows, SmartScreen peut signaler les fichiers exécutables non signés. Cliquez sur',
    windowsNoteAction: 'Informations complémentaires → Exécuter quand même',
    windowsNoteAfter: '. iGuard ne contient aucun logiciel malveillant — vous pouvez vérifier l’empreinte SHA256 sur https://app.icomply.pt/downloads/SHA256SUMS.',
  },
  commands: {
    title: 'Référence des Commandes',
    flag: 'Option',
    description: 'Description',
    setup: {
      desc: 'Configure l’agent avec le jeton et l’URL de l’API.',
      flags: [
        ['--token TOKEN', 'Jeton d’authentification (obligatoire)'],
        ['--api URL', 'URL de base de l’API iComply (obligatoire)'],
        ['--name NOM', 'Nom de l’appareil (par défaut : hostname)'],
        ['--mode server', 'Configure en mode serveur'],
      ],
    },
    run: {
      desc: 'Exécute les vérifications de conformité et envoie un rapport.',
      flags: [
        ['--dry-run', 'Affiche les résultats sans les envoyer à l’API'],
        ['--server', 'Force le mode serveur pour cette exécution'],
      ],
    },
    status: { desc: 'Affiche la configuration actuelle et le dernier rapport.' },
    service: {
      desc: 'Gère le service en arrière-plan (systemd / LaunchAgent / tâche planifiée Windows).',
      flags: [
        ['install', 'Installe et active le service'],
        ['uninstall', 'Supprime le service'],
        ['start', 'Démarre le service'],
        ['stop', 'Arrête le service'],
      ],
    },
    version: { desc: 'Affiche la version de l’agent.' },
  },
  serverMode: {
    title: 'Mode Serveur',
    intro: 'Le mode serveur exécute des vérifications propres à l’infrastructure, distinctes de celles des endpoints. Il s’active avec',
    inSetupOr: 'dans setup ou',
    inRun: 'dans run.',
    checks: [
      { check: 'Connexion root en SSH', desc: 'Vérifie que la connexion root en SSH est désactivée dans /etc/ssh/sshd_config' },
      { check: 'Pare-feu actif', desc: 'Détecte UFW, firewalld, iptables (Linux) ou le pare-feu Windows Defender' },
      { check: 'Système à jour', desc: 'Vérifie que le système d’exploitation dispose des dernières mises à jour de sécurité' },
      { check: 'Correctifs en attente', desc: 'Compte les correctifs de sécurité à installer (apt, yum, Windows Update)' },
    ],
    noteBefore: 'En mode serveur, le score maximal est de',
    noteStrong: '100 points',
    noteAfter: '(4 vérifications × 25 pts chacune). Les ports ouverts sont enregistrés mais n’influent pas directement sur le score — ils sont visibles dans le panneau iGuard.',
  },
  probes: {
    title: 'Sondes Réseau',
    intro: 'Les sondes réseau (Network Probes) recherchent les appareils connectés à un sous-réseau, sans agent sur ceux-ci. Elles se configurent dans le panneau iGuard → Réseau.',
    flowTitle: 'Fonctionnement',
    steps: [
      'Créez une sonde dans le panneau iGuard → onglet Réseau → Nouvelle sonde (définissez le sous-réseau CIDR, ex. : 192.168.1.0/24)',
      'Copiez le jeton de la sonde et exécutez la commande affichée sous celle-ci sur un ordinateur Linux ou macOS de ce réseau ; rien n’est installé',
      'La sonde utilise ping, la table ARP et un petit nombre de ports, et envoie les appareils trouvés (IP, MAC, nom et ports ouverts)',
      'Elle reconnaît les routeurs et les imprimantes ; les autres restent sans catégorie',
      'Chaque exécution est un relevé : relancez la commande pour actualiser',
    ],
  },
  checks: {
    title: 'Vérifications par Plateforme',
    check: 'Vérification',
    points: 'Points',
    rows: {
      disk: 'Chiffrement du disque',
      screenLock: 'Verrouillage de l’écran',
      antivirus: 'Antivirus',
      osUpdated: 'Système à jour',
      passwordManager: 'Gestionnaire de mots de passe',
      sshRoot: 'Root SSH désactivé',
      firewall: 'Pare-feu actif',
      patches: 'Correctifs en attente',
      ports: 'Ports ouverts',
    },
  },
  troubleshoot: {
    title: 'Problèmes Courants',
    items: [
      {
        problem: '"permission denied" lors de l’installation sous macOS/Linux',
        solution: 'Le binaire doit se trouver dans /usr/local/bin avec le droit d’exécution. Utilisez sudo si nécessaire :\nsudo chmod +x /usr/local/bin/iguard',
      },
      {
        problem: 'Windows SmartScreen bloque le téléchargement',
        solution: 'Cliquez sur « Informations complémentaires » → « Exécuter quand même ». Cela se produit parce que l’exécutable n’a pas de signature de code. iGuard est sûr — vous pouvez vérifier l’empreinte SHA256. Si le Contrôle intelligent des applications de Windows 11 est activé, le fichier est bloqué sans possibilité de l’exécuter : sur cet ordinateur, l’agent ne pourra être installé qu’une fois le fichier signé. Ne désactivez pas cette protection pour l’installer.',
      },
      {
        problem: 'L’agent n’apparaît pas dans le panneau après le setup',
        solution: 'Exécutez "iguard run --dry-run" pour vérifier s’il y a des erreurs de connexion. Vérifiez que le jeton est valide et que l’URL de l’API est correcte.',
      },
      {
        problem: '"Error: loading config" au lancement de l’agent',
        solution: 'Le fichier de configuration n’existe pas. Exécutez d’abord "iguard setup --token TOKEN --api URL".',
      },
      {
        problem: 'Score toujours à 0 en mode serveur',
        solution: 'Confirmez que l’agent a été configuré avec --mode server. Exécutez "iguard status" pour voir le mode actuel.',
      },
    ],
    stillTitle: 'Toujours des problèmes ?',
    stillText: 'L’équipe iComply répond sous 4 heures ouvrées.',
    contact: 'Contacter l’assistance',
  },
};
