// Spanish (Spain) text of the Academy videos. Same ids as academy-videos.ts.
import type { AcademyText } from './academy-videos';

const text: AcademyText = {
  categories: {
    'Introdução': 'Introducción', 'Riscos': 'Riesgos', 'Documentos': 'Documentos', 'Auditorias': 'Auditorías', 'RGPD': 'RGPD',
    'Tarefas': 'Tareas', 'Evidências': 'Evidencias', 'NIS2': 'NIS2', 'ISO 27001': 'ISO 27001', 'Dashboard': 'Panel de control',
    'Automações': 'Automatizaciones', 'Formação': 'Formación', 'iGuard': 'iGuard', 'Integrações': 'Integraciones', 'DORA': 'DORA',
    'Administração': 'Administración', 'Inteligência Regulatória': 'Inteligencia regulatoria', 'Relatórios': 'Informes',
  },
  levels: { 'Iniciante': 'Principiante', 'Intermédio': 'Intermedio', 'Avançado': 'Avanzado' },
  videos: {
    v01: {
      title: 'Primeros pasos con iComply',
      description: 'Visión general de la plataforma, navegación, configuración inicial de la organización y creación del primer usuario.',
      topics: ['Panel de control', 'Perfil', 'Organización'],
    },
    v02: {
      title: 'Gestión de riesgos — Crear y evaluar riesgos',
      description: 'Cómo crear riesgos, definir probabilidad e impacto, asignar responsables y supervisar el mapa de riesgos.',
      topics: ['Registro de riesgos', 'Mapa de calor', 'Evaluación'],
    },
    v03: {
      title: 'Gestión de riesgos — Tratamiento y planes de acción',
      description: 'Definir estrategias de tratamiento (aceptar, mitigar, transferir, eliminar) y crear los planes de acción asociados.',
      topics: ['Tratamiento', 'CAPA', 'Seguimiento'],
    },
    v04: {
      title: 'Gestión documental — Políticas y procedimientos',
      description: 'Crear, versionar y publicar políticas. Gestionar el ciclo de revisión y obtener aprobaciones.',
      topics: ['Políticas', 'Versiones', 'Aprobaciones'],
    },
    v05: {
      title: 'Auditorías internas — Planificación y ejecución',
      description: 'Crear un plan de auditoría, asignar auditores, registrar hallazgos y emitir el informe final.',
      topics: ['Plan de auditoría', 'Hallazgos', 'Informe'],
    },
    v06: {
      title: 'RGPD — Registro de actividades y evaluaciones de impacto (DPIA)',
      description: 'Registrar actividades de tratamiento, gestionar solicitudes de los interesados y realizar evaluaciones de impacto.',
      topics: ['ROPA', 'DPIA', 'Solicitudes de los interesados'],
    },
    v07: {
      title: 'Gestión de tareas y dependencias',
      description: 'Crear tareas, definir dependencias y usar la vista Kanban y el Gantt para seguir el avance.',
      topics: ['Kanban', 'Gantt', 'Dependencias'],
    },
    v08: {
      title: 'Gestión de evidencias y recogida automática',
      description: 'Subir evidencias manualmente, configurar integraciones automáticas y mapear evidencias a controles.',
      topics: ['Carga', 'Integraciones', 'Controles'],
    },
    v09: {
      title: 'Cumplimiento NIS2 — Del diagnóstico a la implantación',
      description: 'Realizar el diagnóstico NIS2, priorizar requisitos y seguir el plan de implantación.',
      topics: ['Diagnóstico', 'Requisitos', 'Informe NIS2'],
    },
    v10: {
      title: 'ISO 27001 — Gestión de controles y Declaración de Aplicabilidad',
      description: 'Gestionar los controles del Anexo A, documentar la Declaración de Aplicabilidad (SoA) y preparar la auditoría.',
      topics: ['SoA', 'Anexo A', 'Auditoría de certificación'],
    },
    v11: {
      title: 'Panel ejecutivo — Personalizar e interpretar métricas',
      description: 'Configurar widgets, interpretar los indicadores clave y compartir informes con la alta dirección.',
      topics: ['Widgets', 'KPI', 'Informes'],
    },
    v12: {
      title: 'Motor de automatizaciones — Crear flujos de trabajo',
      description: 'Crear reglas de automatización basadas en eventos, condiciones y acciones para reducir el trabajo manual.',
      topics: ['Reglas', 'Disparadores', 'Acciones automáticas'],
    },
    v13: {
      title: 'Portal de auditores externos — Colaboración segura',
      description: 'Configurar el portal de auditores externos, compartir evidencias y gestionar accesos temporales.',
      topics: ['Portal externo', 'Compartición', 'Accesos'],
    },
    v14: {
      title: 'Formación de empleados — Módulos y cuestionarios',
      description: 'Crear módulos de formación, asignarlos a los empleados y supervisar el porcentaje de finalización.',
      topics: ['Módulos', 'Cuestionarios', 'Certificados'],
    },
    v15: {
      title: 'iGuard — Supervisión de dispositivos',
      description: 'Instalar el agente iGuard, interpretar la puntuación de cumplimiento de los dispositivos y gestionar alertas.',
      topics: ['Instalación', 'Puntuación', 'Alertas'],
    },
    v16: {
      title: 'Integration Hub — Conectar herramientas externas',
      description: 'Configurar integraciones con IAM, HRIS, MDM y otras herramientas mediante Truto.',
      topics: ['Truto', 'IAM', 'HRIS', 'MDM'],
    },
    v17: {
      title: 'DORA — Registro de información e incidentes TIC',
      description: 'Cumplimentar el Registro de Información DORA, notificar incidentes TIC y gestionar proveedores críticos.',
      topics: ['RoI', 'Incidentes TIC', 'Terceros críticos'],
    },
    v18: {
      title: 'Gestión de usuarios, roles y permisos',
      description: 'Crear usuarios, definir roles (RBAC), gestionar invitaciones y configurar SSO.',
      topics: ['RBAC', 'Invitaciones', 'SSO'],
    },
    v19: {
      title: 'Inteligencia regulatoria — Seguir los cambios normativos',
      description: 'Usar el feed regulatorio para vigilar nuevas normativas y evaluar su impacto.',
      topics: ['Feed', 'Alertas', 'Impacto'],
    },
    v20: {
      title: 'Informes para el órgano de dirección',
      description: 'Generar informes ejecutivos, preparar actas de dirección y documentar las decisiones del Consejo.',
      topics: ['Board reports', 'Actas', 'KPI ejecutivos'],
    },
  },
};

export default text;
