import {
  APPLIES_FROM, Assessment, assess, DEFAULT_WORDING, emptyAssessment, emptyPolicy, emptyTreatment, nextCheck,
  parseAssessment, parseFormats, parsePolicy, parseTreatment, liveOf, placementsFor, policyOf, problems, Treatment,
} from '../ai-labelling.rules';
import { checkStage } from '../ai-labelling-reminders.service';
import { checkDue } from '../ai-labelling.service';

const answers = (a: Partial<Assessment>): Assessment => ({ ...emptyAssessment(), ...a });
const treatment = (t: Partial<Treatment> = {}): Treatment => ({ ...emptyTreatment(), ...t });
const run = (formats: string[], a: Partial<Assessment>, dates: { plannedAt?: string; publishedAt?: string } = {}) =>
  assess({ formats, assessment: answers(a), ...dates });

const DEEPFAKE: Partial<Assessment> = {
  role: 'DEPLOYER', aiUse: 'GENERATED', prohibited: false,
  dfResembles: true, dfSubject: true, dfExisting: true, dfSeemsAuthentic: true, artistic: false,
};
const NEWS: Partial<Assessment> = { role: 'DEPLOYER', aiUse: 'GENERATED', publicInterest: true, humanReview: false };
const REVIEWED: Partial<Assessment> = {
  ...NEWS, humanReview: true, aiAfterReview: false, reviewerName: 'Ana', reviewNotes: 'Factos e fontes',
  editorialResponsible: 'Diretor de comunicação',
};
const LABELLED = treatment({
  disclosureText: 'Gerado por IA', placements: ['IMAGE_OVERLAY'], firstExposure: true, clear: true, accessible: true,
});

describe('AI labelling: deep fakes (art. 50(4), first subparagraph)', () => {
  it('asks for disclosure when the four criteria are met', () => {
    const o = run(['IMAGE'], DEEPFAKE);
    expect(o.duties).toEqual(['DEEPFAKE']);
    expect(o.labelSuggested).toBe(true);
    expect(o.missing).toEqual([]);
  });

  it.each(['dfResembles', 'dfSubject', 'dfExisting', 'dfSeemsAuthentic'] as const)(
    'is not a deep fake when %s is not met: the criteria are cumulative', (key) => {
      const o = run(['VIDEO'], { ...DEEPFAKE, [key]: false });
      expect(o.duties).toEqual([]);
      expect(o.reasons).toContain('NOT_DEEPFAKE');
      expect(o.missing).toEqual([]);
    });

  it('keeps a lighter duty for an evidently artistic work, unless it reads as information or advertising', () => {
    expect(run(['VIDEO'], { ...DEEPFAKE, artistic: true, informative: false }).duties).toEqual(['DEEPFAKE_ARTISTIC']);
    expect(run(['VIDEO'], { ...DEEPFAKE, artistic: true, informative: true }).duties).toEqual(['DEEPFAKE']);
    expect(run(['VIDEO'], { ...DEEPFAKE, artistic: true }).missing).toContain('informative');
  });

  it('asks nothing backwards for media made before art. 50 applied', () => {
    const o = run(['IMAGE'], { ...DEEPFAKE, generatedAt: '2026-08-01' });
    expect(o.duties).toEqual([]);
    expect(o.reasons).toContain('BEFORE_APPLICATION');
    expect(run(['IMAGE'], { ...DEEPFAKE, generatedAt: APPLIES_FROM }).duties).toEqual(['DEEPFAKE']);
  });

  it('blocks what art. 5 forbids, whatever label is put on it', () => {
    const o = run(['IMAGE'], { ...DEEPFAKE, prohibited: true });
    expect(o.blocked).toBe(true);
    expect(o.duties).toEqual([]);
    expect(problems({ formats: ['IMAGE'], assessment: answers({ ...DEEPFAKE, prohibited: true }) }, LABELLED)).toEqual(['BLOCKED']);
  });
});

