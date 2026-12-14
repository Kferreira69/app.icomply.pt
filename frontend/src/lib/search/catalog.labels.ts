// Words the global search itself writes on a result, in each language of the app.

export interface SearchLabels {
  /** Badge of the built-in results. */
  types: { page: string; video: string; help: string; faq: string; guide: string };
  guideSubtitle: string;
  /** Extra words that bring up the Academy videos. */
  videoKind: string;
  /** Shown instead of the duration while a video has no recording. */
  videoSoon: string;
  /** "Found in …", by field of the built-in results. */
  fields: Record<string, string>;
  /** Words to ignore that the engine (./text) only knows for Portuguese and English. */
  stopWords: string[];
  /**
   * The server (GET /search) writes its labels in Portuguese; these translate them.
   * Absent for Portuguese. `matched` and `words` are keyed by the Portuguese text.
   */
  server?: {
    types: Record<string, string>;
    matched: Record<string, string>;
    words: Record<string, string>;
    clause: string;
  };
}

const pt: SearchLabels = {
  types: { page: 'Página', video: 'Vídeo · Academia', help: 'Ajuda', faq: 'Pergunta frequente', guide: 'Guia da página' },
  guideSubtitle: 'Como usar este módulo',
  videoKind: 'vídeo tutorial academia',
  videoSoon: 'Em breve',
  fields: {
    keywords: 'palavras-chave', aliases: 'palavras-chave', group: 'menu', topics: 'tópicos', category: 'categoria',
    description: 'descrição', body: 'conteúdo', kind: 'tipo', sections: 'conteúdo', tips: 'dicas',
  },
  stopWords: [],
};

const en: SearchLabels = {
  types: { page: 'Page', video: 'Video · Academy', help: 'Help', faq: 'FAQ', guide: 'Page guide' },
  guideSubtitle: 'How to use this module',
  videoKind: 'video tutorial academy training',
  videoSoon: 'Coming soon',
  fields: {
    keywords: 'keywords', aliases: 'keywords', group: 'menu', topics: 'topics', category: 'category',
    description: 'description', body: 'content', kind: 'type', sections: 'content', tips: 'tips',
  },
  stopWords: [],
  server: {
    types: {
      policy: 'Policy', 'policy-attachment': 'Policy attachment', 'quality-document': 'Document (ISO)', task: 'Task',
      risk: 'Risk', evidence: 'Evidence', project: 'Project', audit: 'Audit', finding: 'Audit finding',
      capa: 'Corrective action (CAPA)', 'capa-record': 'CAPA (Quality)', 'non-conformance': 'Nonconformity',
      vendor: 'Vendor', 'unified-control': 'Unified control', ropa: 'Processing activity (ROPA)',
      dpia: 'Impact assessment (DPIA)', 'regulatory-change': 'Regulatory change', 'ai-system': 'AI system',
      'hr-training': 'Training (HR)', 'whistleblow-training': 'Training (Whistleblowing channel)',
      'bcp-plan': 'Continuity plan', 'itsm-incident': 'IT incident', 'aml-case': 'AML/KYC case',
      'standard-requirement': 'Standard requirement', 'environmental-requirement': 'ISO 14001 requirement',
      'environmental-aspect': 'Environmental aspect', 'environmental-objective': 'Environmental objective',
      'environmental-obligation': 'Legal requirement (environment)', report: 'Report',
    },
    matched: {
      'título': 'title', 'código': 'code', etiquetas: 'tags', ficheiro: 'file', categoria: 'category',
      detalhe: 'details', 'descrição': 'description', nota: 'note', 'conteúdo': 'content',
    },
    words: {
      Rascunho: 'Draft', 'Em revisão': 'In review', Aprovado: 'Approved', Arquivado: 'Archived', Obsoleto: 'Obsolete',
      'A fazer': 'To do', 'Em curso': 'In progress', 'Concluída': 'Done', Cancelada: 'Cancelled', Aberto: 'Open',
      Fechado: 'Closed', Planeado: 'Planned', 'Concluído': 'Completed', Ativo: 'Active', 'Política': 'Policy',
      Significativo: 'Significant',
    },
    clause: 'Clause',
  },
};

