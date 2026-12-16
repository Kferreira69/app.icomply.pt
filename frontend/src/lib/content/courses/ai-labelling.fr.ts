// French text of the art. 50 course. Same order as ai-labelling.ts.
import type { Course } from './ai-labelling';

const course: Course = {
  title: 'Étiquetage des contenus d’IA — article 50',
  subtitle: 'Cinq leçons écrites et un test de huit questions, pour les personnes qui créent, relisent ou publient des contenus.',
  duration: '30 min',
  level: 'Débutant',
  ui: {
    card: 'Cours écrit',
    open: 'Ouvrir le cours',
    back: 'Retour au Centre de formation',
    lesson: 'Leçon',
    quiz: 'Test de connaissances',
    quizIntro: 'Choisissez une réponse à chaque question puis « Voir le résultat ».',
    check: 'Voir le résultat',
    right: 'Exact.',
    wrong: 'La bonne réponse est une autre.',
    score: 'Bonnes réponses',
    retry: 'Refaire le test',
    openModule: 'Ouvrir le module Étiquetage de l’IA',
    note: 'iComply ne conserve pas le résultat de ce test. Notez qui a suivi la formation et quand, par exemple dans la formation RH ou dans la politique d’étiquetage.',
    disclaimer: 'Support de sensibilisation. Il ne remplace ni la lecture du règlement ni un conseil juridique sur un cas précis.',
  },
  lessons: [
    {
      title: 'Ce que demande l’article 50, et à qui',
      minutes: 5,
      paragraphs: [
        'L’article 50 du règlement sur l’intelligence artificielle s’applique depuis le 2 août 2026. Les obligations dépendent du rôle de l’organisation dans chaque cas : fournisseur (met le système à disposition) ou déployeur (utilise le système sous sa propre autorité). Une même organisation peut avoir les deux rôles.',
        'L’information doit être claire et reconnaissable, parvenir au plus tard lors de la première interaction ou exposition et respecter les exigences d’accessibilité. Un manquement peut entraîner des amendes allant jusqu’à 15 millions d’euros ou 3 % du chiffre d’affaires annuel mondial ; pour les PME, le montant le plus faible s’applique.',
      ],
      points: [
        'Fournisseur d’un système qui interagit avec des personnes : la personne sait qu’elle a affaire à une IA, sauf si c’est évident.',
        'Fournisseur d’un système qui génère du texte, des images, de l’audio ou de la vidéo : les sorties sont marquées dans un format lisible par machine et détectables comme artificielles. La simple assistance à l’édition courante est exclue. Les systèmes mis sur le marché avant le 2 août 2026 avaient jusqu’au 2 décembre 2026 pour se conformer au marquage.',
        'Déployeur de reconnaissance des émotions ou de catégorisation biométrique : il informe les personnes exposées.',
        'Déployeur qui génère ou manipule une image, un son ou une vidéo constituant un hypertrucage : il signale que le contenu a été généré ou manipulé artificiellement.',
        'Déployeur qui publie un texte généré par IA pour informer le public sur des questions d’intérêt public : il le signale, sauf exception de relecture humaine avec responsabilité éditoriale.',
      ],
    },
    {
      title: 'Ce qu’est un hypertrucage',
      minutes: 8,
      paragraphs: [
        'Les lignes directrices de la Commission décomposent la définition de l’article 3, point 60, en quatre critères. Ils sont cumulatifs : si l’un manque, il n’y a pas d’hypertrucage.',
        'Une œuvre manifestement artistique, créative, satirique ou de fiction doit aussi être signalée, mais d’une manière appropriée qui n’entrave pas sa présentation ou sa jouissance. Si le contenu est surtout informatif ou commercial, ce caractère l’emporte. Les contenus intimes sans consentement et les contenus pédocriminels sont interdits, étiquetés ou non.',
      ],
      points: [
        'Une ressemblance sensible avec ce qui est représenté ; il n’est pas nécessaire que ce soit identique.',
        'Quelque chose qui existe, pourrait plausiblement exister ou aurait pu exister. Un dragon ou un éléphant au volant sont exclus.',
        'Il s’agit de personnes (y compris des avatars réalistes), d’objets, de lieux, d’entités ou d’événements.',
        'Le contenu amènerait à tort une personne à le croire authentique ou véridique.',
      ],
    },
    {
      title: 'Texte d’intérêt public et dates',
      minutes: 6,
      paragraphs: [
        'Le texte publié pour informer le public sur des questions d’intérêt public (par exemple santé, environnement, sécurité, politique ou économie) doit être signalé. L’exception exige deux choses à la fois : une relecture humaine ou un contrôle éditorial, et une personne physique ou morale assumant la responsabilité éditoriale de la publication.',
        'La relecture doit être substantielle : vérifier les faits et pouvoir modifier ou refuser le texte. Corriger l’orthographe ne compte pas. Si l’IA modifie de nouveau le texte après la relecture, l’exception n’est plus assurée. Conservez le nom du relecteur, ce qui a été vérifié et qui répond de la publication.',
      ],
      points: [
        'Images, sons et vidéos générés ou manipulés avant le 2 août 2026 : pas d’étiquetage rétroactif, bien qu’il soit encouragé lorsqu’il ne demande pas d’effort disproportionné.',
        'Texte publié à partir du 2 août 2026 : la date de publication compte, même s’il a été écrit avant.',
      ],
    },
    {
      title: 'Comment et où placer la mention',
      minutes: 6,
      paragraphs: [
        'La mention s’adresse aux personnes. Les métadonnées et les filigranes servent à la détection par machine et ne la remplacent pas. Si le fournisseur a déjà marqué le fichier, ne retirez pas cette marque en le modifiant ou en l’exportant.',
      ],
      points: [
        'Image : icône ou texte visible sur l’image ou dans la légende à côté.',
        'La Commission publie des icônes de l’UE facultatives et libres d’utilisation ; les utiliser ne démontre pas à lui seul la conformité.',
        'Vidéo : mention au début et, selon la durée et le contexte, répétée ou permanente.',
        'Audio : mention parlée au début et, pour les contenus longs, répétée.',
        'Texte : mention à côté du texte, avant que la personne le lise, et pas seulement sur une page de conditions.',
        'Accessibilité : texte de remplacement, contraste suffisant et version sonore lorsque le contenu est audio.',
      ],
    },
    {
      title: 'Processus, preuves et correction',
      minutes: 5,
      paragraphs: [
        'Une décision qui n’est pas enregistrée est difficile à démontrer. Pour chaque contenu, conservez ce que l’IA a fait, le résultat de la classification, la mention utilisée, qui l’a approuvé, où et quand il a été publié, et les vérifications ultérieures.',
        'Dans iComply, le module complémentaire AI Labelling tient ce registre dans Gouvernance de l’IA → Étiquetage de l’IA, avec politique éditoriale, kit de mentions et PDF par version. L’application ne détecte pas si un contenu a été produit par IA et n’insère pas de filigranes.',
      ],
      points: [
        'Vérifiez par échantillonnage les contenus publiés.',
        'Lorsqu’une défaillance est signalée, enregistrez le constat, l’impact, la cause et la correction.',
        'Revoyez la politique lorsque les outils, les canaux ou les lignes directrices changent.',
      ],
    },
  ],
  questions: [
    {
      question: 'Combien de critères cumulatifs définissent un hypertrucage dans les lignes directrices de la Commission ?',
      options: ['Deux', 'Trois', 'Quatre'],
      answer: 2,
      why: 'Ressemblance ; quelque chose d’existant ou de plausible ; personnes, objets, lieux, entités ou événements ; et fausse apparence d’authenticité ou de véracité.',
    },
    {
      question: 'Une personne inventée mais réaliste, sur une photo générée par IA pour une campagne, peut-elle être un hypertrucage ?',
      options: ['Oui', 'Non, car cette personne n’existe pas'],
      answer: 0,
      why: 'Il suffit qu’elle puisse plausiblement exister. Les lignes directrices incluent les avatars et personnages réalistes.',
    },
    {
      question: 'Un communiqué d’intérêt public rédigé par IA n’a été relu que pour l’orthographe. Faut-il une mention ?',
      options: ['Non, une personne l’a relu', 'Oui'],
      answer: 1,
      why: 'L’exception exige une relecture substantielle et une responsabilité éditoriale.',
    },
    {
      question: 'Un texte de santé publique rédigé par IA en juillet 2026 est publié en septembre 2026. Compte-t-il ?',
      options: ['Oui, la date de publication compte', 'Non, il a été écrit avant le 2 août'],
      answer: 0,
      why: 'Pour le texte d’intérêt public, ce qui est publié à partir du 2 août 2026 est couvert.',
    },
    {
      question: 'La mention peut-elle figurer uniquement dans les métadonnées du fichier ?',
      options: ['Oui', 'Non'],
      answer: 1,
      why: 'Les métadonnées servent au marquage lisible par machine. Les personnes doivent voir ou entendre la mention.',
    },
    {
      question: 'Une vidéo satirique avec une personnalité publique recréée par IA :',
      options: ['N’a besoin d’aucune mention', 'Demande une mention, d’une manière appropriée qui ne gâche pas l’œuvre', 'Est toujours interdite'],
      answer: 1,
      why: 'Les œuvres manifestement artistiques, satiriques ou de fiction ont une obligation allégée, pas une dispense.',
    },
    {
      question: 'Corriger l’éclairage d’une photo avec un outil d’IA, sans changer ce qu’elle montre :',
      options: ['Est une édition courante qui, en règle générale, ne demande pas d’étiquette', 'Oblige toujours à étiqueter comme hypertrucage'],
      answer: 0,
      why: 'Une assistance à l’édition qui n’altère pas substantiellement le contenu ne crée pas d’hypertrucage.',
    },
    {
      question: 'Quand l’information doit-elle parvenir à la personne ?',
      options: ['Quand la personne la demande', 'Au plus tard lors de la première interaction ou exposition', 'Dans les conditions générales du site'],
      answer: 1,
      why: 'L’article 50, paragraphe 5, exige une information claire et reconnaissable au plus tard lors de la première interaction ou exposition.',
    },
  ],
};

export default course;
