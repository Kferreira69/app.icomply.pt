// What the assistant knows about AI content labelling. Kept next to the rules so that both change together.

/** Always given: the law in short and where it is done in the app. */
export const AI_LABELLING_FACTS = [
  '- O artigo 50.º do Regulamento de IA aplica-se desde 2 de agosto de 2026.',
  '- Quem disponibiliza o sistema que gera conteúdos (prestador) marca-os em formato legível por máquina (n.º 2). O apoio à edição normalizada fica de fora.',
  '- Quem usa a IA sob a sua autoridade divulga as falsificações profundas em imagem, áudio ou vídeo, e os textos publicados para informar o público sobre matérias de interesse público (n.º 4).',
  '- Falsificação profunda: os quatro critérios são cumulativos (semelhança; com pessoas, objetos, locais, entidades ou acontecimentos; existentes ou plausíveis; que pareceriam autênticos).',
  '- Um texto dispensa o aviso só com revisão humana substantiva (no mínimo, verificar os factos) e alguém com responsabilidade editorial. Uma correção ortográfica não chega, e uma alteração substantiva feita por IA depois da revisão anula a exceção.',
  '- O aviso aparece o mais tardar na primeira exposição, de forma clara e acessível.',
  '- Na aplicação: regista o conteúdo, responde às perguntas, define o aviso, aprova, regista a publicação e faz verificações periódicas. O separador "Política" guarda a política de rotulagem e o separador "Guia e kit" dá os textos, o código para a página web e a ferramenta que aplica o rótulo numa imagem.',
  '- O Código de Práticas sobre a transparência dos conteúdos gerados por IA é voluntário. A aplicação não deteta se um conteúdo foi feito por IA e não insere marcas de água.',
].join('\n');

/** Given when the person is on the labelling screens. */
export const AI_LABELLING_GUIDE = [
  'O utilizador está no módulo de Rotulagem de IA. Ajuda a classificar conteúdos à luz do artigo 50.º, a redigir avisos curtos e claros, a preparar a política de rotulagem e a tratar falhas.',
  'Quando faltar um facto decisivo (quem usou a IA, se o conteúdo parece autêntico, se houve revisão humana), pergunta antes de concluir. A decisão é sempre da organização.',
].join(' ');
