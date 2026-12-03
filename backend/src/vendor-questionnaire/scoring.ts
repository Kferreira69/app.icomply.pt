// ── Per-question scoring of a vendor questionnaire ────────────
import { Question, Section } from './questionnaire-catalog';

/** Version stored on questionnaires scored with this method (null = answered before it existed). */
export const SCORING_VERSION = 2;

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export const riskLevelFor = (score: number): RiskLevel =>
  score >= 80 ? 'LOW' : score >= 60 ? 'MEDIUM' : score >= 40 ? 'HIGH' : 'CRITICAL';

/** ok = full points, partial = some, attention = none, unanswered, info = does not score. */
export type AnswerStatus = 'ok' | 'partial' | 'attention' | 'unanswered' | 'info';

export interface Answer { sectionKey: string; questionKey: string; answer: string | null }

export const isScored = (q: Question): boolean => !!q.favourable || !!(q.points && Object.keys(q.points).length);

/** 0–100 for an answer, or null when this particular answer cannot be scored. */
export function pointsFor(q: Question, answer: string): number | null {
  if (q.favourable) return answer === q.favourable ? 100 : 0;
  if (!q.points) return null;
  const chosen = q.type === 'multiselect' ? answer.split(',').filter(Boolean) : [answer];
  const values = chosen.map((c) => q.points![c]).filter((v): v is number => typeof v === 'number');
  return values.length ? Math.max(...values) : null;
}

const percent = (got: number, of: number): number | null => (of ? Math.round(got / of) : null);

/**
 * Score = weighted average of the questions that score. With `countUnanswered`, a scored question left
 * blank counts as zero (not demonstrated); without it, blank questions are ignored — used for
 * questionnaires answered before this method, whose last section the form never showed.
 */
export function evaluate(sections: Section[], answers: Answer[], options: { countUnanswered?: boolean } = {}) {
  const countUnanswered = options.countUnanswered ?? true;
  const given = new Map(answers.map((a) => [`${a.sectionKey}/${a.questionKey}`, a.answer ?? '']));
  let got = 0;
  let of = 0;
  let answered = 0;
  let total = 0;

  const result = sections.map((section) => {
    let sGot = 0;
    let sOf = 0;
    const questions = section.questions.map((q) => {
      const answer = given.get(`${section.key}/${q.key}`) || null;
      const weight = q.weight ?? 1;
      total++;
      if (answer) answered++;

      let points: number | null = null;
      let status: AnswerStatus = answer ? 'info' : 'unanswered';
      if (isScored(q)) {
        if (answer) {
          points = pointsFor(q, answer);
          if (points !== null) status = points >= 100 ? 'ok' : points > 0 ? 'partial' : 'attention';
        } else if (countUnanswered) {
          points = 0;
        }
        if (points !== null) {
          sGot += points * weight;
          sOf += weight;
        }
      }
      return { key: q.key, label: q.label, type: q.type, answer, weight: isScored(q) ? weight : 0, points, status };
    });
    got += sGot;
    of += sOf;
    return { key: section.key, label: section.label, score: percent(sGot, sOf), questions };
  });

  // A score only means something if at least one scored question was answered.
  const anyScoredAnswer = result.some((s) => s.questions.some((q) => q.weight > 0 && q.answer && q.points !== null));
  const score = anyScoredAnswer ? percent(got, of) : null;

  return {
    score,
    riskLevel: score === null ? null : riskLevelFor(score),
    answered,
    total,
    attention: result.reduce((n, s) => n + s.questions.filter((q) => q.status === 'attention').length, 0),
    sections: result,
  };
}
