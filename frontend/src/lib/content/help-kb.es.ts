// Spanish (Spain) text of the help centre (FAQ + knowledge base). Same order and ids as help-kb.ts.
import type { HelpKbText } from './help-kb';

const text: HelpKbText = {
  faq: [
    {
      q: '¿Cómo empiezo a usar iComply?',
      a: 'Acceda a Diagnóstico → rellene el cuestionario de madurez → el sistema genera automáticamente un plan de acción con tareas prioritarias.',
    },
    {
      q: '¿Cómo añado usuarios a mi organización?',
      a: 'Vaya a Configuración → Usuarios → Invitar usuario. La invitación se envía por correo electrónico con las instrucciones de acceso.',
    },
    {
      q: '¿Qué es iGuard?',
      a: 'iGuard es el agente de cumplimiento de dispositivos. Supervisa endpoints y servidores en tiempo real, comprobando el cifrado, el antivirus, las actualizaciones y el cortafuegos.',
    },
    {
      q: '¿Cómo exporto informes para la dirección?',
      a: 'En Informes elija el tipo, los filtros, el idioma del documento y el formato: PDF, Excel o JSON. En Board Reports se prepara el board pack, se pide la aprobación del órgano de dirección y se descarga el PDF del propio pack.',
    },
    {
      q: '¿Están seguros mis datos?',
      a: 'Sí. Todos los datos se almacenan en servidores de la Unión Europea, con cifrado en reposo y en tránsito (TLS 1.3). iComply cumple el RGPD.',
    },
    {
      q: '¿Puedo usar iComply para varias empresas?',
      a: 'Sí. iComply es multi-tenant: cada organización tiene sus datos completamente aislados.',
    },
    {
      q: '¿Cómo funciona el mapa de riesgos?',
      a: 'El mapa de riesgos 5×5 cruza Probabilidad × Impacto de cada riesgo registrado. Los riesgos críticos (rojo) requieren un plan de tratamiento inmediato.',
    },
    {
      q: '¿Puedo personalizar los marcos de cumplimiento?',
      a: 'Sí. iComply admite ISO 27001, NIS2, RGPD, SOC2 y marcos personalizados. Póngase en contacto con soporte para configurar marcos específicos de su sector.',
    },
    {
      q: '¿iComply cubre la ISO 14001 (gestión ambiental)?',
      a: 'Sí, dentro del dominio ESG y Sostenibilidad. El módulo ISO 14001 (Gestión Ambiental) incluye la lista de verificación de las cláusulas 4 a 10, el registro de aspectos e impactos ambientales con evaluación de la significancia, los objetivos y metas ambientales y el registro de requisitos legales con evaluación del cumplimiento. Los documentos (manual, procedimientos, registros) se guardan en la Gestión Documental.',
    },
    {
      q: '¿Dónde guardo el Manual de Calidad y los procedimientos?',
      a: 'En la Gestión Documental (menú Gestionar → Políticas e Informes): elija la norma (por ejemplo, ISO 9001) y la cláusula, y suba el archivo Word o PDF. Cada documento tiene versiones y flujo de aprobación.',
    },
    {
      q: '¿Dónde veo las respuestas a los formularios que he compartido?',
      a: 'En «Formularios de solicitud», pulse «Ver respuestas» en el formulario: cada respuesta muestra las preguntas, el nombre, el correo y la fecha, 20 por página. Solo quienes gestionan los formularios pueden consultarlas (Administrador, CISO, Compliance Manager o Jurídico).',
    },
  ],
  categories: {
    'primeiros-passos': {
      label: 'Primeros pasos',
      articles: [
        {
          title: 'Cómo crear mi cuenta y configurar la organización',
          body: 'Después de registrar su cuenta, acceda a Configuración → Organización e indique el nombre, el sector de actividad, el número de empleados y el país. Estos datos se usan para personalizar los marcos de cumplimiento sugeridos y la puntuación en el Trust Center público.',
        },
        {
          title: '¿Cuál es el primer paso después de entrar en iComply?',
          body: 'Recomendamos empezar por el Diagnóstico Rápido (menú lateral). El cuestionario de madurez lleva unos 15 minutos y genera automáticamente: una puntuación de cumplimiento inicial, un plan de acción con tareas prioritarias y una lista de brechas por marco normativo (ISO 27001, RGPD, NIS2).',
        },
        {
          title: 'Cómo invitar a colaboradores y definir permisos',
          body: 'Vaya a Configuración → Usuarios → Invitar usuario. Puede asignar los siguientes roles:\n• Admin — acceso total, gestión de usuarios y configuración\n• Compliance Manager — gestión de riesgos, tareas, políticas e informes\n• Auditor (solo lectura) — lo ve todo pero no edita\n\nLa invitación se envía por correo electrónico y caduca a los 7 días.',
        },
        {
          title: '¿Cómo funciona la puntuación de cumplimiento?',
          body: 'La puntuación se calcula a partir de los controles del Anexo A de ISO 27001 marcados como Implantado (100 %) o Parcialmente implantado (50 %). La fórmula es: (Σ pesos de los controles implantados) / (total de controles aplicables) × 100. Los controles marcados como No aplicable no entran en el denominador.',
        },
        {
          title: '¿Puedo importar datos de un sistema anterior?',
          body: 'Sí. iComply admite la importación mediante Excel (.xlsx) de Tareas, Riesgos y Controles. Vaya a Configuración → Importar datos y descargue la plantilla correspondiente. Rellénela con sus datos y súbala. El sistema la procesa de forma asíncrona y envía una notificación cuando termina.',
        },
        {
          title: 'Cómo moverse por el menú y usar el asistente lateral',
          body: 'A la izquierda está la barra de áreas (cada ámbito de gobernanza tiene la suya) y, a su lado, el panel con las páginas del área elegida; pase el ratón sobre otra área para echarle un vistazo. Pulse la estrella de una página para guardarla en Favoritos (la estrella de la barra) y use el botón de controles, en la parte inferior de la barra, para ocultar o reordenar áreas. El botón de panel, en la parte superior del panel, lo contrae o lo fija, y el menú recuerda su elección. Para ir directamente a una página, use la búsqueda (Ctrl+K). El asistente está a la derecha (Ctrl+J): sugiere preguntas según la página y tiene atajos que empiezan por /. Para leer mejor, arrastre el borde izquierdo del asistente o use el botón de ampliar. Solo responde con texto, no modifica datos.',
        },
        {
          title: 'Aceptar el DPA y leer avisos legales',
          body: 'En el primer acceso, y cuando haya una versión nueva que lo requiera, el administrador de la organización lee el Acuerdo de Encargo del Tratamiento (DPA) y lo acepta en nombre de la organización. Quedan registrados el nombre, el cargo, la fecha y la versión. Los avisos sobre nuevos subencargados, DPA o privacidad llegan por notificación y correo electrónico, con 30 días de antelación, y quedan en Configuración → Avisos legales, donde se puede marcar como leído o registrar una oposición.',
        },
        {
          title: 'Cómo usar la clave de IA de su organización',
          body: 'Un administrador abre el menú de su nombre → Uso de IA → "Clave de IA de la organización", elige Anthropic u OpenAI y pega la clave de API. La clave se valida con el proveedor, se guarda cifrada y no vuelve a mostrarse; el consumo se factura en la cuenta del proveedor y el add-on AI Copilot pasa de 99 € a 49 €/mes. Una suscripción a Claude o a ChatGPT no es una clave de API. Con su clave, se envía al proveedor elegido un resumen de los datos de cumplimiento.',
        },
        {
          title: 'Cómo funciona el saldo de IA y cómo se compra más',
          body: 'En Configuración → Uso de IA ves cuánto se ha gastado del saldo prepago. Los administradores ven el importe en euros, los packs a la venta (sin IVA) y hasta cuándo vale cada recarga, y compran con "Comprar pack": el saldo entra cuando se confirma el pago. Reciben aviso en la aplicación y por correo al 80 %, al 95 % y cuando se acaba el saldo. Sin saldo, el asistente y las herramientas de IA se detienen; el resto de la aplicación sigue. Una organización con su propia clave de IA no gasta saldo. El saldo solo aparece cuando iComply ha activado el cobro.',
        },
        {
          title: 'Cuánto cuesta la verificación de identidad',
          body: 'El modo manual no tiene coste. La verificación automática cuesta 15 € al mes, con 15 € de consumo incluido: dentro de ese paquete, una persona (KYC) cuenta 1,20 €, una empresa (KYB) 4,40 € y el cribado de sanciones/PEP 0,40 €. El paquete alcanza, por ejemplo, para 12 personas, o 3 empresas, o 37 cribados, o una combinación. Fuera del paquete se paga 2,50 € por persona, 9,00 € por empresa y 0,75 € por cribado; lo que no use no pasa al mes siguiente y el primer mes se cobra íntegro. No hay cuota de alta, el tope mensual es ajustable (250 € por defecto) y los importes no incluyen IVA. Rigen las condiciones que se le propongan y que un administrador acepte. El paquete puede acordarse a la medida de su consumo; un cambio en la cuota mensual o en los precios solo surte efecto a partir de la cuota mensual siguiente (o de la próxima anualidad), manteniéndose hasta entonces las condiciones en vigor.',
        },
        {
          title: 'Qué ha cambiado en la lista de ISO 42001',
          body: 'En Gobernanza de IA → ISO 42001, la lista sigue los códigos de ISO/IEC 42001:2023 (cláusulas 4 a 10 y 38 controles del Anexo A). Lo que estaba cumplimentado se mantiene. Cuando un elemento antiguo no correspondía a la norma, el texto se ha copiado al control correcto con la indicación "Traído de la lista anterior": confírmelo y defina el estado. Los elementos antiguos quedan al final de la página, solo para consulta.',
        },
        {
          title: 'Dónde veo qué ha cambiado en cada versión',
          body: 'La versión aparece en la parte inferior del menú. Pulse sobre ella para abrir "Novedades", con lo que ha aportado cada versión. La numeración es por año y mes (p. ej.: 2026.12).',
        },
        {
          title: 'Cómo buscar en toda la aplicación (Ctrl+K)',
          body: 'Pulse Ctrl+K (Cmd+K en Mac) o haga clic en "Buscar" en la parte superior y escriba 2 o más letras. La búsqueda ignora acentos y mayúsculas, encuentra cualquier palabra dentro del contenido (títulos, descripciones, texto de las políticas, nombres de archivos) y tolera pequeñas erratas.\n\nLos resultados aparecen por prioridad:\n• Coincidencia exacta — contienen todas las palabras\n• Coincidencia parcial — contienen algunas de las palabras\n• Relacionados — el mismo asunto con otras palabras (por ejemplo, "formación" sugiere el Centro de Formación, vídeos y ayuda)\n\n"Ver todos los resultados" abre una página con filtros por tipo. Solo aparecen registros de los módulos a los que tiene acceso. Al abrir un resultado, la página se desplaza hasta el elemento y lo resalta.',
        },
      ],
    },
    riscos: {
      label: 'Gestión de riesgos',
      articles: [
        {
          title: 'Cómo crear y evaluar un riesgo',
          body: 'En Riesgos → Nuevo riesgo, indique: nombre, categoría, descripción, probabilidad (de Raro a Casi seguro) e impacto (de Insignificante a Catastrófico). El sistema calcula automáticamente el nivel de riesgo (CRITICAL/HIGH/MEDIUM/LOW) a partir de la matriz P×I. Asigne un responsable y fije la fecha de revisión.',
        },
        {
          title: 'Cómo funciona la matriz de riesgos 5×5',
          body: 'El mapa de calor del Panel de control muestra todos los riesgos situados por Probabilidad (eje Y) e Impacto (eje X). El color indica el nivel:\n• Rojo (CRITICAL): puntuación ≥ 20\n• Naranja (HIGH): puntuación ≥ 12\n• Amarillo (MEDIUM): puntuación ≥ 6\n• Verde (LOW): puntuación < 6\n\nHaga clic en cualquier riesgo del mapa para ver los detalles.',
        },
        {
          title: '¿Qué es un plan de tratamiento de riesgos?',
          body: 'Para cada riesgo puede definir cómo se va a tratar:\n• Mitigar — reducir la probabilidad o el impacto con acciones concretas\n• Aceptar — documentar la decisión de aceptar el riesgo residual\n• Transferir — transferir el riesgo a terceros (p. ej.: seguro, subcontratista)\n• Evitar — eliminar la actividad que genera el riesgo\n\nHaga clic en "Añadir tratamiento" en la fila del riesgo para rellenar el formulario CAPA.',
        },
        {
          title: 'Cómo ver los riesgos sin plan de tratamiento',
          body: 'En la página de Riesgos, use el selector "Sin tratamiento" (icono de archivo con signo de interrogación) para filtrar solo los riesgos que aún no tienen plan de tratamiento definido. También puede ordenar por nivel (haga clic en la cabecera de la columna) para tratar primero los CRITICAL.',
        },
        {
          title: '¿Puedo exportar el registro de riesgos?',
          body: 'Sí. En Informes → Generar informe, seleccione "Registro de riesgos" y el formato Excel. El archivo incluye todas las columnas: nombre, categoría, probabilidad, impacto, nivel, plan de tratamiento, responsable y plazo. También puede programar un envío automático semanal por correo electrónico.',
        },
      ],
    },
    tarefas: {
      label: 'Tareas y proyectos',
      articles: [
        {
          title: 'Cómo crear y asignar tareas de cumplimiento',
          body: 'En Tareas → Nueva tarea, defina título, descripción, prioridad (CRITICAL/HIGH/MEDIUM/LOW), responsable, plazo y proyecto asociado. La tarea aparece automáticamente en el panel de control del responsable y genera una notificación por correo electrónico.',
        },
        {
          title: 'Cómo usar la vista Kanban frente a la de lista',
          body: 'En la página de Tareas, alterne entre la vista de lista (tabla con todos los detalles) y Kanban (columnas por estado: Por hacer / En curso / En revisión / Completada). Kanban es ideal para seguir el avance en las reuniones de equipo. Arrastre las tareas entre columnas para actualizar el estado.',
        },
        {
          title: 'Cómo usar las acciones en bloque',
          body: 'Seleccione varias tareas con las casillas situadas a la izquierda de cada fila. Aparece una barra de acciones en la parte inferior con:\n• Cambiar estado — cambia el estado de todas las tareas seleccionadas\n• Reasignar — cambia el responsable\n• Borrar selección — deselecciona todo\n\nEs especialmente útil después de las reuniones de revisión, cuando necesita actualizar varios elementos a la vez.',
        },
        {
          title: '¿Qué son las dependencias de tareas?',
          body: 'Puede indicar que una tarea solo puede empezar cuando otra haya terminado. En el detalle de la tarea, vaya a "Dependencias" y añada las tareas predecesoras. En el diagrama de Gantt, las dependencias aparecen como flechas entre las barras. El sistema avisa si una tarea dependiente está atrasada.',
        },
        {
          title: 'Cómo registrar el tiempo dedicado a una tarea',
          body: 'Abra el detalle de una tarea y haga clic en "Iniciar temporizador". El temporizador corre mientras trabaja y se detiene cuando hace clic en "Parar". También puede añadir tiempo manualmente en "Registrar horas". En Informes → Tiempo verá el resumen por tarea, proyecto y colaborador.',
        },
      ],
    },
    'politicas-evidencias': {
      label: 'Políticas y evidencias',
      articles: [
        {
          title: 'Cómo crear y aprobar una política de seguridad',
          body: 'En Políticas → Nueva política, indique título, categoría, contenido y versión. Guárdela como Borrador y envíela a revisión cuando esté lista. Un usuario con el rol Admin puede aprobarla. Las políticas aprobadas quedan visibles en el Trust Center público (si está configurado).',
        },
        {
          title: 'Cómo recoger la aceptación firmada de la política de IA',
          body: 'Necesita el add-on Evidencia Firmada y permiso para gestionar políticas. Apruebe la política, ábrala y haga clic en "Solicitar firmas". Elija los usuarios de la plataforma y añada las personas sin cuenta (una por línea: Nombre; correo; cargo). Quien tiene cuenta firma con la sesión iniciada; los demás reciben por correo un enlace personal válido durante 30 días.\n\nEn Firmas verá quién ha firmado y quién falta, podrá enviar recordatorios y descargar el justificante en PDF de cada persona. En la política de IA, el recuento aparece en los controles 5.2, 7.3, A.2.2 y A.2.4 de la pestaña ISO 42001.\n\nLa solicitud guarda una copia fija de la versión firmada: si la política cambia, cree una solicitud nueva. Es una firma electrónica simple, no cualificada. Para firmar lo que le hayan pedido no se necesita el add-on.',
        },
        {
          title: 'Cómo subir evidencias',
          body: 'En Evidencias → Nueva evidencia, elija el tipo (Documento, Captura de pantalla, Log, Informe, Certificado, Contrato), asóciela a uno o varios controles ISO 27001 y suba el archivo. Formatos admitidos: PDF, DOCX, XLSX, PNG, JPG (máx. 50 MB por archivo).',
        },
        {
          title: 'Cómo descargar archivos: evidencias, portal del auditor y adjuntos de soporte',
          body: 'Evidencias: cada fila con archivo tiene al final el botón de descarga. El archivo conserva el nombre con el que se cargó.\n\nPortal del auditor: quien recibe el enlace descarga las evidencias vinculadas a proyectos, sin cuenta, si la sesión incluye el permiso Evidencias. El enlace deja de funcionar cuando la sesión caduca o se desactiva.\n\nSoporte: en Ayuda → Soporte, abra la solicitud y haga clic en el nombre del adjunto. El equipo de soporte lo descarga de la misma forma.\n\nLos archivos no tienen dirección pública: es necesario haber iniciado sesión o tener un enlace de auditor válido.',
        },
        {
          title: 'Cómo vincular evidencias a controles ISO 27001',
          body: 'Cada evidencia puede asociarse a varios controles del Anexo A. Al crear la evidencia, use el campo "Controles relacionados" y busque por el código (p. ej.: A.8.5) o la descripción. Esto alimenta el análisis de brechas: en Controles puede ver cuáles tienen evidencia suficiente y cuáles necesitan más documentación.',
        },
        {
          title: '¿Qué es el análisis de brechas de evidencias?',
          body: 'En Evidencias → Gap Analysis, el sistema muestra para cada control ISO 27001 si tiene evidencia asociada (✓) o no (⚠). Los controles sin evidencia se listan como prioridades de recogida. Este informe es fundamental para preparar una auditoría de certificación.',
        },
        {
          title: 'Cómo adjuntar documentos Word o PDF a una política',
          body: 'Abra la política (icono del ojo) y, en la sección Adjuntos, añada el archivo (PDF, Word, Excel, PowerPoint, imágenes… hasta 25 MB). Cada adjunto conserva su historial de versiones (1.0, 1.1…) con nota de cambios, y puede descargar cualquier versión.\n\nReglas de control: modificar los adjuntos de una política En revisión o Aprobada la devuelve a Borrador para una nueva aprobación; quien subió el último archivo no puede aprobar la política (segregación de funciones); las políticas archivadas quedan en solo lectura.',
        },
        {
          title: 'Qué es la Gestión Documental y cómo la uso',
          body: 'La Gestión Documental guarda los documentos controlados de cada sistema de gestión (información documentada, cláusula 7.5): manuales, procedimientos, instrucciones de trabajo, formularios y registros. La encontrará en Gestionar → Políticas e Informes → Gestión Documental, o en los menús de Calidad y Medio Ambiente.\n\n1. Elija la norma en el selector (ISO 9001, 14001, 45001, 27001, 22301, 37001, 27701, 42001, 22000, 13485, 20000-1, 27018, 27036, NIST AI RMF, ISO 23894 o General)\n2. Haga clic en "Nuevo documento": indique la cláusula (4, 5.3, 7.5, 8.2…), el código, el título y el tipo, y suba el archivo\n3. Los documentos aparecen agrupados por cláusula, con su historial de versiones\n4. Flujo: Borrador → En revisión → Aprobado → Obsoleto. Una versión nueva vuelve a Borrador; quien subió la versión no puede aprobarla\n\nCada persona solo ve y modifica los documentos de las normas a las que su perfil da acceso.',
        },
        {
          title: 'Cómo compartir el mismo documento entre varias normas',
          body: 'Un procedimiento común a varias normas — por ejemplo, el control de documentos (cláusula 7.5) usado en ISO 9001 y en ISO 14001 — se guarda una sola vez. Al crear el documento, elija la norma principal y, en "También se aplica a", las demás normas. En un documento existente use el icono Compartir.\n\nEl documento sigue teniendo un solo archivo, un solo historial de versiones y una sola aprobación, y aparece en la lista de cada norma (en las demás con la etiqueta "Compartido desde…"). Quien lee cualquiera de las normas puede verlo y descargarlo; solo el equipo de la norma principal puede modificarlo, aprobarlo o eliminarlo. Para compartir con una norma necesita permiso de escritura en ella. Cada página de norma (ISO 27001, 45001, 22301, 37001, 27701, 42001…) tiene un acceso directo a sus documentos.',
        },
      ],
    },
    'ambiente-iso14001': {
      label: 'ESG · ISO 14001 (Gestión Ambiental)',
      articles: [
        {
          title: 'Qué cubre el módulo ISO 14001 (Gestión Ambiental)',
          body: 'La ISO 14001 forma parte del dominio ESG y Sostenibilidad (menú Cumplimiento → ESG y Sostenibilidad). Mientras el módulo ESG informa de métricas (CSRD, GRI), este módulo gestiona el Sistema de Gestión Ambiental (SGA) con cuatro pestañas:\n• Requisitos ISO 14001 — lista de verificación de las cláusulas 4 a 10 con estado, evidencia y puntuación\n• Aspectos e impactos — registro de los aspectos ambientales y evaluación de la significancia (6.1.2)\n• Objetivos y metas — objetivos medibles con indicador, meta, plazo y avance (6.2)\n• Requisitos legales — leyes, licencias y otros requisitos, con evaluación del cumplimiento (6.1.3 y 9.1.2)\n\nLa política ambiental se redacta en Políticas, y el manual, los procedimientos y los registros se guardan en la Gestión Documental (norma ISO 14001).',
        },
        {
          title: 'Cómo registrar aspectos e impactos ambientales y saber cuáles son significativos',
          body: 'En Medio Ambiente → Aspectos e impactos → Nuevo aspecto, indique la actividad (p. ej.: Producción), el aspecto ambiental (p. ej.: Consumo de energía eléctrica), el impacto (p. ej.: Agotamiento de recursos), la condición (normal, anormal o emergencia) y la fase del ciclo de vida.\n\nEvalúe la severidad y la probabilidad de 1 a 5. La significancia es severidad × probabilidad (máx. 25): el aspecto es Significativo a partir de 12 puntos, o en una emergencia con severidad 4 o superior. Los aspectos significativos deben tener controles operacionales (8.1) y dar lugar a objetivos ambientales (6.2).',
        },
        {
          title: 'Cómo definir objetivos ambientales y seguir el avance',
          body: 'En Medio Ambiente → Objetivos y metas → Nuevo objetivo, describa el objetivo (p. ej.: Reducir el consumo de electricidad en un 10 %) e indique el indicador, la unidad, el valor de partida, la meta y el plazo. Vaya actualizando el valor actual: la barra de progreso mide el recorrido entre el valor de partida y la meta, tanto si el objetivo es aumentar como reducir. Los objetivos fuera de plazo quedan destacados en el resumen.',
        },
        {
          title: 'Cómo vincular un objetivo ambiental a una métrica ESG',
          body: 'Para medir una vez e informar dos, vincule el objetivo a la métrica del módulo ESG (CSRD/GRI) que lo mide — por ejemplo, el consumo de energía. En Medio Ambiente → Objetivos y metas, abra el objetivo y elija la métrica en "Métrica ESG". A partir de entonces el valor actual del objetivo es el valor actual de la métrica, y el avance lo sigue.\n\nSi la lista de métricas está vacía, abra ESG y Sostenibilidad y use "Inicializar métricas CSRD/GRI". Solo verá las métricas si su perfil tiene acceso al módulo ESG; quien no tiene acceso ve el valor guardado en el objetivo.',
        },
        {
          title: 'Cómo mantener el registro de requisitos legales y evaluar el cumplimiento',
          body: 'En Medio Ambiente → Requisitos legales registre cada ley, licencia u otro requisito aplicable (fuente, categoría, qué se exige y dónde se aplica). Evalúe el cumplimiento — Cumple, Cumple en parte o No cumple — y fije la fecha de la próxima evaluación. Al evaluar, queda registrada la fecha de la última evaluación. Las evaluaciones atrasadas y los requisitos pendientes de evaluar se señalan en la parte superior de la página.',
        },
      ],
    },
    'normas-checklists': {
      label: 'Normas ISO y referenciales (listas de verificación)',
      articles: [
        {
          title: 'Qué normas tienen lista de verificación propia y dónde encontrarlas',
          body: 'Además de los módulos específicos, hay listas de verificación completas para siete normas, cada una en el dominio donde tiene sentido:\n• ISO 22000 (seguridad alimentaria) e ISO 13485 (productos sanitarios) — Calidad y Operaciones\n• ISO/IEC 20000-1 (gestión de servicios de TI) — Seguridad\n• ISO/IEC 27018 (datos personales en la nube) — Privacidad\n• ISO/IEC 27036 (seguridad en la cadena de suministro) — Terceros\n• NIST AI RMF e ISO/IEC 23894 (riesgo de IA) — Gobernanza de IA\n\nSolo verá las normas de los dominios a los que su perfil da acceso.',
        },
        {
          title: 'Cómo trabajar con la lista de verificación de una norma',
          body: 'Abra la norma en el menú del dominio. En la primera visita se crea la lista de requisitos para su organización. Para cada requisito indique el estado (No implantado, Parcial, Implantado, No aplicable), la evidencia, las notas, el responsable y el plazo. La puntuación de la parte superior mide el avance y se actualiza sola; al marcar un requisito como implantado queda registrada la fecha de finalización.\n\nLos documentos de la norma (manual, procedimientos, registros) se guardan en la Gestión Documental, eligiendo la misma norma. Los perfiles de solo lectura, como el auditor externo, ven la lista pero no la modifican.',
        },
      ],
    },
    fornecedores: {
      label: 'Proveedores (riesgo de terceros)',
      articles: [
        {
          title: 'Cómo enviar un cuestionario de seguridad a un proveedor',
          body: 'En Proveedores, abra el proveedor y, en "Cuestionarios de seguridad", elija la plantilla y haga clic en "Enviar cuestionario". Si el proveedor tiene un correo de contacto, el enlace se envía por correo con el nombre de su organización; en caso contrario, use "Copiar enlace" y envíelo usted. El proveedor responde sin necesidad de cuenta, y el enlace es válido durante 30 días. Con el add-on Vendor Security, puede además adjuntar certificados, políticas o informes (hasta 10 archivos de 10 MB).',
        },
        {
          title: 'Cómo ver las respuestas y cómo se calcula la puntuación',
          body: 'En el proveedor, haga clic en "Ver respuestas". Verá cada pregunta con la respuesta y la marca Favorable, Parcial, Requiere atención, Sin respuesta o Informativa, así como los adjuntos recibidos. Puede mostrar solo lo que requiere atención e imprimir o guardar en PDF.\n\nLa puntuación (0 a 100) es la media de las preguntas puntuables, con el peso de cada una y teniendo en cuenta el sentido de la respuesta: por ejemplo, "Sí" a "¿Han sufrido incidentes de seguridad?" cuenta en contra. Una pregunta puntuable sin respuesta cuenta como cero. 80 o más es riesgo bajo, 60 medio, 40 alto y por debajo de eso crítico.\n\nEn los cuestionarios respondidos antes de esta forma de puntuar, la puntuación guardada en el proveedor no cambia sola: si está de acuerdo con la nueva, use "Aplicar esta puntuación al proveedor".',
        },
        {
          title: 'Cómo crear mi propia plantilla de cuestionario',
          body: 'Las plantillas propias forman parte del add-on Vendor Security (sin él, se usa el cuestionario estándar; en Proveedores → Plantillas puede solicitar la activación). En Proveedores → Plantillas, haga clic en "Nueva plantilla" o duplique el cuestionario estándar. Defina secciones y preguntas (Sí/No, elegir una o varias opciones, texto), cuál es la respuesta favorable o cuántos puntos vale cada opción, y el peso. Los cuestionarios ya enviados conservan las preguntas que tenían, aunque modifique o borre la plantilla.',
        },
        {
          title: 'Cómo programar la reevaluación de un proveedor',
          body: 'La reevaluación periódica forma parte del add-on Vendor Security. Al crear o editar el proveedor, elija "Reevaluar periódicamente" (3, 6, 12, 24 o 36 meses). Los administradores reciben un aviso en la aplicación y por correo 14 días antes y otro cuando pasa la fecha. No se envía nada al proveedor: el nuevo cuestionario se envía cuando usted lo decida. Cuando responde, la fecha siguiente se calcula automáticamente.',
        },
      ],
    },
    'verificacao-identidade': {
      label: 'Verificación de identidad (KYC · KYB · Sanciones)',
      articles: [
        {
          title: 'Cómo funciona la Verificación de identidad (manual y automática)',
          body: 'En Ética → Verificación de identidad se registran solicitudes para personas, empresas y cribado de sanciones/PEP. El módulo funciona siempre, sin depender de ningún proveedor:\n• Modo manual (sin costes adicionales): la solicitud queda registrada y una persona decide — Aprobar o Rechazar — indicando la fundamentación (diligencias realizadas, listas consultadas). El número del documento se guarda enmascarado.\n• Modo automático: un proveedor especializado realiza la verificación. Solo se usa cuando el proveedor está conectado a la plataforma Y un administrador de su organización ha aceptado las condiciones comerciales (cuota de alta única + precio por verificación). Hasta entonces las solicitudes siguen en modo manual, sin costes sorpresa.\n\nEl add-on de Verificación de identidad tiene que estar activo en su licencia.',
        },
        {
          title: 'El resultado de una verificación automática no ha llegado: qué hacer',
          body: 'Los resultados llegan solos desde el proveedor, pero si un aviso se pierde la solicitud puede quedar "En proceso". Hay dos redes de seguridad: la plataforma pregunta al proveedor por las solicitudes pendientes cada 20 minutos, y usted puede pulsar "Actualizar estado" en la propia solicitud para saberlo ya. Si el proveedor aún no tiene resultado, el mensaje se lo indica; puede que la persona no haya completado los pasos (reenvíele el enlace). Una decisión tomada por una persona nunca se modifica por un resultado tardío del proveedor.',
        },
        {
          title: 'Cómo enviar el enlace de verificación a la persona',
          body: 'Cuando una solicitud automática genera un enlace (para fotografiar el documento y hacerse un selfi), aparece en la solicitud: puede copiarlo, abrirlo o enviarlo por correo con "enviar por correo" — el correo sale en nombre de su organización y no incluye el nombre de la persona. Cada solicitud permite hasta 3 envíos por correo; después copie el enlace y envíelo por su medio habitual. El enlace solo funciona mientras la solicitud está sin completar.',
        },
        {
          title: 'Qué veo cuando tengo que decidir sobre una solicitud',
          body: 'Las solicitudes "Pendiente de decisión" muestran lo que ayuda a decidir: las alertas del proveedor (por ejemplo, documento caducado), un aviso si el nombre leído en el documento no coincide con el de la solicitud, lo que se escribió en la solicitud manual (el número del documento aparece enmascarado) y si la solicitud quedó en manual por haberse alcanzado el tope mensual. Puede aprobar o rechazar con fundamentación. Un rechazo automático puede ser revisado una vez por una persona (por ejemplo, un falso positivo en una lista de sanciones); una decisión humana es definitiva. Los cribados creados en AML acompañan al resultado: la lista de AML se actualiza cuando se decide la solicitud.',
        },
        {
          title: 'Tope mensual de consumo de la verificación automática',
          body: 'Las condiciones comerciales pueden incluir un tope de consumo mensual. Mientras el consumo esté por debajo del tope, las solicitudes siguen en automático; cuando una nueva solicitud fuera a superarlo, queda en modo manual (sin coste) hasta el mes siguiente, y la pantalla lo avisa. El tope es un límite de seguridad y no un mínimo: nunca paga más de lo acordado sin haberlo aceptado. El consumo del mes y el tope aparecen en la tarjeta del modo.',
        },
        {
          title: 'Qué proveedores realizan la verificación automática y quién elige',
          body: 'La plataforma se conecta con varios proveedores especializados (Didit, Sumsub, Trulioo, Stripe Identity y OpenSanctions) y cada tipo de solicitud — personas, empresas, sanciones/PEP — puede ser tratado por un proveedor distinto. Quien elige es el equipo de la plataforma, que puede cambiar de proveedor en cualquier momento sin que usted tenga que hacer nada: las condiciones que aceptó y lo que paga por verificación no cambian con el proveedor. Cuando la solicitud genera un enlace (por ejemplo, para fotografiar el documento y hacerse un selfi), aparece en la solicitud: cópielo y envíelo a la persona que se va a verificar. Si ningún proveedor puede tratar una solicitud, esta queda en modo manual.',
        },
        {
          title: 'Cómo aceptar las condiciones comerciales de la verificación automática',
          body: 'Cuando Contemporary Constellation propone condiciones para su organización, aparecen en la tarjeta del modo en Verificación de identidad: cuota de alta (única) y precio de pago por uso por funcionalidad (personas, empresas, sanciones). Un administrador las revisa y hace clic en "Aceptar condiciones". Si las condiciones se revisan, hay que aceptar la nueva versión. Cada verificación automática guarda el precio en vigor y el consumo del mes se muestra en la misma tarjeta. Las verificaciones manuales nunca tienen coste.',
        },
      ],
    },
    relatorios: {
      label: 'Informes y Consejo',
      articles: [
        {
          title: 'Cómo generar un Board Report para la dirección',
          body: 'En Informes → Board Reports haga clic en «Nuevo informe», indique el título, el periodo y las secciones y guarde. En la pestaña «Board Packs», abra el pack, añada los firmantes (nombre, correo y cargo) y haga clic en «Pedir aprobación»: el contenido queda fijado en ese momento. Los firmantes con cuenta reciben un correo cuando el envío está configurado; puede reenviarlo a quienes faltan o retirar la solicitud (el pack vuelve a borrador y se retiran las firmas). Cada firmante entra en la aplicación con su correo, abre el pack y hace clic en «Firmar». Es una aprobación registrada en la aplicación (quién y cuándo), no una firma electrónica cualificada. «Descargar PDF» genera el documento en el idioma elegido.',
        },
        {
          title: 'Cómo programar informes automáticos',
          body: 'En Informes → Informes programados haga clic en «Nueva programación» y defina el nombre, el tipo, el formato (PDF, Excel o JSON), el idioma, la frecuencia (diaria, semanal, mensual o trimestral), los destinatarios y, cuando se apliquen, el proyecto y la norma. Cada envío refleja la situación del día en que se genera. Con «Generar ahora» lo prueba sin esperar. Si el entorno no tiene el correo configurado, la pantalla lo avisa y el informe queda solo en el historial. Con el complemento Advanced Reporting el archivo puede ir adjunto.',
        },
        {
          title: '¿Dónde veo el historial de informes generados?',
          body: 'En Informes → Historial de informes verá los informes generados con el tipo, el formato, la fecha y los filtros usados. Puede filtrar por tipo, descargar y borrar. Solo ve los informes de los módulos a los que tiene acceso. Los nombres de archivo empiezan por la fecha (AAAAMMDD).',
        },
        {
          title: '¿Qué informes hay y quién puede generarlos?',
          body: 'Resumen de cumplimiento, Registro de riesgos, Estado de las tareas, Brechas de evidencias, Estado por norma y SoA, Proveedores y riesgo de terceros, Políticas y aceptaciones, Protección de datos (RGPD) e Incidentes; el informe de una auditoría se genera en la página de la auditoría. Para generar se necesita acceso de escritura a Informes y acceso al módulo del que trata el informe. El informe de Incidentes muestra los registros (NIS2, DORA, operación de TI) a los que tiene acceso e indica lo que ha quedado fuera. Los documentos se generan en portugués, inglés, español o francés.',
        },
        {
          title: '¿Qué incluye el complemento Advanced Reporting?',
          body: 'Panel ejecutivo, informe consolidado de auditorías, hallazgos y CAPA, la pestaña «A medida» para montar y guardar informes, la pestaña «Evolución» con la variación frente al periodo anterior y el archivo adjunto en los informes programados. Cuesta 59 €/mes (sin IVA). Sin el complemento, los informes guardados siguen siendo legibles y el panel ejecutivo y las auditorías consolidadas generan el resumen de cumplimiento.',
        },
        {
          title: 'Cómo usar el endpoint GET /reports/kpis',
          body: 'Para integraciones personalizadas, el endpoint GET /api/v1/reports/kpis devuelve una instantánea unificada: {complianceScore, riskCounts: {critical, high, medium, low, total}, openTasks, evidenceCoverage}. Requiere autenticación JWT. Ideal para paneles personalizados o integraciones con PowerBI/Tableau.',
        },
      ],
    },
    iguard: {
      label: 'iGuard',
      articles: [
        {
          title: '¿Qué es iGuard y para qué sirve?',
          body: 'iGuard es el agente de cumplimiento de endpoints de iComply. Una vez instalado en los dispositivos del equipo, supervisa en tiempo real: cifrado de disco, bloqueo de pantalla, antivirus activo, versión del sistema operativo y estado del cortafuegos. Los resultados aparecen en el panel de iGuard con alertas automáticas para los dispositivos no conformes.',
        },
        {
          title: 'Cómo instalar iGuard en macOS',
          body: '1. Vaya a iGuard → Instalar iGuard y genere el token\n2. Descargue el archivo para su Mac (Apple Silicon o Intel)\n3. En el Terminal, en la carpeta del archivo, pegue los comandos que muestra la pantalla (ya llevan el token)\n4. En «Verificar instalación», compruebe el último informe\n\nmacOS bloquea la primera ejecución porque el archivo todavía no está firmado: Ajustes del Sistema → Privacidad y seguridad → «Abrir igualmente». No hace falta sudo.',
        },
        {
          title: 'Cómo instalar iGuard en Windows',
          body: '1. Vaya a iGuard → Instalar iGuard y genere el token\n2. Descargue iGuard.exe\n3. Abra PowerShell como Administrador, en la carpeta del archivo, y pegue los comandos que muestra la pantalla\n4. El agente envía un informe y queda en una tarea programada diaria\n\nEl archivo todavía no está firmado: SmartScreen puede avisar en la primera ejecución («Más información» → «Ejecutar de todas formas»). Si el Control inteligente de aplicaciones de Windows 11 está activado, el archivo se bloquea sin opción de ejecutarlo: en ese equipo el agente solo podrá instalarse cuando el archivo esté firmado. No desactive esa protección para instalarlo.',
        },
        {
          title: '¿Qué significa un dispositivo "No conforme"?',
          body: 'Un dispositivo no es conforme cuando falla en uno o varios de los siguientes controles (mapeados a ISO 27001 A.8.1 y A.8.7):\n• Sin cifrado de disco (BitLocker/FileVault)\n• Bloqueo de pantalla inactivo o con plazo > 5 minutos\n• Antivirus no instalado o desactualizado\n• Sistema operativo con parches pendientes desde hace más de 30 días\n\nEl propietario del dispositivo recibe una notificación con instrucciones de remediación.',
        },
        {
          title: 'Cómo eliminar un dispositivo de iGuard',
          body: 'En iGuard, en la tarjeta del dispositivo, elija «Revocar»: deja de aceptarse lo que envíe el agente. Para quitarlo también del ordenador:\n• macOS y Linux: ./iguard service uninstall (con sudo si se instaló con sudo) y borre el archivo y la carpeta .iguard\n• Windows: .\\iguard.exe service uninstall (PowerShell como Administrador) y borre el archivo y la carpeta .iguard',
        },
      ],
    },
    'gdpr-nis2': {
      label: 'RGPD y NIS2',
      articles: [
        {
          title: 'Cómo gestionar las actividades de tratamiento de datos (RAT/ROPA)',
          body: 'En RGPD → ROPA (Registro de Actividades de Tratamiento), cree una entrada por cada tratamiento de datos personales. Para cada actividad defina: finalidad, base jurídica (contrato, obligación legal, consentimiento, interés legítimo), categorías de datos, plazo de conservación y subencargados. El registro es obligatorio según el art. 30 del RGPD para organizaciones con ≥250 empleados o tratamientos de alto riesgo.',
        },
        {
          title: 'Cómo hacer una EIPD/DPIA (Evaluación de impacto)',
          body: 'Cuando un tratamiento pueda entrañar un alto riesgo (por ejemplo, videovigilancia a gran escala, elaboración de perfiles o datos sensibles), el RGPD exige una DPIA antes de iniciarlo. En RGPD → pestaña "DPIAs", haga clic en "Nueva DPIA" y describa el tratamiento, la necesidad, la proporcionalidad, los riesgos y las medidas. Con el lápiz se modifican el texto y el estado (Borrador, En revisión, Finalizada). Con el add-on DPIA Wizard, el botón "Evaluación guiada" de cada fila le lleva paso a paso hasta el documento para firmar.',
        },
        {
          title: 'Evaluación guiada de una DPIA (add-on DPIA Wizard)',
          body: 'En RGPD → DPIAs, cree la evaluación y haga clic en el botón "Evaluación guiada" de la fila. Son cuatro pasos:\n1. Obligatoriedad: marque los criterios que se aplican y justifique la decisión.\n2. Tratamiento: vincule la actividad de tratamiento y describa el tratamiento, la necesidad, la proporcionalidad y la opinión de los interesados.\n3. Riesgos: para cada riesgo, evalúe la probabilidad y la gravedad antes y después de las medidas.\n4. Dictamen y resultado: registre el dictamen del delegado de protección de datos y el resultado.\n\nLa aplicación sugiere, pero la decisión es de la organización. Si el riesgo sigue siendo alto, el artículo 36 obliga a consultar a la autoridad de control antes de iniciar el tratamiento. En "Documento" se imprime o se guarda en PDF para firmar. Sin el add-on, lo ya registrado sigue siendo visible.',
        },
        {
          title: 'Cómo responder a una solicitud de ejercicio de derechos (DSAR)',
          body: 'En RGPD → pestaña "DSAR — Solicitudes" registre cada solicitud (o recíbala por el formulario público, cuya dirección aparece en la parte superior para copiarla). El plazo de respuesta se calcula a partir de la recepción y la lista muestra cuántos días faltan. Puede cambiar el estado y anotar la respuesta dada. Con el add-on DSAR Workflows, el botón "Tramitar solicitud" permite además asignar un responsable, registrar la verificación de identidad, prorrogar el plazo, adjuntar archivos, responder al interesado y generar el expediente de la solicitud.',
        },
        {
          title: 'Prorrogar el plazo y responder al interesado (add-on DSAR Workflows)',
          body: 'En "Tramitar solicitud":\n1. Elija el responsable: recibe avisos 7 y 3 días antes del plazo y cuando este vence (si no hay responsable, se avisa a los administradores).\n2. Registre cómo se confirmó la identidad, sin copiar datos del documento.\n3. Si necesita más tiempo, prorrogue por 1 o 2 meses, una sola vez, con justificación; hay que informar al interesado en el plazo de un mes desde la recepción, por correo electrónico o por otro medio que quede registrado.\n4. Adjunte los archivos (hasta 10 MB cada uno) y envíe la respuesta por correo, después de revisarla, o registre la que se envió por otro medio.\n5. En "Expediente" se imprime o se guarda en PDF la solicitud, las comunicaciones, los archivos y el historial.\n\nLas respuestas del interesado al correo llegan a quien lo envió. Una solicitud con comunicaciones registradas ya no puede borrarse, para que la prueba se conserve.',
        },
        {
          title: 'Cómo mapear los controles NIS2 en iComply',
          body: 'iComply tiene precargados los 10 grupos de medidas del art. 21 de la Directiva NIS2:\n1. Políticas de análisis de riesgos\n2. Gestión de incidentes\n3. Continuidad de las actividades\n4. Seguridad de la cadena de suministro\n5. Seguridad en la adquisición de sistemas\n6. Evaluación de la eficacia\n7. Ciberhigiene y formación\n8. Criptografía\n9. Seguridad de los recursos humanos y control de acceso\n10. Autenticación multifactor\n\nEn Cumplimiento → NIS2 puede marcar el estado de cada medida y añadir evidencias.',
        },
      ],
    },
    'governacao-ia': {
      label: 'Gobernanza de IA',
      articles: [
        {
          title: 'Cómo registrar los sistemas de IA de la organización',
          body: 'En Gobernanza de IA → pestaña "Inventario de IA", haga clic en "Añadir sistema" e indique el nombre, el proveedor, la finalidad, el nivel de riesgo del Reglamento de IA y el estado. En las pestañas "Riesgos de IA" e "Impact Assessment" registre los riesgos y las evaluaciones de impacto, vinculados al sistema. Con "Abrir" se consulta la ficha de cada sistema.',
        },
        {
          title: 'Clasificar un sistema de IA y mantener el inventario (add-on AI Inventory)',
          body: 'Abra la ficha del sistema:\n1. Datos: complete y corrija la información; "Retirar" saca el sistema del inventario en uso sin borrar nada, y puede reponerse.\n2. Clasificación: responda a las preguntas sobre prácticas prohibidas (artículo 5), anexo I y anexo III, perfiles, excepción del artículo 6, apartado 3, y transparencia (artículo 50). La aplicación sugiere un nivel; la decisión es de la organización y, si difiere de la sugerencia o usa la excepción, tiene que justificarse.\n3. Vínculos: asocie cláusulas y controles de ISO/IEC 42001 y evaluaciones de impacto.\n\nEn la parte superior del inventario puede exportar a Excel o generar el documento para imprimir o guardar en PDF. Sin el add-on, lo ya registrado sigue siendo visible.',
        },
      ],
    },
    admin: {
      label: 'Administración',
      articles: [
        {
          title: 'Cómo saber que hay una nueva solicitud de soporte y quién la responde',
          body: 'Cuando un usuario abre una solicitud en Ayuda → Soporte, el equipo de soporte recibe de inmediato un correo con el resumen (asunto, organización, autor, categoría, prioridad y el comienzo del texto) y un botón que abre la solicitud lista para responder. Lo mismo ocurre cuando el cliente responde. Quien abrió la solicitud recibe un correo cuando soporte responde (las notas internas nunca se envían) y cuando la solicitud se resuelve, con enlace directo a la solicitud.\n\nLos avisos van a la dirección configurada en SUPPORT_NOTIFY_EMAIL (por ejemplo, el buzón de soporte compartido); si no la hay, a los usuarios con el perfil Agente de Soporte y, en su defecto, a los superadministradores de la plataforma. En Soporte · Tickets, el menú muestra cuántas solicitudes esperan respuesta.',
        },
        {
          title: 'Qué es el perfil Agente de Soporte',
          body: 'Es un perfil solo para atender solicitudes de soporte: ve todas las solicitudes, responde, escribe notas internas y asigna/cierra solicitudes, pero no tiene acceso a ningún módulo de la plataforma ni a los datos de los clientes fuera de las solicitudes. Solo un superadministrador de la plataforma puede crearlo (Configuración → Usuarios → Invitar → Agente de Soporte), y solo funciona en la organización de la plataforma — un usuario creado en otra organización con este perfil no ve solicitudes de nadie.',
        },
        {
          title: 'Cómo activar la autenticación de dos factores (2FA)',
          body: 'Cada persona activa la 2FA en Configuración → Seguridad: inicie la configuración, escanee el código QR con una aplicación de autenticación (Google Authenticator, Authy, 1Password) y confirme con el código de 6 dígitos. Se muestran 10 códigos de recuperación una sola vez: guárdelos fuera del teléfono. Cada código sirve una vez. Si ya tenía la 2FA activa, puede generar los códigos en la misma pantalla.',
        },
        {
          title: 'Cómo personalizar el Trust Center público',
          body: 'En Configuración → Trust Center, configure lo que se muestra públicamente en la página /trust de su organización: puntuación de cumplimiento, marcos activos, políticas aprobadas, última auditoría. También puede definir el título, el mensaje, el color y el correo de contacto. La página solo es visible al público con el add-on Trust Center (29 €/mes, incluido en el plan Enterprise); una vez guardada, el enlace puede compartirse con clientes, socios y auditores. Pueden configurar el Trust Center el Administrador, el CISO, el Gestor de Cumplimiento y el Consultor. Con la sección Riesgos activada, la página muestra los totales por nivel y por estado, sin identificar ningún riesgo.',
        },
        {
          title: 'Cómo ver los registros de auditoría (Audit Trail)',
          body: 'En Configuración → Registros de auditoría verá el historial completo de acciones: inicio de sesión, creación/edición/eliminación de riesgos, aprobación de políticas, descarga de informes. Cada entrada incluye usuario, marca de tiempo, dirección IP y user-agent. Puede filtrar por usuario, tipo de acción o periodo. Los registros son inmutables y se conservan durante 12 meses.',
        },
        {
          title: 'Me he quedado sin acceso: cómo recuperar la cuenta',
          body: 'Contraseña olvidada: use la opción de recuperación en la pantalla de acceso. Sin el teléfono: entre con un código de recuperación. Como alternativa, un administrador puede, en Configuración → Usuarios, enviarle un enlace para definir una contraseña nueva (válido 24 horas) o restablecer la 2FA. Si ningún administrador puede entrar, contacte con el soporte. Recomendamos al menos dos administradores por organización.',
        },
        {
          title: 'Cómo crear y activar una automatización',
          body: 'En Herramientas → Motor de Automatizaciones, cree una regla con un desencadenante, condiciones y acciones, y guárdela y actívela. Las reglas activas se comprueban automáticamente. Al activar, los registros que ya cumplen las condiciones quedan fuera, salvo que decida incluirlos. Cada regla actúa una vez por registro y el historial muestra todo lo que se ha hecho. Las reglas creadas antes aparecen pendientes de activación.',
        },
        {
          title: 'Cómo gestionar los enlaces públicos',
          body: 'En los formularios de recogida, los cuestionarios de proveedores y los accesos de auditor, quien los gestiona puede copiar el enlace, generar uno nuevo (el anterior deja de funcionar), desactivarlo, reactivarlo y fijar su caducidad. Quien solo consulta no ve el enlace.',
        },
      ],
    },
    vulnerabilidades: {
      label: 'Vulnerabilidades',
      articles: [
        {
          title: 'Cómo registrar una vulnerabilidad y seguir el plazo (add-on Vulnerability Tracking)',
          body: 'En Vulnerabilidades, haga clic en "Nueva vulnerabilidad" e indique el título, el activo afectado y la gravedad (o solo la puntuación CVSS, y la gravedad sigue la escala CVSS). El plazo se calcula a partir de la fecha de detección con los días que la organización haya definido en "Plazos" (inicialmente: crítica 7, alta 30, media 90, baja 180; las informativas no tienen plazo). Puede fijar un plazo a mano. Cambiar los días no altera los plazos ya definidos. Cada día, el responsable (o los administradores, cuando no hay responsable) recibe un resumen de lo que está fuera de plazo o vence en 3 días; el correo solo lleva referencias y fechas.',
        },
        {
          title: 'Cómo importar el CSV de una herramienta de análisis',
          body: 'En Vulnerabilidades → "Importar CSV", elija el archivo (Nessus, Qualys, OpenVAS, Defender o hecho a mano; hasta 5000 líneas y 5 MB). Confirme las columnas y vea lo que va a ocurrir antes de guardar. Una importación posterior reconoce lo que ya está registrado (mismo identificador, activo y puerto) y no duplica ni modifica lo que usted decidió; lo que se había dado por corregido y vuelve a aparecer se reabre con un nuevo plazo. Justo después de una importación puede anularla: solo se eliminan los registros que nadie ha tocado.',
        },
        {
          title: 'Cómo demostrar el tratamiento a un auditor',
          body: 'Para cerrar una vulnerabilidad, elija el estado "Corregida", "Riesgo aceptado" o "Falso positivo" y escriba la justificación; la aceptación del riesgo pide una fecha para volver a revisarlo. En cada registro puede vincular un riesgo y evidencias y añadir notas, y el historial muestra quién cambió qué y cuándo. "Informe (PDF)" resume la situación, el cumplimiento de los plazos, lo que está atrasado y los riesgos aceptados; "Exportar CSV" se lleva el registro completo. Sin el add-on, lo ya registrado sigue siendo visible y exportable en CSV.',
        },
      ],
    },
    fria: {
      label: 'Derechos fundamentales (FRIA)',
      articles: [
        {
          title: 'Cuándo se exige la evaluación de impacto en los derechos fundamentales (artículo 27)',
          body: 'El artículo 27 del Reglamento de IA exige la evaluación, antes de la primera utilización de un sistema de alto riesgo del anexo III, a los organismos de Derecho público, a las entidades privadas que prestan servicios públicos y, sea quien sea, a quien utiliza sistemas de evaluación de la solvencia o de evaluación de riesgos y fijación de precios en seguros de vida y de salud (anexo III, punto 5, letras b) y c)). Los sistemas de infraestructuras críticas (punto 2) quedan fuera. Se aplica a partir del 2 de diciembre de 2027. En cada evaluación, el paso "Encuadre" muestra el resultado según lo que usted indique; la decisión es de la organización.',
        },
        {
          title: 'Cómo hacer una evaluación (add-on FRIA Engine)',
          body: 'En Gobernanza de IA → "FRIA · Derechos fundamentales", haga clic en "Nueva evaluación" y, si existe, elija el sistema del inventario (la finalidad, la supervisión y el ámbito se traen para que los compruebe). Recorra los pasos: encuadre, utilización, personas afectadas, riesgos, supervisión y respuesta, conclusión. Puede guardar a medias. En el paso "Aprobación" verá lo que falta; al aprobar se guarda una copia de la versión con su nombre y la fecha.',
        },
        {
          title: 'Notificación, revisión y documento',
          body: 'Una vez aprobada, registre en el paso "Aprobación" la fecha, la autoridad y la referencia de la notificación, o el motivo de la dispensa. iComply no envía nada a la autoridad y el PDF no sustituye al modelo de cuestionario de la Oficina de IA. Cuando algo cambie, abra una nueva revisión y escriba qué ha cambiado: la versión aprobada sigue disponible. Fije la próxima revisión y quien hace el seguimiento recibe una alerta 30 días antes y otra si pasa la fecha. Sin el add-on, lo registrado sigue siendo visible y puede descargarse en PDF.',
        },
      ],
    },
    'rotulagem-ia': {
      label: 'Etiquetado de IA',
      articles: [
        {
          title: 'Qué exige el artículo 50, y a quién',
          body: 'Desde el 2 de agosto de 2026, quien ofrece un sistema que genera contenidos los marca en formato legible por máquina; quien usa la IA bajo su autoridad revela las ultrasuplantaciones en imagen, audio o vídeo, y los textos publicados para informar al público sobre asuntos de interés público. Quien habla con un asistente debe saber que es una IA, y quien está sujeto a reconocimiento de emociones o categorización biométrica es informado. No hay etiquetado retroactivo de imágenes, audio y vídeo anteriores; un texto publicado a partir de esa fecha cuenta, aunque se escribiera antes.',
        },
        {
          title: 'Cómo registrar y decidir un contenido (add-on AI Labelling)',
          body: 'En Gobernanza de IA → "Etiquetado de IA", pulsa "Nuevo contenido", escribe el título y elige el formato. En el paso "Preguntas" indica qué hizo la IA y el papel de la organización; las preguntas siguientes aparecen según las respuestas y el resultado se actualiza al momento. En "Tratamiento" confirma si etiquetas, redacta el aviso (o usa el texto de la política), indica dónde aparece y, si eres el proveedor del sistema, el marcado técnico. Pulsa "Guardar". La aplicación sugiere; la decisión es de la organización.',
        },
        {
          title: 'Aprobar, publicar, verificar y corregir',
          body: 'En el paso "Aprobación y publicación" ves lo que falta. Al aprobar se guarda una copia de la versión con el nombre de quien aprobó y la fecha, disponible en PDF. Después registra dónde y cuándo publicaste. En "Verificaciones" registra las verificaciones por muestreo y los fallos comunicados, con lo encontrado, el impacto, la causa y la corrección; un fallo queda abierto hasta que se cierra con su corrección. La persona responsable recibe un aviso 7 días antes de la siguiente verificación y otro si se pasa la fecha. Para cambiar un contenido aprobado, abre una nueva versión: la fecha de creación, la revisión humana y las confirmaciones deben rellenarse de nuevo, y la versión publicada se sigue verificando hasta que publiques la nueva o la retires. Si otra persona cambia el registro mientras lo tienes abierto, la aplicación te pide que lo revises antes de guardar o aprobar.',
        },
        {
          title: 'Política de etiquetado, kit de etiquetas e imágenes',
          body: 'En la pestaña "Política" indica quién tiene la responsabilidad editorial, cómo se decide y aprueba, la periodicidad de las verificaciones y los textos aprobados en cuatro idiomas; descárgala en PDF. En "Guía y kit de etiquetas" copias pies, notas, código para la página web y guiones de aviso hablado; pones el icono oficial de la UE (o «AI» con palabras en tu idioma) en una esquina de una imagen (el archivo no sale del ordenador) y compruebas si un archivo ya trae indicios de marcado. La aplicación no detecta si un contenido se hizo con IA ni inserta marcas de agua.',
        },
        {
          title: 'Formación del equipo: sesión de 30 minutos',
          body: 'Para quien crea, revisa o publica contenidos. 1) 5 min: los cuatro deberes del artículo 50 y la fecha del 2 de agosto de 2026. 2) 10 min: tres casos reales de la organización clasificados en común (una imagen generada, un texto de interés público, un contenido que no necesita etiqueta). 3) 5 min: qué cuenta como revisión humana — comprobar los hechos y poder modificar o rechazar; corregir la ortografía no cuenta. 4) 5 min: dónde poner el aviso en imagen, vídeo, audio y texto, y la accesibilidad. 5) 5 min: a quién comunicar un fallo. Preguntas de comprobación: ¿una persona inventada con aspecto real puede ser una ultrasuplantación? (sí); ¿un texto revisado solo en la ortografía queda sin aviso? (no); ¿el aviso puede estar solo en los metadatos? (no). Anota la asistencia y la fecha en la política, en "Sensibilización y formación". El curso completo, con test, está en el Centro de Formación.',
        },
        {
          title: 'Ejemplos prácticos',
          body: 'Imagen generada de una persona o un lugar con aspecto real: etiquetar. Ilustración claramente irreal: no es ultrasuplantación. Foto del producto verdadero sobre un fondo creado por IA, sin engañar sobre el producto: no es ultrasuplantación. Noticia o comunicado de interés público escrito por IA sin revisión: indicar que fue generado por IA; con revisión sustantiva y responsabilidad editorial: exento. Descripción de producto sin alegaciones de salud, seguridad o sostenibilidad: sin obligación de etiquetar. Traducción por IA de un texto de interés público: necesita revisión humana o aviso. Contenido íntimo sin consentimiento: prohibido, con o sin etiqueta.',
        },
      ],
    },
    'monitorizacao-regulatoria': {
      label: 'Actualidad regulatoria',
      articles: [
        {
          title: 'De dónde vienen las publicaciones (add-on Regulatory Monitoring)',
          body: 'Con el add-on, iComply lee tres veces al día fuentes oficiales de Portugal y de la Unión Europea (Diário da República, CNPD, CNCS, EUR-Lex, EDPB, autoridades europeas, entre otras) y, si las elige, de España, Francia, Reino Unido, Italia y la OCDE. Los temas se asignan automáticamente a partir del título y del resumen. El texto no se reescribe: «Ver fuente» abre el original. La cobertura no es exhaustiva y hay autoridades que no permiten la lectura automática.',
        },
        {
          title: 'Elegir temas, fuentes y alertas',
          body: 'En Actualidad regulatoria, pulse «Qué seguir», marque los temas y las fuentes y, si lo desea, la alerta diaria a los administradores (correo y notificación). Mientras no guarde una elección, se siguen todos los temas en las fuentes de Portugal y de la Unión Europea. Cada fuente muestra cuándo se leyó y si la última lectura falló.',
        },
        {
          title: 'Convertir una publicación en cambio o tarea',
          body: 'En cada publicación, «Registrar como cambio» crea una entrada en el registro de cambios regulatorios; «Crear tarea» pide el proyecto, el responsable y la fecha límite. Si el add-on termina, lo que registró sigue visible, igual que las entradas que ya existían.',
        },
      ],
    },
    api: {
      label: 'API e integraciones',
      articles: [
        {
          title: 'Cómo crear una clave de API (add-on API Access)',
          body: 'Un administrador abre el menú de su nombre → API (o Configuración → Claves de API) → "Nueva clave", le da un nombre, elige solo los permisos necesarios y, si lo desea, una fecha de caducidad y un límite de peticiones por minuto. La clave se muestra una única vez: cópiela y guárdela de forma segura. En las peticiones, envíela en la cabecera X-API-Key. Cada clave solo da acceso a las rutas /integration. Puede ver las últimas peticiones y revocar la clave en cualquier momento. Sin el add-on no es posible crear claves y las existentes dejan de funcionar.',
        },
        {
          title: '¿Dónde está la documentación de la API REST?',
          body: 'La documentación completa con todos los endpoints, parámetros y ejemplos está disponible en /docs/api dentro de iComply. Los ejemplos para conectar otros sistemas (claves de API y verificación de la firma de los webhooks) están al principio de esa página. La documentación interactiva Swagger permite probar los endpoints directamente en el navegador.',
        },
        {
          title: 'Cómo integrar evidencias automáticamente (GitHub, AWS, Azure)',
          body: 'En Configuración → Integraciones → Nueva integración, seleccione el proveedor:\n• GitHub — importa registros de auditoría de repositorios\n• AWS CloudTrail — importa registros de actividad de AWS\n• Azure AD — importa registros de autenticación y accesos\n• GCP Audit — importa registros de actividad de Google Cloud\n\nConfigure las credenciales de cada proveedor y defina la frecuencia de sincronización (horaria, diaria). Las evidencias se importan automáticamente y se asocian a los controles correspondientes.',
        },
        {
          title: 'Cómo configurar webhooks para notificaciones externas',
          body: 'En Configuración → Webhooks, registre la dirección de destino (pública, http o https) y elija los eventos: riesgos, tareas, acciones correctivas, evidencias, auditorías, proveedores, políticas, RGPD e incidentes. El envío requiere el add-on API Access. Cada petición es un POST en JSON, firmado con el secret del webhook (botón de copiar en la lista). Si el destino falla, volvemos a intentarlo al cabo de 1 min, 5 min, 30 min, 2 h y 12 h; tras 10 eventos seguidos sin entrega el webhook queda en pausa. Los eventos de retraso y de evidencias a punto de caducar se envían una vez al día. La importación por Excel no genera eventos. El cuerpo tiene el formato de iComply: para Slack, Teams o Jira se necesita un paso intermedio que lo convierta.',
        },
      ],
    },
  },
};

export default text;
