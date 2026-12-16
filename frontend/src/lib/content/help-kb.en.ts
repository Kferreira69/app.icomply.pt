// English text of the help centre (FAQ + knowledge base). Same order and ids as help-kb.ts.
import type { HelpKbText } from './help-kb';

const text: HelpKbText = {
  faq: [
    {
      q: 'How do I get started with iComply?',
      a: 'Go to Diagnostic → fill in the maturity questionnaire → the system automatically generates an action plan with priority tasks.',
    },
    {
      q: 'How do I add users to my organisation?',
      a: 'Go to Settings → Users → Invite user. The invitation is sent by email with access instructions.',
    },
    {
      q: 'What is iGuard?',
      a: 'iGuard is the device compliance agent. It monitors endpoints and servers in real time, checking encryption, antivirus, updates and firewall.',
    },
    {
      q: 'How do I export reports for management?',
      a: 'In Reports choose the type, the filters, the language of the document and the format: PDF, Excel or JSON. In Board Reports you prepare the board pack, request the approval of the management body and download the PDF of the pack.',
    },
    {
      q: 'Is my data safe?',
      a: 'Yes. All data is stored on servers in the European Union, encrypted at rest and in transit (TLS 1.3). iComply complies with the GDPR.',
    },
    {
      q: 'Can I use iComply for several companies?',
      a: 'Yes. iComply is multi-tenant: each organisation has its data completely isolated.',
    },
    {
      q: 'How does the risk map work?',
      a: 'The 5×5 risk map crosses Likelihood × Impact for each recorded risk. Critical risks (red) require a treatment plan immediately.',
    },
    {
      q: 'Can I customise the compliance frameworks?',
      a: 'Yes. iComply supports ISO 27001, NIS2, GDPR, SOC2 and custom frameworks. Contact support to set up frameworks specific to your sector.',
    },
    {
      q: 'Does iComply cover ISO 14001 (environmental management)?',
      a: 'Yes, within the ESG & Sustainability domain. The ISO 14001 (Environmental Management) module includes the checklist for clauses 4 to 10, the register of environmental aspects and impacts with significance assessment, environmental objectives and targets, and the register of legal requirements with compliance evaluation. Documents (manual, procedures, records) are kept in Document Management.',
    },
    {
      q: 'Where do I keep the Quality Manual and the procedures?',
      a: 'In Document Management (Manage → Policies & Reports menu): choose the standard (for example, ISO 9001) and the clause, and upload the Word or PDF file. Each document has versions and an approval workflow.',
    },
    {
      q: 'Where do I see the responses to the forms I shared?',
      a: 'In “Intake forms”, click “View responses” on the form: each response shows the questions, name, email and date, 20 per page. Only the people who manage the forms can read them (Administrator, CISO, Compliance Manager or Legal).',
    },
  ],
  categories: {
    'primeiros-passos': {
      label: 'Getting Started',
      articles: [
        {
          title: 'How to create my account and set up the organisation',
          body: 'After registering your account, go to Settings → Organisation and fill in the name, industry, number of employees and country. This information is used to tailor the suggested compliance frameworks and the score shown on the public Trust Center.',
        },
        {
          title: 'What is the first step after signing in to iComply?',
          body: 'We recommend starting with the Quick Diagnostic (side menu). The maturity questionnaire takes about 15 minutes and automatically generates: an initial compliance score, an action plan with priority tasks, and a list of gaps by framework (ISO 27001, GDPR, NIS2).',
        },
        {
          title: 'How to invite colleagues and set permissions',
          body: 'Go to Settings → Users → Invite user. You can assign the following roles:\n• Admin — full access, user management and settings\n• Compliance Manager — management of risks, tasks, policies and reports\n• Auditor (read-only) — sees everything but cannot edit\n\nThe invitation is sent by email and expires after 7 days.',
        },
        {
          title: 'How does the compliance score work?',
          body: 'The score is calculated from the ISO 27001 Annex A controls marked as Implemented (100%) or Partially Implemented (50%). The formula is: (Σ weights of implemented controls) / (total applicable controls) × 100. Controls marked as Not Applicable are not included in the denominator.',
        },
        {
          title: 'Can I import data from a previous system?',
          body: 'Yes. iComply accepts Excel (.xlsx) imports for Tasks, Risks and Controls. Go to Settings → Import data and download the matching template. Fill it in with your data and upload it. The system processes it asynchronously and sends a notification when it finishes.',
        },
        {
          title: 'How to move around the menu and use the side assistant',
          body: 'On the left is the bar of areas (each governance has its own) and, beside it, the panel with the pages of the chosen area; hover over another area to peek at it. Click the star of a page to keep it in Favourites (the star in the bar) and use the sliders button at the bottom of the bar to hide or reorder areas. The panel button at the top of the panel collapses or pins it, and the menu remembers your choice. To go straight to a page, use search (Ctrl+K). The assistant is on the right (Ctrl+J): it suggests questions based on the page and has shortcuts starting with /. To read more comfortably, drag the left edge of the assistant or use the widen button. It only answers with text; it does not change data.',
        },
        {
          title: 'Accepting the DPA and reading legal notices',
          body: 'At first sign-in, and whenever there is a new version that requires it, the organisation administrator reads the Data Processing Agreement (DPA) and accepts it on behalf of the organisation. The name, role, date and version are recorded. Notices about new sub-processors, the DPA or privacy arrive by notification and email, 30 days in advance, and are kept in Settings → Legal notices, where they can be marked as read or objected to.',
        },
        {
          title: "How to use your organisation's AI key",
          body: 'An administrator opens the menu under their name → AI usage → "Organisation AI key", chooses Anthropic or OpenAI and pastes the API key. The key is validated with the provider, stored encrypted and never shown again; consumption is billed to your provider account and the AI Copilot add-on drops from €99 to €49/month. A Claude or ChatGPT subscription is not an API key. With your key, a summary of the compliance data is sent to the chosen provider.',
        },
        {
          title: 'How the AI balance works and how to buy more',
          body: 'Under Settings → AI usage you see how much of the prepaid balance has been spent. Administrators see the amount in euros, the packs on sale (excl. VAT) and how long each top-up is valid, and buy with "Buy pack": the balance is added once the payment is confirmed. They are warned in the application and by email at 80%, at 95% and when the balance runs out. Without a balance the assistant and the AI tools stop; the rest of the application carries on. An organisation with its own AI key spends no balance. The balance only appears once iComply has switched charging on.',
        },
        {
          title: 'How much identity verification costs',
          body: 'Manual mode is free. Automatic verification costs €15 per month, with €15 of usage included: within that pack, a person (KYC) counts €1.20, a company (KYB) €4.40 and sanctions/PEP screening €0.40. The pack covers, for example, 12 people, or 3 companies, or 37 screenings, or a mix. Outside the pack you pay €2.50 per person, €9.00 per company and €0.75 per screening; what you do not use does not carry over to the following month and the first month is charged in full. There is no set-up fee, the monthly cap is adjustable (€250 by default) and prices exclude VAT. The terms proposed to you and accepted by an administrator are the ones that apply. The pack can be agreed to fit your usage; a change to the monthly fee or to prices only takes effect from the following monthly fee (or the next annual fee), with the current terms remaining in force until then.',
        },
        {
          title: 'What changed in the ISO 42001 list',
          body: 'In AI Governance → ISO 42001, the list follows the codes of ISO/IEC 42001:2023 (clauses 4 to 10 and 38 Annex A controls). Whatever was filled in is kept. When an old item did not match the standard, the text was copied to the right control with the note "Brought over from the previous list": confirm it and set the status. The old items are at the bottom of the page, for reference only.',
        },
        {
          title: 'Where to see what changed in each version',
          body: 'The version is shown at the bottom of the menu. Click it to open "What\'s new", with what each version brought. Numbering is by year and month (e.g. 2026.12).',
        },
        {
          title: 'How to search the whole application (Ctrl+K)',
          body: 'Press Ctrl+K (Cmd+K on Mac) or click "Search" at the top and type 2 or more letters. Search ignores accents and capital letters, finds any word inside the content (titles, descriptions, policy text, file names) and tolerates small typos.\n\nResults are listed by priority:\n• Exact match — contain all the words\n• Partial match — contain some of the words\n• Related — the same subject in other words (for example, "training" suggests the Training Centre, videos and help)\n\n"See all results" opens a page with filters by type. Only records from modules you have access to are shown. When you open a result, the page scrolls to the item and highlights it.',
        },
      ],
    },
    riscos: {
      label: 'Risk Management',
      articles: [
        {
          title: 'How to create and assess a risk',
          body: 'In Risks → New Risk, fill in: name, category, description, likelihood (Rare to Almost Certain) and impact (Negligible to Catastrophic). The system automatically calculates the risk level (CRITICAL/HIGH/MEDIUM/LOW) from the L×I matrix. Assign an owner and set a review date.',
        },
        {
          title: 'How the 5×5 risk matrix works',
          body: 'The heatmap on the Dashboard shows all risks positioned by Likelihood (Y axis) and Impact (X axis). The colour indicates the level:\n• Red (CRITICAL): score ≥ 20\n• Orange (HIGH): score ≥ 12\n• Yellow (MEDIUM): score ≥ 6\n• Green (LOW): score < 6\n\nClick any risk on the map to see the details.',
        },
        {
          title: 'What is a risk treatment plan?',
          body: 'For each risk, you can define how it will be treated:\n• Mitigate — reduce the likelihood or impact with concrete actions\n• Accept — document the decision to accept the residual risk\n• Transfer — transfer the risk to a third party (e.g. insurance, subcontractor)\n• Avoid — eliminate the activity that creates the risk\n\nClick "Add Treatment" on the risk row to fill in the CAPA form.',
        },
        {
          title: 'How to see risks without a treatment plan',
          body: 'On the Risks page, use the "No treatment" toggle (file icon with a question mark) to filter only the risks that do not yet have a treatment plan. You can also sort by level (click the column header) to deal with CRITICAL ones first.',
        },
        {
          title: 'Can I export the risk register?',
          body: 'Yes. In Reports → Generate Report, select "Risk Register" and the Excel format. The file includes all columns: name, category, likelihood, impact, level, treatment plan, owner and due date. You can also schedule an automatic weekly email.',
        },
      ],
    },
    tarefas: {
      label: 'Tasks & Projects',
      articles: [
        {
          title: 'How to create and assign compliance tasks',
          body: 'In Tasks → New Task, set the title, description, priority (CRITICAL/HIGH/MEDIUM/LOW), assignee, due date and related project. The task appears automatically on the assignee\'s dashboard and generates an email notification.',
        },
        {
          title: 'How to use the Kanban vs List view',
          body: 'On the Tasks page, switch between the List view (table with all the details) and Kanban (columns by status: To Do / In Progress / In Review / Done). Kanban is ideal for following progress in team meetings. Drag tasks between columns to update their status.',
        },
        {
          title: 'How to use bulk actions',
          body: 'Select several tasks using the checkboxes on the left of each row. An action bar appears at the bottom with:\n• Change status — changes the status of all selected tasks\n• Reassign — changes the assignee\n• Clear selection — deselects everything\n\nThis is especially useful after review meetings, when you need to update several items at once.',
        },
        {
          title: 'What are task dependencies?',
          body: 'You can mark that a task can only start after another one is done. In the task details, go to "Dependencies" and add the predecessor tasks. In the Gantt chart, dependencies appear as arrows between the bars. The system warns you if a dependent task is overdue.',
        },
        {
          title: 'How to log time spent on a task',
          body: 'Open the task details and click "Start timer". The timer runs while you work and stops when you click "Stop". You can also add time manually in "Log hours". In Reports → Time, you see the summary by task, project and team member.',
        },
      ],
    },
    'politicas-evidencias': {
      label: 'Policies & Evidence',
      articles: [
        {
          title: 'How to create and approve a security policy',
          body: 'In Policies → New Policy, fill in the title, category, content and version. Save it as Draft and submit it for review when it is ready. A user with the Admin role can then approve it. Approved policies are visible on the public Trust Center (if configured).',
        },
        {
          title: 'How to collect signed acceptance of the AI policy',
          body: 'You need the Signed Evidence add-on and permission to manage policies. Approve the policy, open it and click "Request signatures". Choose the platform users and add the people without an account (one per line: Name; email; job title). Those with an account sign while signed in; the others receive a personal link by email, valid for 30 days.\n\nIn Signatures you see who has signed and who is missing, send reminders and download each person\'s receipt as a PDF. For the AI policy, the count appears in controls 5.2, 7.3, A.2.2 and A.2.4 of the ISO 42001 tab.\n\nThe request keeps a fixed copy of the signed version: if the policy changes, create a new request. It is a simple electronic signature, not a qualified one. You do not need the add-on to sign what you have been asked to sign.',
        },
        {
          title: 'How to upload evidence',
          body: 'In Evidence → New Evidence, choose the type (Document, Screenshot, Log, Report, Certificate, Contract), link it to one or more ISO 27001 controls and upload the file. Supported formats: PDF, DOCX, XLSX, PNG, JPG (max 50 MB per file).',
        },
        {
          title: 'How to download files: evidence, auditor portal and support attachments',
          body: 'Evidence: each row with a file has a download button at the end. The file keeps the name it was uploaded with.\n\nAuditor portal: whoever receives the link downloads the evidence linked to projects, without an account, if the session includes the Evidence permission. The link stops working when the session expires or is deactivated.\n\nSupport: in Help → Support, open the request and click the attachment name. The support team downloads it the same way.\n\nFiles have no public address: you need to be signed in or to have a valid auditor link.',
        },
        {
          title: 'How to link evidence to ISO 27001 controls',
          body: 'Each piece of evidence can be linked to several Annex A controls. When creating the evidence, use the "Related controls" field and search by code (e.g. A.8.5) or description. This feeds the Gap Analysis — in Controls you can see which ones have enough evidence and which need more documentation.',
        },
        {
          title: 'What is the evidence gap analysis?',
          body: 'In Evidence → Gap Analysis, the system shows for each ISO 27001 control whether it has linked evidence (✓) or not (⚠). Controls without evidence are listed as collection priorities. This report is essential to prepare for a certification audit.',
        },
        {
          title: 'How to attach Word or PDF documents to a policy',
          body: 'Open the policy (eye icon) and, in the Attachments section, add the file (PDF, Word, Excel, PowerPoint, images… up to 25 MB). Each attachment keeps its own version history (1.0, 1.1…) with a change note, and you can download any version.\n\nControl rules: changing the attachments of a policy In Review or Approved sends it back to Draft for new approval; whoever uploaded the last file cannot approve the policy (segregation of duties); archived policies are read-only.',
        },
        {
          title: 'What is Document Management and how do I use it',
          body: 'Document Management holds the controlled documents of each management system (documented information, clause 7.5): manuals, procedures, work instructions, forms and records. You find it in Manage → Policies & Reports → Document Management, or in the Quality and Environment menus.\n\n1. Choose the standard in the selector (ISO 9001, 14001, 45001, 27001, 22301, 37001, 27701, 42001, 22000, 13485, 20000-1, 27018, 27036, NIST AI RMF, ISO 23894 or General)\n2. Click "New document": enter the clause (4, 5.3, 7.5, 8.2…), the code, the title and the type, and upload the file\n3. Documents appear grouped by clause, with their version history\n4. Workflow: Draft → In review → Approved → Obsolete. A new version goes back to Draft; whoever uploaded the version cannot approve it\n\nEach person only sees and changes the documents of the standards their profile gives access to.',
        },
        {
          title: 'How to share the same document across several standards',
          body: 'A procedure common to several standards — for example, document control (clause 7.5) used in ISO 9001 and ISO 14001 — is stored only once. When creating the document, choose the main standard and, in "Also applies to", the other standards. For an existing document use the Share icon.\n\nThe document still has a single file, a single version history and a single approval, and appears in the list of each standard (in the others with the "Shared from…" label). Anyone who can read any of those standards can view and download it; only the main standard\'s team can change, approve or delete it. To share with a standard you need write permission on it. Each standard page (ISO 27001, 45001, 22301, 37001, 27701, 42001…) has a shortcut to its documents.',
        },
      ],
    },
    'ambiente-iso14001': {
      label: 'ESG · ISO 14001 (Environmental Management)',
      articles: [
        {
          title: 'What the ISO 14001 (Environmental Management) module covers',
          body: 'ISO 14001 is part of the ESG & Sustainability domain (Compliance → ESG & Sustainability menu). While the ESG module reports metrics (CSRD, GRI), this module manages the Environmental Management System (EMS) with four tabs:\n• ISO 14001 requirements — checklist of clauses 4 to 10 with status, evidence and score\n• Aspects and Impacts — register of environmental aspects and significance assessment (6.1.2)\n• Objectives and Targets — measurable objectives with indicator, target, deadline and progress (6.2)\n• Legal Requirements — laws, permits and other requirements, with compliance evaluation (6.1.3 and 9.1.2)\n\nThe environmental policy is written in Policies, and the manual, procedures and records are kept in Document Management (ISO 14001 standard).',
        },
        {
          title: 'How to record environmental aspects and impacts and know which are significant',
          body: 'In Environment → Aspects and Impacts → New aspect, enter the activity (e.g. Production), the environmental aspect (e.g. Electricity consumption), the impact (e.g. Resource depletion), the condition (normal, abnormal or emergency) and the life cycle stage.\n\nRate severity and likelihood from 1 to 5. Significance is severity × likelihood (max. 25): the aspect is Significant from 12 points, or in an emergency with severity 4 or higher. Significant aspects should have operational controls (8.1) and give rise to environmental objectives (6.2).',
        },
        {
          title: 'How to set environmental objectives and follow progress',
          body: 'In Environment → Objectives and Targets → New objective, describe the objective (e.g. Reduce electricity consumption by 10%) and enter the indicator, the unit, the baseline value, the target and the deadline. Keep updating the current value: the progress bar measures the way from the baseline to the target, whether the objective is to increase or to reduce. Overdue objectives are highlighted in the summary.',
        },
        {
          title: 'How to link an environmental objective to an ESG metric',
          body: 'To measure once and report twice, link the objective to the ESG module metric (CSRD/GRI) that measures it — for example, energy consumption. In Environment → Objectives and Targets, open the objective and choose the metric in "ESG metric". From then on the current value of the objective is the current value of the metric, and progress follows it.\n\nIf the list of metrics is empty, open ESG & Sustainability and use "Initialise CSRD/GRI metrics". You only see the metrics if your profile has access to the ESG module; people without access see the value stored on the objective.',
        },
        {
          title: 'How to keep the register of legal requirements and evaluate compliance',
          body: 'In Environment → Legal Requirements, record each applicable law, permit or other requirement (source, category, what is required and where it applies). Evaluate compliance — Compliant, Partially compliant or Non-compliant — and set the date of the next evaluation. When you evaluate, the date of the last evaluation is recorded. Overdue evaluations and requirements not yet evaluated are flagged at the top of the page.',
        },
      ],
    },
    'normas-checklists': {
      label: 'ISO standards and frameworks (checklists)',
      articles: [
        {
          title: 'Which standards have their own checklist and where to find them',
          body: 'In addition to the dedicated modules, there are full checklists for seven standards, each in the domain where it makes sense:\n• ISO 22000 (food safety) and ISO 13485 (medical devices) — Quality & Operations\n• ISO/IEC 20000-1 (IT service management) — Security\n• ISO/IEC 27018 (personal data in the cloud) — Privacy\n• ISO/IEC 27036 (supply chain security) — Third Parties\n• NIST AI RMF and ISO/IEC 23894 (AI risk) — AI Governance\n\nYou only see the standards of the domains your profile gives access to.',
        },
        {
          title: 'How to work through a standard checklist',
          body: 'Open the standard in the domain menu. On the first visit the list of requirements is created for your organisation. For each requirement, set the status (Not implemented, Partial, Implemented, Not applicable), the evidence, notes, the person responsible and the deadline. The score at the top measures progress and updates by itself; when you mark a requirement as implemented, the completion date is recorded.\n\nThe documents of the standard (manual, procedures, records) are kept in Document Management, by choosing the same standard. Read-only profiles, such as the external auditor, see the checklist but cannot change it.',
        },
      ],
    },
    fornecedores: {
      label: 'Vendors (third-party risk)',
      articles: [
        {
          title: 'How to send a security questionnaire to a vendor',
          body: 'In Vendors, open the vendor and, under "Security questionnaires", choose the template and click "Send questionnaire". If the vendor has a contact email, the link is sent by email with your organisation\'s name; otherwise, use "Copy link" and send it yourself. The vendor answers without needing an account, and the link is valid for 30 days. With the Vendor Security add-on, they can also attach certificates, policies or reports (up to 10 files of 10 MB).',
        },
        {
          title: 'How to see the answers and how the score is calculated',
          body: 'On the vendor, click "View answers". You see each question with the answer and the mark Favourable, Partial, Needs attention, Unanswered or Informative, plus the attachments received. You can show only what needs attention and print or save as PDF.\n\nThe score (0 to 100) is the average of the scored questions, using the weight of each one and taking into account the direction of the answer: for example, "Yes" to "Have you had security incidents?" counts against. A scored question left unanswered counts as zero. 80 or more is low risk, 60 medium, 40 high and below that critical.\n\nFor questionnaires answered before this scoring method, the score stored on the vendor does not change by itself: if you agree with the new one, use "Apply this score to the vendor".',
        },
        {
          title: 'How to create my own questionnaire template',
          body: 'Custom templates are part of the Vendor Security add-on (without it, you use the standard questionnaire; in Vendors → Templates you can request activation). In Vendors → Templates, click "New template" or duplicate the standard questionnaire. Define sections and questions (Yes/No, choose one or several options, text), which is the favourable answer or how many points each option is worth, and the weight. Questionnaires already sent keep the questions they had, even if you change or delete the template.',
        },
        {
          title: "How to schedule a vendor's reassessment",
          body: 'Periodic reassessment is part of the Vendor Security add-on. When creating or editing the vendor, choose "Reassess periodically" (3, 6, 12, 24 or 36 months). Administrators receive a notice in the application and by email 14 days before and another when the date passes. Nothing is sent to the vendor: the new questionnaire is sent when you decide. When they answer, the next date is calculated automatically.',
        },
      ],
    },
    'verificacao-identidade': {
      label: 'Identity Verification (KYC · KYB · Sanctions)',
      articles: [
        {
          title: 'How Identity Verification works (manual and automatic)',
          body: 'In Ethics → Identity Verification you record requests for people, companies and sanctions/PEP screening. The module always works, without depending on any provider:\n• Manual mode (no additional cost): the request is recorded and a person decides — Approve or Reject — giving the grounds (due diligence done, lists checked). The document number is stored masked.\n• Automatic mode: a specialised provider carries out the verification. It is only used when the provider is connected to the platform AND an administrator of your organisation has accepted the commercial terms (one-off set-up fee + price per verification). Until then requests stay in manual mode, with no surprise costs.\n\nThe Identity Verification add-on must be active on your licence.',
        },
        {
          title: 'The result of an automatic verification did not arrive: what to do',
          body: 'Results arrive from the provider on their own, but if a notification gets lost the request may stay "Processing". There are two safety nets: the platform asks the provider about pending requests every 20 minutes, and you can click "Refresh status" on the request itself to find out straight away. If the provider still has no result, the message says so; the person may not have completed the steps (resend them the link). A decision taken by a person is never changed by a late result from the provider.',
        },
        {
          title: 'How to send the verification link to the person',
          body: 'When an automatic request generates a link (to photograph the document and take a selfie), it appears on the request: you can copy it, open it or send it by email with "send by email" — the email goes out on behalf of your organisation and does not include the person\'s name. Each request allows up to 3 email sends; after that, copy the link and send it through your usual channel. The link only works while the request is still incomplete.',
        },
        {
          title: 'What I see when I need to decide on a request',
          body: 'Requests "Awaiting decision" show what helps you decide: the provider\'s alerts (for example, expired document), a warning if the name read on the document does not match the one on the request, what was written in the manual request (the document number appears masked) and whether the request stayed manual because the monthly cap had been reached. You can approve or reject with grounds. An automatic rejection can be reviewed once by a person (for example, a false positive on a sanctions list); a human decision is final. Screenings created in AML follow the result: the AML list is updated when the request is decided.',
        },
        {
          title: 'Monthly spending cap for automatic verification',
          body: 'The commercial terms may include a monthly spending cap. While usage is below the cap, requests are processed automatically; when a new request would exceed it, it stays in manual mode (no cost) until the following month, and the screen warns you. The cap is a safety limit, not a minimum: you never pay more than agreed without having accepted it. The month\'s usage and the cap are shown on the mode card.',
        },
        {
          title: 'Which providers carry out automatic verification and who chooses',
          body: 'The platform connects to several specialised providers (Didit, Sumsub, Trulioo, Stripe Identity and OpenSanctions) and each type of request — people, companies, sanctions/PEP — can be handled by a different provider. The platform team makes the choice and may change provider at any time without you having to do anything: the terms you accepted and what you pay per verification do not change with the provider. When the request generates a link (for example, to photograph the document and take a selfie), it appears on the request: copy it and send it to the person being verified. If no provider can handle a request, it stays in manual mode.',
        },
        {
          title: 'How to accept the commercial terms of automatic verification',
          body: 'When Contemporary Constellation proposes terms for your organisation, they appear on the mode card in Identity Verification: set-up fee (one-off) and pay-as-you-go price per feature (people, companies, sanctions). An administrator reviews them and clicks "Accept terms". If the terms are revised, the new version has to be accepted. Each automatic verification stores the price in force, and the month\'s usage is shown on the same card. Manual verifications never have a cost.',
        },
      ],
    },
    relatorios: {
      label: 'Reports & Board',
      articles: [
        {
          title: 'How to generate a Board Report for management',
          body: 'In Reports → Board Reports click “New Report”, enter the title, the period and the sections and save. In the “Board Packs” tab, open the pack, add the signatories (name, email and role) and click “Request approval”: the content is frozen at that moment. Signatories with an account receive an email where sending is configured; you can send again to those still missing or withdraw the request (the pack goes back to draft and the signatures are removed). Each signatory signs in with their own email, opens the pack and clicks “Sign”. It is an approval recorded in the application (who and when), not a qualified electronic signature. “Download PDF” produces the document in the chosen language.',
        },
        {
          title: 'How to schedule automatic reports',
          body: 'In Reports → Scheduled Reports click “New schedule” and set the name, type, format (PDF, Excel or JSON), language, frequency (daily, weekly, monthly or quarterly), recipients and, where they apply, the project and the standard. Each run reports the situation on the day it is generated. “Generate now” lets you try it without waiting. If email is not configured in the environment, the screen says so and the report is only kept in the history. With the Advanced Reporting add-on the file can go attached.',
        },
        {
          title: 'Where do I see the history of generated reports?',
          body: 'In Reports → Report History you see the generated reports with type, format, date and the filters used. You can filter by type, download and delete. You only see the reports of the modules you have access to. File names start with the date (YYYYMMDD).',
        },
        {
          title: 'Which reports are there and who can generate them?',
          body: 'Compliance Summary, Risk Register, Task Status, Evidence Gaps, Status by Standard and SoA, Vendors and Third-Party Risk, Policies and Acknowledgements, Data Protection (GDPR) and Incidents; the report of an audit is generated on the audit’s page. Generating needs write access to Reports and access to the module the report is about. The Incidents report shows the registers (NIS2, DORA, IT operations) you have access to and says what was left out. Documents come out in Portuguese, English, Spanish or French.',
        },
        {
          title: 'What does the Advanced Reporting add-on bring?',
          body: 'Executive dashboard, consolidated report of audits, findings and CAPA, the “Custom” tab to build and save reports, the “Trend” tab with the change against the previous period and the file attached to scheduled reports. It costs €59/month (excluding VAT). Without the add-on, saved reports remain readable and the executive dashboard and consolidated audits produce the compliance summary.',
        },
        {
          title: 'How to use the GET /reports/kpis endpoint',
          body: 'For custom integrations, the GET /api/v1/reports/kpis endpoint returns a unified snapshot: {complianceScore, riskCounts: {critical, high, medium, low, total}, openTasks, evidenceCoverage}. It requires JWT authentication. Ideal for custom dashboards or integrations with PowerBI/Tableau.',
        },
      ],
    },
    iguard: {
      label: 'iGuard',
      articles: [
        {
          title: 'What is iGuard and what is it for?',
          body: 'iGuard is the iComply endpoint compliance agent. Once installed on the team\'s devices, it monitors in real time: disk encryption, screen lock, active antivirus, operating system version and firewall status. Results appear on the iGuard dashboard with automatic alerts for non-compliant devices.',
        },
        {
          title: 'How to install iGuard on macOS',
          body: '1. Go to iGuard → Install iGuard and generate the token\n2. Download the file for your Mac (Apple Silicon or Intel)\n3. In Terminal, in the folder of the file, paste the commands shown on screen (they already carry the token)\n4. Under "Verify installation", check the last report\n\nmacOS blocks the first run because the file is not signed yet: System Settings → Privacy & Security → "Open Anyway". sudo is not needed.',
        },
        {
          title: 'How to install iGuard on Windows',
          body: '1. Go to iGuard → Install iGuard and generate the token\n2. Download iGuard.exe\n3. Open PowerShell as Administrator, in the folder of the file, and paste the commands shown on screen\n4. The agent sends a report and stays in a daily scheduled task\n\nThe file is not signed yet: SmartScreen may warn on the first run ("More info" → "Run anyway"). If Smart App Control is on (Windows 11), the file is blocked with no option to run it: on that computer the agent can only be installed once the file is signed. Do not turn that protection off to install it.',
        },
        {
          title: 'What does a "Non-Compliant" device mean?',
          body: 'A device is non-compliant when it fails one or more of the following controls (mapped to ISO 27001 A.8.1 and A.8.7):\n• No disk encryption (BitLocker/FileVault)\n• Screen lock inactive or delay > 5 minutes\n• Antivirus not installed or out of date\n• Operating system patches overdue by more than 30 days\n\nThe device owner receives a notification with remediation instructions.',
        },
        {
          title: 'How to remove a device from iGuard',
          body: 'In iGuard, on the device card, choose "Revoke": whatever the agent sends is no longer accepted. To also remove it from the computer:\n• macOS and Linux: ./iguard service uninstall (with sudo if it was installed with sudo), then delete the file and the .iguard folder\n• Windows: .\\iguard.exe service uninstall (PowerShell as Administrator), then delete the file and the .iguard folder',
        },
      ],
    },
    'gdpr-nis2': {
      label: 'GDPR & NIS2',
      articles: [
        {
          title: 'How to manage records of processing activities (ROPA)',
          body: 'In GDPR → ROPA (Record of Processing Activities), create an entry for each processing of personal data. For each activity define: purpose, legal basis (contract, legal obligation, consent, legitimate interest), data categories, retention period and sub-processors. The ROPA is mandatory under Art. 30 GDPR for organisations with ≥250 employees or high-risk processing.',
        },
        {
          title: 'How to carry out a DPIA (Impact Assessment)',
          body: 'When processing is likely to result in a high risk (for example large-scale video surveillance, profiling or sensitive data), the GDPR requires a DPIA before it starts. In GDPR → "DPIAs" tab, click "New DPIA" and describe the processing, necessity, proportionality, risks and measures. With the pencil you change the text and status (Draft, In Review, Completed). With the DPIA Wizard add-on, the "Guided assessment" button on each row takes you step by step to the document to be signed.',
        },
        {
          title: 'Guided DPIA assessment (DPIA Wizard add-on)',
          body: 'In GDPR → DPIAs, create the assessment and click the "Guided assessment" button on the row. There are four steps:\n1. Whether it is mandatory: tick the criteria that apply and justify the decision.\n2. Processing: link the processing activity and describe the processing, necessity, proportionality and the views of data subjects.\n3. Risks: for each risk, assess likelihood and severity before and after the measures.\n4. Opinion and outcome: record the data protection officer\'s opinion and the outcome.\n\nThe application suggests, but the decision is the organisation\'s. If the risk remains high, Article 36 requires consulting the supervisory authority before starting the processing. In "Document" you print or save as PDF for signature. Without the add-on, what has already been recorded remains visible.',
        },
        {
          title: 'How to respond to a data subject access request (DSAR)',
          body: 'In GDPR → "DSAR — Requests" tab, record each request (or receive it through the public form, whose address is shown at the top for copying). The response deadline is calculated from receipt and the list shows how many days are left. You can change the status and note the reply given. With the DSAR Workflows add-on, the "Handle request" button also lets you assign a person responsible, record the identity check, extend the deadline, attach files, reply to the data subject and generate the request dossier.',
        },
        {
          title: 'Extending the deadline and replying to the data subject (DSAR Workflows add-on)',
          body: 'In "Handle request":\n1. Choose the person responsible: they are notified 7 and 3 days before the deadline and when it passes (with no one assigned, administrators are notified).\n2. Record how identity was confirmed, without copying data from the document.\n3. If you need more time, extend by 1 or 2 months, only once, with justification; the data subject must be informed within one month of receipt, by email or by another means that is recorded.\n4. Attach the files (up to 10 MB each) and send the reply by email, after reviewing it, or record the one sent by another means.\n5. In "Dossier" you print or save as PDF the request, the communications, the files and the history.\n\nThe data subject\'s replies to the email reach whoever sent it. A request with recorded communications can no longer be deleted, so that the evidence is kept.',
        },
        {
          title: 'How to map the NIS2 controls in iComply',
          body: 'iComply has the 10 groups of measures of Art. 21 of the NIS2 Directive pre-loaded:\n1. Risk analysis policies\n2. Incident handling\n3. Business continuity\n4. Supply chain security\n5. Security in systems acquisition\n6. Effectiveness assessment\n7. Cyber hygiene and training\n8. Cryptography\n9. HR security and access control\n10. Multi-factor authentication\n\nIn Compliance → NIS2, you can set the status of each measure and add evidence.',
        },
      ],
    },
    'governacao-ia': {
      label: 'AI Governance',
      articles: [
        {
          title: "How to record the organisation's AI systems",
          body: 'In AI Governance → "AI Inventory" tab, click "Add system" and enter the name, vendor, purpose, AI Act risk level and status. In the "AI Risks" and "Impact Assessment" tabs you record risks and impact assessments, linked to the system. With "Open" you view each system\'s record.',
        },
        {
          title: 'Classifying an AI system and maintaining the inventory (AI Inventory add-on)',
          body: 'Open the system record:\n1. Data: complete and correct the information; "Withdraw" removes the system from the inventory in use without deleting anything, and it can be restored.\n2. Classification: answer the questions on prohibited practices (Article 5), Annex I and Annex III, profiling, the Article 6(3) exception and transparency (Article 50). The application suggests a level; the decision is the organisation\'s and, if it differs from the suggestion or uses the exception, it must be justified.\n3. Links: associate ISO/IEC 42001 clauses and controls and impact assessments.\n\nAt the top of the inventory you export to Excel or generate the document to print or save as PDF. Without the add-on, what has already been recorded remains visible.',
        },
      ],
    },
    admin: {
      label: 'Administration',
      articles: [
        {
          title: 'How to know there is a new support request and who answers it',
          body: 'When a user opens a request in Help → Support, the support team immediately receives an email with the summary (subject, organisation, author, category, priority and the beginning of the text) and a button that opens the request ready to be answered. The same happens when the customer replies. Whoever opened the request receives an email when support replies (internal notes are never sent) and when the request is resolved, with a direct link to the request.\n\nNotices go to the address configured in SUPPORT_NOTIFY_EMAIL (for example, the shared support mailbox); if there is none, to users with the Support Agent profile and, failing that, to the platform super administrators. Under Support · Tickets, the menu shows how many requests are awaiting a reply.',
        },
        {
          title: 'What is the Support Agent profile',
          body: 'It is a profile only for handling support requests: it sees all requests, replies, writes internal notes and assigns/closes requests, but has no access to any platform module or to customer data outside the requests. Only a platform super administrator can create it (Settings → Users → Invite → Support Agent), and it only works in the platform organisation — a user created in another organisation with this profile sees nobody\'s requests.',
        },
        {
          title: 'SSO (Single Sign-On)',
          body: 'Signing in with SSO is not available yet. Users sign in with email and password and can turn on two-factor authentication under Settings → Security.',
        },
        {
          title: 'How to enable two-factor authentication (2FA)',
          body: 'Each person enables 2FA in Settings → Security: start the setup, scan the QR code with an authenticator app (Google Authenticator, Authy, 1Password) and confirm with the 6-digit code. 10 recovery codes are shown, only once: keep them away from your phone. Each code works a single time. If 2FA was already on, you can generate the codes on the same screen.',
        },
        {
          title: 'How to customise the public Trust Center',
          body: "In Settings → Trust Center, configure what is publicly visible on your organisation's /trust page: compliance score, active frameworks, approved policies, last audit. You can also set the title, message, colour and contact email. The page is only visible to the public with the Trust Center add-on (€29/month, included in the Enterprise plan); once saved, the link can be shared with customers, partners and auditors. The Administrator, CISO, Compliance Manager and Consultant can configure the Trust Center. With the Risks section on, the page shows totals by level and by status, without identifying any risk.",
        },
        {
          title: 'How to view the audit logs (Audit Trail)',
          body: 'In Settings → Audit Logs, you see the full history of actions: sign-in, creation/editing/deletion of risks, policy approval, report downloads. Each entry includes user, timestamp, IP address and user agent. You can filter by user, action type or period. Logs are immutable and retained for 12 months.',
        },
        {
          title: 'I am locked out: how to recover the account',
          body: 'Forgot your password: use the password recovery option on the sign-in screen. No phone: sign in with a recovery code. Alternatively, an administrator can, in Settings → Users, send you a link to set a new password (valid for 24 hours) or reset 2FA. If no administrator can sign in, contact support. We recommend at least two administrators per organisation.',
        },
        {
          title: 'How to create and activate an automation',
          body: 'In Tools → Automation Engine, create a rule with a trigger, conditions and actions, then save and activate it. Active rules are checked automatically. When you activate, records that already match are left out unless you choose to include them. Each rule acts once per record and the history shows everything that was done. Rules created before are shown as waiting to be activated.',
        },
        {
          title: 'How to manage public links',
          body: 'For intake forms, vendor questionnaires and auditor access, whoever manages them can copy the link, generate a new one (the previous one stops working), disable it, enable it again and set an expiry date. Read-only users do not see the link.',
        },
      ],
    },
    vulnerabilidades: {
      label: 'Vulnerabilities',
      articles: [
        {
          title: 'How to record a vulnerability and track the deadline (Vulnerability Tracking add-on)',
          body: 'In Vulnerabilities, click "New vulnerability" and enter the title, the affected asset and the severity (or just the CVSS score, and the severity follows the CVSS scale). The deadline is calculated from the detection date using the number of days your organisation set in "Deadlines" (initially: critical 7, high 30, medium 90, low 180; informational ones have no deadline). You can set a deadline by hand. Changing the number of days does not alter deadlines already set. Every day, the person responsible (or the administrators, when there is none) receives a summary of what is overdue or due within 3 days; the email contains only references and dates.',
        },
        {
          title: "How to import a scanning tool's CSV",
          body: 'In Vulnerabilities → "Import CSV", choose the file (Nessus, Qualys, OpenVAS, Defender or hand-made; up to 5000 rows and 5 MB). Confirm the columns and see what is going to happen before saving. A later import recognises what is already recorded (same identifier, asset and port) and does not duplicate it or change what you decided; anything marked as fixed that shows up again is reopened with a new deadline. Right after an import you can undo it: only the records nobody has touched are removed.',
        },
        {
          title: 'How to demonstrate remediation to an auditor',
          body: 'To close a vulnerability, choose the status "Fixed", "Risk accepted" or "False positive" and write the justification; risk acceptance asks for a date on which to review it again. On each record you can link a risk and evidence and add notes, and the history shows who changed what and when. "Report (PDF)" summarises the situation, deadline compliance, what is overdue and the accepted risks; "Export CSV" takes the full register. Without the add-on, what has already been recorded remains visible and can be exported as CSV.',
        },
      ],
    },
    fria: {
      label: 'Fundamental rights (FRIA)',
      articles: [
        {
          title: 'When the fundamental rights impact assessment is required (Article 27)',
          body: 'Article 27 of the AI Act requires the assessment, before the first use of a high-risk system listed in Annex III, from bodies governed by public law, private entities providing public services and, whoever they are, those using creditworthiness assessment systems or risk assessment and pricing systems in life and health insurance (Annex III, point 5(b) and (c)). Critical infrastructure systems (point 2) are excluded. It applies from 2 December 2027. In each assessment, the "Scoping" step shows the result according to what you enter; the decision is the organisation\'s.',
        },
        {
          title: 'How to carry out an assessment (FRIA Engine add-on)',
          body: 'In AI Governance → "FRIA · Fundamental rights", click "New assessment" and, if it exists, choose the system from the inventory (the purpose, oversight and domain are brought over for you to check). Go through the steps: scoping, use, affected persons, risks, oversight and response, conclusion. You can save halfway through. In the "Approval" step you see what is missing; on approval, a copy of the version is saved with your name and the date.',
        },
        {
          title: 'Notification, review and document',
          body: 'After approval, record in the "Approval" step the date, the authority and the notification reference, or the reason for exemption. iComply does not send anything to the authority and the PDF does not replace the AI Office questionnaire template. When something changes, open a new revision and write down what changed: the approved version remains available. Set the next review and whoever is following it receives an alert 30 days before and another if the date passes. Without the add-on, what was recorded remains visible and can be downloaded as PDF.',
        },
      ],
    },
    'rotulagem-ia': {
      label: 'AI labelling',
      articles: [
        {
          title: 'What Article 50 asks, and of whom',
          body: 'Since 2 August 2026, whoever provides a system that generates content marks it in a machine-readable format; whoever uses AI under their authority discloses deep fakes in images, audio or video, and texts published to inform the public on matters of public interest. People talking to an assistant must know it is AI, and people exposed to emotion recognition or biometric categorisation are informed. Earlier images, audio and video are not labelled retroactively; a text published from that date counts, even if written before.',
        },
        {
          title: 'How to record and decide on content (AI Labelling add-on)',
          body: 'In AI Governance → "AI labelling", click "New content", write the title and choose the format. In the "Questions" step say what AI did and your organisation’s role; further questions appear according to your answers and the result updates as you go. In "Treatment" confirm whether you label, write the notice (or use the policy wording), say where it appears and, if you provide the system, the technical marking. Click "Save". The application suggests; the organisation decides.',
        },
        {
          title: 'Approve, publish, check and correct',
          body: 'The "Approval and publication" step shows what is missing. Approving keeps a copy of the version with the approver’s name and date, available as a PDF. Then record where and when you published. In "Checks" record sample checks and reported failures, with what was found, the impact, the cause and the correction; a failure stays open until it is closed with its correction. The person responsible is alerted 7 days before the next check and again if it passes. To change approved content, open a new version: the creation date, human review and the confirmations have to be filled in again, and the published version is still checked until you publish the new one or withdraw it. If someone else changes the record while you have it open, you are asked to review it before saving or approving.',
        },
        {
          title: 'Labelling policy, label kit and images',
          body: 'In the "Policy" tab say who holds editorial responsibility, how decisions are made and approved, how often checks happen and the approved wording in four languages; download it as a PDF. In "Guide and label kit" copy captions, notes, web page code and spoken notice scripts; put the official EU icon (or “AI” with words in your language) in a corner of an image (the file does not leave your computer) and check whether a file already carries traces of marking. The application does not detect whether content was made by AI and does not embed watermarks.',
        },
        {
          title: 'Team training: a 30-minute session',
          body: 'For those who create, review or publish content. 1) 5 min: the four duties of Article 50 and the date of 2 August 2026. 2) 10 min: three real cases from your organisation classified together (a generated image, a public interest text, content that needs no label). 3) 5 min: what counts as human review — checking facts and being able to change or reject; fixing spelling does not count. 4) 5 min: where to put the notice on images, video, audio and text, and accessibility. 5) 5 min: whom to tell about a failure. Check questions: can an invented person who looks real be a deep fake? (yes); does a text reviewed only for spelling escape the notice? (no); can the notice be only in the metadata? (no). Record attendance and date in the policy, under "Awareness and training". The full course, with a test, is in the Training Centre.',
        },
        {
          title: 'Practical examples',
          body: 'Generated image of a person or place that looks real: label it. Obviously unreal illustration: not a deep fake. Photo of the real product on an AI-made background, without misleading about the product: not a deep fake. Public interest news or statement written by AI without review: state that it was AI-generated; with substantive review and editorial responsibility: exempt. Product description without health, safety or sustainability claims: no duty to label. AI translation of a public interest text: needs human review or a notice. Intimate content without consent: prohibited, labelled or not.',
        },
      ],
    },
    'monitorizacao-regulatoria': {
      label: 'Regulatory updates',
      articles: [
        {
          title: 'Where the publications come from (Regulatory Monitoring add-on)',
          body: 'With the add-on, iComply reads official sources from Portugal and the European Union three times a day (Diário da República, CNPD, CNCS, EUR-Lex, EDPB, European authorities and others) and, if you choose them, from Spain, France, the United Kingdom, Italy and the OECD. Topics are assigned automatically from words in the title and summary. The text is not rewritten: “View source” opens the original. Coverage is not exhaustive and some authorities do not allow automated reading.',
        },
        {
          title: 'Choosing topics, sources and alerts',
          body: 'In Regulatory Updates, click “What to follow”, tick the topics and sources and, if you want, the daily alert to administrators (email and notification). Until a choice is saved, all topics are followed in Portuguese and European Union sources. Each source shows when it was read and whether the last reading failed.',
        },
        {
          title: 'Turning a publication into a change or a task',
          body: 'On each publication, “Register as a change” creates an entry in the regulatory change register; “Create task” asks for the project, assignee and due date. If the add-on ends, what you registered stays visible, as do the entries that already existed.',
        },
      ],
    },
    api: {
      label: 'API & Integrations',
      articles: [
        {
          title: 'How to create an API key (API Access add-on)',
          body: 'An administrator opens the menu under their name → API (or Settings → API Keys) → "New key", gives it a name, chooses only the permissions needed and, if wanted, an expiry date and a limit of requests per minute. The key is shown only once: copy it and store it securely. In requests, send it in the X-API-Key header. Each key only gives access to the /integration routes. You can see the latest requests and revoke the key at any time. Without the add-on, keys cannot be created and existing ones stop working.',
        },
        {
          title: 'Where is the REST API documentation?',
          body: 'The full documentation with all endpoints, parameters and examples is available at /docs/api inside iComply. The examples for connecting other systems (API keys and webhook signature verification) are at the top of that page. The interactive Swagger documentation lets you test endpoints directly in the browser.',
        },
        {
          title: 'How to integrate evidence automatically (GitHub, AWS, Azure)',
          body: 'In Settings → Integrations → New Integration, select the provider:\n• GitHub — imports repository audit logs\n• AWS CloudTrail — imports AWS activity logs\n• Azure AD — imports authentication and access logs\n• GCP Audit — imports Google Cloud activity logs\n\nConfigure the credentials for each provider and set the synchronisation frequency (hourly, daily). Evidence is imported automatically and linked to the corresponding controls.',
        },
        {
          title: 'How to configure webhooks for external notifications',
          body: 'In Settings → Webhooks, register the destination address (public, http or https) and choose the events: risks, tasks, corrective actions, evidence, audits, vendors, policies, GDPR and incidents. Sending requires the API Access add-on. Each request is a JSON POST, signed with the webhook secret (copy button in the list). If the destination fails, we try again after 1 min, 5 min, 30 min, 2 h and 12 h; after 10 consecutive undelivered events the webhook is paused. Overdue and expiring-evidence events are sent once a day. Excel imports do not generate events. The body is in the iComply format: for Slack, Teams or Jira you need an intermediate step that converts it.',
        },
      ],
    },
  },
};

export default text;
