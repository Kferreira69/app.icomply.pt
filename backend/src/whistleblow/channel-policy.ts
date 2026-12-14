// Who opens which case of the whistleblowing channel (Lei n.º 93/2021: the reports are handled by the people
// designated for it). Nothing here applies to an organisation until it has designated the person responsible for
// the programme (the "officer"): see WhistleblowChannelService.load.

/** The choices of the product, all in one place. */
export const CHANNEL_POLICY = {
  /** Whether the people who handle cases can open one that has not been assigned yet (they are told of it either way). */
  handlersSeeUnassigned: false,
  /** `true`: the deputy opens what the officer opens. `false`: only when the officer cannot take the case. */
  deputyAlwaysActs: true,
  /** The identity and contacts of an identified reporter are shown to who has the case. */
  showReporterToCaseTeam: true,
  /** A designated person only acts with two-step verification on. */
  requireTwoStep: true,
  /**
   * The administrators of the software: they name the officer, the deputy and the handlers and follow the numbers,
   * and never read a report, with or without a designated team. None of them can be part of it.
   */
  designatorRoles: ['SUPER_ADMIN', 'ADMIN'] as string[],
  maxHandlers: 20,
  maxSupport: 3,
  /** Whether who supports a case reads the conversation with the reporter. Only the handler writes in it. */
  supportReadsConversation: false,
  /** Whether the names of the files sent by an anonymous reporter are kept: a name can say who it is. */
  keepAnonymousFileNames: false,
};

export type ChannelRole = 'OFFICER' | 'DEPUTY' | 'HANDLER';

export interface ChannelMember {
  id: string;
  role: ChannelRole;
  firstName: string;
  lastName: string;
  email: string;
  active: boolean;
  twoStep: boolean;
  admin: boolean;
}

export interface Channel {
  team: ChannelMember[];
}

/** What decides the access to one case. */
export interface CaseFacts {
  assignedToId: string | null;
  support: string[];
  excluded: string[];
  /** Names written by the reporter as the people reported. */
  accused: string[];
}

const words = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** First and last name both written in `named` (accents and case ignored). */
export function sameName(person: { firstName: string; lastName: string }, named: string): boolean {
  const first = words(person.firstName)[0];
  const last = words(person.lastName).at(-1);
  if (!first || !last) return false;
  const written = words(named);
  return written.includes(first) && written.includes(last);
}

/** Set aside by a declared conflict, or named in the report: whatever the role. */
export function isExcluded(person: { id: string; firstName: string; lastName: string }, facts: CaseFacts): boolean {
  return facts.excluded.includes(person.id) || facts.accused.some((name) => sameName(person, name));
}

export const isAdministrator = (role: string | null | undefined) => CHANNEL_POLICY.designatorRoles.includes(role ?? '');

/** Active, not an administrator, and with two-step verification where the policy asks for it. */
export const canAct = (member: ChannelMember) =>
  member.active && !member.admin && (!CHANNEL_POLICY.requireTwoStep || member.twoStep);

export function canOpen(channel: Channel, userId: string | undefined, facts: CaseFacts): boolean {
  const member = channel.team.find((m) => m.id === userId);
  if (!member || !canAct(member) || isExcluded(member, facts)) return false;
  if (member.role === 'OFFICER') return true;

  const onCase = facts.assignedToId === member.id || facts.support.includes(member.id);
  if (onCase) return true;
  if (member.role === 'DEPUTY') {
    if (CHANNEL_POLICY.deputyAlwaysActs) return true;
    return !channel.team.some((m) => m.role === 'OFFICER' && canAct(m) && !isExcluded(m, facts));
  }
  return CHANNEL_POLICY.handlersSeeUnassigned && !facts.assignedToId;
}

/** Who assigns a case, sets people aside and reads who opened it: the officer or the deputy, on a case they open. */
export function leads(channel: Channel, userId: string | undefined, facts: CaseFacts): boolean {
  const member = channel.team.find((m) => m.id === userId);
  return !!member && member.role !== 'HANDLER' && canOpen(channel, userId, facts);
}

/**
 * The conversation with the reporter: the handler of the case writes; the officer and the deputy read, because they
 * answer for the channel.
 */
export function conversationAccess(channel: Channel, userId: string | undefined, facts: CaseFacts) {
  if (!userId || !canOpen(channel, userId, facts)) return { read: false, write: false };
  const write = facts.assignedToId === userId;
  const read =
    write ||
    leads(channel, userId, facts) ||
    (CHANNEL_POLICY.supportReadsConversation && facts.support.includes(userId));
  return { read, write };
}
