// English text of the Academy videos. Same ids as academy-videos.ts.
import type { AcademyText } from './academy-videos';

const text: AcademyText = {
  categories: {
    'Introdução': 'Introduction', 'Riscos': 'Risks', 'Documentos': 'Documents', 'Auditorias': 'Audits', 'RGPD': 'GDPR',
    'Tarefas': 'Tasks', 'Evidências': 'Evidence', 'NIS2': 'NIS2', 'ISO 27001': 'ISO 27001', 'Dashboard': 'Dashboard',
    'Automações': 'Automations', 'Formação': 'Training', 'iGuard': 'iGuard', 'Integrações': 'Integrations', 'DORA': 'DORA',
    'Administração': 'Administration', 'Inteligência Regulatória': 'Regulatory Intelligence', 'Relatórios': 'Reports',
  },
  levels: { 'Iniciante': 'Beginner', 'Intermédio': 'Intermediate', 'Avançado': 'Advanced' },
  videos: {
    v01: {
      title: 'Getting Started with iComply',
      description: 'Overview of the platform, navigation, initial organisation setup and creating the first user.',
      topics: ['Dashboard', 'Profile', 'Organisation'],
    },
    v02: {
      title: 'Risk Management — Creating and Assessing Risks',
      description: 'How to create risks, set likelihood and impact, assign owners and monitor the risk map.',
      topics: ['Risk register', 'Heatmap', 'Assessment'],
    },
    v03: {
      title: 'Risk Management — Treatment and Action Plans',
      description: 'Define treatment strategies (accept, mitigate, transfer, eliminate) and create the related action plans.',
      topics: ['Treatment', 'CAPA', 'Monitoring'],
    },
    v04: {
      title: 'Document Management — Policies and Procedures',
      description: 'Create, version and publish policies. Manage the review cycle and obtain approvals.',
      topics: ['Policies', 'Versions', 'Approvals'],
    },
    v05: {
      title: 'Internal Audits — Planning and Execution',
      description: 'Create an audit plan, assign auditors, record findings and issue the final report.',
      topics: ['Audit plan', 'Findings', 'Report'],
    },
    v06: {
      title: 'GDPR — ROPA and Impact Assessments (DPIA)',
      description: 'Record processing activities, manage data subject requests and carry out impact assessments.',
      topics: ['ROPA', 'DPIA', 'Data subject requests'],
    },
    v07: {
      title: 'Task Management and Dependencies',
      description: 'Create tasks, set dependencies and use the Kanban and Gantt views to follow progress.',
      topics: ['Kanban', 'Gantt', 'Dependencies'],
    },
    v08: {
      title: 'Evidence Management and Automatic Collection',
      description: 'Upload evidence manually, configure automatic integrations and map evidence to controls.',
      topics: ['Upload', 'Integrations', 'Controls'],
    },
    v09: {
      title: 'NIS2 Compliance — From Diagnostic to Implementation',
      description: 'Run the NIS2 diagnostic, prioritise requirements and follow the implementation plan.',
      topics: ['Diagnostic', 'Requirements', 'NIS2 report'],
    },
    v10: {
      title: 'ISO 27001 — Control Management and Statement of Applicability',
      description: 'Manage the Annex A controls, document the Statement of Applicability (SoA) and prepare for the audit.',
      topics: ['SoA', 'Annex A', 'Certification audit'],
    },
    v11: {
      title: 'Executive Dashboard — Customising and Reading Metrics',
      description: 'Configure widgets, read the key indicators and share reports with top management.',
      topics: ['Widgets', 'KPIs', 'Reports'],
    },
    v12: {
      title: 'Automation Engine — Building Workflows',
      description: 'Create automation rules based on events, conditions and actions to reduce manual work.',
      topics: ['Rules', 'Triggers', 'Automatic actions'],
    },
    v13: {
      title: 'External Auditor Portal — Secure Collaboration',
      description: 'Set up the external auditor portal, share evidence and manage temporary access.',
      topics: ['External portal', 'Sharing', 'Access'],
    },
    v14: {
      title: 'Staff Training — Modules and Quizzes',
      description: 'Create training modules, assign them to staff and monitor the completion rate.',
      topics: ['Modules', 'Quizzes', 'Certificates'],
    },
    v15: {
      title: 'iGuard — Device Monitoring',
      description: 'Install the iGuard agent, read the device compliance score and manage alerts.',
      topics: ['Installation', 'Score', 'Alerts'],
    },
    v16: {
      title: 'Integration Hub — Connecting External Tools',
      description: 'Configure integrations with IAM, HRIS, MDM and other tools through Truto.',
      topics: ['Truto', 'IAM', 'HRIS', 'MDM'],
    },
    v17: {
      title: 'DORA — Register of Information and ICT Incidents',
      description: 'Fill in the DORA Register of Information, report ICT incidents and manage critical providers.',
      topics: ['RoI', 'ICT incidents', 'Critical third parties'],
    },
    v18: {
      title: 'Managing Users, Roles and Permissions',
      description: 'Create users, define roles (RBAC), manage invitations and configure SSO.',
      topics: ['RBAC', 'Invitations', 'SSO'],
    },
    v19: {
      title: 'Regulatory Intelligence — Following Regulatory Change',
      description: 'Use the regulatory feed to monitor new regulations and assess their impact.',
      topics: ['Feed', 'Alerts', 'Impact'],
    },
    v20: {
      title: 'Reports for the Management Body',
      description: 'Generate executive reports, prepare management minutes and document Board decisions.',
      topics: ['Board reports', 'Minutes', 'Executive KPIs'],
    },
  },
};

export default text;
