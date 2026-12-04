// Until 2026.12 the Management Body page kept meetings and decisions only in the browser
// (localStorage `icomply_meetings_v1`). This turns one of those records into database columns.
// It reads the stored values as they were written (Portuguese codes) and must not drop anything.
import { BadRequestException } from '@nestjs/common';
import { date, required, text, webUrl } from '../common/utils/input';

const TYPES: Record<string, string> = { ORDINARIA: 'ORDINARY', EXTRAORDINARIA: 'EXTRAORDINARY', COMISSAO: 'COMMITTEE' };
const STATUSES: Record<string, string> = { AGENDADA: 'SCHEDULED', EM_CURSO: 'IN_PROGRESS', CONCLUIDA: 'COMPLETED', CANCELADA: 'CANCELLED' };
const DECISION_STATUSES: Record<string, string> = { PENDENTE: 'PENDING', EM_CURSO: 'IN_PROGRESS', CONCLUIDA: 'COMPLETED' };
const ATTENDANCE: Record<string, string> = { PRESENTE: 'PRESENT', REMOTO: 'REMOTE', AUSENTE: 'ABSENT' };

export const MAX_AGENDA_ITEMS = 200;
export const MAX_ATTENDEES = 200;
export const MAX_DECISIONS = 500;
export const MAX_MINUTES = 200_000;

const record = (v: unknown): Record<string, any> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});

const list = (v: unknown, label: string, max: number): any[] => {
  if (!Array.isArray(v)) return [];
  if (v.length > max) throw new BadRequestException(`${label}: no máximo ${max} itens`);
  return v;
};

export function fromBrowserMeeting(raw: unknown) {
  const m = record(raw);
  const importKey = required(m.id, 'Identificador', 100);
  const scheduledAt = date(m.date, 'Data da reunião');
  if (!scheduledAt) throw new BadRequestException('Data da reunião é obrigatória');

  // The old form accepted any text as the video link. One that is not a web address is kept in the notes.
  let videoUrl: string | null = null;
  let strayLink: string | null = null;
  try {
    videoUrl = webUrl(m.videoUrl, 'Link de vídeo');
  } catch {
    strayLink = text(m.videoUrl, 2000);
  }
  const notes = [text(m.notes, 20_000), strayLink && `Link: ${strayLink}`].filter(Boolean).join('\n\n') || null;

  const agendaItems = list(m.agenda, 'Agenda', MAX_AGENDA_ITEMS)
    .map(item => ({ text: text(record(item).text, 2000), discussed: record(item).discussed === true }))
    .filter((item): item is { text: string; discussed: boolean } => !!item.text);

  const minutes = typeof m.minutes === 'string' && m.minutes ? m.minutes : null;
  if (minutes && minutes.length > MAX_MINUTES) throw new BadRequestException(`A ata não pode exceder ${MAX_MINUTES} caracteres`);
  const savedAt = minutes ? new Date(String(m.minutesSavedAt)) : null;

  // The invited names and the attendance sheet could drift apart after an edit: keep everyone from both.
  const attendees = list(m.attendees, 'Convidados', MAX_ATTENDEES)
    .map(a => ({ name: text(record(a).name, 300), status: ATTENDANCE[record(a).status] ?? 'ABSENT' }))
    .filter((a): a is { name: string; status: string } => !!a.name);
  const present = new Set(attendees.map(a => a.name));
  for (const invited of list(m.invitedNames, 'Convidados', MAX_ATTENDEES)) {
    const name = text(invited, 300);
    if (name && !present.has(name)) {
      present.add(name);
      attendees.push({ name, status: 'ABSENT' });
    }
  }

  const decisions = list(m.decisions, 'Decisões', MAX_DECISIONS).map(d => {
    const row = record(d);
    return {
      text: required(row.text, 'Texto', 10_000),
      responsible: text(row.responsible, 300),
      deadline: date(row.deadline, 'Prazo'),
      status: DECISION_STATUSES[row.status] ?? 'PENDING',
    };
  });

  return {
    importKey,
    meeting: {
      title: required(m.title, 'Título', 300),
      type: TYPES[m.type] ?? 'ORDINARY',
      status: STATUSES[m.status] ?? 'SCHEDULED',
      scheduledAt,
      location: text(m.location, 500),
      videoUrl,
      agenda: agendaItems.map(item => item.text).join('\n') || null,
      agendaItems,
      minutes,
      minutesSavedAt: savedAt && !isNaN(savedAt.getTime()) ? savedAt : null,
      notes,
    },
    attendees,
    decisions,
  };
}
