// English text of the art. 50 course. Same order as ai-labelling.ts.
import type { Course } from './ai-labelling';

const course: Course = {
  title: 'Labelling AI content — Article 50',
  subtitle: 'Five written lessons and an eight-question test, for people who create, review or publish content.',
  duration: '30 min',
  level: 'Beginner',
  ui: {
    card: 'Written course',
    open: 'Open the course',
    back: 'Back to the Training Centre',
    lesson: 'Lesson',
    quiz: 'Knowledge test',
    quizIntro: 'Pick one answer for each question and select “See result”.',
    check: 'See result',
    right: 'Correct.',
    wrong: 'The right answer is a different one.',
    score: 'Correct answers',
    retry: 'Take the test again',
    openModule: 'Open the AI Labelling module',
    note: 'iComply does not store the result of this test. Record who took the training and when, for example in HR training or in the labelling policy.',
    disclaimer: 'Awareness material. It does not replace reading the Regulation or legal advice on a specific case.',
  },
  lessons: [
    {
      title: 'What Article 50 asks, and of whom',
      minutes: 5,
      paragraphs: [
        'Article 50 of the AI Act has applied since 2 August 2026. The duties depend on the organisation’s role in each case: provider (makes the system available) or deployer (uses the system under its own authority). One organisation can hold both roles.',
        'The information must be clear and distinguishable, reach people at the latest at the first interaction or exposure, and meet accessibility requirements. Breaches can lead to fines of up to EUR 15 million or 3 % of total worldwide annual turnover; for SMEs the lower of the two applies.',
      ],
      points: [
        'Provider of a system that interacts with people: the person knows they are dealing with an AI, unless it is obvious.',
        'Provider of a system that generates text, images, audio or video: outputs are marked in a machine-readable format and detectable as artificial. Mere assistance with standard editing is outside. Systems placed on the market before 2 August 2026 had until 2 December 2026 to comply with marking.',
        'Deployer of emotion recognition or biometric categorisation: informs the people exposed.',
        'Deployer who generates or manipulates image, audio or video that constitutes a deep fake: discloses that it was artificially generated or manipulated.',
        'Deployer who publishes AI-generated text to inform the public on matters of public interest: discloses it, unless the exception for human review with editorial responsibility applies.',
      ],
    },
    {
      title: 'What a deep fake is',
      minutes: 8,
      paragraphs: [
        'The Commission guidelines break the definition in Article 3(60) down into four criteria. They are cumulative: if one fails, there is no deep fake.',
        'An evidently artistic, creative, satirical or fictional work still has to be disclosed, but in an appropriate way that does not hamper its display or enjoyment. If the content is mainly informative or commercial, that character prevails. Intimate content without consent and child sexual abuse material are prohibited, labelled or not.',
      ],
      points: [
        'An appreciable resemblance to what is represented; it does not have to be identical.',
        'Something that exists, could plausibly exist or could have existed. A dragon or an elephant driving a car is outside.',
        'It concerns persons (including realistic avatars), objects, places, entities or events.',
        'The content would falsely lead a person to take it as authentic or truthful.',
      ],
    },
    {
      title: 'Public-interest text and dates',
      minutes: 6,
      paragraphs: [
        'Text published to inform the public on matters of public interest (for example health, the environment, safety, politics or the economy) must be disclosed. The exception needs two things at once: human review or editorial control, and a natural or legal person holding editorial responsibility for the publication.',
        'The review must be substantive: checking the facts and having the power to change or reject the text. Fixing the spelling does not count. If AI changes the text again after the review, the exception is no longer secured. Keep the reviewer’s name, what was checked and who answers for the publication.',
      ],
      points: [
        'Image, audio and video generated or manipulated before 2 August 2026: no retroactive labelling, although it is encouraged where it takes no disproportionate effort.',
        'Text published from 2 August 2026: the publication date counts, even if it was written earlier.',
      ],
    },
    {
      title: 'How and where to place the notice',
      minutes: 6,
      paragraphs: [
        'The notice is for people. Metadata and watermarks serve machine detection and do not replace it. If the supplier has already marked the file, do not strip that mark when editing or exporting.',
      ],
      points: [
        'Image: a visible icon or text on the image, or in the caption next to it.',
        'The Commission publishes EU icons that are optional and free to use; using them does not by itself demonstrate compliance.',
        'Video: a notice at the start and, depending on length and context, repeated or persistent.',
        'Audio: a spoken notice at the start and, for long content, repeated.',
        'Text: a notice next to the text, before the person reads it, not only on a terms page.',
        'Accessibility: alternative text, enough contrast and an audible version when the content is audio.',
      ],
    },
    {
      title: 'Process, evidence and correction',
      minutes: 5,
      paragraphs: [
        'A decision that is not recorded is hard to demonstrate. For each piece of content keep what the AI did, the result of the classification, the notice used, who approved it, where and when it was published, and the later checks.',
        'In iComply, the AI Labelling add-on keeps that record under AI Governance → AI labelling, with an editorial policy, a label kit and a PDF per version. The application does not detect whether content was made by AI and does not insert watermarks.',
      ],
      points: [
        'Check published content by sampling.',
        'When someone reports a failure, record what was found, the impact, the cause and the correction.',
        'Review the policy when tools, channels or guidance change.',
      ],
    },
  ],
  questions: [
    {
      question: 'How many cumulative criteria define a deep fake in the Commission guidelines?',
      options: ['Two', 'Three', 'Four'],
      answer: 2,
      why: 'Resemblance; something existing or plausible; persons, objects, places, entities or events; and a false appearance of authenticity or truthfulness.',
    },
    {
      question: 'Can an invented but realistic person, in an AI-generated photo for a campaign, be a deep fake?',
      options: ['Yes', 'No, because that person does not exist'],
      answer: 0,
      why: 'It is enough that they could plausibly exist. The guidelines include realistic avatars and personas.',
    },
    {
      question: 'An AI-written public-interest statement was reviewed only for spelling. Does it need a notice?',
      options: ['No, a human reviewed it', 'Yes'],
      answer: 1,
      why: 'The exception needs a substantive review and editorial responsibility.',
    },
    {
      question: 'A public-health text written by AI in July 2026 is published in September 2026. Does it count?',
      options: ['Yes, the publication date counts', 'No, it was written before 2 August'],
      answer: 0,
      why: 'For public-interest text, what is published from 2 August 2026 is covered.',
    },
    {
      question: 'Can the notice be only in the file’s metadata?',
      options: ['Yes', 'No'],
      answer: 1,
      why: 'Metadata serves machine-readable marking. People have to see or hear the notice.',
    },
    {
      question: 'A satirical video with a public figure recreated by AI:',
      options: ['Needs no notice at all', 'Needs a notice, in an appropriate way that does not spoil the work', 'Is always prohibited'],
      answer: 1,
      why: 'Evidently artistic, satirical or fictional works have a lighter duty, not an exemption.',
    },
    {
      question: 'Correcting the lighting of a photo with an AI tool, without changing what it shows:',
      options: ['Is standard editing and, as a rule, needs no label', 'Always requires a deep fake label'],
      answer: 0,
      why: 'Editing assistance that does not substantially alter the content does not create a deep fake.',
    },
    {
      question: 'When must the information reach the person?',
      options: ['When the person asks for it', 'At the latest at the first interaction or exposure', 'In the website’s terms and conditions'],
      answer: 1,
      why: 'Article 50(5) asks for clear and distinguishable information at the latest at the first interaction or exposure.',
    },
  ],
};

export default course;
