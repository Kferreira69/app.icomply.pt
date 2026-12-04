import type { IntegrationGuideContent } from './integration-api-guide.pt';

export const integrationGuideEs: IntegrationGuideContent = {
  title: 'Conectar otros sistemas: claves de API y webhooks',
  introBeforeLink: 'Para las integraciones no utilice el token de una persona: cree una',
  introLink: 'clave de API',
  introAfterLink: 'solo con los permisos necesarios (complemento API Access). La clave va en la cabecera',
  introAfterHeader: 'y solo da acceso a las rutas',
  readHeading: 'Comprobar la clave y leer los riesgos modificados desde una fecha',
  responseIs: 'La respuesta es',
  responseNotes: ', ordenada por fecha de modificación. No incluye campos de usuarios (nombres, emails) ni ficheros; los textos de los registros se envían tal como se escribieron.',
  createHeading: 'Crear un riesgo, una tarea y un incidente',
  values: 'Valores: likelihood RARE, UNLIKELY, POSSIBLE, LIKELY, ALMOST_CERTAIN · impact NEGLIGIBLE, MINOR, MODERATE, MAJOR, CATASTROPHIC · priority de tarea LOW, MEDIUM, HIGH, CRITICAL · priority de incidente de P1 a P4.',
  errorsHeading: 'Errores',
  errors: '401 clave no válida, revocada o caducada · 403 sin el permiso o complemento inactivo · 429 límite por minuto de la clave · 400 datos no válidos.',
  signatureHeading: 'Verificar la firma de un webhook (Node.js)',
  bodySent: 'Cuerpo enviado:',
  theWord: 'El',
  idRepeats: 'se repite en los reintentos: utilícelo para ignorar los duplicados. Configuración en',
  webhooksLink: 'Configuración → Webhooks',
};
