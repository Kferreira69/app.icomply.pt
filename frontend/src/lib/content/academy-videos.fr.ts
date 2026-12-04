// French (France) text of the Academy videos. Same ids as academy-videos.ts.
import type { AcademyText } from './academy-videos';

const text: AcademyText = {
  categories: {
    'Introdução': 'Introduction', 'Riscos': 'Risques', 'Documentos': 'Documents', 'Auditorias': 'Audits', 'RGPD': 'RGPD',
    'Tarefas': 'Tâches', 'Evidências': 'Preuves', 'NIS2': 'NIS2', 'ISO 27001': 'ISO 27001', 'Dashboard': 'Tableau de bord',
    'Automações': 'Automatisations', 'Formação': 'Formation', 'iGuard': 'iGuard', 'Integrações': 'Intégrations', 'DORA': 'DORA',
    'Administração': 'Administration', 'Inteligência Regulatória': 'Veille réglementaire', 'Relatórios': 'Rapports',
  },
  levels: { 'Iniciante': 'Débutant', 'Intermédio': 'Intermédiaire', 'Avançado': 'Avancé' },
  videos: {
    v01: {
      title: 'Premiers pas avec iComply',
      description: 'Vue d’ensemble de la plateforme, navigation, configuration initiale de l’organisation et création du premier utilisateur.',
      topics: ['Tableau de bord', 'Profil', 'Organisation'],
    },
    v02: {
      title: 'Gestion des risques — Créer et évaluer les risques',
      description: 'Comment créer des risques, définir la probabilité et l’impact, désigner des responsables et suivre la cartographie des risques.',
      topics: ['Registre des risques', 'Carte de chaleur', 'Évaluation'],
    },
    v03: {
      title: 'Gestion des risques — Traitement et plans d’action',
      description: 'Définir des stratégies de traitement (accepter, réduire, transférer, éliminer) et créer les plans d’action associés.',
      topics: ['Traitement', 'CAPA', 'Suivi'],
    },
    v04: {
      title: 'Gestion documentaire — Politiques et procédures',
      description: 'Créer, versionner et publier des politiques. Gérer le cycle de revue et obtenir les approbations.',
      topics: ['Politiques', 'Versions', 'Approbations'],
    },
    v05: {
      title: 'Audits internes — Planification et réalisation',
      description: 'Créer un plan d’audit, désigner des auditeurs, enregistrer les constats et émettre le rapport final.',
      topics: ['Plan d’audit', 'Constats', 'Rapport'],
    },
    v06: {
      title: 'RGPD — Registre des traitements et analyses d’impact (AIPD)',
      description: 'Enregistrer les activités de traitement, gérer les demandes des personnes concernées et mener des analyses d’impact.',
      topics: ['ROPA', 'AIPD', 'Demandes des personnes concernées'],
    },
    v07: {
      title: 'Gestion des tâches et des dépendances',
      description: 'Créer des tâches, définir des dépendances et utiliser les vues Kanban et Gantt pour suivre l’avancement.',
      topics: ['Kanban', 'Gantt', 'Dépendances'],
    },
    v08: {
      title: 'Gestion des preuves et collecte automatique',
      description: 'Téléverser des preuves manuellement, configurer des intégrations automatiques et rattacher les preuves aux mesures.',
      topics: ['Téléversement', 'Intégrations', 'Mesures'],
    },
    v09: {
      title: 'Conformité NIS2 — Du diagnostic à la mise en œuvre',
      description: 'Réaliser le diagnostic NIS2, hiérarchiser les exigences et suivre le plan de mise en œuvre.',
      topics: ['Diagnostic', 'Exigences', 'Rapport NIS2'],
    },
    v10: {
      title: 'ISO 27001 — Gestion des mesures et Déclaration d’applicabilité',
      description: 'Gérer les mesures de l’annexe A, documenter la Déclaration d’applicabilité (SoA) et préparer l’audit.',
      topics: ['SoA', 'Annexe A', 'Audit de certification'],
    },
    v11: {
      title: 'Tableau de bord de direction — Personnaliser et interpréter les indicateurs',
      description: 'Configurer les widgets, interpréter les indicateurs clés et partager les rapports avec la direction générale.',
      topics: ['Widgets', 'KPI', 'Rapports'],
    },
    v12: {
      title: 'Moteur d’automatisation — Créer des flux de travail',
      description: 'Créer des règles d’automatisation fondées sur des événements, des conditions et des actions pour réduire le travail manuel.',
      topics: ['Règles', 'Déclencheurs', 'Actions automatiques'],
    },
    v13: {
      title: 'Portail des auditeurs externes — Collaboration sécurisée',
      description: 'Configurer le portail des auditeurs externes, partager des preuves et gérer les accès temporaires.',
      topics: ['Portail externe', 'Partage', 'Accès'],
    },
    v14: {
      title: 'Formation des collaborateurs — Modules et questionnaires',
      description: 'Créer des modules de formation, les attribuer aux collaborateurs et suivre le taux d’achèvement.',
      topics: ['Modules', 'Questionnaires', 'Certificats'],
    },
    v15: {
      title: 'iGuard — Surveillance des appareils',
      description: 'Installer l’agent iGuard, interpréter le score de conformité des appareils et gérer les alertes.',
      topics: ['Installation', 'Score', 'Alertes'],
    },
    v16: {
      title: 'Integration Hub — Connecter des outils externes',
      description: 'Configurer des intégrations avec l’IAM, le SIRH, le MDM et d’autres outils via Truto.',
      topics: ['Truto', 'IAM', 'SIRH', 'MDM'],
    },
    v17: {
      title: 'DORA — Registre d’informations et incidents TIC',
      description: 'Remplir le registre d’informations DORA, déclarer les incidents TIC et gérer les prestataires critiques.',
      topics: ['RoI', 'Incidents TIC', 'Tiers critiques'],
    },
    v18: {
      title: 'Gestion des utilisateurs, rôles et autorisations',
      description: 'Créer des utilisateurs, définir des rôles (RBAC), gérer les invitations et configurer le SSO.',
      topics: ['RBAC', 'Invitations', 'SSO'],
    },
    v19: {
      title: 'Veille réglementaire — Suivre les évolutions de la réglementation',
      description: 'Utiliser le flux réglementaire pour surveiller les nouvelles réglementations et évaluer leur impact.',
      topics: ['Flux', 'Alertes', 'Impact'],
    },
    v20: {
      title: 'Rapports pour l’organe de direction',
      description: 'Générer des rapports de direction, préparer les comptes rendus et documenter les décisions du Conseil.',
      topics: ['Board reports', 'Comptes rendus', 'KPI de direction'],
    },
  },
};

export default text;
