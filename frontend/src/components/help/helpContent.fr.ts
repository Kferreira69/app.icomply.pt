// French (France) contextual help. Same keys as helpContent.ts.
import type { HelpContent } from './helpContent';

const content: Record<string, HelpContent> = {
  dashboard: {
    title: 'Tableau de bord principal',
    description:
      'Le tableau de bord principal offre une vue d’ensemble de l’état de conformité de votre organisation. Vous y trouvez les indicateurs clés, les alertes et des raccourcis vers les domaines les plus importants.',
    sections: [
      {
        heading: 'Score de conformité',
        text: 'L’anneau du score affiche le pourcentage global de conformité, calculé à partir des mesures actives, des politiques approuvées et des risques atténués. Un score supérieur à 80 % indique un bon niveau de conformité.',
      },
      {
        heading: 'KPI et alertes',
        text: 'Les cartes KPI affichent des indicateurs en temps réel, comme les tâches en retard, les risques ouverts et les preuves en attente. Les alertes de conformité mettent en avant les situations critiques qui exigent une attention immédiate.',
      },
      {
        heading: 'Activité récente',
        text: 'Le fil d’activité enregistre toutes les actions réalisées par les membres de l’équipe. Utilisez-le pour suivre les changements récents et préserver la traçabilité des opérations.',
      },
    ],
    tips: [
      'Cliquez sur un KPI pour accéder directement à la section correspondante.',
      'Consultez les alertes de conformité chaque jour pour ne manquer aucune échéance critique.',
      'Le score de maturité montre l’évolution du programme de conformité par domaine.',
      'Utilisez les actions rapides pour enregistrer de nouveaux risques ou politiques sans quitter le tableau de bord.',
    ],
  },

  risks: {
    title: 'Gestion des risques',
    description:
      'Le module des risques permet d’identifier, d’évaluer et de traiter les risques de l’organisation. Utilisez la matrice des risques pour visualiser la répartition par probabilité et impact.',
    sections: [
      {
        heading: 'Enregistrement et évaluation',
        text: 'Chaque risque est coté selon sa probabilité (de Rare à Quasi certain) et son impact (de Négligeable à Catastrophique). Le score inhérent est le produit de ces deux facteurs, avec un maximum de 25 points.',
      },
      {
        heading: 'Plan de traitement',
        text: 'Après l’évaluation, définissez une stratégie de traitement : Réduire, Accepter, Transférer ou Éviter. Le score résiduel doit être enregistré après la mise en œuvre des mesures ; il reflète le risque restant.',
      },
      {
        heading: 'Carte de chaleur',
        text: 'La vue en carte de chaleur répartit les risques sur une grille 5×5 par probabilité et impact. Les cellules rouges signalent les risques critiques à traiter en priorité.',
      },
    ],
    tips: [
      'Les risques dont le score dépasse 20 sont considérés comme Critiques et exigent un plan de traitement immédiat.',
      'Utilisez l’onglet « Historique » pour suivre l’évolution du score de risque dans le temps.',
      'Reliez les risques aux projets et aux tâches pour assurer une traçabilité complète.',
      'Revoyez régulièrement les risques Acceptés pour vérifier que l’appétence au risque reste adaptée.',
    ],
  },

  projects: {
    title: 'Projets',
    description:
      'Le module des projets organise le travail de conformité en initiatives structurées, avec des échéances, des responsables et des tâches associées.',
    sections: [
      {
        heading: 'Création et gestion',
        text: 'Chaque projet définit un périmètre, des dates de début et de fin et un responsable principal. Les projets regroupent des tâches liées et permettent de suivre l’avancement global d’une initiative de conformité.',
      },
      {
        heading: 'Suivi de l’avancement',
        text: 'L’avancement est calculé automatiquement à partir du nombre de tâches terminées par rapport au total. Les projets en retard sont signalés pour que les échéances soient respectées.',
      },
      {
        heading: 'Collaboration et responsabilité',
        text: 'Affectez des membres de l’équipe à des projets précis pour établir clairement les responsabilités. Chaque membre peut voir ses tâches sur le tableau de bord principal grâce au widget « Mon travail ».',
      },
    ],
    tips: [
      'Découpez les grands projets en phases avec des tâches précises et des échéances réalistes.',
      'Associez directement les preuves aux projets pour faciliter les audits à venir.',
      'Utilisez le diagramme de Gantt pour avoir une vue chronologique des initiatives en cours.',
    ],
  },

  tasks: {
    title: 'Tâches',
    description:
      'Le module des tâches centralise le travail opérationnel de conformité. Gérez les tâches en vue liste ou en tableau Kanban, et suivez les échéances et les responsables.',
    sections: [
      {
        heading: 'Vue liste et Kanban',
        text: 'Basculez entre la vue liste, pour filtrer et trier les tâches, et le tableau Kanban, pour une vision graphique du flux de travail par statut. Le Kanban permet de déplacer les tâches entre colonnes par glisser-déposer.',
      },
      {
        heading: 'Statuts et priorités',
        text: 'Les tâches passent par les statuts : À faire, En cours, En revue, Terminée et Annulée. La priorité (de Faible à Critique) définit l’urgence. Les tâches en retard sont signalées automatiquement en rouge.',
      },
      {
        heading: 'Panneau de détail',
        text: 'Cliquez sur le titre d’une tâche pour ouvrir le panneau de détail, où vous pouvez ajouter des commentaires, créer des sous-tâches et consulter l’historique des modifications. Cela facilite la collaboration au sein de l’équipe.',
      },
    ],
    tips: [
      'Les tâches en rouge sont en retard : traitez-les en priorité.',
      'Utilisez le filtre de statut pour vous concentrer sur les tâches qui demandent une attention immédiate.',
      'Ajoutez des commentaires aux tâches pour documenter les décisions et l’avancement.',
      'Reliez les tâches aux projets pour préserver la traçabilité de l’organisation.',
    ],
  },

  evidence: {
    title: 'Preuves',
    description:
      'Le module des preuves centralise le stockage et la gestion des documents qui attestent la conformité de l’organisation. Téléversez, vérifiez et approuvez les preuves en vue des audits.',
    sections: [
      {
        heading: 'Téléversement et organisation',
        text: 'Téléversez des fichiers PDF, Excel, des images et d’autres documents pertinents. Chaque preuve doit avoir un titre explicite et peut être associée à un projet, une tâche ou une mesure précise.',
      },
      {
        heading: 'Processus d’approbation',
        text: 'Les preuves passent par les statuts : En attente, Approuvée, Rejetée et Expirée. L’approbation doit être donnée par un utilisateur disposant des autorisations adéquates, ce qui garantit la qualité des documents.',
      },
      {
        heading: 'Actions groupées',
        text: 'Sélectionnez plusieurs preuves pour les approuver ou les rejeter en bloc. C’est utile après les audits, lorsqu’un grand volume de documents doit être traité.',
      },
      {
        heading: 'Télécharger des fichiers',
        text: 'Utilisez le bouton à la fin de chaque ligne pour télécharger le fichier, sous le nom avec lequel il a été téléversé. Dans le portail de l’auditeur, le téléchargement est disponible quand la session comprend les preuves, pour celles liées à un projet.',
      },
    ],
    tips: [
      'Approuvez les preuves régulièrement pour éviter l’accumulation de documents en attente.',
      'Les preuves expirées doivent être renouvelées avant les audits.',
      'Donnez des titres explicites aux fichiers pour faciliter les recherches ultérieures.',
      'Associez chaque preuve à la mesure ou à la tâche correspondante pour assurer la traçabilité.',
    ],
  },

  reports: {
    title: 'Rapports',
    description:
      'Rapports de conformité en PDF, Excel ou JSON, en quatre langues, avec des indicateurs à l’écran, des filtres, un historique et un envoi planifié.',
    sections: [
      {
        heading: 'Filtres et indicateurs',
        text: 'Choisissez le projet, la norme et la période : ils s’appliquent aux indicateurs, aux graphiques et aux fichiers générés. Un filtre qui ne s’applique pas à un rapport est ignoré et le fichier l’indique.',
      },
      {
        heading: 'Générer et télécharger',
        text: 'Choisissez la langue du document et le format. Il existe des rapports sur la conformité, les risques, les tâches, les preuves, les normes et la SoA, les fournisseurs, les politiques, le RGPD et les incidents. Le rapport d’un audit se génère sur la page de l’audit.',
      },
      {
        heading: 'Rapports planifiés',
        text: 'Fréquence quotidienne, hebdomadaire, mensuelle ou trimestrielle, avec des destinataires par e-mail. « Générer maintenant » permet d’essayer une planification sans attendre.',
      },
      {
        heading: 'Advanced Reporting (module)',
        text: 'Tableau de bord exécutif, audits consolidés, rapports sur mesure, évolution par rapport à la période précédente et fichier joint aux envois.',
      },
    ],
    tips: [
      'Planifiez une Synthèse de conformité mensuelle pour la direction générale.',
      'Le rapport Écarts de preuves montre les tâches sans preuve et les preuves expirées ou bientôt expirées.',
      'Utilisez Excel pour travailler les données et le PDF pour les présenter.',
      'Chaque personne ne voit que les rapports des modules auxquels elle a accès.',
    ],
  },

  audits: {
    title: 'Audits',
    description:
      'Le module des audits gère le cycle complet des audits internes et externes, de la planification à la clôture avec les constats documentés.',
    sections: [
      {
        heading: 'Planification des audits',
        text: 'Créez des audits avec un périmètre défini, des dates, des auditeurs responsables et un type (interne ou externe). Une planification adéquate garantit que tous les domaines critiques sont couverts de façon systématique.',
      },
      {
        heading: 'Constats et non-conformités',
        text: 'Enregistrez les constats pendant l’audit avec un niveau de gravité (Mineure, Majeure, Critique). Chaque constat peut générer automatiquement une action CAPA pour sa résolution et son suivi.',
      },
      {
        heading: 'Clôture et preuves',
        text: 'Une fois l’audit terminé, documentez son résultat et joignez le rapport final comme preuve. L’historique des audits démontre la maturité du programme de conformité.',
      },
    ],
    tips: [
      'Programmez les audits à l’avance pour garantir la disponibilité des auditeurs.',
      'Les constats critiques doivent donner lieu à des CAPA dès la fin de l’audit.',
      'Utilisez les preuves rattachées à l’audit à l’appui des certifications externes.',
    ],
  },

  capa: {
    title: 'CAPA — Actions correctives et préventives',
    description:
      'Le module CAPA gère les actions correctives et préventives issues des audits, des non-conformités et des risques identifiés. Il garantit la clôture effective des problèmes.',
    sections: [
      {
        heading: 'Création des CAPA',
        text: 'Créez des CAPA avec une description claire de la non-conformité, la cause racine identifiée et les actions prévues pour y remédier. Désignez un responsable et une échéance de clôture pour garantir la redevabilité.',
      },
      {
        heading: 'Suivi et vérification',
        text: 'Suivez l’avancement des CAPA par statut : Ouverte, En cours, Vérification en attente et Clôturée. La vérification d’efficacité confirme que l’action corrective a réellement résolu le problème.',
      },
      {
        heading: 'Analyse de la cause racine',
        text: 'Documentez l’analyse de la cause racine de chaque CAPA à l’aide de méthodes comme les 5 pourquoi ou le diagramme d’Ishikawa. Une bonne analyse évite que le problème ne se reproduise.',
      },
    ],
    tips: [
      'Les CAPA ouvertes depuis plus de 90 jours sans avancement doivent faire l’objet d’une escalade.',
      'Vérifiez l’efficacité des actions 30 jours après la clôture.',
      'Reliez les CAPA aux audits ou aux risques d’origine pour assurer la traçabilité.',
    ],
  },

  policies: {
    title: 'Politiques',
    description:
      'Le module des politiques centralise la gestion du cycle de vie des politiques, procédures et règles internes. Maîtrisez les versions, les approbations et la communication aux parties intéressées.',
    sections: [
      {
        heading: 'Cycle de vie des politiques',
        text: 'Les politiques passent par les statuts : Brouillon, En revue, Approuvée et Expirée. Le circuit d’approbation garantit que seules les politiques revues et autorisées sont communiquées à l’organisation.',
      },
      {
        heading: 'Versions et revues',
        text: 'Le système conserve l’historique des versions de chaque politique. La date de revue indique quand la politique doit être réévaluée pour rester adaptée et à jour par rapport à la législation.',
      },
      {
        heading: 'Catégories et recherche',
        text: 'Classez les politiques par catégorie (Sécurité, RGPD, Opérationnel, etc.) pour faciliter la navigation. La recherche globale (Ctrl+K) trouve n’importe quel mot du titre, de la description et du texte des politiques.',
      },
      {
        heading: 'Pièces jointes (Word, PDF…) avec versions et approbation',
        text: 'Chaque politique peut comporter plusieurs fichiers joints (par exemple, le document Word de la politique). Chaque pièce jointe conserve son historique de versions avec une note de modification. Modifier les pièces jointes d’une politique en revue ou approuvée la renvoie en Brouillon pour une nouvelle approbation, et la personne qui a téléversé le dernier fichier ne peut pas l’approuver.',
      },
      {
        heading: 'Documents maîtrisés',
        text: 'Les manuels, procédures, instructions de travail, formulaires et enregistrements de chaque norme ISO (9001, 14001, 45001, 27001…) se gèrent dans la Gestion documentaire, organisés par article.',
      },
      {
        heading: 'Signatures (module Preuve signée)',
        text: 'Sur une politique approuvée, « Demander des signatures » l’envoie aux personnes avec ou sans compte. Une copie figée de la version demandée est conservée, et la page Signatures montre qui a signé et qui manque. Si la politique change, une nouvelle demande est nécessaire.',
      },
    ],
    tips: [
      'Revoyez les politiques au moins une fois par an ou lors de changements réglementaires.',
      'Les politiques expirées doivent être mises à jour avant les audits externes.',
      'Communiquez l’approbation des nouvelles politiques à tous les collaborateurs concernés.',
      'Tenez toujours à jour une politique générale de sécurité de l’information.',
    ],
  },

  environment: {
    title: 'Management environnemental (ISO 14001)',
    description:
      'L’ISO 14001 fait partie du domaine ESG et durabilité et accompagne la mise en place et le maintien d’un système de management environnemental (SME) : liste de contrôle des exigences, registre des aspects et impacts, objectifs et cibles, et exigences légales. Les indicateurs de reporting (CSRD, GRI) se trouvent dans ESG.',
    sections: [
      {
        heading: 'Exigences ISO 14001',
        text: 'La liste des chapitres 4 à 10 est créée automatiquement pour votre organisation. Marquez chaque exigence comme Mise en œuvre, Partielle, Non mise en œuvre ou N/A et indiquez où se trouve la preuve (document, enregistrement, compte rendu). Le score de conformité compte les exigences partielles pour moitié et ignore les N/A.',
      },
      {
        heading: 'Aspects et impacts environnementaux (6.1.2)',
        text: 'Pour chaque activité, produit ou service, enregistrez l’aspect environnemental (ex. : consommation d’énergie), l’impact (ex. : épuisement des ressources), la condition (normale, anormale ou d’urgence) et évaluez la gravité et la probabilité de 1 à 5. Il est significatif lorsque gravité × probabilité atteint 12, ou dans une situation d’urgence avec une gravité de 4 ou plus.',
      },
      {
        heading: 'Objectifs et cibles (6.2)',
        text: 'Définissez des objectifs mesurables avec indicateur, unité, valeur de départ, cible et échéance. Mettez à jour la valeur actuelle pour suivre l’avancement ; les objectifs hors délai sont mis en évidence.',
      },
      {
        heading: 'Exigences légales (6.1.3 et 9.1.2)',
        text: 'Enregistrez les lois, autorisations et autres exigences applicables, évaluez la conformité (Conforme, Partiellement conforme, Non conforme) et programmez la prochaine évaluation. Les évaluations en retard sont signalées en haut de la page.',
      },
    ],
    tips: [
      'Les aspects significatifs doivent faire l’objet d’une maîtrise opérationnelle (8.1) et donner lieu à des objectifs (6.2).',
      'Conservez le manuel, les procédures et les enregistrements dans la Gestion documentaire, en choisissant la norme ISO 14001.',
      'Rédigez la politique environnementale dans Politiques et joignez-y le fichier Word.',
      'Utilisez le bouton « Documents ISO 14001 » en haut pour ouvrir les documents déjà filtrés.',
    ],
  },

  gdpr: {
    title: 'RGPD — Protection des données',
    description:
      'Rassemble le registre des activités de traitement, les analyses d’impact, les violations de données, les consentements et les demandes des personnes concernées.',
    sections: [
      {
        heading: 'Analyses d’impact (AIPD)',
        text: 'Dans l’onglet « DPIAs », enregistrez chaque analyse en texte libre et changez son statut. Avec le module DPIA Wizard, « Analyse guidée » ajoute le questionnaire sur le caractère obligatoire, la matrice des risques, l’avis du délégué à la protection des données et le document à signer.',
      },
      {
        heading: 'Demandes des personnes concernées (DSAR)',
        text: 'Dans l’onglet « DSAR — Demandes », enregistrez les demandes ou copiez l’adresse du formulaire public dans votre politique de confidentialité. Le délai court à partir de la réception et la liste indique les jours restants.',
      },
      {
        heading: 'Responsable, identité et délai',
        text: 'Avec le module DSAR Workflows : dans « Traiter la demande », désignez un responsable (averti 7 et 3 jours avant l’échéance et lorsqu’elle est dépassée), enregistrez comment vous avez confirmé l’identité et, si nécessaire, prorogez le délai avec justification, en informant la personne concernée.',
      },
      {
        heading: 'Réponse et justificatif',
        text: 'Avec le module DSAR Workflows : joignez les fichiers, relisez et envoyez la réponse par e-mail, ou enregistrez celle envoyée par un autre moyen. Dans « Dossier », vous imprimez ou enregistrez en PDF tout ce qui a été consigné.',
      },
    ],
    tips: [
      'Confirmez l’identité avant de communiquer des données personnelles.',
      'Le délai légal est d’un mois ; la prorogation doit être communiquée dans ce mois.',
      'Publiez l’adresse du formulaire dans votre politique de confidentialité.',
    ],
  },

  'ai-governance': {
    title: 'Gouvernance de l’IA',
    description:
      'Inventaire des systèmes d’IA, risques, analyses d’impact et exigences de l’ISO/IEC 42001.',
    sections: [
      {
        heading: 'Inventaire des systèmes',
        text: 'Dans l’onglet « Inventaire IA », enregistrez chaque système avec son fournisseur, sa finalité, son niveau de risque et son statut, et consultez sa fiche avec « Ouvrir ».',
      },
      {
        heading: 'Classification et tenue à jour',
        text: 'Avec le module AI Inventory : modifiez ou retirez des systèmes, répondez aux questions du règlement sur l’IA avec justification, reliez chaque système à l’ISO/IEC 42001 et aux analyses d’impact, et exportez l’inventaire en Excel ou PDF.',
      },
      {
        heading: 'Risques et analyses d’impact',
        text: 'Dans les onglets « Risques IA » et « Impact Assessment », créez des enregistrements et associez-les au système concerné.',
      },
    ],
    tips: [
      'Enregistrez aussi les systèmes de tiers utilisés par l’organisation.',
      'Le niveau de risque suggéré éclaire la décision, il ne la remplace pas.',
      'Revoyez la classification lorsque la finalité ou l’usage du système change.',
    ],
  },

  vulnerabilities: {
    title: 'Vulnérabilités',
    description: 'Registre des vulnérabilités de l’organisation, avec un délai de correction selon la gravité et l’historique des actions menées.',
    sections: [
      { heading: 'Enregistrer', text: 'Indiquez le titre, l’actif concerné et la gravité ou le score CVSS. L’échéance est calculée à partir de la date de détection.' },
      { heading: 'Importer', text: 'Importez le CSV de votre outil d’analyse. Vous voyez le résultat avant d’enregistrer et aucun doublon n’est créé.' },
      { heading: 'Clôturer', text: 'Une justification est demandée pour déclarer la correction, accepter le risque ou signaler un faux positif.' },
    ],
    tips: [
      'Cliquez sur « Hors délai » pour ne voir que ce qui est en retard.',
      'Rattachez la preuve de la correction avant de clôturer : l’auditeur la demandera.',
    ],
  },
  fria: {
    title: 'Impact sur les droits fondamentaux',
    description: 'L’analyse prévue à l’article 27 du règlement sur l’IA, avec versions approuvées, notification et revue.',
    sections: [
      { heading: 'Remplir', text: 'Suivez les étapes ; vous pouvez enregistrer en cours de route. Le cadrage indique si l’article 27 exige l’analyse.' },
      { heading: 'Approuver', text: 'La dernière étape montre ce qui manque. La version approuvée est conservée et ne change plus.' },
      { heading: 'Revoir', text: 'Lorsqu’un élément change, ouvrez une nouvelle révision et indiquez ce qui a changé.' },
    ],
    tips: [
      'Enregistrez d’abord le système dans l’inventaire IA : cela évite la ressaisie.',
      'Si vous avez déjà une AIPD, reliez-la et indiquez les sections auxquelles elle renvoie.',
    ],
  },
  'ai-labelling': {
    title: 'Étiquetage des contenus d’IA',
    description: 'Le registre de l’article 50 du règlement sur l’IA : ce que chaque contenu exige, la mention, l’approbation et les vérifications.',
    sections: [
      { heading: 'Enregistrer', text: 'Créez le contenu, répondez aux questions et enregistrez. Le résultat indique ce que demande l’article 50.' },
      { heading: 'Approuver et publier', text: 'L’étape d’approbation montre ce qui manque. Indiquez ensuite où et quand vous avez publié.' },
      { heading: 'Vérifier', text: 'Consignez les vérifications et défaillances ; une défaillance reste ouverte jusqu’à sa correction.' },
    ],
    tips: [
      'Remplissez d’abord la politique : les textes approuvés sont alors prêts à l’emploi.',
      'Corriger l’orthographe n’est pas une révision humaine : les faits doivent être vérifiés.',
    ],
  },
  'regulatory-feed': {
    title: 'Actualités réglementaires',
    description: 'Publications des sources officielles, filtrées par les thèmes de l’organisation.',
    sections: [
      { heading: 'Suivre', text: 'Dans « Ce qu’il faut suivre », choisissez les thèmes, les sources et l’alerte quotidienne aux administrateurs (add-on).' },
      { heading: 'Traiter', text: 'Enregistrez une publication comme changement ou créez une tâche avec un responsable et une échéance (add-on).' },
      { heading: 'Lire', text: 'Marquer comme lu vaut pour votre organisation. « Voir la source » ouvre le texte original.' },
    ],
    tips: [
      'Les thèmes sont attribués automatiquement : vérifiez toujours à la source officielle.',
      'La couverture n’est pas exhaustive ; continuez à suivre les sources absentes de la liste.',
    ],
  },
  vendors: {
    title: 'Fournisseurs',
    description:
      'Le module des fournisseurs gère le risque lié aux tiers et veille à ce que les fournisseurs respectent les exigences de conformité et de sécurité de l’organisation.',
    sections: [
      {
        heading: 'Évaluation du risque lié aux tiers',
        text: 'Classez les fournisseurs par niveau de risque selon l’accès aux données, la criticité du service et les antécédents de conformité. Les fournisseurs à risque élevé exigent des évaluations plus fréquentes.',
      },
      {
        heading: 'Questionnaires de sécurité',
        text: 'Ouvrez le fournisseur, choisissez le modèle et envoyez le questionnaire. Le fournisseur répond via un lien, sans compte ; avec le module Vendor Security, il peut aussi joindre des justificatifs. Dans « Voir les réponses », vous voyez chaque réponse, les points à examiner et les pièces jointes, et le score alimente le niveau de risque du fournisseur.',
      },
      {
        heading: 'Modèles de questionnaire',
        text: 'Avec le module Vendor Security : dans l’onglet Modèles, créez vos questionnaires ou dupliquez le modèle standard, en définissant pour chaque question la réponse favorable, les points et le poids.',
      },
      {
        heading: 'Contrats et RGPD',
        text: 'Enregistrez le début et la fin du contrat et marquez les sous-traitants de données personnelles (art. 28 du RGPD), avec les données partagées et les pays de transfert.',
      },
      {
        heading: 'Réévaluation périodique',
        text: 'Avec le module Vendor Security : définissez tous les combien de mois réévaluer chaque fournisseur. Les administrateurs sont avertis 14 jours avant et lorsque la date est dépassée ; rien n’est envoyé au fournisseur sans votre action.',
      },
    ],
    tips: [
      'Les fournisseurs critiques doivent être évalués au minimum une fois par an.',
      'Vérifiez que tous les fournisseurs ayant accès à des données ont signé un DPA.',
      'Documentez les résultats des évaluations comme preuve pour les audits RGPD.',
    ],
  },

  settings: {
    title: 'Paramètres',
    description:
      'Les paramètres permettent d’adapter iComply aux besoins de votre organisation, de gérer les utilisateurs et de configurer les intégrations.',
    sections: [
      {
        heading: 'Gestion des utilisateurs',
        text: 'Ajoutez des membres à l’équipe, définissez les rôles (Administrateur, Gestionnaire, Auditeur, Lecteur) et gérez les droits d’accès à chaque module. Les rôles garantissent que chaque utilisateur n’accède qu’à ce dont il a besoin.',
      },
      {
        heading: 'Profil de l’organisation',
        text: 'Configurez le nom, le logo, le secteur d’activité et les référentiels de conformité applicables (ISO 27001, RGPD, NIS2, etc.). Ces paramètres influent sur les rapports et les diagnostics.',
      },
      {
        heading: 'Notifications et intégrations',
        text: 'Configurez des alertes par e-mail pour les événements importants, comme les tâches en retard, les risques critiques et les politiques expirées. Les intégrations permettent de synchroniser avec les autres outils de l’organisation.',
      },
    ],
    tips: [
      'Conservez au moins deux administrateurs pour éviter tout blocage d’accès.',
      'Revoyez les accès des utilisateurs lorsque des collaborateurs quittent l’organisation.',
      'Configurez les notifications d’échéance suffisamment tôt pour pouvoir agir.',
    ],
  },

  default: {
    title: 'Aide — iComply',
    description:
      'Bienvenue sur iComply, la plateforme de gestion de la conformité de votre organisation. Vous trouverez ici une aide contextuelle pour chaque module.',
    sections: [
      {
        heading: 'Navigation',
        text: 'Utilisez le menu latéral pour passer d’un module à l’autre. Le tableau de bord principal offre une vue d’ensemble de l’état de conformité. Vous pouvez réduire le menu pour gagner de l’espace de travail.',
      },
      {
        heading: 'Palette de commandes',
        text: 'Appuyez sur Ctrl+K (ou Cmd+K sur Mac) pour ouvrir la recherche globale. Elle trouve des pages, des enregistrements (politiques, risques, documents, audits…), des articles d’aide et des vidéos ; elle ignore les accents et les majuscules, tolère les fautes de frappe et affiche d’abord les correspondances exactes, puis les partielles et enfin les sujets apparentés.',
      },
      {
        heading: 'Support',
        text: 'Si vous rencontrez un problème ou avez des suggestions d’amélioration, contactez notre équipe d’assistance à suporte@icomply.pt. Nous répondons aux heures ouvrables, généralement en moins de 24 heures.',
      },
    ],
    tips: [
      'Utilisez le bouton « ? » de chaque page pour obtenir une aide propre à cette fonctionnalité.',
      'La palette de commandes (Ctrl+K) est le moyen le plus rapide de naviguer dans l’application.',
      'Les rapports automatiques font gagner du temps dans la communication avec la direction.',
    ],
  },
  'ai-assistant': {
    title: 'Assistant IA',
    description:
      'Posez des questions sur la conformité de votre organisation et sur les normes. L’assistant s’ouvre à côté de n’importe quelle page (Ctrl+J).',
    sections: [
      {
        heading: 'Ce qu’il sait',
        text: 'Il reçoit un résumé des données de l’organisation (projets, risques, tâches, audits et preuves) et le module où vous vous trouvez. Il répond uniquement par du texte : il ne modifie rien.',
      },
      {
        heading: 'Votre propre clé d’IA',
        text: 'Dans Paramètres, Utilisation de l’IA, l’administrateur peut enregistrer la clé d’API de l’organisation (Anthropic ou OpenAI). La consommation est alors facturée sur le compte du fournisseur et le module AI Copilot passe de 99 € à 49 €/mois.',
      },
      {
        heading: 'Solde d’IA',
        text: 'Lorsque iComply a activé la facturation de l’IA, l’assistant et les outils d’IA dépensent un solde prépayé de l’organisation. Les administrateurs sont avertis à 80 % et à 95 %, et en achètent dans Paramètres, Utilisation de l’IA. Sans solde, l’IA s’arrête jusqu’à un nouveau pack. Avec votre propre clé, il n’y a pas de solde à dépenser.',
      },
    ],
    tips: ['Saisissez / pour voir les raccourcis.', 'Vérifiez toujours les réponses avant de les utiliser dans un document officiel.'],
  },
};

export default content;
