// Written course on art. 50 of the AI Act, shown in the Training Centre. This file holds the Portuguese text;
// ai-labelling.{en,es,fr}.ts hold the other languages. Checked on 2026-12-14 against Regulation (EU) 2024/1689
// and the Commission guidelines C/2026/6005.
import courseEn from './ai-labelling.en';
import courseEs from './ai-labelling.es';
import courseFr from './ai-labelling.fr';

export interface Course {
  title: string;
  subtitle: string;
  duration: string;
  level: string;
  ui: {
    card: string; open: string; back: string; lesson: string; quiz: string; quizIntro: string; check: string;
    right: string; wrong: string; score: string; retry: string; openModule: string; note: string; disclaimer: string;
  };
  lessons: { title: string; minutes: number; paragraphs: string[]; points?: string[] }[];
  /** `answer` is the position of the right option. */
  questions: { question: string; options: string[]; answer: number; why: string }[];
}

const course: Course = {
  title: 'Rotulagem de conteúdos de IA — artigo 50.º',
  subtitle: 'Cinco lições escritas e um teste de oito perguntas, para quem cria, revê ou publica conteúdos.',
  duration: '30 min',
  level: 'Iniciante',
  ui: {
    card: 'Curso escrito',
    open: 'Abrir o curso',
    back: 'Voltar ao Centro de Formação',
    lesson: 'Lição',
    quiz: 'Teste de conhecimentos',
    quizIntro: 'Escolha uma resposta em cada pergunta e carregue em «Ver resultado».',
    check: 'Ver resultado',
    right: 'Certo.',
    wrong: 'A resposta certa é outra.',
    score: 'Respostas certas',
    retry: 'Repetir o teste',
    openModule: 'Abrir o módulo Rotulagem de IA',
    note: 'A iComply não guarda o resultado deste teste. Registe quem fez a formação e quando, por exemplo na formação de RH ou na política de rotulagem.',
    disclaimer: 'Material de sensibilização. Não substitui a leitura do Regulamento nem aconselhamento jurídico sobre um caso concreto.',
  },
  lessons: [
    {
      title: 'O que o artigo 50.º pede, e a quem',
      minutes: 5,
      paragraphs: [
        'O artigo 50.º do Regulamento da Inteligência Artificial aplica-se desde 2 de agosto de 2026. Os deveres dependem do papel da organização em cada caso: prestador (disponibiliza o sistema) ou responsável pela implantação (usa o sistema sob a sua autoridade). A mesma organização pode ter os dois papéis.',
        'A informação tem de ser clara e distinguível, chegar o mais tardar na primeira interação ou exposição e respeitar os requisitos de acessibilidade. O incumprimento pode dar origem a coimas até 15 milhões de euros ou 3 % do volume de negócios anual mundial; para as PME aplica-se o mais baixo dos dois valores.',
      ],
      points: [
        'Prestador de um sistema que interage com pessoas: a pessoa sabe que está a falar com uma IA, salvo se for evidente.',
        'Prestador de um sistema que gera texto, imagem, áudio ou vídeo: os resultados são marcados em formato legível por máquina e detetáveis como artificiais. A mera assistência à edição corrente fica de fora. Os sistemas colocados no mercado antes de 2 de agosto de 2026 tinham até 2 de dezembro de 2026 para cumprir a marcação.',
        'Responsável pela implantação de reconhecimento de emoções ou categorização biométrica: informa as pessoas expostas.',
        'Responsável pela implantação que gera ou manipula imagem, áudio ou vídeo que constitua uma falsificação profunda: divulga que foi gerado ou manipulado artificialmente.',
        'Responsável pela implantação que publica texto gerado por IA para informar o público sobre matérias de interesse público: divulga-o, salvo a exceção da revisão humana com responsabilidade editorial.',
      ],
    },
    {
      title: 'O que é uma falsificação profunda',
      minutes: 8,
      paragraphs: [
        'Nas orientações da Comissão, a definição do artigo 3.º, ponto 60, desdobra-se em quatro critérios. São cumulativos: se um falhar, não há falsificação profunda.',
        'Uma obra manifestamente artística, criativa, satírica ou de ficção continua a ter de ser assinalada, mas de forma adequada, que não prejudique a sua apresentação ou fruição. Se o conteúdo for sobretudo informativo ou comercial, essa natureza prevalece. Conteúdo íntimo sem consentimento e material de abuso sexual de crianças são proibidos, com ou sem rótulo.',
      ],
      points: [
        'Semelhança apreciável com o que é representado; não precisa de ser idêntico.',
        'Algo que existe, pode plausivelmente existir ou poderia ter existido. Um dragão ou um elefante ao volante ficam de fora.',
        'Trata-se de pessoas (incluindo avatares realistas), objetos, lugares, entidades ou acontecimentos.',
        'O conteúdo levaria falsamente uma pessoa a considerá-lo autêntico ou verdadeiro.',
      ],
    },
    {
      title: 'Texto de interesse público e datas',
      minutes: 6,
      paragraphs: [
        'O texto publicado para informar o público sobre matérias de interesse público (por exemplo saúde, ambiente, segurança, política ou economia) tem de ser assinalado. A exceção exige duas coisas ao mesmo tempo: revisão humana ou controlo editorial, e uma pessoa singular ou coletiva com responsabilidade editorial pela publicação.',
        'A revisão tem de ser substantiva: verificar os factos e poder alterar ou recusar o texto. Corrigir a ortografia não conta. Se a IA voltar a alterar o texto depois da revisão, a exceção deixa de estar assegurada. Guarde o nome de quem reviu, o que verificou e quem responde pela publicação.',
      ],
      points: [
        'Imagem, áudio e vídeo gerados ou manipulados antes de 2 de agosto de 2026: não há rotulagem retroativa, embora seja incentivada quando não exija um esforço desproporcionado.',
        'Texto publicado a partir de 2 de agosto de 2026: conta a data de publicação, mesmo que tenha sido escrito antes.',
      ],
    },
    {
      title: 'Como e onde colocar o aviso',
      minutes: 6,
      paragraphs: [
        'O aviso é para as pessoas. Metadados e marcas de água servem a deteção por máquinas e não o substituem. Se o fornecedor já marcou o ficheiro, não retire essa marca ao editar ou exportar.',
      ],
      points: [
        'Imagem: ícone ou texto visível sobre a imagem ou na legenda junto dela.',
        'A Comissão publica ícones da UE de uso opcional e livre; usá-los não demonstra por si o cumprimento.',
        'Vídeo: aviso no início e, conforme a duração e o contexto, repetido ou persistente.',
        'Áudio: aviso falado no início e, nos conteúdos longos, repetido.',
        'Texto: aviso junto ao texto, antes de a pessoa o ler, e não apenas numa página de termos.',
        'Acessibilidade: texto alternativo, contraste suficiente e uma versão sonora quando o conteúdo é sonoro.',
      ],
    },
    {
      title: 'Processo, evidência e correção',
      minutes: 5,
      paragraphs: [
        'Uma decisão que não fica registada é difícil de demonstrar. Para cada conteúdo, guarde o que a IA fez, o resultado da classificação, o aviso usado, quem aprovou, onde e quando foi publicado, e as verificações feitas depois.',
        'No iComply, o add-on AI Labelling faz esse registo em Governação de IA → Rotulagem de IA, com política editorial, kit de rótulos e PDF por versão. A aplicação não deteta se um conteúdo foi feito por IA nem insere marcas de água.',
      ],
      points: [
        'Verifique por amostragem os conteúdos publicados.',
        'Quando alguém comunicar uma falha, registe o que se encontrou, o impacto, a causa e a correção.',
        'Reveja a política quando mudarem as ferramentas, os canais ou as orientações.',
      ],
    },
  ],
  questions: [
    {
      question: 'Quantos critérios cumulativos definem uma falsificação profunda nas orientações da Comissão?',
      options: ['Dois', 'Três', 'Quatro'],
      answer: 2,
      why: 'Semelhança; algo existente ou plausível; pessoas, objetos, lugares, entidades ou acontecimentos; e aparência falsa de autenticidade ou veracidade.',
    },
    {
      question: 'Uma pessoa inventada, com aspeto real, numa fotografia gerada por IA para uma campanha, pode ser uma falsificação profunda?',
      options: ['Sim', 'Não, porque essa pessoa não existe'],
      answer: 0,
      why: 'Basta que pudesse plausivelmente existir. As orientações incluem avatares e personagens realistas.',
    },
    {
      question: 'Um comunicado de interesse público escrito por IA foi revisto apenas quanto à ortografia. Precisa de aviso?',
      options: ['Não, houve revisão humana', 'Sim'],
      answer: 1,
      why: 'A exceção exige revisão substantiva e responsabilidade editorial.',
    },
    {
      question: 'Um texto escrito por IA em julho de 2026 sobre saúde pública é publicado em setembro de 2026. Conta?',
      options: ['Sim, conta a data de publicação', 'Não, foi escrito antes de 2 de agosto'],
      answer: 0,
      why: 'Para texto de interesse público, o que foi publicado a partir de 2 de agosto de 2026 fica abrangido.',
    },
    {
      question: 'O aviso pode ficar apenas nos metadados do ficheiro?',
      options: ['Sim', 'Não'],
      answer: 1,
      why: 'Os metadados servem a marcação legível por máquina. As pessoas têm de ver ou ouvir o aviso.',
    },
    {
      question: 'Um vídeo satírico com uma figura pública recriada por IA:',
      options: [
        'Não precisa de qualquer aviso',
        'Precisa de aviso, de forma adequada que não prejudique a obra',
        'É sempre proibido',
      ],
      answer: 1,
      why: 'As obras manifestamente artísticas, satíricas ou de ficção têm um dever mais leve, não uma dispensa.',
    },
    {
      question: 'Corrigir a iluminação de uma fotografia com uma ferramenta de IA, sem mudar o que mostra:',
      options: ['É edição corrente e, em regra, não pede rótulo', 'Obriga sempre a rotular como falsificação profunda'],
      answer: 0,
      why: 'A assistência à edição que não altera substancialmente o conteúdo não cria uma falsificação profunda.',
    },
    {
      question: 'Quando tem de chegar a informação à pessoa?',
      options: [
        'Quando a pessoa a pedir',
        'O mais tardar na primeira interação ou exposição',
        'Nos termos e condições do site',
      ],
      answer: 1,
      why: 'O artigo 50.º, n.º 5, pede informação clara e distinguível, o mais tardar na primeira interação ou exposição.',
    },
  ],
};

const TRANSLATIONS: Record<string, Course> = { en: courseEn, es: courseEs, fr: courseFr };

/** The course in the given language (Portuguese when a translation is missing). */
export function getAiLabellingCourse(locale: string): Course {
  return TRANSLATIONS[locale] ?? course;
}

export const AI_LABELLING_COURSE_HREF = '/academy/rotulagem-ia';
