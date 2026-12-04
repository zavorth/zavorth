export const MIN_SEATS = 2;
export const MAX_SEATS = 6;
export const MAX_ROUNDS = 3;
export const MAX_MESSAGES_PER_TURN = 10;
export const MAX_CONTINUATIONS = 2;
export const SPEECH_MAX_HOPS = 4;

export interface DeliberationPolicy {
  readonly minSeats: number;
  readonly maxSeats: number;
  readonly maxRounds: number;
  readonly maxMessagesPerTurn: number;
  readonly maxContinuations: number;
}

export interface SpeechBudget {
  readonly maxHops: number;
  readonly repliesExpectReply: boolean;
}

export interface CircleTurn {
  readonly id: string;
  readonly authorPersonaId: string;
  readonly body: string;
  readonly at: string;
  readonly isPass: boolean;
  readonly round: number;
}

export interface Circle {
  readonly id: string;
  readonly displayName: string;
  readonly seatPersonaIds: readonly string[];
  readonly policy: DeliberationPolicy;
  readonly speechBudget: SpeechBudget;
  readonly turns: readonly CircleTurn[];
  readonly round: number;
  readonly continuationsUsed: number;
  readonly paused: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateCircleInput {
  readonly id: string;
  readonly displayName: string;
  readonly seatPersonaIds: readonly string[];
}

export const DEFAULT_DELIBERATION_POLICY: DeliberationPolicy = {
  minSeats: MIN_SEATS,
  maxSeats: MAX_SEATS,
  maxRounds: MAX_ROUNDS,
  maxMessagesPerTurn: MAX_MESSAGES_PER_TURN,
  maxContinuations: MAX_CONTINUATIONS,
};

export const DEFAULT_SPEECH_BUDGET: SpeechBudget = {
  maxHops: SPEECH_MAX_HOPS,
  repliesExpectReply: false,
};

export function validateSeatList(seatPersonaIds: readonly string[]): void {
  if (seatPersonaIds.length < MIN_SEATS) throw new Error('A circle needs at least 2 seats.');
  if (seatPersonaIds.length > MAX_SEATS) throw new Error('A circle supports at most 6 seats.');
  const seen = new Set<string>();
  for (const seat of seatPersonaIds) {
    if (!seat.trim()) throw new Error('A circle seat must not be empty.');
    if (seen.has(seat)) throw new Error(`Duplicate circle seat: ${seat}`);
    seen.add(seat);
  }
}

export function validateCircle(input: CreateCircleInput): void {
  if (!input.displayName.trim()) throw new Error('Circle displayName is required.');
  validateSeatList(input.seatPersonaIds);
}

export function createCircle(input: CreateCircleInput): Circle {
  validateCircle(input);
  if (!isValidCircleId(input.id)) throw new Error(`Invalid circle id: ${input.id}`);
  const now = new Date().toISOString();
  return {
    id: input.id.trim(),
    displayName: input.displayName.trim(),
    seatPersonaIds: [...input.seatPersonaIds],
    policy: DEFAULT_DELIBERATION_POLICY,
    speechBudget: DEFAULT_SPEECH_BUDGET,
    turns: [],
    round: 1,
    continuationsUsed: 0,
    paused: false,
    createdAt: now,
    updatedAt: now,
  };
}

const CIRCLE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function isValidCircleId(value: string): boolean {
  return CIRCLE_ID_PATTERN.test(value.trim());
}

export function renameCircle(circle: Circle, displayName: string): Circle {
  const normalized = displayName.trim();
  if (!normalized) throw new Error('Circle displayName is required.');
  return { ...circle, displayName: normalized, updatedAt: new Date().toISOString() };
}

export function pauseCircle(circle: Circle): Circle {
  if (circle.paused) return circle;
  return { ...circle, paused: true, updatedAt: new Date().toISOString() };
}

export function resumeCircle(circle: Circle): Circle {
  if (!circle.paused) return circle;
  return { ...circle, paused: false, updatedAt: new Date().toISOString() };
}

export function chooseSeats(circle: Circle, seatPersonaIds: readonly string[]): Circle {
  validateSeatList(seatPersonaIds);
  return {
    ...circle,
    seatPersonaIds: [...seatPersonaIds],
    updatedAt: new Date().toISOString(),
  };
}

export interface PostTurnInput {
  readonly authorPersonaId: string;
  readonly body: string;
  readonly turnId?: string;
  readonly at?: string;
}

export function postTurn(circle: Circle, input: PostTurnInput): Circle {
  if (circle.paused) throw new Error('Circle is paused.');
  if (!circle.seatPersonaIds.includes(input.authorPersonaId)) {
    throw new Error(`Persona ${input.authorPersonaId} has no seat in circle ${circle.id}.`);
  }
  const body = input.body.trim();
  if (!body) throw new Error('Circle turn body is required.');
  if (body.length > 8000) throw new Error('Circle turn body exceeds 8000 characters.');
  const turnCountThisRound = circle.turns.filter((turn) => turn.round === circle.round).length;
  if (turnCountThisRound >= circle.policy.maxMessagesPerTurn) {
    throw new Error('Circle message budget reached for this turn.');
  }
  const turn: CircleTurn = {
    id: input.turnId ? input.turnId.trim() : nextTurnId(circle),
    authorPersonaId: input.authorPersonaId,
    body,
    at: input.at ?? new Date().toISOString(),
    isPass: body.toLowerCase() === 'pass',
    round: circle.round,
  };
  return {
    ...circle,
    turns: [...circle.turns, turn],
    updatedAt: new Date().toISOString(),
  };
}

export function canContinue(circle: Circle): boolean {
  return circle.continuationsUsed < circle.policy.maxContinuations;
}

export function advanceRound(circle: Circle): Circle {
  if (circle.round >= circle.policy.maxRounds) throw new Error('Circle deliberation already reached the maximum rounds.');
  return { ...circle, round: circle.round + 1, updatedAt: new Date().toISOString() };
}

export function nextTurnId(circle: Circle): string {
  return `${circle.id}:turn:${circle.turns.length + 1}`;
}