describe('AI labelling: text on matters of public interest (art. 50(4), second subparagraph)', () => {
  it('asks for a notice without human review', () => {
    expect(run(['TEXT'], NEWS).duties).toEqual(['PUBLIC_TEXT']);
  });

  it('excepts a text with a substantive review and editorial responsibility', () => {
    const o = run(['TEXT'], REVIEWED);
    expect(o.duties).toEqual([]);
    expect(o.reasons).toEqual(['EDITORIAL_REVIEW']);
    expect(o.missing).toEqual([]);
  });

  it.each([
    ['AI changed it after the review', { aiAfterReview: true }],
    ['nobody answers for the publication', { editorialResponsible: null }],
    ['the review is not described', { reviewNotes: null }],
    ['there is no reviewer', { reviewerName: null }],
  ])('loses the exception when %s', (_why, change) => {
    expect(run(['TEXT'], { ...REVIEWED, ...change }).duties).toEqual(['PUBLIC_TEXT']);
  });

  it('asks nothing of a text that does not inform the public on a matter of public interest', () => {
    const o = run(['TEXT'], { ...NEWS, publicInterest: false });
    expect(o.duties).toEqual([]);
    expect(o.reasons).toContain('NOT_PUBLIC_INTEREST');
  });

  it('labels a text written before 2 August 2026 that is published from that day on', () => {
    const written = { ...NEWS, generatedAt: '2026-07-01' };
    expect(run(['TEXT'], written, { publishedAt: '2026-08-01' }).duties).toEqual([]);
    expect(run(['TEXT'], written, { publishedAt: '2026-08-02' }).duties).toEqual(['PUBLIC_TEXT']);
    expect(run(['TEXT'], written, { plannedAt: '2026-09-01' }).duties).toEqual(['PUBLIC_TEXT']);
  });

  it('treats an AI translation of a text as something to review or label, but not to mark', () => {
    expect(run(['TEXT'], { ...NEWS, aiUse: 'TRANSLATION' }).duties).toEqual(['PUBLIC_TEXT']);
    const provider = run(['TEXT'], { role: 'PROVIDER', aiUse: 'TRANSLATION' });
    expect(provider.duties).toEqual([]);
    expect(provider.reasons).toContain('STANDARD_EDITING');
  });
});

describe('AI labelling: roles and exceptions', () => {
  it('asks the provider for machine-readable marking and nothing visible', () => {
    const o = run(['AUDIO'], { role: 'PROVIDER', aiUse: 'GENERATED', prohibited: false });
    expect(o.duties).toEqual(['PROVIDER_MARKING']);
    expect(o.labelSuggested).toBe(false);
  });

  it('adds both duties when the organisation is provider and deployer', () => {
    expect(run(['IMAGE'], { ...DEEPFAKE, role: 'BOTH' }).duties).toEqual(['PROVIDER_MARKING', 'DEEPFAKE']);
  });

  it('dubbing a video is not standard editing: it is marked', () => {
    expect(run(['VIDEO'], { role: 'PROVIDER', aiUse: 'TRANSLATION', prohibited: false }).duties).toEqual(['PROVIDER_MARKING']);
  });

  it.each(['NONE', 'ASSISTED_EDITING'] as const)('asks nothing when the use of AI is %s', (aiUse) => {
    const o = run(['TEXT'], { aiUse });
    expect(o.duties).toEqual([]);
    expect(o.missing).toEqual([]);
    expect(o.reasons).toHaveLength(1);
  });

  it('has no direct duty for who only publishes what others made', () => {
    const o = run(['TEXT'], { ...NEWS, role: 'THIRD_PARTY' });
    expect(o.duties).toEqual([]);
    expect(o.reasons).toContain('THIRD_PARTY');
  });

  it('records the legal basis of a law enforcement exception', () => {
    const o = run(['TEXT'], { ...NEWS, lawEnforcement: true });
    expect(o.duties).toEqual([]);
    expect(o.missing).toEqual(['legalBasis']);
  });

  it('asks the questions one level at a time', () => {
    expect(run(['TEXT'], {}).missing).toEqual(['aiUse']);
    expect(run(['TEXT'], { aiUse: 'GENERATED' }).missing).toEqual(['role']);
    expect(run(['TEXT'], { aiUse: 'GENERATED', role: 'DEPLOYER' }).missing).toEqual(['publicInterest']);
    expect(run([], { aiUse: 'NONE' }).missing).toEqual(['formats']);
  });
});

