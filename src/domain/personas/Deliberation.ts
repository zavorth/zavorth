import type { Circle } from './Circle.js';

const MENTION_PATTERN = /@([a-z0-9][a-z0-9_-]*)/gi;

export function parseMentions(body: string): string[] {
  const normalized = body.trim().toLowerCase();
  if (!normalized) return [];
  const mentions: string[] = [];
  let match: RegExpExecArray | null;
  MENTION_PATTERN.lastIndex = 0;
  while ((match = MENTION_PATTERN.exec(normalized)) !== null) {
    const handle = (match[1] || '').trim();
    if (handle && !mentions.includes(handle)) mentions.push(handle);
  }
  return mentions;
}

export function mentionsEveryone(body: string): boolean {
  return parseMentions(body).includes('everyone');
}

export function escalatesToHuman(body: string): boolean {
  return parseMentions(body).includes('human');
}

export function addressedSeats(circle: Circle, body: string): readonly string[] {
  const mentions = parseMentions(body);
  if (mentions.length === 0 || mentionsEveryone(body)) return [...circle.seatPersonaIds];
  const addressed = mentions.filter((handle) => circle.seatPersonaIds.includes(handle));
  return addressed.length > 0 ? addressed : [...circle.seatPersonaIds];
}

export function turnsInRound(circle: Circle, round: number): number {
  return circle.turns.filter((turn) => turn.round === round).length;
}

export function isRoundSettled(circle: Circle, round: number, addressed: readonly string[]): boolean {
  const roundTurns = circle.turns.filter((turn) => turn.round === round);
  if (roundTurns.length === 0) return false;
  const lastByAuthor = new Map<string, boolean>();
  for (const turn of roundTurns) lastByAuthor.set(turn.authorPersonaId, turn.isPass);
  if (addressed.length === 0) return false;
  return addressed.every((seat) => lastByAuthor.get(seat) === true);
}

export function circleNeedsHuman(circle: Circle): boolean {
  const recent = circle.turns.slice(-10);
  return recent.some((turn) => escalatesToHuman(turn.body));
}
