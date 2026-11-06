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
    createdAt: now,
    updatedAt: now,
  };
}

export function canContinue(circle: Circle): boolean {
  return circle.continuationsUsed < circle.policy.maxContinuations;
}

export function nextTurnId(circle: Circle): string {
  return `${circle.id}:turn:${circle.turns.length + 1}`;
}
