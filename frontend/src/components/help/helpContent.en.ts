// English contextual help. Same keys as helpContent.ts.
import type { HelpContent } from './helpContent';

const content: Record<string, HelpContent> = {
  dashboard: {
    title: 'Main Dashboard',
    description:
      "The main dashboard gives an overview of your organisation's compliance status. Here you find key metrics, alerts and shortcuts to the most important areas.",
    sections: [
      {
        heading: 'Compliance Score',
        text: 'The compliance score ring shows the overall compliance percentage calculated from active controls, approved policies and mitigated risks. A score above 80% indicates a good level of compliance.',
      },
      {
        heading: 'KPIs and Alerts',
        text: 'The KPI cards show real-time metrics such as overdue tasks, open risks and pending evidence. Compliance alerts highlight critical situations that need immediate attention.',
      },
      {
        heading: 'Recent Activity',
        text: 'The activity feed records every action taken by team members. Use it to follow recent changes and keep operations traceable.',
      },
    ],
    tips: [
      'Click any KPI to go straight to the corresponding section.',
      'Check the compliance alerts daily so that you do not miss critical deadlines.',
      'The maturity score shows how the compliance programme is progressing by domain.',
      'Use the quick actions to record new risks or policies without leaving the dashboard.',
    ],
  },

  risks: {
    title: 'Risk Management',
    description:
      'The risk module lets you identify, assess and treat the risks of the organisation. Use the risk matrix to see the distribution by likelihood and impact.',
    sections: [
      {
        heading: 'Recording and Assessment',
        text: 'Each risk is rated by likelihood (from Rare to Almost Certain) and impact (from Negligible to Catastrophic). The inherent score is the product of these two factors, up to a maximum of 25 points.',
      },
      {
        heading: 'Treatment Plan',
        text: 'After assessing, set a treatment strategy: Mitigate, Accept, Transfer or Avoid. The residual score should be recorded after the controls are implemented, reflecting the remaining risk.',
      },
      {
        heading: 'Heatmap',
        text: 'The heatmap view arranges risks on a 5×5 grid by likelihood and impact. Red cells indicate critical risks that must be prioritised immediately.',
      },
    ],
    tips: [
      'Risks scoring above 20 are considered Critical and require a treatment plan immediately.',
      'Use the "History" tab to follow how the risk score changes over time.',
      'Link risks to projects and tasks to ensure full traceability.',
      'Review Accepted risks regularly to check that the risk appetite is still appropriate.',
    ],
  },

  projects: {
    title: 'Projects',
    description:
      'The projects module organises compliance work into structured initiatives with deadlines, owners and related tasks.',
    sections: [
      {
        heading: 'Creation and Management',
        text: 'Each project defines a scope, start and end dates and a main owner. Projects group related tasks and let you follow the overall progress of a compliance initiative.',
      },
      {
        heading: 'Progress Tracking',
        text: 'Progress is calculated automatically from the number of completed tasks against the total. Overdue projects are flagged so that deadlines are met.',
      },
      {
        heading: 'Collaboration and Accountability',
        text: 'Assign team members to specific projects to ensure clear accountability. Each member can see their tasks on the main dashboard through the "My Work" widget.',
      },
    ],
    tips: [
      'Split large projects into phases with specific tasks and realistic deadlines.',
      'Link evidence directly to projects to make future audits easier.',
      'Use the Gantt chart to get a timeline view of ongoing initiatives.',
    ],
  },

  tasks: {
    title: 'Tasks',
    description:
      'The tasks module centralises operational compliance work. Manage tasks in a list view or Kanban board, and track deadlines and assignees.',
    sections: [
      {
        heading: 'List and Kanban Views',
        text: 'Switch between the list view to filter and sort tasks, and the Kanban board for a visual view of the workflow by status. Kanban supports drag-and-drop to move tasks between columns.',
      },
      {
        heading: 'Statuses and Priorities',
        text: 'Tasks go through the statuses: To Do, In Progress, In Review, Done and Cancelled. The priority (Low to Critical) sets the urgency. Overdue tasks are automatically flagged in red.',
      },
      {
        heading: 'Detail Panel',
        text: 'Click a task title to open the detail panel, where you can add comments, create subtasks and view the change history. This makes team collaboration easier.',
      },
    ],
    tips: [
      'Tasks in red are overdue — deal with them first.',
      'Use the status filter to focus on tasks that need immediate attention.',
      'Add comments to tasks to document decisions and progress.',
      'Link tasks to projects to keep organisational traceability.',
    ],
  },

  evidence: {
    title: 'Evidence',
    description:
      "The evidence module centralises the storage and management of documents that prove the organisation's compliance. Upload, review and approve evidence for audits.",
    sections: [
      {
        heading: 'Upload and Organisation',
        text: 'Upload PDF, Excel, image and other relevant files. Each piece of evidence should have a descriptive title and can be linked to a specific project, task or control.',
      },
      {
        heading: 'Approval Process',
        text: 'Evidence goes through the statuses: Pending, Approved, Rejected and Expired. Approval should be given by a user with the appropriate permissions, which assures document quality.',
      },
      {
        heading: 'Bulk Actions',
        text: 'Select several pieces of evidence to approve or reject them together. This is useful after audits, when a large volume of documents has to be processed.',
      },
      {
        heading: 'Downloading files',
        text: 'Use the button at the end of each row to download the file, with the name it was uploaded with. In the auditor portal the download is available when the session includes evidence, for the items linked to a project.',
      },
    ],
    tips: [
      'Approve evidence regularly to avoid a backlog of pending documents.',
      'Expired evidence should be renewed before audits.',
      'Use descriptive file titles to make future searches easier.',
      'Link each piece of evidence to the corresponding control or task for traceability.',
    ],
  },

  reports: {
    title: 'Reports',
    description:
      'Compliance reports in PDF, Excel or JSON, in four languages, with indicators on screen, filters, history and scheduled sending.',
    sections: [
      {
        heading: 'Filters and indicators',
        text: 'Choose the project, the standard and the period: they apply to the indicators, the charts and the files you generate. A filter that does not apply to a report is ignored and the file says so.',
      },
      {
        heading: 'Generate and download',
        text: 'Choose the language of the document and the format. There are reports on compliance, risks, tasks, evidence, standards and SoA, vendors, policies, GDPR and incidents. The report of an audit is generated on the audit’s page.',
      },
      {
        heading: 'Scheduled reports',
        text: 'Daily, weekly, monthly or quarterly, with email recipients. “Generate now” lets you try a schedule without waiting.',
      },
      {
        heading: 'Advanced Reporting (add-on)',
        text: 'Executive dashboard, consolidated audits, custom reports, change against the previous period and the file attached to the sending.',
      },
    ],
    tips: [
      'Schedule a monthly Compliance Summary for top management.',
      'The Evidence Gaps report shows tasks without evidence and evidence that is expired or about to expire.',
      'Use Excel to work with the data and PDF to present it.',
      'Each person only sees the reports of the modules they have access to.',
    ],
  },

  audits: {
    title: 'Audits',
    description:
      'The audits module manages the full cycle of internal and external audits, from planning to closure with documented findings.',
    sections: [
      {
        heading: 'Audit Planning',
        text: 'Create audits with a defined scope, dates, responsible auditors and type (internal or external). Proper planning ensures that all critical areas are systematically covered.',
      },
      {
        heading: 'Findings and Nonconformities',
        text: 'Record findings during the audit with a severity level (Minor, Major, Critical). Each finding can automatically generate a CAPA action for resolution and follow-up.',
      },
      {
        heading: 'Closure and Evidence',
        text: 'Once complete, document the audit outcome and attach the final report as evidence. The audit history demonstrates the maturity of the compliance programme.',
      },
    ],
    tips: [
      'Schedule audits well in advance to secure the availability of auditors.',
      'Critical findings should generate CAPAs immediately after the audit.',
      'Use the evidence linked to the audit to support external certifications.',
    ],
  },

  capa: {
    title: 'CAPA — Corrective and Preventive Actions',
    description:
      'The CAPA module manages corrective and preventive actions arising from audits, nonconformities and identified risks. It ensures that problems are effectively closed.',
    sections: [
      {
        heading: 'Creating CAPAs',
        text: 'Create CAPAs with a clear description of the nonconformity, the identified root cause and the planned actions. Set an owner and a closing deadline to ensure accountability.',
      },
      {
        heading: 'Follow-up and Verification',
        text: 'Follow the progress of CAPAs by status: Open, In Progress, Pending Verification and Closed. Effectiveness verification confirms that the corrective action actually solved the problem.',
      },
      {
        heading: 'Root Cause Analysis',
        text: 'Document the root cause analysis of each CAPA using methods such as the 5 Whys or the Ishikawa diagram. A good analysis prevents the problem from recurring.',
      },
    ],
    tips: [
      'CAPAs open for more than 90 days without progress should be escalated.',
      'Verify the effectiveness of actions 30 days after closure.',
      'Link CAPAs to the originating audits or risks for traceability.',
    ],
  },

  policies: {
    title: 'Policies',
    description:
      'The policies module centralises the life cycle of internal policies, procedures and standards. Control versions, approvals and communication to stakeholders.',
    sections: [
      {
        heading: 'Policy Life Cycle',
        text: 'Policies go through the statuses: Draft, In Review, Approved and Expired. The approval workflow ensures that only reviewed and authorised policies are communicated to the organisation.',
      },
      {
        heading: 'Versions and Reviews',
        text: 'The system keeps the version history of each policy. The review date sets when the policy must be reassessed to make sure it is still appropriate and up to date with legislation.',
      },
      {
        heading: 'Categories and Search',
        text: 'Organise policies by category (Security, GDPR, Operational, etc.) to make browsing easier. Global search (Ctrl+K) finds any word in the title, description and text of policies.',
      },
      {
        heading: 'Attachments (Word, PDF…) with versions and approval',
        text: 'Each policy can have several attached files (for example, the Word version of the policy). Each attachment keeps its own version history with a change note. Changing the attachments of a policy in review or approved sends it back to Draft for new approval, and whoever uploaded the last file cannot approve it.',
      },
      {
        heading: 'Controlled documents',
        text: 'Manuals, procedures, work instructions, forms and records of each ISO standard (9001, 14001, 45001, 27001…) are managed in Document Management, organised by clause.',
      },
      {
        heading: 'Signatures (Signed Evidence add-on)',
        text: 'On an approved policy, "Request signatures" sends it to people with and without an account. A fixed copy of the requested version is kept, and the Signatures page shows who has signed and who is missing. If the policy changes, a new request is needed.',
      },
    ],
    tips: [
      'Review policies at least annually or when regulatory changes occur.',
      'Expired policies should be updated before external audits.',
      'Communicate the approval of new policies to all affected staff.',
      'Always keep an up-to-date master information security policy.',
    ],
  },

  environment: {
    title: 'Environmental Management (ISO 14001)',
    description:
      'ISO 14001 is part of the ESG & Sustainability domain and supports the implementation and maintenance of an Environmental Management System (EMS): requirements checklist, register of aspects and impacts, objectives and targets, and legal requirements. Reporting metrics (CSRD, GRI) are in ESG.',
    sections: [
      {
        heading: 'ISO 14001 requirements',
        text: 'The list of clauses 4 to 10 is created automatically for your organisation. Mark each requirement as Implemented, Partial, Not implemented or N/A and state where the evidence is (document, record, minutes). The compliance score counts partial ones as half and ignores N/A.',
      },
      {
        heading: 'Environmental aspects and impacts (6.1.2)',
        text: 'For each activity, product or service, record the environmental aspect (e.g. energy consumption), the impact (e.g. resource depletion), the condition (normal, abnormal or emergency) and rate severity and likelihood from 1 to 5. It is significant when severity × likelihood reaches 12, or in an emergency with severity 4 or higher.',
      },
      {
        heading: 'Objectives and targets (6.2)',
        text: 'Set measurable objectives with indicator, unit, baseline value, target and deadline. Update the current value to follow progress; overdue objectives are highlighted.',
      },
      {
        heading: 'Legal requirements (6.1.3 and 9.1.2)',
        text: 'Record applicable laws, permits and other requirements, evaluate compliance (Compliant, Partially compliant, Non-compliant) and schedule the next evaluation. Overdue evaluations are flagged at the top of the page.',
      },
    ],
    tips: [
      'Significant aspects should have operational controls (8.1) and give rise to objectives (6.2).',
      'Keep the manual, procedures and records in Document Management, choosing the ISO 14001 standard.',
      'Write the environmental policy in Policies and attach the Word file to it.',
      'Use the "ISO 14001 documents" button at the top to open the documents already filtered.',
    ],
  },

  gdpr: {
    title: 'GDPR — Data Protection',
    description:
      'Brings together the records of processing activities, impact assessments, data breaches, consents and data subject requests.',
    sections: [
      {
        heading: 'Impact assessments (DPIA)',
        text: 'In the "DPIAs" tab, record each assessment in free text and change its status. With the DPIA Wizard add-on, "Guided assessment" adds the questionnaire on whether it is mandatory, the risk matrix, the data protection officer\'s opinion and the document to be signed.',
      },
      {
        heading: 'Data subject requests (DSAR)',
        text: 'In the "DSAR — Requests" tab, record requests or copy the address of the public form into your privacy policy. The deadline runs from receipt and the list shows the days left.',
      },
      {
        heading: 'Owner, identity and deadline',
        text: 'With the DSAR Workflows add-on: in "Handle request", assign a person responsible (notified 7 and 3 days before the deadline and when it passes), record how you confirmed identity and, if necessary, extend the deadline with justification, informing the data subject.',
      },
      {
        heading: 'Reply and proof',
        text: 'With the DSAR Workflows add-on: attach the files, review and send the reply by email, or record the one sent by another means. In "Dossier" you print or save as PDF everything that was recorded.',
      },
    ],
    tips: [
      'Confirm identity before handing over personal data.',
      'The legal deadline is one month; an extension must be communicated within that month.',
      'Publish the address of the form in your privacy policy.',
    ],
  },

  'ai-governance': {
    title: 'AI Governance',
    description:
      'Inventory of AI systems, risks, impact assessments and ISO/IEC 42001 requirements.',
    sections: [
      {
        heading: 'System inventory',
        text: 'In the "AI Inventory" tab, record each system with its vendor, purpose, risk level and status, and view its record with "Open".',
      },
      {
        heading: 'Classification and maintenance',
        text: 'With the AI Inventory add-on: edit or withdraw systems, answer the AI Act questions with justification, link each system to ISO/IEC 42001 and to impact assessments, and export the inventory to Excel or PDF.',
      },
      {
        heading: 'Risks and impact assessments',
        text: 'In the "AI Risks" and "Impact Assessment" tabs, create records and link them to the system they relate to.',
      },
    ],
    tips: [
      'Also record the third-party systems the organisation uses.',
      'The suggested risk level supports the decision; it does not replace it.',
      'Review the classification when the purpose or use of the system changes.',
    ],
  },

  vulnerabilities: {
    title: 'Vulnerabilities',
    description: "Register of the organisation's vulnerabilities, with a remediation deadline by severity and a history of what was done.",
    sections: [
      { heading: 'Record', text: 'Enter the title, the affected asset and the severity or CVSS score. The deadline is calculated from the detection date.' },
      { heading: 'Import', text: "Import your scanning tool's CSV. You see the result before saving and no duplicates are created." },
      { heading: 'Close', text: 'To mark as fixed, accept the risk or flag as a false positive, a justification is required.' },
    ],
    tips: [
      'Click "Overdue" to see only what is late.',
      'Link the evidence of the fix before closing: the auditor will ask for it.',
    ],
  },
  fria: {
    title: 'Fundamental rights impact',
    description: 'The assessment under Article 27 of the AI Act, with approved versions, notification and review.',
    sections: [
      { heading: 'Fill in', text: 'Follow the steps; you can save halfway through. The scoping step shows whether Article 27 requires the assessment.' },
      { heading: 'Approve', text: 'The last step shows what is missing. The approved version is saved and does not change.' },
      { heading: 'Review', text: 'When something changes, open a new revision and state what changed.' },
    ],
    tips: [
      'Record the system in the AI inventory first: it saves typing.',
      'If you already have a DPIA, link it and state the sections it refers to.',
    ],
  },
  'ai-labelling': {
    title: 'Labelling of AI content',
    description: 'The register for Article 50 of the AI Act: what each item needs, the notice, approval and checks.',
    sections: [
      { heading: 'Record', text: 'Create the content, answer the questions and save. The result says what Article 50 asks.' },
      { heading: 'Approve and publish', text: 'The approval step shows what is missing. Then record where and when you published.' },
      { heading: 'Check', text: 'Record checks and failures; a failure stays open until corrected.' },
    ],
    tips: [
      'Fill in the policy first: the approved wording is then ready to use.',
      'Spell-checking is not human review: the facts have to be checked.',
    ],
  },
  'regulatory-feed': {
    title: 'Regulatory updates',
    description: 'Publications from official sources, filtered by your organisation’s topics.',
    sections: [
      { heading: 'Follow', text: 'Under “What to follow” choose the topics, the sources and whether administrators get a daily alert (add-on).' },
      { heading: 'Act', text: 'Register a publication as a change or create a task with an assignee and a due date (add-on).' },
      { heading: 'Read', text: 'Marking as read applies to your organisation. “View source” opens the original text.' },
    ],
    tips: [
      'Topics are assigned automatically: always confirm at the official source.',
      'Coverage is not exhaustive; keep following the sources that are not in the list.',
    ],
  },
  vendors: {
    title: 'Vendors',
    description:
      "The vendors module manages third-party risk and ensures that vendors meet the organisation's compliance and security requirements.",
    sections: [
      {
        heading: 'Third-Party Risk Assessment',
        text: 'Classify vendors by risk level based on data access, criticality of the service and compliance history. High-risk vendors require more frequent assessments.',
      },
      {
        heading: 'Security Questionnaires',
        text: 'Open the vendor, choose the template and send the questionnaire. The vendor answers through a link, without an account; with the Vendor Security add-on they can also attach proof. In "View answers" you see each answer, what needs attention and the attachments, and the score feeds the vendor\'s risk level.',
      },
      {
        heading: 'Questionnaire Templates',
        text: 'With the Vendor Security add-on: in the Templates tab, create your own questionnaires or duplicate the standard one, defining for each question the favourable answer, the points and the weight.',
      },
      {
        heading: 'Contracts and GDPR',
        text: 'Record the start and end of the contract and mark the processors of personal data (Art. 28 GDPR), with the data shared and the transfer countries.',
      },
      {
        heading: 'Periodic Reassessment',
        text: 'With the Vendor Security add-on: set how often, in months, to reassess each vendor. Administrators are notified 14 days before and when the date passes; nothing is sent to the vendor without your action.',
      },
    ],
    tips: [
      'Critical vendors should be assessed at least annually.',
      'Check that every vendor with access to data has a signed DPA.',
      'Document assessment results as evidence for GDPR audits.',
    ],
  },

  settings: {
    title: 'Settings',
    description:
      "Settings let you tailor iComply to your organisation's needs, manage users and configure integrations.",
    sections: [
      {
        heading: 'User Management',
        text: 'Add team members, define roles (Administrator, Manager, Auditor, Viewer) and manage access permissions for each module. Roles ensure that each user only accesses what they need.',
      },
      {
        heading: 'Organisation Profile',
        text: 'Configure the name, logo, industry and applicable compliance frameworks (ISO 27001, GDPR, NIS2, etc.). These settings affect reports and diagnostic assessments.',
      },
      {
        heading: 'Notifications and Integrations',
        text: "Configure email alerts for important events such as overdue tasks, critical risks and expired policies. Integrations let you synchronise with the organisation's other tools.",
      },
    ],
    tips: [
      'Keep at least two administrators to avoid being locked out.',
      'Review user access when staff leave the organisation.',
      'Set deadline notifications early enough to act.',
    ],
  },

  default: {
    title: 'Help — iComply',
    description:
      "Welcome to iComply, your organisation's compliance management platform. Here you will find contextual help for each module.",
    sections: [
      {
        heading: 'Navigation',
        text: 'Use the side menu to move between modules. The main dashboard gives an overview of the compliance status. You can collapse the menu to get more working space.',
      },
      {
        heading: 'Command Palette',
        text: 'Press Ctrl+K (or Cmd+K on Mac) to open global search. It finds pages, records (policies, risks, documents, audits…), help articles and videos; it ignores accents and capital letters, tolerates typos and shows exact matches first, then partial ones and finally related subjects.',
      },
      {
        heading: 'Support',
        text: 'If you run into a problem or have suggestions for improvement, contact our support team at suporte@icomply.pt. We reply during business hours, usually within 24 hours.',
      },
    ],
    tips: [
      'Use the "?" button on each page to get help specific to that feature.',
      'The command palette (Ctrl+K) is the fastest way to move around the application.',
      'Automatic reports save time when communicating with management.',
    ],
  },
  'ai-assistant': {
    title: 'AI Assistant',
    description:
      "Ask questions about your organisation's compliance and about the standards. The assistant opens beside any page (Ctrl+J).",
    sections: [
      {
        heading: 'What it knows',
        text: "It receives a summary of the organisation's data (projects, risks, tasks, audits and evidence) and the module you are in. It only answers with text: it does not change anything.",
      },
      {
        heading: 'Your own AI key',
        text: "In Settings, AI usage, the administrator can store the organisation's API key (Anthropic or OpenAI). Consumption is then billed to your provider account and the AI Copilot add-on drops from €99 to €49/month.",
      },
      {
        heading: 'AI balance',
        text: 'When iComply has AI charging switched on, the assistant and the AI tools spend from your organisation’s prepaid balance. Administrators are warned at 80% and at 95%, and buy more under Settings, AI usage. Without a balance the AI stops until there is a new pack. With your own key there is no balance to spend.',
      },
    ],
    tips: ['Type / to see the shortcuts.', 'Always check the answers before using them in an official document.'],
  },
};

export default content;
