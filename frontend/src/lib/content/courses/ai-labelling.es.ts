// Spanish text of the art. 50 course. Same order as ai-labelling.ts.
import type { Course } from './ai-labelling';

const course: Course = {
  title: 'Etiquetado de contenidos de IA — artículo 50',
  subtitle: 'Cinco lecciones escritas y un test de ocho preguntas, para quien crea, revisa o publica contenidos.',
  duration: '30 min',
  level: 'Principiante',
  ui: {
    card: 'Curso escrito',
    open: 'Abrir el curso',
    back: 'Volver al Centro de Formación',
    lesson: 'Lección',
    quiz: 'Test de conocimientos',
    quizIntro: 'Elija una respuesta en cada pregunta y pulse «Ver resultado».',
    check: 'Ver resultado',
    right: 'Correcto.',
    wrong: 'La respuesta correcta es otra.',
    score: 'Respuestas correctas',
    retry: 'Repetir el test',
    openModule: 'Abrir el módulo Etiquetado de IA',
    note: 'iComply no guarda el resultado de este test. Registre quién hizo la formación y cuándo, por ejemplo en la formación de RR. HH. o en la política de etiquetado.',
    disclaimer: 'Material de sensibilización. No sustituye la lectura del Reglamento ni el asesoramiento jurídico sobre un caso concreto.',
  },
  lessons: [
    {
      title: 'Qué pide el artículo 50, y a quién',
      minutes: 5,
      paragraphs: [
        'El artículo 50 del Reglamento de Inteligencia Artificial se aplica desde el 2 de agosto de 2026. Las obligaciones dependen del papel de la organización en cada caso: proveedor (pone el sistema a disposición) o responsable del despliegue (utiliza el sistema bajo su propia autoridad). Una misma organización puede tener los dos papeles.',
        'La información debe ser clara y distinguible, llegar a más tardar en la primera interacción o exposición y cumplir los requisitos de accesibilidad. El incumplimiento puede acarrear multas de hasta 15 millones de euros o el 3 % del volumen de negocios anual mundial; para las pymes se aplica la cantidad menor.',
      ],
      points: [
        'Proveedor de un sistema que interactúa con personas: la persona sabe que habla con una IA, salvo que sea evidente.',
        'Proveedor de un sistema que genera texto, imagen, audio o vídeo: los resultados se marcan en un formato legible por máquina y son detectables como artificiales. La mera asistencia a la edición estándar queda fuera. Los sistemas introducidos en el mercado antes del 2 de agosto de 2026 tenían hasta el 2 de diciembre de 2026 para cumplir el marcado.',
        'Responsable del despliegue de reconocimiento de emociones o categorización biométrica: informa a las personas expuestas.',
        'Responsable del despliegue que genera o manipula imagen, audio o vídeo que constituya una ultrasuplantación: divulga que ha sido generado o manipulado artificialmente.',
        'Responsable del despliegue que publica texto generado por IA para informar al público sobre asuntos de interés público: lo divulga, salvo la excepción de revisión humana con responsabilidad editorial.',
      ],
    },
    {
      title: 'Qué es una ultrasuplantación',
      minutes: 8,
      paragraphs: [
        'Las directrices de la Comisión desglosan la definición del artículo 3, punto 60, en cuatro criterios. Son acumulativos: si falla uno, no hay ultrasuplantación.',
        'Una obra manifiestamente artística, creativa, satírica o de ficción también debe señalarse, pero de forma adecuada, sin perjudicar su presentación o disfrute. Si el contenido es sobre todo informativo o comercial, prevalece ese carácter. El contenido íntimo sin consentimiento y el material de abuso sexual de menores están prohibidos, con o sin etiqueta.',
      ],
      points: [
        'Un parecido apreciable con lo representado; no necesita ser idéntico.',
        'Algo que existe, puede existir de forma plausible o podría haber existido. Un dragón o un elefante al volante quedan fuera.',
        'Se trata de personas (incluidos avatares realistas), objetos, lugares, entidades o sucesos.',
        'El contenido llevaría falsamente a una persona a considerarlo auténtico o veraz.',
      ],
    },
    {
      title: 'Texto de interés público y fechas',
      minutes: 6,
      paragraphs: [
        'El texto publicado para informar al público sobre asuntos de interés público (por ejemplo salud, medio ambiente, seguridad, política o economía) debe señalarse. La excepción exige dos cosas a la vez: revisión humana o control editorial, y una persona física o jurídica con responsabilidad editorial por la publicación.',
        'La revisión debe ser sustantiva: comprobar los hechos y poder modificar o rechazar el texto. Corregir la ortografía no cuenta. Si la IA vuelve a modificar el texto después de la revisión, la excepción deja de estar asegurada. Guarde el nombre de quien revisó, lo que comprobó y quién responde de la publicación.',
      ],
      points: [
        'Imagen, audio y vídeo generados o manipulados antes del 2 de agosto de 2026: no hay etiquetado retroactivo, aunque se fomenta cuando no exija un esfuerzo desproporcionado.',
        'Texto publicado a partir del 2 de agosto de 2026: cuenta la fecha de publicación, aunque se escribiera antes.',
      ],
    },
    {
      title: 'Cómo y dónde colocar el aviso',
      minutes: 6,
      paragraphs: [
        'El aviso es para las personas. Los metadatos y las marcas de agua sirven para la detección automática y no lo sustituyen. Si el proveedor ya marcó el archivo, no elimine esa marca al editar o exportar.',
      ],
      points: [
        'Imagen: icono o texto visible sobre la imagen o en el pie junto a ella.',
        'La Comisión publica iconos de la UE de uso opcional y libre; usarlos no demuestra por sí solo el cumplimiento.',
        'Vídeo: aviso al inicio y, según la duración y el contexto, repetido o permanente.',
        'Audio: aviso hablado al inicio y, en contenidos largos, repetido.',
        'Texto: aviso junto al texto, antes de que la persona lo lea, y no solo en una página de condiciones.',
        'Accesibilidad: texto alternativo, contraste suficiente y una versión sonora cuando el contenido es de audio.',
      ],
    },
    {
      title: 'Proceso, evidencia y corrección',
      minutes: 5,
      paragraphs: [
        'Una decisión que no queda registrada es difícil de demostrar. De cada contenido conserve lo que hizo la IA, el resultado de la clasificación, el aviso utilizado, quién lo aprobó, dónde y cuándo se publicó y las verificaciones posteriores.',
        'En iComply, el complemento AI Labelling lleva ese registro en Gobernanza de IA → Etiquetado de IA, con política editorial, kit de etiquetas y PDF por versión. La aplicación no detecta si un contenido ha sido creado con IA ni inserta marcas de agua.',
      ],
      points: [
        'Verifique por muestreo los contenidos publicados.',
        'Cuando alguien comunique un fallo, registre lo encontrado, el impacto, la causa y la corrección.',
        'Revise la política cuando cambien las herramientas, los canales o las directrices.',
      ],
    },
  ],
  questions: [
    {
      question: '¿Cuántos criterios acumulativos definen una ultrasuplantación en las directrices de la Comisión?',
      options: ['Dos', 'Tres', 'Cuatro'],
      answer: 2,
      why: 'Parecido; algo existente o plausible; personas, objetos, lugares, entidades o sucesos; y apariencia falsa de autenticidad o veracidad.',
    },
    {
      question: 'Una persona inventada pero de aspecto real, en una foto generada por IA para una campaña, ¿puede ser una ultrasuplantación?',
      options: ['Sí', 'No, porque esa persona no existe'],
      answer: 0,
      why: 'Basta con que pudiera existir de forma plausible. Las directrices incluyen avatares y personajes realistas.',
    },
    {
      question: 'Un comunicado de interés público escrito por IA solo se revisó en cuanto a ortografía. ¿Necesita aviso?',
      options: ['No, hubo revisión humana', 'Sí'],
      answer: 1,
      why: 'La excepción exige revisión sustantiva y responsabilidad editorial.',
    },
    {
      question: 'Un texto de salud pública escrito por IA en julio de 2026 se publica en septiembre de 2026. ¿Cuenta?',
      options: ['Sí, cuenta la fecha de publicación', 'No, se escribió antes del 2 de agosto'],
      answer: 0,
      why: 'En el texto de interés público, lo publicado a partir del 2 de agosto de 2026 queda incluido.',
    },
    {
      question: '¿El aviso puede estar solo en los metadatos del archivo?',
      options: ['Sí', 'No'],
      answer: 1,
      why: 'Los metadatos sirven para el marcado legible por máquina. Las personas tienen que ver u oír el aviso.',
    },
    {
      question: 'Un vídeo satírico con un personaje público recreado por IA:',
      options: ['No necesita ningún aviso', 'Necesita aviso, de forma adecuada que no perjudique la obra', 'Está siempre prohibido'],
      answer: 1,
      why: 'Las obras manifiestamente artísticas, satíricas o de ficción tienen una obligación más ligera, no una exención.',
    },
    {
      question: 'Corregir la iluminación de una foto con una herramienta de IA, sin cambiar lo que muestra:',
      options: ['Es edición estándar y, por regla general, no pide etiqueta', 'Obliga siempre a etiquetar como ultrasuplantación'],
      answer: 0,
      why: 'La asistencia a la edición que no altera sustancialmente el contenido no crea una ultrasuplantación.',
    },
    {
      question: '¿Cuándo debe llegar la información a la persona?',
      options: ['Cuando la persona la pida', 'A más tardar en la primera interacción o exposición', 'En los términos y condiciones del sitio'],
      answer: 1,
      why: 'El artículo 50, apartado 5, pide información clara y distinguible a más tardar en la primera interacción o exposición.',
    },
  ],
};

export default course;