const es: SearchLabels = {
  types: { page: 'Página', video: 'Vídeo · Academia', help: 'Ayuda', faq: 'Pregunta frecuente', guide: 'Guía de la página' },
  guideSubtitle: 'Cómo usar este módulo',
  videoKind: 'vídeo tutorial academia formación',
  videoSoon: 'Próximamente',
  fields: {
    keywords: 'palabras clave', aliases: 'palabras clave', group: 'menú', topics: 'temas', category: 'categoría',
    description: 'descripción', body: 'contenido', kind: 'tipo', sections: 'contenido', tips: 'consejos',
  },
  stopWords: ['el', 'la', 'los', 'las', 'del', 'al', 'un', 'una', 'unos', 'unas', 'en', 'con', 'sin', 'por', 'para',
    'que', 'como', 'es', 'se', 'su', 'mi', 'lo', 'de'],
  server: {
    types: {
      policy: 'Política', 'policy-attachment': 'Adjunto de política', 'quality-document': 'Documento (ISO)', task: 'Tarea',
      risk: 'Riesgo', evidence: 'Evidencia', project: 'Proyecto', audit: 'Auditoría', finding: 'Hallazgo de auditoría',
      capa: 'Acción correctiva (CAPA)', 'capa-record': 'CAPA (Calidad)', 'non-conformance': 'No conformidad',
      vendor: 'Proveedor', 'unified-control': 'Control unificado', ropa: 'Tratamiento de datos (ROPA)',
      dpia: 'Evaluación de impacto (EIPD)', 'regulatory-change': 'Cambio regulatorio', 'ai-system': 'Sistema de IA',
      'hr-training': 'Formación (RR. HH.)', 'whistleblow-training': 'Formación (Canal de denuncias)',
      'bcp-plan': 'Plan de continuidad', 'itsm-incident': 'Incidente de TI', 'aml-case': 'Caso AML/KYC',
      'standard-requirement': 'Requisito de norma', 'environmental-requirement': 'Requisito ISO 14001',
      'environmental-aspect': 'Aspecto ambiental', 'environmental-objective': 'Objetivo ambiental',
      'environmental-obligation': 'Requisito legal (medio ambiente)', report: 'Informe',
    },
    matched: {
      'título': 'título', 'código': 'código', etiquetas: 'etiquetas', ficheiro: 'archivo', categoria: 'categoría',
      detalhe: 'detalle', 'descrição': 'descripción', nota: 'nota', 'conteúdo': 'contenido',
    },
    words: {
      Rascunho: 'Borrador', 'Em revisão': 'En revisión', Aprovado: 'Aprobado', Arquivado: 'Archivado', Obsoleto: 'Obsoleto',
      'A fazer': 'Por hacer', 'Em curso': 'En curso', 'Concluída': 'Completada', Cancelada: 'Cancelada', Aberto: 'Abierto',
      Fechado: 'Cerrado', Planeado: 'Planificado', 'Concluído': 'Completado', Ativo: 'Activo', 'Política': 'Política',
      Significativo: 'Significativo',
    },
    clause: 'Cláusula',
  },
};

const fr: SearchLabels = {
  types: { page: 'Page', video: 'Vidéo · Académie', help: 'Aide', faq: 'Question fréquente', guide: 'Guide de la page' },
  guideSubtitle: 'Comment utiliser ce module',
  videoKind: 'vidéo tutoriel académie formation',
  videoSoon: 'Bientôt disponible',
  fields: {
    keywords: 'mots-clés', aliases: 'mots-clés', group: 'menu', topics: 'sujets', category: 'catégorie',
    description: 'description', body: 'contenu', kind: 'type', sections: 'contenu', tips: 'conseils',
  },
  stopWords: ['le', 'la', 'les', 'des', 'du', 'un', 'une', 'et', 'en', 'au', 'aux', 'pour', 'par', 'avec', 'sans',
    'que', 'qui', 'comment', 'dans', 'sur', 'mon', 'ma', 'mes', 'est', 'ce', 'de'],
  server: {
    types: {
      policy: 'Politique', 'policy-attachment': 'Pièce jointe de politique', 'quality-document': 'Document (ISO)',
      task: 'Tâche', risk: 'Risque', evidence: 'Preuve', project: 'Projet', audit: 'Audit', finding: 'Constat d’audit',
      capa: 'Action corrective (CAPA)', 'capa-record': 'CAPA (Qualité)', 'non-conformance': 'Non-conformité',
      vendor: 'Fournisseur', 'unified-control': 'Contrôle unifié', ropa: 'Traitement de données (ROPA)',
      dpia: 'Analyse d’impact (AIPD)', 'regulatory-change': 'Évolution réglementaire', 'ai-system': 'Système d’IA',
      'hr-training': 'Formation (RH)', 'whistleblow-training': 'Formation (Canal de signalement)',
      'bcp-plan': 'Plan de continuité', 'itsm-incident': 'Incident informatique', 'aml-case': 'Dossier AML/KYC',
      'standard-requirement': 'Exigence de norme', 'environmental-requirement': 'Exigence ISO 14001',
      'environmental-aspect': 'Aspect environnemental', 'environmental-objective': 'Objectif environnemental',
      'environmental-obligation': 'Exigence légale (environnement)', report: 'Rapport',
    },
    matched: {
      'título': 'titre', 'código': 'code', etiquetas: 'étiquettes', ficheiro: 'fichier', categoria: 'catégorie',
      detalhe: 'détail', 'descrição': 'description', nota: 'note', 'conteúdo': 'contenu',
    },
    words: {
      Rascunho: 'Brouillon', 'Em revisão': 'En revue', Aprovado: 'Approuvé', Arquivado: 'Archivé', Obsoleto: 'Obsolète',
      'A fazer': 'À faire', 'Em curso': 'En cours', 'Concluída': 'Terminée', Cancelada: 'Annulée', Aberto: 'Ouvert',
      Fechado: 'Fermé', Planeado: 'Planifié', 'Concluído': 'Terminé', Ativo: 'Actif', 'Política': 'Politique',
      Significativo: 'Significatif',
    },
    clause: 'Clause',
  },
};

const LABELS: Record<string, SearchLabels> = { pt, en, es, fr };

export const getSearchLabels = (locale: string): SearchLabels => LABELS[locale] ?? pt;