describe('AI labelling: what is missing to approve', () => {
  const image = { formats: ['IMAGE'], assessment: answers(DEEPFAKE) };

  it('wants wording, a place and the three confirmations', () => {
    expect(problems(image, treatment())).toEqual(['WORDING', 'PLACEMENT', 'FIRST_EXPOSURE', 'CLEAR', 'ACCESSIBLE']);
    expect(problems(image, LABELLED)).toEqual([]);
    expect(problems(image, { ...LABELLED, disclosureText: null, icon: 'AI_GENERATED' })).toEqual([]);
  });

  it('wants a reason to leave unlabelled what should be labelled', () => {
    expect(problems(image, treatment({ label: false }))).toEqual(['RATIONALE']);
    expect(problems(image, treatment({ label: false, rationale: 'Parecer jurídico' }))).toEqual([]);
  });

  it('wants the notice of an audio deep fake to be heard', () => {
    const audio = { formats: ['AUDIO'], assessment: answers(DEEPFAKE) };
    expect(problems(audio, { ...LABELLED, placements: ['INTERFACE_NOTICE'] })).toEqual(['SPOKEN_NOTICE']);
    expect(problems(audio, { ...LABELLED, placements: ['AUDIO_SPOKEN_START'] })).toEqual([]);
  });

  it('does not accept sound alone for a picture', () => {
    const video = { formats: ['VIDEO'], assessment: answers(DEEPFAKE) };
    expect(problems(video, { ...LABELLED, placements: ['AUDIO_SPOKEN_START'] })).toEqual(['VISIBLE_NOTICE']);
  });

  it('wants metadata or a watermark from a provider: a log alone is not enough', () => {
    const provider = { formats: ['IMAGE'], assessment: answers({ role: 'PROVIDER', aiUse: 'GENERATED', prohibited: false }) };
    expect(problems(provider, treatment({ markings: ['LOG', 'FINGERPRINT'] }))).toEqual(['MARKING']);
    expect(problems(provider, treatment({ markings: ['WATERMARK'] }))).toEqual([]);
  });

  it('wants every question answered', () => {
    expect(problems({ formats: ['TEXT'], assessment: answers({}) }, treatment())).toEqual(['ANSWERS']);
  });

  it('holds a voluntary notice to the same quality', () => {
    const none = { formats: ['TEXT'], assessment: answers({ aiUse: 'ASSISTED_EDITING' }) };
    expect(problems(none, treatment())).toEqual([]);
    expect(problems(none, treatment({ label: true }))).toContain('WORDING');
  });
});

