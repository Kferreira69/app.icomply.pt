// Spanish (Spain) contextual help. Same keys as helpContent.ts.
import type { HelpContent } from './helpContent';

const content: Record<string, HelpContent> = {
  dashboard: {
    title: 'Panel principal',
    description:
      'El panel principal ofrece una visión general del estado de cumplimiento de su organización. Aquí encontrará métricas clave, alertas y accesos directos a las áreas más importantes.',
    sections: [
      {
        heading: 'Puntuación de cumplimiento',
        text: 'El anillo de puntuación muestra el porcentaje global de cumplimiento, calculado a partir de los controles activos, las políticas aprobadas y los riesgos mitigados. Una puntuación superior al 80 % indica un buen nivel de cumplimiento.',
      },
      {
        heading: 'KPI y alertas',
        text: 'Las tarjetas de KPI muestran métricas en tiempo real, como tareas atrasadas, riesgos abiertos y evidencias pendientes. Las alertas de cumplimiento destacan las situaciones críticas que requieren atención inmediata.',
      },
      {
        heading: 'Actividad reciente',
        text: 'El registro de actividad recoge todas las acciones realizadas por los miembros del equipo. Utilícelo para seguir los cambios recientes y mantener la trazabilidad de las operaciones.',
      },
    ],
    tips: [
      'Haga clic en cualquier KPI para ir directamente a la sección correspondiente.',
      'Revise las alertas de cumplimiento a diario para no perder plazos críticos.',
      'La puntuación de madurez muestra la evolución del programa de cumplimiento por dominio.',
      'Use las acciones rápidas para registrar nuevos riesgos o políticas sin salir del panel.',
    ],
  },

  risks: {
    title: 'Gestión de riesgos',
    description:
      'El módulo de riesgos permite identificar, evaluar y tratar los riesgos de la organización. Utilice la matriz de riesgos para visualizar la distribución por probabilidad e impacto.',
    sections: [
      {
        heading: 'Registro y evaluación',
        text: 'Cada riesgo se clasifica por probabilidad (de Raro a Casi seguro) e impacto (de Insignificante a Catastrófico). La puntuación inherente es el producto de estos dos factores, con un máximo de 25 puntos.',
      },
      {
        heading: 'Plan de tratamiento',
        text: 'Tras la evaluación, defina una estrategia de tratamiento: Mitigar, Aceptar, Transferir o Evitar. La puntuación residual debe registrarse después de implantar los controles y refleja el riesgo remanente.',
      },
      {
        heading: 'Mapa de calor',
        text: 'La vista de mapa de calor organiza los riesgos en una cuadrícula 5×5 por probabilidad e impacto. Las celdas rojas indican riesgos críticos que deben priorizarse de inmediato.',
      },
    ],
    tips: [
      'Los riesgos con puntuación superior a 20 se consideran Críticos y requieren un plan de tratamiento inmediato.',
      'Use la pestaña "Historial" para seguir la evolución de la puntuación del riesgo a lo largo del tiempo.',
      'Vincule los riesgos a proyectos y tareas para garantizar una trazabilidad completa.',
      'Revise periódicamente los riesgos Aceptados para comprobar que el apetito de riesgo sigue siendo adecuado.',
    ],
  },

  projects: {
    title: 'Proyectos',
    description:
      'El módulo de proyectos organiza el trabajo de cumplimiento en iniciativas estructuradas con plazos, responsables y tareas asociadas.',
    sections: [
      {
        heading: 'Creación y gestión',
        text: 'Cada proyecto define un alcance, las fechas de inicio y fin y un responsable principal. Los proyectos agrupan tareas relacionadas y permiten seguir el avance global de una iniciativa de cumplimiento.',
      },
      {
        heading: 'Seguimiento del avance',
        text: 'El avance se calcula automáticamente según el número de tareas completadas respecto al total. Los proyectos atrasados se señalan para garantizar que se respetan los plazos.',
      },
      {
        heading: 'Colaboración y responsabilidad',
        text: 'Asigne miembros del equipo a proyectos concretos para garantizar una responsabilidad clara. Cada miembro puede ver sus tareas en el panel principal mediante el widget "Mi trabajo".',
      },
    ],
    tips: [
      'Divida los proyectos grandes en fases con tareas concretas y plazos realistas.',
      'Asocie evidencias directamente a los proyectos para facilitar futuras auditorías.',
      'Use el Gantt para tener una visión temporal de las iniciativas en curso.',
    ],
  },

  tasks: {
    title: 'Tareas',
    description:
      'El módulo de tareas centraliza el trabajo operativo de cumplimiento. Gestione las tareas en vista de lista o tablero Kanban y siga los plazos y responsables.',
    sections: [
      {
        heading: 'Vista de lista y Kanban',
        text: 'Alterne entre la vista de lista, para filtrar y ordenar tareas, y el tablero Kanban, para una visión gráfica del flujo de trabajo por estado. El Kanban permite arrastrar y soltar para mover tareas entre columnas.',
      },
      {
        heading: 'Estados y prioridades',
        text: 'Las tareas pasan por los estados: Por hacer, En curso, En revisión, Completada y Cancelada. La prioridad (de Baja a Crítica) define la urgencia. Las tareas atrasadas se señalan automáticamente en rojo.',
      },
      {
        heading: 'Panel de detalle',
        text: 'Haga clic en el título de una tarea para abrir el panel de detalle, donde puede añadir comentarios, crear subtareas y consultar el historial de cambios. Esto facilita la colaboración del equipo.',
      },
    ],
    tips: [
      'Las tareas en rojo están atrasadas: priorice su resolución.',
      'Use el filtro de estado para centrarse en las tareas que necesitan atención inmediata.',
      'Añada comentarios a las tareas para documentar decisiones y avances.',
      'Vincule las tareas a proyectos para mantener la trazabilidad organizativa.',
    ],
  },

  evidence: {
    title: 'Evidencias',
    description:
      'El módulo de evidencias centraliza el almacenamiento y la gestión de los documentos que demuestran el cumplimiento de la organización. Suba, revise y apruebe evidencias para auditorías.',
    sections: [
      {
        heading: 'Carga y organización',
        text: 'Suba archivos PDF, Excel, imágenes y otros documentos pertinentes. Cada evidencia debe tener un título descriptivo y puede asociarse a un proyecto, tarea o control concreto.',
      },
      {
        heading: 'Proceso de aprobación',
        text: 'Las evidencias pasan por los estados: Pendiente, Aprobada, Rechazada y Caducada. La aprobación debe hacerla un usuario con los permisos adecuados, lo que garantiza la calidad de los documentos.',
      },
      {
        heading: 'Acciones en bloque',
        text: 'Seleccione varias evidencias para aprobarlas o rechazarlas en bloque. Es útil después de las auditorías, cuando hay que procesar un gran volumen de documentos.',
      },
      {
        heading: 'Descargar archivos',
        text: 'Use el botón al final de cada fila para descargar el archivo, con el nombre con el que se cargó. En el portal del auditor la descarga está disponible cuando la sesión incluye las evidencias, para las vinculadas a un proyecto.',
      },
    ],
    tips: [
      'Apruebe las evidencias con regularidad para evitar que se acumulen documentos pendientes.',
      'Las evidencias caducadas deben renovarse antes de las auditorías.',
      'Use títulos descriptivos en los archivos para facilitar futuras búsquedas.',
      'Asocie cada evidencia al control o tarea correspondiente para garantizar la trazabilidad.',
    ],
  },

  reports: {
    title: 'Informes',
    description:
      'Informes de cumplimiento en PDF, Excel o JSON, en cuatro idiomas, con indicadores en pantalla, filtros, historial y envío programado.',
    sections: [
      {
        heading: 'Filtros e indicadores',
        text: 'Elija el proyecto, la norma y el periodo: se aplican a los indicadores, a los gráficos y a los archivos que genere. Un filtro que no se aplica a un informe se ignora y el archivo lo indica.',
      },
      {
        heading: 'Generar y descargar',
        text: 'Elija el idioma del documento y el formato. Hay informes de cumplimiento, riesgos, tareas, evidencias, normas y SoA, proveedores, políticas, RGPD e incidentes. El informe de una auditoría se genera en la página de la auditoría.',
      },
      {
        heading: 'Informes programados',
        text: 'Frecuencia diaria, semanal, mensual o trimestral, con destinatarios de correo. «Generar ahora» permite probar una programación sin esperar.',
      },
      {
        heading: 'Advanced Reporting (complemento)',
        text: 'Panel ejecutivo, auditorías consolidadas, informes a medida, evolución frente al periodo anterior y archivo adjunto en los envíos.',
      },
    ],
    tips: [
      'Programe un Resumen de cumplimiento mensual para la alta dirección.',
      'El informe de Brechas de evidencias muestra las tareas sin evidencia y las evidencias caducadas o a punto de caducar.',
      'Use Excel para trabajar los datos y PDF para presentarlos.',
      'Cada persona solo ve los informes de los módulos a los que tiene acceso.',
    ],
  },

  audits: {
    title: 'Auditorías',
    description:
      'El módulo de auditorías gestiona el ciclo completo de las auditorías internas y externas, desde la planificación hasta el cierre con los hallazgos documentados.',
    sections: [
      {
        heading: 'Planificación de auditorías',
        text: 'Cree auditorías con alcance definido, fechas, auditores responsables y tipo (interna o externa). Una buena planificación garantiza que todas las áreas críticas se cubren de forma sistemática.',
      },
      {
        heading: 'Hallazgos y no conformidades',
        text: 'Registre los hallazgos durante la auditoría con su nivel de gravedad (Menor, Mayor, Crítica). Cada hallazgo puede generar automáticamente una acción CAPA para su resolución y seguimiento.',
      },
      {
        heading: 'Cierre y evidencias',
        text: 'Una vez finalizada, documente el resultado de la auditoría y adjunte el informe final como evidencia. El historial de auditorías demuestra la madurez del programa de cumplimiento.',
      },
    ],
    tips: [
      'Programe las auditorías con antelación para asegurar la disponibilidad de los auditores.',
      'Los hallazgos críticos deben generar CAPA inmediatamente después de la auditoría.',
      'Use las evidencias asociadas a la auditoría para respaldar certificaciones externas.',
    ],
  },

  capa: {
    title: 'CAPA — Acciones correctivas y preventivas',
    description:
      'El módulo CAPA gestiona las acciones correctivas y preventivas derivadas de auditorías, no conformidades y riesgos identificados. Garantiza el cierre efectivo de los problemas.',
    sections: [
      {
        heading: 'Creación de CAPA',
        text: 'Cree CAPA con una descripción clara de la no conformidad, la causa raíz identificada y las acciones previstas para resolverla. Defina un responsable y un plazo de cierre para garantizar la rendición de cuentas.',
      },
      {
        heading: 'Seguimiento y verificación',
        text: 'Siga el avance de las CAPA por su estado: Abierta, En curso, Pendiente de verificación y Cerrada. La verificación de la eficacia confirma que la acción correctiva ha resuelto realmente el problema.',
      },
      {
        heading: 'Análisis de causa raíz',
        text: 'Documente el análisis de causa raíz de cada CAPA con metodologías como los 5 porqués o el diagrama de Ishikawa. Un buen análisis evita que el problema se repita.',
      },
    ],
    tips: [
      'Las CAPA abiertas más de 90 días sin avances deben escalarse.',
      'Verifique la eficacia de las acciones 30 días después del cierre.',
      'Vincule las CAPA a las auditorías o riesgos de origen para garantizar la trazabilidad.',
    ],
  },

  policies: {
    title: 'Políticas',
    description:
      'El módulo de políticas centraliza la gestión del ciclo de vida de políticas, procedimientos y normas internas. Controle versiones, aprobaciones y comunicación a las partes interesadas.',
    sections: [
      {
        heading: 'Ciclo de vida de las políticas',
        text: 'Las políticas pasan por los estados: Borrador, En revisión, Aprobada y Caducada. El flujo de aprobación garantiza que solo se comunican a la organización políticas revisadas y autorizadas.',
      },
      {
        heading: 'Versiones y revisiones',
        text: 'El sistema conserva el historial de versiones de cada política. La fecha de revisión define cuándo debe reevaluarse la política para garantizar que sigue siendo adecuada y está al día con la legislación.',
      },
      {
        heading: 'Categorías y búsqueda',
        text: 'Organice las políticas por categoría (Seguridad, RGPD, Operativa, etc.) para facilitar la navegación. La búsqueda global (Ctrl+K) encuentra cualquier palabra del título, la descripción y el texto de las políticas.',
      },
      {
        heading: 'Adjuntos (Word, PDF…) con versiones y aprobación',
        text: 'Cada política puede tener varios archivos adjuntos (por ejemplo, el Word de la política). Cada adjunto conserva su historial de versiones con nota de cambios. Modificar los adjuntos de una política en revisión o aprobada la devuelve a Borrador para una nueva aprobación, y quien subió el último archivo no puede aprobarla.',
      },
      {
        heading: 'Documentos controlados',
        text: 'Los manuales, procedimientos, instrucciones de trabajo, formularios y registros de cada norma ISO (9001, 14001, 45001, 27001…) se gestionan en la Gestión Documental, organizados por cláusula.',
      },
      {
        heading: 'Firmas (add-on Evidencia Firmada)',
        text: 'En una política aprobada, "Solicitar firmas" la envía a quienes tienen cuenta y a quienes no. Se guarda una copia fija de la versión solicitada, y en la página Firmas se ve quién ha firmado y quién falta. Si la política cambia, hace falta una solicitud nueva.',
      },
    ],
    tips: [
      'Revise las políticas al menos una vez al año o cuando se produzcan cambios regulatorios.',
      'Las políticas caducadas deben actualizarse antes de las auditorías externas.',
      'Comunique la aprobación de nuevas políticas a todos los empleados afectados.',
      'Mantenga siempre actualizada una política general de seguridad de la información.',
    ],
  },

  environment: {
    title: 'Gestión ambiental (ISO 14001)',
    description:
      'La ISO 14001 forma parte del dominio ESG y Sostenibilidad y apoya la implantación y el mantenimiento de un Sistema de Gestión Ambiental (SGA): lista de verificación de requisitos, registro de aspectos e impactos, objetivos y metas, y requisitos legales. Las métricas de reporte (CSRD, GRI) están en ESG.',
    sections: [
      {
        heading: 'Requisitos ISO 14001',
        text: 'La lista de las cláusulas 4 a 10 se crea automáticamente para su organización. Marque cada requisito como Implantado, Parcial, No implantado o N/A e indique dónde está la evidencia (documento, registro, acta). La puntuación de cumplimiento cuenta los parciales como la mitad e ignora los N/A.',
      },
      {
        heading: 'Aspectos e impactos ambientales (6.1.2)',
        text: 'Para cada actividad, producto o servicio registre el aspecto ambiental (p. ej.: consumo de energía), el impacto (p. ej.: agotamiento de recursos), la condición (normal, anormal o emergencia) y evalúe la severidad y la probabilidad de 1 a 5. Es significativo cuando severidad × probabilidad llega a 12, o en una emergencia con severidad 4 o superior.',
      },
      {
        heading: 'Objetivos y metas (6.2)',
        text: 'Defina objetivos medibles con indicador, unidad, valor de partida, meta y plazo. Actualice el valor actual para seguir el avance; los objetivos fuera de plazo se destacan.',
      },
      {
        heading: 'Requisitos legales (6.1.3 y 9.1.2)',
        text: 'Registre las leyes, licencias y demás requisitos aplicables, evalúe el cumplimiento (Cumple, Cumple en parte, No cumple) y programe la próxima evaluación. Las evaluaciones atrasadas se señalan en la parte superior de la página.',
      },
    ],
    tips: [
      'Los aspectos significativos deben tener controles operacionales (8.1) y dar lugar a objetivos (6.2).',
      'Guarde el manual, los procedimientos y los registros en la Gestión Documental, eligiendo la norma ISO 14001.',
      'Redacte la política ambiental en Políticas y adjúntele el archivo Word.',
      'Use el botón "Documentos ISO 14001" de la parte superior para abrir los documentos ya filtrados.',
    ],
  },

  gdpr: {
    title: 'RGPD — Protección de datos',
    description:
      'Reúne el registro de actividades de tratamiento, las evaluaciones de impacto, las violaciones de datos, los consentimientos y las solicitudes de los interesados.',
    sections: [
      {
        heading: 'Evaluaciones de impacto (DPIA)',
        text: 'En la pestaña "DPIAs" registre cada evaluación en texto libre y cambie su estado. Con el add-on DPIA Wizard, "Evaluación guiada" añade el cuestionario de obligatoriedad, la matriz de riesgo, el dictamen del delegado de protección de datos y el documento para firmar.',
      },
      {
        heading: 'Solicitudes de los interesados (DSAR)',
        text: 'En la pestaña "DSAR — Solicitudes" registre las solicitudes o copie la dirección del formulario público en su política de privacidad. El plazo cuenta desde la recepción y la lista muestra los días que faltan.',
      },
      {
        heading: 'Responsable, identidad y plazo',
        text: 'Con el add-on DSAR Workflows: en "Tramitar solicitud" asigne un responsable (se le avisa 7 y 3 días antes del plazo y cuando vence), registre cómo confirmó la identidad y, si es necesario, prorrogue el plazo con justificación, informando al interesado.',
      },
      {
        heading: 'Respuesta y justificante',
        text: 'Con el add-on DSAR Workflows: adjunte los archivos, revise y envíe la respuesta por correo electrónico, o registre la que se envió por otro medio. En "Expediente" se imprime o se guarda en PDF todo lo registrado.',
      },
    ],
    tips: [
      'Confirme la identidad antes de entregar datos personales.',
      'El plazo legal es de un mes; la prórroga debe comunicarse dentro de ese mes.',
      'Publique la dirección del formulario en su política de privacidad.',
    ],
  },

  'ai-governance': {
    title: 'Gobernanza de IA',
    description:
      'Inventario de los sistemas de IA, riesgos, evaluaciones de impacto y requisitos de ISO/IEC 42001.',
    sections: [
      {
        heading: 'Inventario de sistemas',
        text: 'En la pestaña "Inventario de IA" registre cada sistema con el proveedor, la finalidad, el nivel de riesgo y el estado, y consulte su ficha con "Abrir".',
      },
      {
        heading: 'Clasificación y mantenimiento',
        text: 'Con el add-on AI Inventory: edite o retire sistemas, responda a las preguntas del Reglamento de IA con justificación, vincule cada sistema a ISO/IEC 42001 y a las evaluaciones de impacto y exporte el inventario en Excel o PDF.',
      },
      {
        heading: 'Riesgos y evaluaciones de impacto',
        text: 'En las pestañas "Riesgos de IA" e "Impact Assessment" cree registros y asócielos al sistema al que se refieren.',
      },
    ],
    tips: [
      'Registre también los sistemas de terceros que usa la organización.',
      'La sugerencia de nivel de riesgo apoya la decisión, no la sustituye.',
      'Revise la clasificación cuando cambie la finalidad o el uso del sistema.',
    ],
  },

  vulnerabilities: {
    title: 'Vulnerabilidades',
    description: 'Registro de las vulnerabilidades de la organización, con plazo de corrección según la gravedad e historial de lo que se ha hecho.',
    sections: [
      { heading: 'Registrar', text: 'Indique el título, el activo afectado y la gravedad o la puntuación CVSS. El plazo se calcula a partir de la fecha de detección.' },
      { heading: 'Importar', text: 'Importe el CSV de su herramienta de análisis. Ve el resultado antes de guardar y no se crean duplicados.' },
      { heading: 'Cerrar', text: 'Para darla por corregida, aceptar el riesgo o marcarla como falso positivo se pide una justificación.' },
    ],
    tips: [
      'Haga clic en "Fuera de plazo" para ver solo lo atrasado.',
      'Vincule la evidencia de la corrección antes de cerrar: el auditor la pedirá.',
    ],
  },
  fria: {
    title: 'Impacto en los derechos fundamentales',
    description: 'La evaluación del artículo 27 del Reglamento de IA, con versiones aprobadas, notificación y revisión.',
    sections: [
      { heading: 'Cumplimentar', text: 'Siga los pasos; puede guardar a medias. El encuadre indica si el artículo 27 exige la evaluación.' },
      { heading: 'Aprobar', text: 'El último paso muestra lo que falta. La versión aprobada queda guardada y no se modifica.' },
      { heading: 'Revisar', text: 'Cuando cambie algún elemento, abra una nueva revisión e indique qué ha cambiado.' },
    ],
    tips: [
      'Registre primero el sistema en el inventario de IA: ahorra escritura.',
      'Si ya tiene una DPIA, vincúlela e indique las secciones a las que remite.',
    ],
  },
  'ai-labelling': {
    title: 'Etiquetado de contenidos de IA',
    description: 'El registro del artículo 50 del Reglamento de IA: qué necesita cada contenido, el aviso, la aprobación y las verificaciones.',
    sections: [
      { heading: 'Registrar', text: 'Cree el contenido, responda a las preguntas y guarde. El resultado indica qué exige el artículo 50.' },
      { heading: 'Aprobar y publicar', text: 'El paso de aprobación muestra lo que falta. Después registre dónde y cuándo publicó.' },
      { heading: 'Verificar', text: 'Registre verificaciones y fallos; un fallo queda abierto hasta que se corrige.' },
    ],
    tips: [
      'Rellene primero la política: los textos aprobados quedan listos para usar.',
      'Revisar la ortografía no es revisión humana: hay que comprobar los hechos.',
    ],
  },
  'regulatory-feed': {
    title: 'Actualidad regulatoria',
    description: 'Publicaciones de las fuentes oficiales, filtradas por los temas de la organización.',
    sections: [
      { heading: 'Seguir', text: 'En «Qué seguir» elija los temas, las fuentes y si los administradores reciben una alerta diaria (add-on).' },
      { heading: 'Tratar', text: 'Registre una publicación como cambio o cree una tarea con responsable y fecha límite (add-on).' },
      { heading: 'Leer', text: 'Marcar como leída vale para su organización. «Ver fuente» abre el texto original.' },
    ],
    tips: [
      'Los temas se asignan automáticamente: confirme siempre en la fuente oficial.',
      'La cobertura no es exhaustiva; siga atento a las fuentes que no figuran en la lista.',
    ],
  },
  vendors: {
    title: 'Proveedores',
    description:
      'El módulo de proveedores gestiona el riesgo de terceros y garantiza que los proveedores cumplen los requisitos de cumplimiento y seguridad de la organización.',
    sections: [
      {
        heading: 'Evaluación del riesgo de terceros',
        text: 'Clasifique a los proveedores por nivel de riesgo según el acceso a datos, la criticidad del servicio y el historial de cumplimiento. Los proveedores de alto riesgo requieren evaluaciones más frecuentes.',
      },
      {
        heading: 'Cuestionarios de seguridad',
        text: 'Abra el proveedor, elija la plantilla y envíe el cuestionario. El proveedor responde mediante un enlace, sin cuenta; con el add-on Vendor Security puede además adjuntar pruebas. En "Ver respuestas" ve cada respuesta, lo que requiere atención y los adjuntos, y la puntuación pasa al nivel de riesgo del proveedor.',
      },
      {
        heading: 'Plantillas de cuestionario',
        text: 'Con el add-on Vendor Security: en la pestaña Plantillas cree sus cuestionarios o duplique el estándar, definiendo para cada pregunta la respuesta favorable, los puntos y el peso.',
      },
      {
        heading: 'Contratos y RGPD',
        text: 'Registre el inicio y el fin del contrato y marque a los encargados del tratamiento de datos personales (art. 28 del RGPD), con los datos compartidos y los países de transferencia.',
      },
      {
        heading: 'Reevaluación periódica',
        text: 'Con el add-on Vendor Security: defina cada cuántos meses reevaluar a cada proveedor. Se avisa a los administradores 14 días antes y cuando pasa la fecha; no se envía nada al proveedor sin su intervención.',
      },
    ],
    tips: [
      'Los proveedores críticos deben evaluarse como mínimo una vez al año.',
      'Compruebe que todos los proveedores con acceso a datos tienen un DPA firmado.',
      'Documente los resultados de las evaluaciones como evidencia para auditorías de RGPD.',
    ],
  },

  settings: {
    title: 'Configuración',
    description:
      'La configuración permite adaptar iComply a las necesidades de su organización, gestionar usuarios y configurar integraciones.',
    sections: [
      {
        heading: 'Gestión de usuarios',
        text: 'Añada miembros del equipo, defina roles (Administrador, Gestor, Auditor, Lector) y gestione los permisos de acceso a cada módulo. Los roles garantizan que cada usuario accede solo a lo que necesita.',
      },
      {
        heading: 'Perfil de la organización',
        text: 'Configure el nombre, el logotipo, el sector de actividad y los marcos de cumplimiento aplicables (ISO 27001, RGPD, NIS2, etc.). Estos ajustes afectan a los informes y a las evaluaciones de diagnóstico.',
      },
      {
        heading: 'Notificaciones e integraciones',
        text: 'Configure alertas por correo para eventos importantes como tareas atrasadas, riesgos críticos y políticas caducadas. Las integraciones permiten sincronizar con otras herramientas de la organización.',
      },
    ],
    tips: [
      'Mantenga al menos dos administradores para evitar quedarse sin acceso.',
      'Revise los accesos de los usuarios cuando los empleados dejen la organización.',
      'Configure las notificaciones de plazos con antelación suficiente para actuar.',
    ],
  },

  default: {
    title: 'Ayuda — iComply',
    description:
      'Bienvenido a iComply, la plataforma de gestión del cumplimiento de su organización. Aquí encontrará ayuda contextual para cada módulo.',
    sections: [
      {
        heading: 'Navegación',
        text: 'Use el menú lateral para moverse entre los distintos módulos. El panel principal ofrece una visión general del estado de cumplimiento. Puede contraer el menú para tener más espacio de trabajo.',
      },
      {
        heading: 'Paleta de comandos',
        text: 'Pulse Ctrl+K (o Cmd+K en Mac) para abrir la búsqueda global. Encuentra páginas, registros (políticas, riesgos, documentos, auditorías…), artículos de ayuda y vídeos; ignora acentos y mayúsculas, tolera erratas y muestra primero las coincidencias exactas, luego las parciales y por último los asuntos relacionados.',
      },
      {
        heading: 'Soporte',
        text: 'Si encuentra algún problema o tiene sugerencias de mejora, póngase en contacto con nuestro equipo de soporte en suporte@icomply.pt. Respondemos en horario laboral, normalmente en menos de 24 horas.',
      },
    ],
    tips: [
      'Use el botón "?" de cada página para obtener ayuda específica sobre esa funcionalidad.',
      'La paleta de comandos (Ctrl+K) es la forma más rápida de navegar por la aplicación.',
      'Los informes automáticos ahorran tiempo en la comunicación con la dirección.',
    ],
  },
  'ai-assistant': {
    title: 'Asistente de IA',
    description:
      'Haga preguntas sobre el cumplimiento de su organización y sobre las normas. El asistente se abre junto a cualquier página (Ctrl+J).',
    sections: [
      {
        heading: 'Qué sabe',
        text: 'Recibe un resumen de los datos de la organización (proyectos, riesgos, tareas, auditorías y evidencias) y el módulo en el que usted está. Solo responde con texto: no modifica nada.',
      },
      {
        heading: 'Clave de IA propia',
        text: 'En Configuración, Uso de IA, el administrador puede guardar la clave de API de la organización (Anthropic u OpenAI). El consumo pasa a facturarse en la cuenta del proveedor y el add-on AI Copilot pasa de 99 € a 49 €/mes.',
      },
      {
        heading: 'Saldo de IA',
        text: 'Cuando iComply tiene activado el cobro de la IA, el asistente y las herramientas de IA gastan de un saldo prepago de la organización. Se avisa a los administradores al 80 % y al 95 %, y compran más en Configuración, Uso de IA. Sin saldo, la IA se detiene hasta que haya un pack nuevo. Con la clave propia no hay saldo que gastar.',
      },
    ],
    tips: ['Escriba / para ver los atajos.', 'Compruebe siempre las respuestas antes de usarlas en un documento oficial.'],
  },
};

export default content;
