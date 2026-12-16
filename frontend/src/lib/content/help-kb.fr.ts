// French (France) text of the help centre (FAQ + knowledge base). Same order and ids as help-kb.ts.
import type { HelpKbText } from './help-kb';

const text: HelpKbText = {
  faq: [
    {
      q: 'Comment commencer à utiliser iComply ?',
      a: 'Accédez à Diagnostic → remplissez le questionnaire de maturité → le système génère automatiquement un plan d’action avec des tâches prioritaires.',
    },
    {
      q: 'Comment ajouter des utilisateurs à mon organisation ?',
      a: 'Allez dans Paramètres → Utilisateurs → Inviter un utilisateur. L’invitation est envoyée par e-mail avec les instructions d’accès.',
    },
    {
      q: 'Qu’est-ce qu’iGuard ?',
      a: 'iGuard est l’agent de conformité des appareils. Il surveille les postes et les serveurs en temps réel, en vérifiant le chiffrement, l’antivirus, les mises à jour et le pare-feu.',
    },
    {
      q: 'Comment exporter des rapports pour la direction ?',
      a: 'Dans Rapports, choisissez le type, les filtres, la langue du document et le format : PDF, Excel ou JSON. Dans Board Reports, vous préparez le board pack, demandez l’approbation de l’organe de direction et téléchargez le PDF du pack.',
    },
    {
      q: 'Mes données sont-elles en sécurité ?',
      a: 'Oui. Toutes les données sont stockées sur des serveurs situés dans l’Union européenne, chiffrées au repos et en transit (TLS 1.3). iComply est conforme au RGPD.',
    },
    {
      q: 'Puis-je utiliser iComply pour plusieurs entreprises ?',
      a: 'Oui. iComply est multi-tenant : les données de chaque organisation sont totalement isolées.',
    },
    {
      q: 'Comment fonctionne la cartographie des risques ?',
      a: 'La cartographie des risques 5×5 croise Probabilité × Impact pour chaque risque enregistré. Les risques critiques (rouge) exigent un plan de traitement immédiat.',
    },
    {
      q: 'Puis-je personnaliser les référentiels de conformité ?',
      a: 'Oui. iComply prend en charge ISO 27001, NIS2, le RGPD, SOC2 et des référentiels personnalisés. Contactez le support pour configurer des référentiels propres à votre secteur.',
    },
    {
      q: 'iComply couvre-t-il la norme ISO 14001 (management environnemental) ?',
      a: 'Oui, au sein du domaine ESG et durabilité. Le module ISO 14001 (Management environnemental) comprend la liste de contrôle des chapitres 4 à 10, le registre des aspects et impacts environnementaux avec évaluation de leur caractère significatif, les objectifs et cibles environnementaux et le registre des exigences légales avec évaluation de la conformité. Les documents (manuel, procédures, enregistrements) sont conservés dans la Gestion documentaire.',
    },
    {
      q: 'Où conserver le Manuel qualité et les procédures ?',
      a: 'Dans la Gestion documentaire (menu Gérer → Politiques et rapports) : choisissez la norme (par exemple, ISO 9001) et l’article, puis téléversez le fichier Word ou PDF. Chaque document dispose de versions et d’un circuit d’approbation.',
    },
    {
      q: 'Où voir les réponses aux formulaires que j’ai partagés ?',
      a: 'Dans « Formulaires de collecte », cliquez sur « Voir les réponses » sur le formulaire : chaque réponse affiche les questions, le nom, l’e-mail et la date, 20 par page. Seules les personnes qui gèrent les formulaires peuvent les consulter (Administrateur, RSSI, Compliance Manager ou Juridique).',
    },
  ],
  categories: {
    'primeiros-passos': {
      label: 'Premiers pas',
      articles: [
        {
          title: 'Comment créer mon compte et configurer l’organisation',
          body: 'Après avoir enregistré votre compte, accédez à Paramètres → Organisation et renseignez le nom, le secteur d’activité, le nombre de salariés et le pays. Ces données servent à personnaliser les référentiels de conformité proposés et le score affiché dans le Trust Center public.',
        },
        {
          title: 'Quelle est la première étape après la connexion à iComply ?',
          body: 'Nous recommandons de commencer par le Diagnostic rapide (menu latéral). Le questionnaire de maturité prend environ 15 minutes et génère automatiquement : un score de conformité initial, un plan d’action avec des tâches prioritaires et une liste des écarts par référentiel (ISO 27001, RGPD, NIS2).',
        },
        {
          title: 'Comment inviter des collaborateurs et définir les autorisations',
          body: 'Allez dans Paramètres → Utilisateurs → Inviter un utilisateur. Vous pouvez attribuer les rôles suivants :\n• Admin — accès complet, gestion des utilisateurs et des paramètres\n• Compliance Manager — gestion des risques, tâches, politiques et rapports\n• Auditeur (lecture seule) — consulte tout mais ne modifie rien\n\nL’invitation est envoyée par e-mail et expire au bout de 7 jours.',
        },
        {
          title: 'Comment fonctionne le score de conformité ?',
          body: 'Le score est calculé à partir des mesures de l’annexe A de l’ISO 27001 marquées comme Mise en œuvre (100 %) ou Partiellement mise en œuvre (50 %). La formule est : (Σ poids des mesures mises en œuvre) / (nombre total de mesures applicables) × 100. Les mesures marquées Non applicable n’entrent pas dans le dénominateur.',
        },
        {
          title: 'Puis-je importer les données d’un ancien système ?',
          body: 'Oui. iComply accepte l’import Excel (.xlsx) pour les Tâches, les Risques et les Mesures. Allez dans Paramètres → Importer des données et téléchargez le modèle correspondant. Remplissez-le avec vos données et téléversez-le. Le système le traite de manière asynchrone et envoie une notification lorsqu’il a terminé.',
        },
        {
          title: 'Comment se déplacer dans le menu et utiliser l’assistant latéral',
          body: 'À gauche se trouve la barre de domaines (chaque domaine de gouvernance a le sien) et, à côté, le panneau avec les pages du domaine choisi ; passez la souris sur un autre domaine pour le prévisualiser. Cliquez sur l’étoile d’une page pour la garder dans les Favoris (l’étoile de la barre) et utilisez le bouton des curseurs, en bas de la barre, pour masquer ou réordonner les domaines. Le bouton du panneau, en haut du panneau, le réduit ou l’épingle, et le menu retient votre choix. Pour aller directement à une page, utilisez la recherche (Ctrl+K). L’assistant se trouve à droite (Ctrl+J) : il suggère des questions selon la page et propose des raccourcis commençant par /. Pour une meilleure lecture, faites glisser le bord gauche de l’assistant ou utilisez le bouton d’élargissement. Il répond uniquement par du texte, il ne modifie pas de données.',
        },
        {
          title: 'Accepter le DPA et lire les avis juridiques',
          body: 'Lors de la première connexion, et lorsqu’une nouvelle version l’exige, l’administrateur de l’organisation lit l’accord de sous-traitance des données (DPA) et l’accepte au nom de l’organisation. Le nom, la fonction, la date et la version sont enregistrés. Les avis concernant de nouveaux sous-traitants ultérieurs, le DPA ou la confidentialité arrivent par notification et par e-mail, avec un préavis de 30 jours, et sont conservés dans Paramètres → Avis juridiques, où l’on peut les marquer comme lus ou enregistrer une opposition.',
        },
        {
          title: 'Comment utiliser la clé d’IA de votre organisation',
          body: 'Un administrateur ouvre le menu à son nom → Utilisation de l’IA → « Clé d’IA de l’organisation », choisit Anthropic ou OpenAI et colle la clé d’API. La clé est validée auprès du fournisseur, enregistrée chiffrée et n’est plus jamais affichée ; la consommation est facturée sur le compte du fournisseur et le module AI Copilot passe de 99 € à 49 €/mois. Un abonnement Claude ou ChatGPT n’est pas une clé d’API. Avec votre clé, un résumé des données de conformité est envoyé au fournisseur choisi.',
        },
        {
          title: 'Comment fonctionne le solde d’IA et comment en acheter',
          body: 'Dans Paramètres → Utilisation de l’IA, tu vois combien du solde prépayé a été dépensé. Les administrateurs voient le montant en euros, les packs en vente (hors TVA) et la validité de chaque rechargement, et achètent avec « Acheter un pack » : le solde est ajouté une fois le paiement confirmé. Ils sont avertis dans l’application et par e-mail à 80 %, à 95 % et quand le solde est épuisé. Sans solde, l’assistant et les outils d’IA s’arrêtent ; le reste de l’application continue. Une organisation ayant sa propre clé d’IA ne dépense pas de solde. Le solde n’apparaît qu’une fois la facturation activée par iComply.',
        },
        {
          title: 'Combien coûte la vérification d’identité',
          body: 'Le mode manuel est gratuit. La vérification automatique coûte 15 € par mois, avec 15 € de consommation incluse : dans ce forfait, une personne (KYC) compte 1,20 €, une entreprise (KYB) 4,40 € et un criblage sanctions/PPE 0,40 €. Le forfait permet par exemple de vérifier 12 personnes, ou 3 entreprises, ou 37 criblages, ou un mélange. Hors forfait, vous payez 2,50 € par personne, 9,00 € par entreprise et 0,75 € par criblage ; ce qui n’est pas utilisé n’est pas reporté sur le mois suivant et le premier mois est facturé en totalité. Il n’y a pas de frais de mise en service, le plafond mensuel est ajustable (250 € par défaut) et les montants s’entendent hors TVA. Seules s’appliquent les conditions qui vous sont proposées et qu’un administrateur accepte. Le forfait peut être convenu sur mesure selon votre consommation ; une modification de la mensualité ou des prix ne prend effet qu’à partir de la mensualité suivante (ou de la prochaine annuité), les conditions en vigueur étant maintenues jusque-là.',
        },
        {
          title: 'Ce qui a changé dans la liste ISO 42001',
          body: 'Dans Gouvernance de l’IA → ISO 42001, la liste suit les codes de l’ISO/IEC 42001:2023 (articles 4 à 10 et 38 mesures de l’annexe A). Ce qui était renseigné est conservé. Lorsqu’un ancien élément ne correspondait pas à la norme, le texte a été copié dans la bonne mesure avec la mention « Repris de l’ancienne liste » : confirmez-le et définissez le statut. Les anciens éléments restent en bas de page, uniquement pour consultation.',
        },
        {
          title: 'Où voir ce qui a changé dans chaque version',
          body: 'La version apparaît en bas du menu. Cliquez dessus pour ouvrir « Nouveautés », avec les apports de chaque version. La numérotation se fait par année et par mois (ex. : 2026.12).',
        },
        {
          title: 'Comment rechercher dans toute l’application (Ctrl+K)',
          body: 'Appuyez sur Ctrl+K (Cmd+K sur Mac) ou cliquez sur « Rechercher » en haut et saisissez au moins 2 lettres. La recherche ignore les accents et les majuscules, trouve n’importe quel mot du contenu (titres, descriptions, texte des politiques, noms de fichiers) et tolère de petites fautes de frappe.\n\nLes résultats sont classés par priorité :\n• Correspondance exacte — contiennent tous les mots\n• Correspondance partielle — contiennent certains des mots\n• Apparentés — le même sujet avec d’autres mots (par exemple, « formation » suggère le Centre de formation, les vidéos et l’aide)\n\n« Voir tous les résultats » ouvre une page avec des filtres par type. Seuls les enregistrements des modules auxquels vous avez accès apparaissent. À l’ouverture d’un résultat, la page défile jusqu’à l’élément et le met en évidence.',
        },
      ],
    },
    riscos: {
      label: 'Gestion des risques',
      articles: [
        {
          title: 'Comment créer et évaluer un risque',
          body: 'Dans Risques → Nouveau risque, renseignez : nom, catégorie, description, probabilité (de Rare à Quasi certain) et impact (de Négligeable à Catastrophique). Le système calcule automatiquement le niveau de risque (CRITICAL/HIGH/MEDIUM/LOW) à partir de la matrice P×I. Désignez un propriétaire et fixez une date de revue.',
        },
        {
          title: 'Comment fonctionne la matrice des risques 5×5',
          body: 'La carte de chaleur du Tableau de bord affiche tous les risques positionnés par Probabilité (axe Y) et Impact (axe X). La couleur indique le niveau :\n• Rouge (CRITICAL) : score ≥ 20\n• Orange (HIGH) : score ≥ 12\n• Jaune (MEDIUM) : score ≥ 6\n• Vert (LOW) : score < 6\n\nCliquez sur n’importe quel risque de la carte pour voir les détails.',
        },
        {
          title: 'Qu’est-ce qu’un plan de traitement des risques ?',
          body: 'Pour chaque risque, vous pouvez définir comment il sera traité :\n• Réduire — diminuer la probabilité ou l’impact par des actions concrètes\n• Accepter — documenter la décision d’accepter le risque résiduel\n• Transférer — transférer le risque à des tiers (ex. : assurance, sous-traitant)\n• Éviter — supprimer l’activité qui génère le risque\n\nCliquez sur « Ajouter un traitement » sur la ligne du risque pour remplir le formulaire CAPA.',
        },
        {
          title: 'Comment voir les risques sans plan de traitement',
          body: 'Sur la page Risques, utilisez le bouton « Sans traitement » (icône de fichier avec un point d’interrogation) pour n’afficher que les risques qui n’ont pas encore de plan de traitement. Vous pouvez aussi trier par niveau (cliquez sur l’en-tête de colonne) pour traiter d’abord les CRITICAL.',
        },
        {
          title: 'Puis-je exporter le registre des risques ?',
          body: 'Oui. Dans Rapports → Générer un rapport, sélectionnez « Registre des risques » et le format Excel. Le fichier contient toutes les colonnes : nom, catégorie, probabilité, impact, niveau, plan de traitement, propriétaire et échéance. Vous pouvez aussi programmer un envoi automatique hebdomadaire par e-mail.',
        },
      ],
    },
    tarefas: {
      label: 'Tâches et projets',
      articles: [
        {
          title: 'Comment créer et attribuer des tâches de conformité',
          body: 'Dans Tâches → Nouvelle tâche, définissez le titre, la description, la priorité (CRITICAL/HIGH/MEDIUM/LOW), le responsable, l’échéance et le projet associé. La tâche apparaît automatiquement sur le tableau de bord du responsable et génère une notification par e-mail.',
        },
        {
          title: 'Comment utiliser la vue Kanban ou la vue Liste',
          body: 'Sur la page Tâches, basculez entre la vue Liste (tableau avec tous les détails) et Kanban (colonnes par statut : À faire / En cours / En revue / Terminée). Le Kanban est idéal pour suivre l’avancement en réunion d’équipe. Faites glisser les tâches d’une colonne à l’autre pour mettre à jour leur statut.',
        },
        {
          title: 'Comment utiliser les actions groupées',
          body: 'Sélectionnez plusieurs tâches à l’aide des cases à cocher à gauche de chaque ligne. Une barre d’actions apparaît en bas avec :\n• Changer le statut — modifie le statut de toutes les tâches sélectionnées\n• Réattribuer — change le responsable\n• Effacer la sélection — désélectionne tout\n\nC’est particulièrement utile après les réunions de revue, lorsqu’il faut mettre à jour plusieurs éléments en une fois.',
        },
        {
          title: 'Que sont les dépendances entre tâches ?',
          body: 'Vous pouvez indiquer qu’une tâche ne peut commencer qu’une fois une autre terminée. Dans le détail de la tâche, allez dans « Dépendances » et ajoutez les tâches prédécesseurs. Dans le diagramme de Gantt, les dépendances apparaissent sous forme de flèches entre les barres. Le système vous avertit si une tâche dépendante est en retard.',
        },
        {
          title: 'Comment enregistrer le temps passé sur une tâche',
          body: 'Ouvrez le détail d’une tâche et cliquez sur « Démarrer le minuteur ». Le minuteur tourne pendant que vous travaillez et s’arrête lorsque vous cliquez sur « Arrêter ». Vous pouvez aussi ajouter du temps manuellement dans « Saisir des heures ». Dans Rapports → Temps, vous voyez la synthèse par tâche, projet et collaborateur.',
        },
      ],
    },
    'politicas-evidencias': {
      label: 'Politiques et preuves',
      articles: [
        {
          title: 'Comment créer et approuver une politique de sécurité',
          body: 'Dans Politiques → Nouvelle politique, renseignez le titre, la catégorie, le contenu et la version. Enregistrez-la en Brouillon et soumettez-la à la revue lorsqu’elle est prête. Un utilisateur ayant le rôle Admin peut alors l’approuver. Les politiques approuvées sont visibles dans le Trust Center public (s’il est configuré).',
        },
        {
          title: 'Comment recueillir l’acceptation signée de la politique d’IA',
          body: 'Il vous faut le module Preuve signée et l’autorisation de gérer les politiques. Approuvez la politique, ouvrez-la et cliquez sur « Demander des signatures ». Choisissez les utilisateurs de la plateforme et ajoutez les personnes sans compte (une par ligne : Nom ; e-mail ; fonction). Les titulaires d’un compte signent en étant connectés ; les autres reçoivent par e-mail un lien personnel valable 30 jours.\n\nDans Signatures, vous voyez qui a signé et qui manque, envoyez des relances et téléchargez le justificatif PDF de chaque personne. Pour la politique d’IA, le décompte apparaît dans les mesures 5.2, 7.3, A.2.2 et A.2.4 de l’onglet ISO 42001.\n\nLa demande conserve une copie figée de la version signée : si la politique change, créez une nouvelle demande. Il s’agit d’une signature électronique simple, non qualifiée. Le module n’est pas nécessaire pour signer ce qui vous a été demandé.',
        },
        {
          title: 'Comment téléverser des preuves',
          body: 'Dans Preuves → Nouvelle preuve, choisissez le type (Document, Capture d’écran, Journal, Rapport, Certificat, Contrat), associez-la à une ou plusieurs mesures ISO 27001 et téléversez le fichier. Formats acceptés : PDF, DOCX, XLSX, PNG, JPG (50 Mo maximum par fichier).',
        },
        {
          title: 'Comment télécharger des fichiers : preuves, portail de l’auditeur et pièces jointes du support',
          body: 'Preuves : chaque ligne avec un fichier a un bouton de téléchargement à la fin. Le fichier garde le nom sous lequel il a été téléversé.\n\nPortail de l’auditeur : la personne qui reçoit le lien télécharge les preuves liées à des projets, sans compte, si la session comprend l’autorisation Preuves. Le lien cesse de fonctionner quand la session expire ou est désactivée.\n\nSupport : dans Aide → Support, ouvrez la demande et cliquez sur le nom de la pièce jointe. L’équipe de support la télécharge de la même façon.\n\nLes fichiers n’ont pas d’adresse publique : il faut être connecté ou disposer d’un lien d’auditeur valide.',
        },
        {
          title: 'Comment relier des preuves aux mesures ISO 27001',
          body: 'Chaque preuve peut être associée à plusieurs mesures de l’annexe A. Lors de la création de la preuve, utilisez le champ « Mesures associées » et recherchez par code (ex. : A.8.5) ou par description. Cela alimente l’analyse des écarts : dans Mesures, vous voyez celles qui disposent de preuves suffisantes et celles qui ont besoin de plus de documentation.',
        },
        {
          title: 'Qu’est-ce que l’analyse des écarts de preuves ?',
          body: 'Dans Preuves → Gap Analysis, le système indique pour chaque mesure ISO 27001 si une preuve y est associée (✓) ou non (⚠). Les mesures sans preuve sont listées comme priorités de collecte. Ce rapport est essentiel pour préparer un audit de certification.',
        },
        {
          title: 'Comment joindre des documents Word ou PDF à une politique',
          body: 'Ouvrez la politique (icône en forme d’œil) et, dans la section Pièces jointes, ajoutez le fichier (PDF, Word, Excel, PowerPoint, images… jusqu’à 25 Mo). Chaque pièce jointe conserve son historique de versions (1.0, 1.1…) avec une note de modification, et vous pouvez télécharger n’importe quelle version.\n\nRègles de contrôle : modifier les pièces jointes d’une politique En revue ou Approuvée la renvoie en Brouillon pour une nouvelle approbation ; la personne qui a téléversé le dernier fichier ne peut pas approuver la politique (séparation des tâches) ; les politiques archivées sont en lecture seule.',
        },
        {
          title: 'Qu’est-ce que la Gestion documentaire et comment l’utiliser',
          body: 'La Gestion documentaire conserve les documents maîtrisés de chaque système de management (informations documentées, article 7.5) : manuels, procédures, instructions de travail, formulaires et enregistrements. Vous la trouvez dans Gérer → Politiques et rapports → Gestion documentaire, ou dans les menus Qualité et Environnement.\n\n1. Choisissez la norme dans le sélecteur (ISO 9001, 14001, 45001, 27001, 22301, 37001, 27701, 42001, 22000, 13485, 20000-1, 27018, 27036, NIST AI RMF, ISO 23894 ou Général)\n2. Cliquez sur « Nouveau document » : indiquez l’article (4, 5.3, 7.5, 8.2…), le code, le titre et le type, puis téléversez le fichier\n3. Les documents apparaissent regroupés par article, avec l’historique des versions\n4. Circuit : Brouillon → En revue → Approuvé → Obsolète. Une nouvelle version repasse en Brouillon ; la personne qui a téléversé la version ne peut pas l’approuver\n\nChaque personne ne voit et ne modifie que les documents des normes auxquelles son profil donne accès.',
        },
        {
          title: 'Comment partager un même document entre plusieurs normes',
          body: 'Une procédure commune à plusieurs normes — par exemple, la maîtrise des documents (article 7.5) utilisée dans l’ISO 9001 et l’ISO 14001 — n’est enregistrée qu’une fois. À la création du document, choisissez la norme principale et, dans « S’applique également à », les autres normes. Pour un document existant, utilisez l’icône Partager.\n\nLe document conserve un seul fichier, un seul historique de versions et une seule approbation, et apparaît dans la liste de chaque norme (dans les autres avec l’étiquette « Partagé depuis… »). Toute personne pouvant lire l’une des normes peut le consulter et le télécharger ; seule l’équipe de la norme principale peut le modifier, l’approuver ou le supprimer. Pour partager avec une norme, il vous faut une autorisation d’écriture sur celle-ci. Chaque page de norme (ISO 27001, 45001, 22301, 37001, 27701, 42001…) dispose d’un raccourci vers ses documents.',
        },
      ],
    },
    'ambiente-iso14001': {
      label: 'ESG · ISO 14001 (Management environnemental)',
      articles: [
        {
          title: 'Ce que couvre le module ISO 14001 (Management environnemental)',
          body: 'L’ISO 14001 fait partie du domaine ESG et durabilité (menu Conformité → ESG et durabilité). Tandis que le module ESG rend compte d’indicateurs (CSRD, GRI), ce module gère le système de management environnemental (SME) au moyen de quatre onglets :\n• Exigences ISO 14001 — liste de contrôle des chapitres 4 à 10 avec statut, preuve et score\n• Aspects et impacts — registre des aspects environnementaux et évaluation de leur caractère significatif (6.1.2)\n• Objectifs et cibles — objectifs mesurables avec indicateur, cible, échéance et avancement (6.2)\n• Exigences légales — lois, autorisations et autres exigences, avec évaluation de la conformité (6.1.3 et 9.1.2)\n\nLa politique environnementale se rédige dans Politiques ; le manuel, les procédures et les enregistrements sont conservés dans la Gestion documentaire (norme ISO 14001).',
        },
        {
          title: 'Comment enregistrer les aspects et impacts environnementaux et savoir lesquels sont significatifs',
          body: 'Dans Environnement → Aspects et impacts → Nouvel aspect, indiquez l’activité (ex. : Production), l’aspect environnemental (ex. : Consommation d’électricité), l’impact (ex. : Épuisement des ressources), la condition (normale, anormale ou d’urgence) et l’étape du cycle de vie.\n\nÉvaluez la gravité et la probabilité de 1 à 5. Le caractère significatif correspond à gravité × probabilité (25 max.) : l’aspect est Significatif à partir de 12 points, ou dans une situation d’urgence avec une gravité de 4 ou plus. Les aspects significatifs doivent faire l’objet d’une maîtrise opérationnelle (8.1) et donner lieu à des objectifs environnementaux (6.2).',
        },
        {
          title: 'Comment définir des objectifs environnementaux et suivre l’avancement',
          body: 'Dans Environnement → Objectifs et cibles → Nouvel objectif, décrivez l’objectif (ex. : Réduire la consommation d’électricité de 10 %) et indiquez l’indicateur, l’unité, la valeur de départ, la cible et l’échéance. Mettez à jour la valeur actuelle au fil du temps : la barre de progression mesure le chemin entre la valeur de départ et la cible, que l’objectif soit d’augmenter ou de réduire. Les objectifs hors délai sont mis en évidence dans la synthèse.',
        },
        {
          title: 'Comment relier un objectif environnemental à un indicateur ESG',
          body: 'Pour mesurer une fois et rendre compte deux fois, reliez l’objectif à l’indicateur du module ESG (CSRD/GRI) qui le mesure — par exemple, la consommation d’énergie. Dans Environnement → Objectifs et cibles, ouvrez l’objectif et choisissez l’indicateur dans « Indicateur ESG ». Dès lors, la valeur actuelle de l’objectif est la valeur actuelle de l’indicateur, et l’avancement la suit.\n\nSi la liste des indicateurs est vide, ouvrez ESG et durabilité et utilisez « Initialiser les indicateurs CSRD/GRI ». Vous ne voyez les indicateurs que si votre profil a accès au module ESG ; les personnes sans accès voient la valeur enregistrée sur l’objectif.',
        },
        {
          title: 'Comment tenir le registre des exigences légales et évaluer la conformité',
          body: 'Dans Environnement → Exigences légales, enregistrez chaque loi, autorisation ou autre exigence applicable (source, catégorie, ce qui est exigé et où cela s’applique). Évaluez la conformité — Conforme, Partiellement conforme ou Non conforme — et fixez la date de la prochaine évaluation. Lors d’une évaluation, la date de la dernière évaluation est enregistrée. Les évaluations en retard et les exigences non évaluées sont signalées en haut de la page.',
        },
      ],
    },
    'normas-checklists': {
      label: 'Normes ISO et référentiels (listes de contrôle)',
      articles: [
        {
          title: 'Quelles normes ont leur propre liste de contrôle et où les trouver',
          body: 'Outre les modules dédiés, il existe des listes de contrôle complètes pour sept normes, chacune dans le domaine où elle a sa place :\n• ISO 22000 (sécurité des denrées alimentaires) et ISO 13485 (dispositifs médicaux) — Qualité et opérations\n• ISO/IEC 20000-1 (management des services informatiques) — Sécurité\n• ISO/IEC 27018 (données personnelles dans le cloud) — Protection de la vie privée\n• ISO/IEC 27036 (sécurité de la chaîne d’approvisionnement) — Tiers\n• NIST AI RMF et ISO/IEC 23894 (risque lié à l’IA) — Gouvernance de l’IA\n\nVous ne voyez que les normes des domaines auxquels votre profil donne accès.',
        },
        {
          title: 'Comment travailler avec la liste de contrôle d’une norme',
          body: 'Ouvrez la norme dans le menu du domaine. Lors de la première visite, la liste des exigences est créée pour votre organisation. Pour chaque exigence, indiquez le statut (Non mise en œuvre, Partielle, Mise en œuvre, Non applicable), la preuve, les notes, le responsable et l’échéance. Le score en haut mesure l’avancement et s’actualise seul ; lorsque vous marquez une exigence comme mise en œuvre, la date d’achèvement est enregistrée.\n\nLes documents de la norme (manuel, procédures, enregistrements) sont conservés dans la Gestion documentaire, en choisissant la même norme. Les profils en lecture seule, comme l’auditeur externe, voient la liste mais ne la modifient pas.',
        },
      ],
    },
    fornecedores: {
      label: 'Fournisseurs (risque lié aux tiers)',
      articles: [
        {
          title: 'Comment envoyer un questionnaire de sécurité à un fournisseur',
          body: 'Dans Fournisseurs, ouvrez le fournisseur et, sous « Questionnaires de sécurité », choisissez le modèle et cliquez sur « Envoyer le questionnaire ». Si le fournisseur a une adresse e-mail de contact, le lien est envoyé par e-mail avec le nom de votre organisation ; sinon, utilisez « Copier le lien » et envoyez-le vous-même. Le fournisseur répond sans avoir besoin de compte, et le lien est valable 30 jours. Avec le module Vendor Security, il peut en outre joindre des certificats, des politiques ou des rapports (jusqu’à 10 fichiers de 10 Mo).',
        },
        {
          title: 'Comment voir les réponses et comment le score est calculé',
          body: 'Sur le fournisseur, cliquez sur « Voir les réponses ». Vous voyez chaque question avec la réponse et la mention Favorable, Partielle, À examiner, Sans réponse ou Informative, ainsi que les pièces jointes reçues. Vous pouvez n’afficher que ce qui demande votre attention, et imprimer ou enregistrer en PDF.\n\nLe score (0 à 100) est la moyenne des questions notées, pondérée par le poids de chacune et tenant compte du sens de la réponse : par exemple, « Oui » à « Avez-vous subi des incidents de sécurité ? » compte contre. Une question notée restée sans réponse compte pour zéro. 80 ou plus correspond à un risque faible, 60 moyen, 40 élevé et en dessous critique.\n\nPour les questionnaires remplis avant cette méthode de notation, le score enregistré sur le fournisseur ne change pas tout seul : si vous approuvez le nouveau, utilisez « Appliquer ce score au fournisseur ».',
        },
        {
          title: 'Comment créer mon propre modèle de questionnaire',
          body: 'Les modèles personnalisés font partie du module Vendor Security (sans lui, vous utilisez le questionnaire standard ; dans Fournisseurs → Modèles, vous pouvez demander l’activation). Dans Fournisseurs → Modèles, cliquez sur « Nouveau modèle » ou dupliquez le questionnaire standard. Définissez les sections et les questions (Oui/Non, choix d’une ou plusieurs options, texte), la réponse favorable ou le nombre de points de chaque option, et le poids. Les questionnaires déjà envoyés conservent leurs questions, même si vous modifiez ou supprimez le modèle.',
        },
        {
          title: 'Comment programmer la réévaluation d’un fournisseur',
          body: 'La réévaluation périodique fait partie du module Vendor Security. Lors de la création ou de la modification du fournisseur, choisissez « Réévaluer périodiquement » (3, 6, 12, 24 ou 36 mois). Les administrateurs reçoivent un avis dans l’application et par e-mail 14 jours avant, puis un autre lorsque la date est dépassée. Rien n’est envoyé au fournisseur : le nouveau questionnaire est envoyé quand vous le décidez. Lorsqu’il répond, la date suivante est calculée automatiquement.',
        },
      ],
    },
    'verificacao-identidade': {
      label: 'Vérification d’identité (KYC · KYB · Sanctions)',
      articles: [
        {
          title: 'Comment fonctionne la Vérification d’identité (manuelle et automatique)',
          body: 'Dans Éthique → Vérification d’identité, vous enregistrez des demandes pour des personnes, des entreprises et le criblage sanctions/PPE. Le module fonctionne toujours, sans dépendre d’aucun prestataire :\n• Mode manuel (sans coût supplémentaire) : la demande est enregistrée et une personne décide — Approuver ou Rejeter — en indiquant la motivation (diligences effectuées, listes consultées). Le numéro du document est conservé masqué.\n• Mode automatique : un prestataire spécialisé effectue la vérification. Il n’est utilisé que lorsque le prestataire est connecté à la plateforme ET qu’un administrateur de votre organisation a accepté les conditions commerciales (frais de mise en service uniques + prix par vérification). D’ici là, les demandes restent en mode manuel, sans coûts imprévus.\n\nLe module complémentaire de Vérification d’identité doit être actif sur votre licence.',
        },
        {
          title: 'Le résultat d’une vérification automatique n’est pas arrivé : que faire',
          body: 'Les résultats arrivent seuls depuis le prestataire, mais si un avis se perd, la demande peut rester « En traitement ». Il existe deux filets de sécurité : la plateforme interroge le prestataire sur les demandes en attente toutes les 20 minutes, et vous pouvez cliquer sur « Actualiser le statut » dans la demande elle-même pour le savoir tout de suite. Si le prestataire n’a pas encore de résultat, le message vous le dit ; la personne n’a peut-être pas terminé les étapes (renvoyez-lui le lien). Une décision prise par une personne n’est jamais modifiée par un résultat tardif du prestataire.',
        },
        {
          title: 'Comment envoyer le lien de vérification à la personne',
          body: 'Lorsqu’une demande automatique génère un lien (pour photographier le document et prendre un selfie), il apparaît dans la demande : vous pouvez le copier, l’ouvrir ou l’envoyer par e-mail avec « envoyer par e-mail » — l’e-mail part au nom de votre organisation et ne comporte pas le nom de la personne. Chaque demande permet jusqu’à 3 envois par e-mail ; ensuite, copiez le lien et envoyez-le par votre canal habituel. Le lien ne fonctionne que tant que la demande n’est pas terminée.',
        },
        {
          title: 'Ce que je vois quand je dois statuer sur une demande',
          body: 'Les demandes « En attente de décision » montrent ce qui aide à décider : les alertes du prestataire (par exemple, document expiré), un avertissement si le nom lu sur le document ne correspond pas à celui de la demande, ce qui a été saisi dans la demande manuelle (le numéro du document apparaît masqué) et si la demande est restée manuelle parce que le plafond mensuel était atteint. Vous pouvez approuver ou rejeter en motivant votre décision. Un rejet automatique peut être réexaminé une fois par une personne (par exemple, un faux positif sur une liste de sanctions) ; une décision humaine est définitive. Les criblages créés dans AML suivent le résultat : la liste AML s’actualise lorsque la demande est tranchée.',
        },
        {
          title: 'Plafond mensuel de consommation de la vérification automatique',
          body: 'Les conditions commerciales peuvent inclure un plafond de consommation mensuel. Tant que la consommation reste sous le plafond, les demandes sont traitées automatiquement ; lorsqu’une nouvelle demande le ferait dépasser, elle reste en mode manuel (sans coût) jusqu’au mois suivant, et l’écran vous en avertit. Le plafond est une limite de sécurité et non un minimum : vous ne payez jamais plus que convenu sans l’avoir accepté. La consommation du mois et le plafond apparaissent sur la carte du mode.',
        },
        {
          title: 'Quels prestataires effectuent la vérification automatique et qui les choisit',
          body: 'La plateforme se connecte à plusieurs prestataires spécialisés (Didit, Sumsub, Trulioo, Stripe Identity et OpenSanctions) et chaque type de demande — personnes, entreprises, sanctions/PPE — peut être traité par un prestataire différent. C’est l’équipe de la plateforme qui choisit, et elle peut changer de prestataire à tout moment sans que vous ayez rien à faire : les conditions que vous avez acceptées et ce que vous payez par vérification ne changent pas avec le prestataire. Lorsque la demande génère un lien (par exemple, pour photographier le document et prendre un selfie), il apparaît dans la demande : copiez-le et envoyez-le à la personne à vérifier. Si aucun prestataire ne peut traiter une demande, elle reste en mode manuel.',
        },
        {
          title: 'Comment accepter les conditions commerciales de la vérification automatique',
          body: 'Lorsque Contemporary Constellation propose des conditions à votre organisation, elles apparaissent sur la carte du mode dans Vérification d’identité : frais de mise en service (uniques) et prix à l’usage par fonctionnalité (personnes, entreprises, sanctions). Un administrateur les examine et clique sur « Accepter les conditions ». Si les conditions sont révisées, la nouvelle version doit être acceptée. Chaque vérification automatique conserve le prix en vigueur et la consommation du mois est affichée sur la même carte. Les vérifications manuelles ne coûtent jamais rien.',
        },
      ],
    },
    relatorios: {
      label: 'Rapports et conseil',
      articles: [
        {
          title: 'Comment générer un Board Report pour la direction',
          body: 'Dans Rapports → Board Reports, cliquez sur « Nouveau rapport », indiquez le titre, la période et les sections et enregistrez. Dans l’onglet « Board Packs », ouvrez le pack, ajoutez les signataires (nom, e-mail et fonction) et cliquez sur « Demander l’approbation » : le contenu est figé à ce moment. Les signataires disposant d’un compte reçoivent un e-mail lorsque l’envoi est configuré ; vous pouvez le renvoyer à ceux qui manquent ou retirer la demande (le pack revient en brouillon et les signatures sont retirées). Chaque signataire se connecte avec son e-mail, ouvre le pack et clique sur « Signer ». C’est une approbation enregistrée dans l’application (qui et quand), pas une signature électronique qualifiée. « Télécharger le PDF » produit le document dans la langue choisie.',
        },
        {
          title: 'Comment programmer des rapports automatiques',
          body: 'Dans Rapports → Rapports planifiés, cliquez sur « Nouvelle planification » et définissez le nom, le type, le format (PDF, Excel ou JSON), la langue, la fréquence (quotidienne, hebdomadaire, mensuelle ou trimestrielle), les destinataires et, lorsqu’ils s’appliquent, le projet et la norme. Chaque envoi reflète la situation du jour de génération. « Générer maintenant » permet d’essayer sans attendre. Si l’e-mail n’est pas configuré dans l’environnement, l’écran le signale et le rapport reste seulement dans l’historique. Avec le module Advanced Reporting, le fichier peut être joint.',
        },
        {
          title: 'Où voir l’historique des rapports générés ?',
          body: 'Dans Rapports → Historique des rapports, vous voyez les rapports générés avec le type, le format, la date et les filtres utilisés. Vous pouvez filtrer par type, télécharger et supprimer. Vous ne voyez que les rapports des modules auxquels vous avez accès. Les noms de fichier commencent par la date (AAAAMMJJ).',
        },
        {
          title: 'Quels rapports existent et qui peut les générer ?',
          body: 'Synthèse de conformité, Registre des risques, État des tâches, Écarts de preuves, État par norme et SoA, Fournisseurs et risque lié aux tiers, Politiques et acceptations, Protection des données (RGPD) et Incidents ; le rapport d’un audit se génère sur la page de l’audit. Pour générer, il faut un accès en écriture aux Rapports et l’accès au module concerné. Le rapport Incidents montre les registres (NIS2, DORA, exploitation informatique) auxquels vous avez accès et indique ce qui a été laissé de côté. Les documents sont produits en portugais, anglais, espagnol ou français.',
        },
        {
          title: 'Qu’apporte le module Advanced Reporting ?',
          body: 'Tableau de bord exécutif, rapport consolidé des audits, constats et CAPA, onglet « Sur mesure » pour composer et enregistrer des rapports, onglet « Évolution » avec la variation par rapport à la période précédente et fichier joint aux rapports planifiés. Il coûte 59 €/mois (hors TVA). Sans le module, les rapports enregistrés restent lisibles et le tableau de bord exécutif et les audits consolidés produisent la synthèse de conformité.',
        },
        {
          title: 'Comment utiliser le point de terminaison GET /reports/kpis',
          body: 'Pour les intégrations sur mesure, le point de terminaison GET /api/v1/reports/kpis renvoie un instantané unifié : {complianceScore, riskCounts: {critical, high, medium, low, total}, openTasks, evidenceCoverage}. Il nécessite une authentification JWT. Idéal pour des tableaux de bord personnalisés ou des intégrations avec PowerBI/Tableau.',
        },
      ],
    },
    iguard: {
      label: 'iGuard',
      articles: [
        {
          title: 'Qu’est-ce qu’iGuard et à quoi sert-il ?',
          body: 'iGuard est l’agent de conformité des postes d’iComply. Une fois installé sur les appareils de l’équipe, il surveille en temps réel : le chiffrement du disque, le verrouillage de l’écran, l’antivirus actif, la version du système d’exploitation et l’état du pare-feu. Les résultats apparaissent dans le tableau de bord iGuard avec des alertes automatiques pour les appareils non conformes.',
        },
        {
          title: 'Comment installer iGuard sur macOS',
          body: '1. Allez dans iGuard → Installer iGuard et générez le jeton\n2. Téléchargez le fichier pour votre Mac (Apple Silicon ou Intel)\n3. Dans le Terminal, dans le dossier du fichier, collez les commandes affichées à l\'écran (elles contiennent déjà le jeton)\n4. Sous « Vérifier l\'installation », contrôlez le dernier rapport\n\nmacOS bloque la première exécution car le fichier n\'est pas encore signé : Réglages Système → Confidentialité et sécurité → « Ouvrir quand même ». sudo n\'est pas nécessaire.',
        },
        {
          title: 'Comment installer iGuard sur Windows',
          body: '1. Allez dans iGuard → Installer iGuard et générez le jeton\n2. Téléchargez iGuard.exe\n3. Ouvrez PowerShell en tant qu\'administrateur, dans le dossier du fichier, et collez les commandes affichées à l\'écran\n4. L\'agent envoie un rapport et reste dans une tâche planifiée quotidienne\n\nLe fichier n\'est pas encore signé : SmartScreen peut avertir à la première exécution (« Informations complémentaires » → « Exécuter quand même »). Si le Contrôle intelligent des applications de Windows 11 est activé, le fichier est bloqué sans possibilité de l’exécuter : sur cet ordinateur, l’agent ne pourra être installé qu’une fois le fichier signé. Ne désactivez pas cette protection pour l’installer.',
        },
        {
          title: 'Que signifie un appareil « Non conforme » ?',
          body: 'Un appareil est non conforme lorsqu’il échoue à un ou plusieurs des contrôles suivants (rattachés à ISO 27001 A.8.1 et A.8.7) :\n• Disque non chiffré (BitLocker/FileVault)\n• Verrouillage d’écran inactif ou délai > 5 minutes\n• Antivirus non installé ou obsolète\n• Système d’exploitation avec des correctifs en retard de plus de 30 jours\n\nLe propriétaire de l’appareil reçoit une notification avec les instructions de remédiation.',
        },
        {
          title: 'Comment retirer un appareil d’iGuard',
          body: 'Dans iGuard, sur la fiche de l\'appareil, choisissez « Révoquer » : ce que l\'agent envoie n\'est plus accepté. Pour le retirer aussi de l\'ordinateur :\n• macOS et Linux : ./iguard service uninstall (avec sudo s\'il a été installé avec sudo), puis supprimez le fichier et le dossier .iguard\n• Windows : .\\iguard.exe service uninstall (PowerShell en administrateur), puis supprimez le fichier et le dossier .iguard',
        },
      ],
    },
    'gdpr-nis2': {
      label: 'RGPD et NIS2',
      articles: [
        {
          title: 'Comment gérer les activités de traitement des données (ROPA)',
          body: 'Dans RGPD → ROPA (registre des activités de traitement), créez une entrée pour chaque traitement de données personnelles. Pour chaque activité, définissez : la finalité, la base légale (contrat, obligation légale, consentement, intérêt légitime), les catégories de données, la durée de conservation et les sous-traitants ultérieurs. Le registre est obligatoire en vertu de l’art. 30 du RGPD pour les organisations de ≥250 salariés ou pour les traitements à risque élevé.',
        },
        {
          title: 'Comment réaliser une AIPD (analyse d’impact)',
          body: 'Lorsqu’un traitement est susceptible d’engendrer un risque élevé (par exemple vidéosurveillance à grande échelle, profilage ou données sensibles), le RGPD exige une AIPD avant de le mettre en œuvre. Dans RGPD → onglet « DPIAs », cliquez sur « Nouvelle AIPD » et décrivez le traitement, la nécessité, la proportionnalité, les risques et les mesures. Le crayon permet de modifier le texte et le statut (Brouillon, En revue, Terminée). Avec le module DPIA Wizard, le bouton « Analyse guidée » de chaque ligne vous mène pas à pas jusqu’au document à signer.',
        },
        {
          title: 'Analyse guidée d’une AIPD (module DPIA Wizard)',
          body: 'Dans RGPD → DPIAs, créez l’analyse et cliquez sur le bouton « Analyse guidée » de la ligne. Il y a quatre étapes :\n1. Caractère obligatoire : cochez les critères applicables et justifiez la décision.\n2. Traitement : reliez l’activité de traitement et décrivez le traitement, la nécessité, la proportionnalité et l’avis des personnes concernées.\n3. Risques : pour chaque risque, évaluez la vraisemblance et la gravité avant et après les mesures.\n4. Avis et résultat : enregistrez l’avis du délégué à la protection des données et le résultat.\n\nL’application suggère, mais la décision revient à l’organisation. Si le risque reste élevé, l’article 36 impose de consulter l’autorité de contrôle avant de commencer le traitement. Dans « Document », vous imprimez ou enregistrez en PDF pour signature. Sans le module, ce qui a déjà été enregistré reste visible.',
        },
        {
          title: 'Comment répondre à une demande d’exercice de droits (DSAR)',
          body: 'Dans RGPD → onglet « DSAR — Demandes », enregistrez chaque demande (ou recevez-la via le formulaire public, dont l’adresse apparaît en haut pour être copiée). Le délai de réponse est calculé à partir de la réception et la liste indique le nombre de jours restants. Vous pouvez changer le statut et noter la réponse donnée. Avec le module DSAR Workflows, le bouton « Traiter la demande » permet en outre de désigner un responsable, d’enregistrer la vérification d’identité, de proroger le délai, de joindre des fichiers, de répondre à la personne concernée et de générer le dossier de la demande.',
        },
        {
          title: 'Proroger le délai et répondre à la personne concernée (module DSAR Workflows)',
          body: 'Dans « Traiter la demande » :\n1. Choisissez le responsable : il est averti 7 et 3 jours avant l’échéance et lorsqu’elle est dépassée (sans responsable, les administrateurs sont avertis).\n2. Enregistrez la manière dont l’identité a été confirmée, sans copier de données du document.\n3. S’il faut plus de temps, prorogez de 1 ou 2 mois, une seule fois, avec justification ; la personne concernée doit être informée dans le mois suivant la réception, par e-mail ou par un autre moyen qui est enregistré.\n4. Joignez les fichiers (jusqu’à 10 Mo chacun) et envoyez la réponse par e-mail, après l’avoir relue, ou enregistrez celle envoyée par un autre moyen.\n5. Dans « Dossier », imprimez ou enregistrez en PDF la demande, les communications, les fichiers et l’historique.\n\nLes réponses de la personne concernée à l’e-mail parviennent à son expéditeur. Une demande comportant des communications enregistrées ne peut plus être supprimée, afin de conserver la preuve.',
        },
        {
          title: 'Comment cartographier les mesures NIS2 dans iComply',
          body: 'iComply intègre d’office les 10 groupes de mesures de l’art. 21 de la directive NIS2 :\n1. Politiques d’analyse des risques\n2. Gestion des incidents\n3. Continuité des activités\n4. Sécurité de la chaîne d’approvisionnement\n5. Sécurité de l’acquisition des systèmes\n6. Évaluation de l’efficacité\n7. Cyberhygiène et formation\n8. Cryptographie\n9. Sécurité des ressources humaines et contrôle d’accès\n10. Authentification multifacteur\n\nDans Conformité → NIS2, vous pouvez indiquer le statut de chaque mesure et ajouter des preuves.',
        },
      ],
    },
    'governacao-ia': {
      label: 'Gouvernance de l’IA',
      articles: [
        {
          title: 'Comment enregistrer les systèmes d’IA de l’organisation',
          body: 'Dans Gouvernance de l’IA → onglet « Inventaire IA », cliquez sur « Ajouter un système » et indiquez le nom, le fournisseur, la finalité, le niveau de risque au sens du règlement sur l’IA et le statut. Dans les onglets « Risques IA » et « Impact Assessment », vous enregistrez les risques et les analyses d’impact, rattachés au système. Avec « Ouvrir », vous consultez la fiche de chaque système.',
        },
        {
          title: 'Classer un système d’IA et tenir l’inventaire à jour (module AI Inventory)',
          body: 'Ouvrez la fiche du système :\n1. Données : complétez et corrigez les informations ; « Retirer » sort le système de l’inventaire en cours sans rien supprimer, et il peut être rétabli.\n2. Classification : répondez aux questions sur les pratiques interdites (article 5), les annexes I et III, le profilage, l’exception de l’article 6, paragraphe 3, et la transparence (article 50). L’application suggère un niveau ; la décision revient à l’organisation et, si elle diffère de la suggestion ou recourt à l’exception, elle doit être justifiée.\n3. Liens : associez des articles et des mesures de l’ISO/IEC 42001 et des analyses d’impact.\n\nEn haut de l’inventaire, vous exportez vers Excel ou générez le document à imprimer ou à enregistrer en PDF. Sans le module, ce qui a déjà été enregistré reste visible.',
        },
      ],
    },
    admin: {
      label: 'Administration',
      articles: [
        {
          title: 'Comment savoir qu’il y a une nouvelle demande d’assistance et qui y répond',
          body: 'Lorsqu’un utilisateur ouvre une demande dans Aide → Support, l’équipe d’assistance reçoit immédiatement un e-mail avec le résumé (objet, organisation, auteur, catégorie, priorité et début du texte) et un bouton qui ouvre la demande, prête à recevoir une réponse. Il en va de même lorsque le client répond. La personne qui a ouvert la demande reçoit un e-mail lorsque le support répond (les notes internes ne sont jamais envoyées) et lorsque la demande est résolue, avec un lien direct vers la demande.\n\nLes avis sont envoyés à l’adresse configurée dans SUPPORT_NOTIFY_EMAIL (par exemple, la boîte d’assistance partagée) ; à défaut, aux utilisateurs ayant le profil Agent de support et, sinon, aux super-administrateurs de la plateforme. Dans Support · Tickets, le menu indique combien de demandes attendent une réponse.',
        },
        {
          title: 'Qu’est-ce que le profil Agent de support',
          body: 'C’est un profil réservé au traitement des demandes d’assistance : il voit toutes les demandes, répond, rédige des notes internes et attribue/clôture les demandes, mais n’a accès à aucun module de la plateforme ni aux données des clients en dehors des demandes. Seul un super-administrateur de la plateforme peut le créer (Paramètres → Utilisateurs → Inviter → Agent de support), et il ne fonctionne que dans l’organisation de la plateforme — un utilisateur créé dans une autre organisation avec ce profil ne voit les demandes de personne.',
        },
        {
          title: 'Comment activer l’authentification à deux facteurs (2FA)',
          body: 'Chaque personne active la 2FA dans Paramètres → Sécurité : lancez la configuration, scannez le code QR avec une application d’authentification (Google Authenticator, Authy, 1Password) et confirmez avec le code à 6 chiffres. 10 codes de récupération s’affichent une seule fois : conservez-les ailleurs que sur le téléphone. Chaque code ne sert qu’une fois. Si la 2FA était déjà active, vous pouvez générer les codes sur le même écran.',
        },
        {
          title: 'Comment personnaliser le Trust Center public',
          body: 'Dans Paramètres → Trust Center, configurez ce qui est visible publiquement sur la page /trust de votre organisation : score de conformité, référentiels actifs, politiques approuvées, dernier audit. Vous pouvez aussi définir le titre, le message, la couleur et l’e-mail de contact. La page n’est visible du public qu’avec le module Trust Center (29 €/mois, inclus dans la formule Enterprise) ; une fois enregistré, le lien peut être partagé avec les clients, partenaires et auditeurs. L’Administrateur, le CISO, le Responsable conformité et le Consultant peuvent configurer le Trust Center. Avec la section Risques activée, la page affiche les totaux par niveau et par statut, sans identifier aucun risque.',
        },
        {
          title: 'Comment consulter les journaux d’audit (Audit Trail)',
          body: 'Dans Paramètres → Journaux d’audit, vous voyez l’historique complet des actions : connexion, création/modification/suppression de risques, approbation de politiques, téléchargement de rapports. Chaque entrée comprend l’utilisateur, l’horodatage, l’adresse IP et le user-agent. Vous pouvez filtrer par utilisateur, type d’action ou période. Les journaux sont immuables et conservés 12 mois.',
        },
        {
          title: 'Je n’ai plus accès : comment récupérer le compte',
          body: 'Mot de passe oublié : utilisez la récupération sur l’écran de connexion. Sans le téléphone : connectez-vous avec un code de récupération. Sinon, un administrateur peut, dans Paramètres → Utilisateurs, vous envoyer un lien pour définir un nouveau mot de passe (valable 24 heures) ou réinitialiser la 2FA. Si aucun administrateur ne peut se connecter, contactez le support. Nous recommandons au moins deux administrateurs par organisation.',
        },
        {
          title: 'Comment créer et activer une automatisation',
          body: 'Dans Outils → Moteur d’automatisation, créez une règle avec un déclencheur, des conditions et des actions, puis enregistrez-la et activez-la. Les règles actives sont vérifiées automatiquement. À l’activation, les enregistrements qui remplissent déjà les conditions sont exclus, sauf si vous choisissez de les inclure. Chaque règle agit une fois par enregistrement et l’historique montre tout ce qui a été fait. Les règles créées auparavant apparaissent en attente d’activation.',
        },
        {
          title: 'Comment gérer les liens publics',
          body: 'Pour les formulaires de collecte, les questionnaires fournisseurs et les accès auditeur, les personnes qui les gèrent peuvent copier le lien, en générer un nouveau (l’ancien cesse de fonctionner), le désactiver, le réactiver et fixer sa date d’expiration. Les utilisateurs en lecture seule ne voient pas le lien.',
        },
      ],
    },
    vulnerabilidades: {
      label: 'Vulnérabilités',
      articles: [
        {
          title: 'Comment enregistrer une vulnérabilité et suivre l’échéance (module Vulnerability Tracking)',
          body: 'Dans Vulnérabilités, cliquez sur « Nouvelle vulnérabilité » et indiquez le titre, l’actif concerné et la gravité (ou seulement le score CVSS, la gravité suivant alors l’échelle CVSS). L’échéance est calculée à partir de la date de détection avec le nombre de jours que l’organisation a défini dans « Délais » (au départ : critique 7, élevée 30, moyenne 90, faible 180 ; les vulnérabilités informatives n’ont pas d’échéance). Vous pouvez fixer une échéance à la main. Modifier le nombre de jours ne change pas les échéances déjà fixées. Chaque jour, le responsable (ou les administrateurs, en l’absence de responsable) reçoit une synthèse de ce qui est en retard ou arrive à échéance dans les 3 jours ; l’e-mail ne contient que des références et des dates.',
        },
        {
          title: 'Comment importer le CSV d’un outil d’analyse',
          body: 'Dans Vulnérabilités → « Importer un CSV », choisissez le fichier (Nessus, Qualys, OpenVAS, Defender ou établi à la main ; jusqu’à 5000 lignes et 5 Mo). Confirmez les colonnes et voyez ce qui va se passer avant d’enregistrer. Un import ultérieur reconnaît ce qui est déjà enregistré (même identifiant, actif et port) et ne duplique ni ne modifie ce que vous avez décidé ; ce qui avait été marqué comme corrigé et réapparaît est rouvert avec une nouvelle échéance. Juste après un import, vous pouvez l’annuler : seuls les enregistrements auxquels personne n’a touché sont retirés.',
        },
        {
          title: 'Comment démontrer le traitement à un auditeur',
          body: 'Pour clôturer une vulnérabilité, choisissez le statut « Corrigée », « Risque accepté » ou « Faux positif » et rédigez la justification ; l’acceptation du risque demande une date de nouvelle revue. Sur chaque enregistrement, vous pouvez rattacher un risque et des preuves et ajouter des notes, et l’historique montre qui a modifié quoi et quand. « Rapport (PDF) » résume la situation, le respect des délais, les retards et les risques acceptés ; « Exporter en CSV » emporte le registre complet. Sans le module, ce qui a déjà été enregistré reste visible et exportable en CSV.',
        },
      ],
    },
    fria: {
      label: 'Droits fondamentaux (FRIA)',
      articles: [
        {
          title: 'Quand l’analyse d’impact sur les droits fondamentaux est exigée (article 27)',
          body: 'L’article 27 du règlement sur l’IA impose cette analyse, avant la première utilisation d’un système à haut risque de l’annexe III, aux organismes de droit public, aux entités privées fournissant des services publics et, quels qu’ils soient, à ceux qui utilisent des systèmes d’évaluation de la solvabilité ou d’évaluation des risques et de tarification en assurance-vie et assurance maladie (annexe III, point 5, b) et c)). Les systèmes d’infrastructures critiques (point 2) sont exclus. Elle s’applique à partir du 2 décembre 2027. Dans chaque analyse, l’étape « Cadrage » affiche le résultat selon vos indications ; la décision revient à l’organisation.',
        },
        {
          title: 'Comment réaliser une analyse (module FRIA Engine)',
          body: 'Dans Gouvernance de l’IA → « FRIA · Droits fondamentaux », cliquez sur « Nouvelle analyse » et, s’il existe, choisissez le système dans l’inventaire (la finalité, la surveillance et le domaine sont repris pour vérification). Parcourez les étapes : cadrage, utilisation, personnes concernées, risques, surveillance et réponse, conclusion. Vous pouvez enregistrer en cours de route. À l’étape « Approbation », vous voyez ce qui manque ; à l’approbation, une copie de la version est conservée avec votre nom et la date.',
        },
        {
          title: 'Notification, revue et document',
          body: 'Après approbation, enregistrez à l’étape « Approbation » la date, l’autorité et la référence de la notification, ou le motif de la dispense. iComply n’envoie rien à l’autorité et le PDF ne remplace pas le modèle de questionnaire du Bureau de l’IA. Lorsque quelque chose change, ouvrez une nouvelle révision et écrivez ce qui a changé : la version approuvée reste disponible. Fixez la prochaine revue ; la personne chargée du suivi reçoit une alerte 30 jours avant, puis une autre si la date est dépassée. Sans le module, ce qui a été enregistré reste visible et peut être téléchargé en PDF.',
        },
      ],
    },
    'rotulagem-ia': {
      label: 'Étiquetage de l’IA',
      articles: [
        {
          title: 'Ce que demande l’article 50, et à qui',
          body: 'Depuis le 2 août 2026, le fournisseur d’un système qui génère des contenus les marque dans un format lisible par machine ; celui qui utilise l’IA sous sa propre autorité signale les hypertrucages (image, son ou vidéo) et les textes publiés pour informer le public sur des questions d’intérêt public. La personne qui parle à un assistant doit savoir qu’il s’agit d’une IA, et les personnes soumises à la reconnaissance des émotions ou à la catégorisation biométrique sont informées. Les images, sons et vidéos antérieurs ne sont pas étiquetés rétroactivement ; un texte publié à partir de cette date compte, même rédigé avant.',
        },
        {
          title: 'Enregistrer un contenu et décider (module AI Labelling)',
          body: 'Dans Gouvernance de l’IA → « Étiquetage de l’IA », cliquez sur « Nouveau contenu », saisissez le titre et choisissez le format. À l’étape « Questions », indiquez ce qu’a fait l’IA et le rôle de l’organisation ; les questions suivantes apparaissent selon vos réponses et le résultat se met à jour aussitôt. À l’étape « Traitement », confirmez l’étiquetage, rédigez la mention (ou reprenez le texte de la politique), indiquez son emplacement et, si vous fournissez le système, le marquage technique. Cliquez sur « Enregistrer ». L’application propose ; l’organisation décide.',
        },
        {
          title: 'Approuver, publier, vérifier et corriger',
          body: 'L’étape « Approbation et publication » montre ce qui manque. L’approbation conserve une copie de la version avec le nom de l’approbateur et la date, disponible en PDF. Indiquez ensuite où et quand vous avez publié. Dans « Vérifications », consignez les contrôles par échantillon et les défaillances signalées, avec le constat, l’impact, la cause et la correction ; une défaillance reste ouverte jusqu’à sa clôture avec la correction. La personne responsable est avertie 7 jours avant la vérification suivante, puis si la date est dépassée. Pour modifier un contenu approuvé, ouvrez une nouvelle version : la date de création, la révision humaine et les confirmations sont à remplir de nouveau, et la version publiée reste vérifiée jusqu’à la publication de la nouvelle ou son retrait. Si quelqu’un d’autre modifie la fiche pendant que vous l’avez ouverte, l’application vous demande de la vérifier avant d’enregistrer ou d’approuver.',
        },
        {
          title: 'Politique d’étiquetage, kit d’étiquettes et images',
          body: 'Dans l’onglet « Politique », indiquez qui assume la responsabilité éditoriale, comment on décide et approuve, la fréquence des vérifications et les textes approuvés en quatre langues ; téléchargez-la en PDF. Dans « Guide et kit d’étiquettes », copiez légendes, notes, code pour la page web et scripts d’avertissement parlé ; apposez l’icône officielle de l’UE (ou « AI » avec des mots dans votre langue) dans un coin d’une image (le fichier ne quitte pas votre ordinateur) et vérifiez si un fichier porte déjà des traces de marquage. L’application ne détecte pas si un contenu a été créé par IA et n’insère pas de filigranes.',
        },
        {
          title: 'Formation de l’équipe : une séance de 30 minutes',
          body: 'Pour celles et ceux qui créent, relisent ou publient des contenus. 1) 5 min : les quatre obligations de l’article 50 et la date du 2 août 2026. 2) 10 min : trois cas réels de l’organisation classés ensemble (une image générée, un texte d’intérêt public, un contenu sans étiquette nécessaire). 3) 5 min : ce qu’est une révision humaine — vérifier les faits et pouvoir modifier ou refuser ; corriger l’orthographe ne suffit pas. 4) 5 min : où placer la mention (image, vidéo, audio, texte) et l’accessibilité. 5) 5 min : à qui signaler une défaillance. Questions de contrôle : une personne inventée d’apparence réelle peut-elle être un hypertrucage ? (oui) ; un texte relu seulement pour l’orthographe est-il dispensé ? (non) ; la mention peut-elle figurer uniquement dans les métadonnées ? (non). Notez la présence et la date dans la politique, sous « Sensibilisation et formation ». Le cours complet, avec un test, se trouve dans le Centre de formation.',
        },
        {
          title: 'Exemples pratiques',
          body: 'Image générée d’une personne ou d’un lieu d’apparence réelle : étiqueter. Illustration manifestement irréelle : pas un hypertrucage. Photo du vrai produit sur un décor créé par IA, sans tromper sur le produit : pas un hypertrucage. Actualité ou communiqué d’intérêt public rédigé par IA sans révision : indiquer qu’il a été généré par IA ; avec révision substantielle et responsabilité éditoriale : dispensé. Description de produit sans allégations de santé, de sécurité ou de durabilité : aucune obligation. Traduction par IA d’un texte d’intérêt public : révision humaine ou mention nécessaire. Contenu intime sans consentement : interdit, étiqueté ou non.',
        },
      ],
    },
    'monitorizacao-regulatoria': {
      label: 'Actualités réglementaires',
      articles: [
        {
          title: 'D’où viennent les publications (add-on Regulatory Monitoring)',
          body: 'Avec l’add-on, iComply lit trois fois par jour des sources officielles du Portugal et de l’Union européenne (Diário da República, CNPD, CNCS, EUR-Lex, EDPB, autorités européennes, entre autres) et, si vous les choisissez, d’Espagne, de France, du Royaume-Uni, d’Italie et de l’OCDE. Les thèmes sont attribués automatiquement à partir du titre et du résumé. Le texte n’est pas réécrit : « Voir la source » ouvre l’original. La couverture n’est pas exhaustive et certaines autorités n’autorisent pas la lecture automatique.',
        },
        {
          title: 'Choisir les thèmes, les sources et les alertes',
          body: 'Dans Actualités réglementaires, cliquez sur « Ce qu’il faut suivre », cochez les thèmes et les sources et, si vous le souhaitez, l’alerte quotidienne aux administrateurs (e-mail et notification). Tant qu’aucun choix n’est enregistré, tous les thèmes sont suivis dans les sources du Portugal et de l’Union européenne. Chaque source indique quand elle a été lue et si la dernière lecture a échoué.',
        },
        {
          title: 'Transformer une publication en changement ou en tâche',
          body: 'Sur chaque publication, « Enregistrer comme changement » crée une entrée dans le registre des changements réglementaires ; « Créer une tâche » demande le projet, le responsable et l’échéance. Si l’add-on prend fin, ce que vous avez enregistré reste visible, comme les entrées qui existaient déjà.',
        },
      ],
    },
    api: {
      label: 'API et intégrations',
      articles: [
        {
          title: 'Comment créer une clé d’API (module API Access)',
          body: 'Un administrateur ouvre le menu à son nom → API (ou Paramètres → Clés d’API) → « Nouvelle clé », lui donne un nom, choisit uniquement les autorisations nécessaires et, s’il le souhaite, une date d’expiration et une limite de requêtes par minute. La clé n’est affichée qu’une seule fois : copiez-la et conservez-la en lieu sûr. Dans les requêtes, envoyez-la dans l’en-tête X-API-Key. Chaque clé ne donne accès qu’aux routes /integration. Vous pouvez consulter les dernières requêtes et révoquer la clé à tout moment. Sans le module, il est impossible de créer des clés et les clés existantes cessent de fonctionner.',
        },
        {
          title: 'Où se trouve la documentation de l’API REST ?',
          body: 'La documentation complète avec tous les points de terminaison, paramètres et exemples est disponible à l’adresse /docs/api dans iComply. Les exemples pour connecter d’autres systèmes (clés d’API et vérification de la signature des webhooks) figurent en haut de cette page. La documentation interactive Swagger permet de tester les points de terminaison directement dans le navigateur.',
        },
        {
          title: 'Comment intégrer automatiquement des preuves (GitHub, AWS, Azure)',
          body: 'Dans Paramètres → Intégrations → Nouvelle intégration, sélectionnez le fournisseur :\n• GitHub — importe les journaux d’audit des dépôts\n• AWS CloudTrail — importe les journaux d’activité AWS\n• Azure AD — importe les journaux d’authentification et d’accès\n• GCP Audit — importe les journaux d’activité Google Cloud\n\nConfigurez les identifiants de chaque fournisseur et définissez la fréquence de synchronisation (horaire, quotidienne). Les preuves sont importées automatiquement et associées aux mesures correspondantes.',
        },
        {
          title: 'Comment configurer des webhooks pour des notifications externes',
          body: 'Dans Paramètres → Webhooks, enregistrez l’adresse de destination (publique, http ou https) et choisissez les événements : risques, tâches, actions correctives, preuves, audits, fournisseurs, politiques, RGPD et incidents. L’envoi nécessite le module API Access. Chaque requête est un POST en JSON, signé avec le secret du webhook (bouton de copie dans la liste). Si la destination échoue, nous réessayons au bout de 1 min, 5 min, 30 min, 2 h et 12 h ; après 10 événements consécutifs non délivrés, le webhook est mis en pause. Les événements de retard et de preuves arrivant à expiration sont envoyés une fois par jour. L’import Excel ne génère pas d’événements. Le corps est au format iComply : pour Slack, Teams ou Jira, il faut une étape intermédiaire de conversion.',
        },
      ],
    },
  },
};

export default text;