describe('AI labelling: what the review found', () => {
  const clear = { firstExposure: true, clear: true, accessible: true, disclosureText: 'Gerado por IA' };
  const placed = (...placements: string[]) => treatment({ ...clear, placements });

  it.each([['IMAGE'], ['AUDIO'], ['VIDEO']])('closes assisted editing of %s without asking what the screen does not show', (format) => {
    const subject = { formats: [format], assessment: answers({ aiUse: 'ASSISTED_EDITING' }) };
    expect(assess(subject).missing).toEqual([]);
    expect(problems(subject, treatment())).toEqual([]);
  });

  it('asks for the notice where the thing that needs it is', () => {
    // only the text needs it: the picture is not a deep fake
    const article = { formats: ['TEXT', 'IMAGE'], assessment: answers({ ...NEWS, prohibited: false, dfResembles: false }) };
    expect(problems(article, placed('TEXT_TOP'))).toEqual([]);
    expect(problems(article, placed('IMAGE_OVERLAY'))).toEqual(['TEXT_NOTICE']);
  });

  it('asks for both when both need it', () => {
    const both = { formats: ['TEXT', 'IMAGE'], assessment: answers({ ...DEEPFAKE, ...NEWS }) };
    expect(problems(both, placed('TEXT_TOP'))).toEqual(['VISIBLE_NOTICE']);
    expect(problems(both, placed('TEXT_TOP', 'IMAGE_OVERLAY'))).toEqual([]);
  });

  it('ignores a place left ticked for a format that is no longer there', () => {
    const text = { formats: ['TEXT'], assessment: answers(NEWS) };
    expect(problems(text, placed('IMAGE_OVERLAY'))).toEqual(['PLACEMENT']);
    expect(placementsFor(['TEXT'])).not.toContain('IMAGE_OVERLAY');
    expect(placementsFor(['VIDEO'])).toContain('AUDIO_SPOKEN_START');
  });

  it('asks a spoken notice of a sound that comes with a picture', () => {
    const slideshow = { formats: ['IMAGE', 'AUDIO'], assessment: answers(DEEPFAKE) };
    expect(problems(slideshow, placed('IMAGE_OVERLAY'))).toEqual(['SPOKEN_NOTICE']);
    expect(problems(slideshow, placed('IMAGE_OVERLAY', 'AUDIO_SPOKEN_START'))).toEqual([]);
  });

  it('lets an artistic sound carry the notice in the credits', () => {
    const fiction = { formats: ['AUDIO'], assessment: answers({ ...DEEPFAKE, artistic: true, informative: false }) };
    expect(problems(fiction, placed('CREDITS'))).toEqual([]);
  });

  it.each([
    ['nobody takes editorial responsibility', { editorialResponsible: null }],
    ['AI changed the text after the review', { aiAfterReview: true, reviewerName: null, reviewNotes: null, editorialResponsible: null }],
  ])('lets an honest "reviewed, but %s" be approved with a label', (_why, change) => {
    const subject = { formats: ['TEXT'], assessment: answers({ ...REVIEWED, ...change }) };
    expect(assess(subject).missing).toEqual([]);
    expect(assess(subject).duties).toEqual(['PUBLIC_TEXT']);
    expect(problems(subject, placed('TEXT_TOP'))).toEqual([]);
  });

  it('says why the exception is not applied yet', () => {
    expect(run(['TEXT'], { ...REVIEWED, reviewNotes: null }).reasons).toContain('EXCEPTION_INCOMPLETE');
    expect(run(['TEXT'], REVIEWED).reasons).not.toContain('EXCEPTION_INCOMPLETE');
  });

  it('keeps the published version out and checked while a newer one is a draft', () => {
    const day = new Date('2026-09-01T12:00:00Z');
    const v1 = { version: 1, publishedAt: day, withdrawnAt: null };
    const v2 = { version: 2, publishedAt: null, withdrawnAt: null };
    expect(liveOf([v2, v1])).toBe(v1);
    expect(liveOf([{ ...v1, withdrawnAt: day }])).toBeNull();
    // a withdrawn newer publication does not bring the older one back
    expect(liveOf([v1, { ...v2, publishedAt: day, withdrawnAt: day }])).toBeNull();
    expect(checkDue({ nextCheckAt: day }, new Date('2026-09-02T08:00:00Z'))).toBe(true);
    expect(checkDue({ nextCheckAt: null })).toBe(false);
  });
});

