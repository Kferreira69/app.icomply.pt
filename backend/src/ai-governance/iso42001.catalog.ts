/**
 * ISO/IEC 42001:2023 — clause codes and Annex A control codes with short titles (38 controls). No text of the
 * standard is reproduced here. Checked against public summaries on 2026-12-02; the licensed standard prevails.
 */
export const CATALOG_VERSION = '2023';

export interface CatalogItem { controlCode: string; clause: string; title: string }

const group = (clause: string, items: [string, string][]): CatalogItem[] =>
  items.map(([controlCode, title]) => ({ controlCode, clause, title }));

export const ISO_42001_CATALOG: CatalogItem[] = [
  ...group('4 Context', [
    ['4.1', 'Understanding the organization and its context'],
    ['4.2', 'Understanding the needs and expectations of interested parties'],
    ['4.3', 'Determining the scope of the AI management system'],
    ['4.4', 'AI management system'],
  ]),
  ...group('5 Leadership', [
    ['5.1', 'Leadership and commitment'],
    ['5.2', 'AI policy'],
    ['5.3', 'Roles, responsibilities and authorities'],
  ]),
  ...group('6 Planning', [
    ['6.1', 'Actions to address risks and opportunities'],
    ['6.1.1', 'General'],
    ['6.1.2', 'AI risk assessment'],
    ['6.1.3', 'AI risk treatment'],
    ['6.1.4', 'AI system impact assessment'],
    ['6.2', 'AI objectives and planning to achieve them'],
    ['6.3', 'Planning of changes'],
  ]),
  ...group('7 Support', [
    ['7.1', 'Resources'],
    ['7.2', 'Competence'],
    ['7.3', 'Awareness'],
    ['7.4', 'Communication'],
    ['7.5', 'Documented information'],
  ]),
  ...group('8 Operation', [
    ['8.1', 'Operational planning and control'],
    ['8.2', 'AI risk assessment'],
    ['8.3', 'AI risk treatment'],
    ['8.4', 'AI system impact assessment'],
  ]),
  ...group('9 Evaluation', [
    ['9.1', 'Monitoring, measurement, analysis and evaluation'],
    ['9.2', 'Internal audit'],
    ['9.3', 'Management review'],
  ]),
  ...group('10 Improvement', [
    ['10.1', 'Continual improvement'],
    ['10.2', 'Nonconformity and corrective action'],
  ]),
  ...group('A.2 Policies related to AI', [
    ['A.2.2', 'AI policy'],
    ['A.2.3', 'Alignment with other organizational policies'],
    ['A.2.4', 'Review of the AI policy'],
  ]),
  ...group('A.3 Internal organization', [
    ['A.3.2', 'AI roles and responsibilities'],
    ['A.3.3', 'Reporting of concerns'],
  ]),
  ...group('A.4 Resources for AI systems', [
    ['A.4.2', 'Resource documentation'],
    ['A.4.3', 'Data resources'],
    ['A.4.4', 'Tooling resources'],
    ['A.4.5', 'System and computing resources'],
    ['A.4.6', 'Human resources'],
  ]),
  ...group('A.5 Assessing impacts of AI systems', [
    ['A.5.2', 'AI system impact assessment process'],
    ['A.5.3', 'Documentation of AI system impact assessments'],
    ['A.5.4', 'Assessing AI system impact on individuals or groups of individuals'],
    ['A.5.5', 'Assessing societal impacts of AI systems'],
  ]),
  ...group('A.6 AI system life cycle', [
    ['A.6.1.2', 'Objectives for responsible development of AI systems'],
    ['A.6.1.3', 'Processes for responsible AI system design and development'],
    ['A.6.2.2', 'AI system requirements and specification'],
    ['A.6.2.3', 'Documentation of AI system design and development'],
    ['A.6.2.4', 'AI system verification and validation'],
    ['A.6.2.5', 'AI system deployment'],
    ['A.6.2.6', 'AI system operation and monitoring'],
    ['A.6.2.7', 'AI system technical documentation'],
    ['A.6.2.8', 'AI system recording of event logs'],
  ]),
  ...group('A.7 Data for AI systems', [
    ['A.7.2', 'Data for development and enhancement of AI systems'],
    ['A.7.3', 'Acquisition of data'],
    ['A.7.4', 'Quality of data for AI systems'],
    ['A.7.5', 'Data provenance'],
    ['A.7.6', 'Data preparation'],
  ]),
  ...group('A.8 Information for interested parties', [
    ['A.8.2', 'System documentation and information for users'],
    ['A.8.3', 'External reporting'],
    ['A.8.4', 'Communication of incidents'],
    ['A.8.5', 'Information for interested parties'],
  ]),
  ...group('A.9 Use of AI systems', [
    ['A.9.2', 'Processes for responsible use of AI systems'],
    ['A.9.3', 'Objectives for responsible use of AI systems'],
    ['A.9.4', 'Intended use of the AI system'],
  ]),
  ...group('A.10 Third-party and customer relationships', [
    ['A.10.2', 'Allocating responsibilities'],
    ['A.10.3', 'Suppliers'],
    ['A.10.4', 'Customers'],
  ]),
];

/** Codes of the previous list that meant the same thing as today: their rows are kept as they are. */
export const SAME_MEANING = new Set([
  '4.1', '4.2', '4.3', '4.4', '5.1', '5.2', '5.3', '6.1', '6.1.1', '6.1.2', '6.1.3', '6.2',
  '7.1', '7.2', '7.3', '7.4', '7.5', '8.1', '8.2', '8.3', '8.4', '9.1', '9.2', '9.3', '10.1', '10.2', 'A.2.2',
]);

/** Previous codes that did not match the standard → where what was written in them belongs (null: nowhere). */
export const MOVED_TO: Record<string, string | null> = {
  '8.5': 'A.6.1.3', '8.6': 'A.6.2.7', '8.7': 'A.7.2',
  'A.2.3': 'A.3.2', 'A.2.4': 'A.3.2',
  'A.3.1': 'A.5.2', 'A.3.2': '6.1.2',
  'A.4.1': 'A.9.4', 'A.4.2': 'A.6.2.2',
  'A.5.1': 'A.7.2', 'A.5.2': 'A.7.3', 'A.5.3': 'A.7.6',
  'A.6.1': 'A.6.1.3', 'A.6.2': 'A.6.2.4', 'A.6.2.3': 'A.9.2',
  'A.7.1': 'A.10.3',
  'A.8.1': 'A.9.2', 'A.8.2': 'A.9.2',
  'A.9.1': 'A.6.2.6', 'A.9.2': 'A.8.4', 'A.9.3': '6.3',
  'A.10.1': null,
};