describe('AI labelling: input', () => {
  it('keeps only known formats and needs one', () => {
    expect(parseFormats(['VIDEO', 'TEXT', 'VIDEO'])).toEqual(['TEXT', 'VIDEO']);
    expect(() => parseFormats([])).toThrow('pelo menos um formato');
    expect(() => parseFormats(['PDF'])).toThrow();
    expect(() => parseFormats('TEXT')).toThrow();
  });

  it('merges answers and refuses values it does not know', () => {
    const first = parseAssessment({ aiUse: 'GENERATED', unknown: 'x' }, emptyAssessment());
    const second = parseAssessment({ role: 'DEPLOYER', publicInterest: true, generatedAt: '2026-09-03T10:00:00Z' }, first);
    expect(second).toMatchObject({ aiUse: 'GENERATED', role: 'DEPLOYER', publicInterest: true, generatedAt: '2026-09-03' });
    expect(second).not.toHaveProperty('unknown');
    expect(parseAssessment({ publicInterest: null }, second).publicInterest).toBeNull();
    expect(() => parseAssessment({ aiUse: 'MAYBE' }, emptyAssessment())).toThrow();
    expect(() => parseAssessment({ publicInterest: 'yes' }, emptyAssessment())).toThrow();
    expect(() => parseAssessment([], emptyAssessment())).toThrow();
  });

  it('checks links and lists of the treatment', () => {
    const t = parseTreatment({ placements: ['CAPTION'], evidenceUrl: 'www.icomply.pt/prova', label: null }, emptyTreatment());
    expect(t).toMatchObject({ placements: ['CAPTION'], evidenceUrl: 'https://www.icomply.pt/prova', label: null });
    expect(() => parseTreatment({ evidenceUrl: 'javascript:alert(1)' }, emptyTreatment())).toThrow();
    expect(() => parseTreatment({ placements: ['NOWHERE'] }, emptyTreatment())).toThrow();
  });
});

describe('AI labelling: policy', () => {
  it('starts with the standard wording and gets back to it when a field is emptied', () => {
    expect(emptyPolicy().wording.pt).toEqual(DEFAULT_WORDING.pt);
    const changed = parsePolicy({ wording: { pt: { generated: 'Feito com IA' } } }, emptyPolicy());
    expect(changed.wording.pt.generated).toBe('Feito com IA');
    expect(changed.wording.en).toEqual(DEFAULT_WORDING.en);
    expect(parsePolicy({ wording: { pt: { generated: '  ' } } }, changed).wording.pt.generated).toBe(DEFAULT_WORDING.pt.generated);
  });

  it('does not change the standard wording itself', () => {
    policyOf({ wording: { pt: { generated: 'Outro' } } });
    expect(emptyPolicy().wording.pt.generated).toBe(DEFAULT_WORDING.pt.generated);
  });

  it('keeps the periodicity within 1 to 36 months', () => {
    expect(parsePolicy({ checkEveryMonths: 3 }, emptyPolicy()).checkEveryMonths).toBe(3);
    for (const bad of [0, 37, 1.5, 'x']) expect(() => parsePolicy({ checkEveryMonths: bad }, emptyPolicy())).toThrow('1 a 36');
  });

  it('adds months without jumping over a short month', () => {
    expect(nextCheck(new Date('2026-08-31T12:00:00Z'), 6).toISOString().slice(0, 10)).toBe('2027-02-28');
    expect(nextCheck(new Date('2026-12-14T12:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2027-01-14');
  });
});

describe('AI labelling: check alerts', () => {
  const now = new Date('2026-12-14T08:00:00Z');
  const row = (day: string, reminderStage: string | null = null) => ({ nextCheckAt: new Date(`${day}T12:00:00Z`), reminderStage });

  it('warns a week before and again once late, once each', () => {
    expect(checkStage(row('2026-12-22'), now)).toBeNull();
    expect(checkStage(row('2026-12-21'), now)).toBe('SOON');
    expect(checkStage(row('2026-12-21', 'SOON'), now)).toBeNull();
    expect(checkStage(row('2026-12-13', 'SOON'), now)).toBe('OVERDUE');
    expect(checkStage(row('2026-12-13', 'OVERDUE'), now)).toBeNull();
    expect(checkStage({ nextCheckAt: null, reminderStage: null }, now)).toBeNull();
  });
});
