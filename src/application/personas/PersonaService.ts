import {
  canDismissPersona,
  createPersona,
  revisePersona,
  type CreatePersonaInput,
  type Persona,
  type RevisePersonaPatch,
} from '../../domain/personas/Persona.js';
import type { PersonaRepository } from '../../domain/personas/PersonaRepository.js';
import type { CircleRepository } from '../../domain/personas/CircleRepository.js';
import {
  createCircle,
  postTurn,
  advanceRound,
  chooseSeats,
  pauseCircle,
  renameCircle,
  resumeCircle,
  validateCircle,
  type Circle,
  type CreateCircleInput,
} from '../../domain/personas/Circle.js';
import {
  addressedSeats,
  circleNeedsHuman,
  escalatesToHuman,
  isRoundSettled,
  turnsInRound,
} from '../../domain/personas/Deliberation.js';
import { createHabit, type PersonaHabit } from '../../domain/personas/PersonaHabit.js';
import { createHome, type PersonaHome } from '../../domain/personas/PersonaHome.js';
import { lockFace, type PersonaFace } from '../../domain/personas/PersonaFace.js';
import type { PersonaInvoker } from '../../domain/personas/PersonaInvoker.js';
import { toCanonicalIsolationMode } from '../../domain/personas/IsolationMode.js';

export interface PersonaServiceOptions {
  readonly personas: PersonaRepository;
  readonly circles: CircleRepository;
  readonly invoker?: PersonaInvoker | null;
  readonly defaultPersonaId: string;
}

export interface RosterEntry {
  readonly personaId: string;
  readonly displayName: string;
  readonly vocation: string;
  readonly face: PersonaFace;
  readonly lastActiveAt: string;
  readonly shelved: boolean;
  readonly pinned: boolean;
  readonly collectionId: string | null;
  readonly collectionName: string | null;
  readonly needsAttention: boolean;
}

export interface DeliberateReceipt {
  readonly personaId: string;
  readonly body: string;
  readonly round: number;
  readonly isPass: boolean;
}

export interface DeliberateCircleResult {
  readonly circle: Circle;
  readonly receipts: readonly DeliberateReceipt[];
  readonly rounds: number;
  readonly settled: boolean;
  readonly needsHuman: boolean;
}

export class PersonaNotFoundError extends Error {
  public readonly code = 'persona_not_found';
  public constructor(personaId: string) {
    super(`Persona not found: ${personaId}`);
    this.name = 'PersonaNotFoundError';
  }
}

export class CircleNotFoundError extends Error {
  public readonly code = 'circle_not_found';
  public constructor(circleId: string) {
    super(`Circle not found: ${circleId}`);
    this.name = 'CircleNotFoundError';
  }
}

export class PersonaService {
  private readonly personaRepo: PersonaRepository;
  private readonly circleRepo: CircleRepository;
  private readonly invoker: PersonaInvoker | null;
  private readonly defaultPersonaId: string;

  public constructor(options: PersonaServiceOptions) {
    this.personaRepo = options.personas;
    this.circleRepo = options.circles;
    this.invoker = options.invoker ?? null;
    this.defaultPersonaId = options.defaultPersonaId;
  }

  public async listPersonas(): Promise<readonly Persona[]> {
    return this.personaRepo.list();
  }

  public async describe(personaId: string): Promise<Persona> {
    const persona = await this.personaRepo.get(personaId);
    if (!persona) throw new PersonaNotFoundError(personaId);
    return persona;
  }

  public async bringIntoBeing(input: CreatePersonaInput): Promise<Persona> {
    const persona = createPersona(input);
    const existing = await this.personaRepo.get(persona.id);
    if (existing) throw new Error(`Persona already exists: ${persona.id}`);
    await this.personaRepo.create(persona);
    return persona;
  }

  public async revise(personaId: string, patch: RevisePersonaPatch): Promise<Persona> {
    const existing = await this.describe(personaId);
    const normalized = normalizePatch(patch);
    const revised = revisePersona(existing, normalized);
    return this.personaRepo.revise(personaId, normalized);
  }

  public async dismiss(personaId: string): Promise<void> {
    const persona = await this.describe(personaId);
    if (!canDismissPersona(persona, this.defaultPersonaId)) {
      throw new Error(`Default persona cannot be dismissed: ${persona.id}`);
    }
    await this.personaRepo.dismiss(personaId);
  }

  public async roster(): Promise<readonly RosterEntry[]> {
    const [personas, circles] = await Promise.all([
      this.personaRepo.list(),
      this.circleRepo.list(),
    ]);
    const needingAttentionIds = new Set<string>(
      circles.filter((circle) => circleNeedsHuman(circle)).flatMap((circle) => circle.seatPersonaIds),
    );
    return [...personas]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((persona): RosterEntry => ({
        personaId: persona.id,
        displayName: persona.displayName,
        vocation: persona.vocation,
        face: persona.face,
        lastActiveAt: persona.updatedAt,
        shelved: persona.presentation.shelved,
        pinned: persona.presentation.pinned,
        collectionId: persona.presentation.collectionId,
        collectionName: persona.presentation.collectionName,
        needsAttention: needingAttentionIds.has(persona.id),
      }));
  }

  public async getHome(personaId: string): Promise<PersonaHome | null> {
    const persona = await this.describe(personaId);
    return persona.home;
  }

  public async setHome(personaId: string, conversationId: string): Promise<PersonaHome> {
    const home = createHome(personaId, conversationId.trim());
    const existing = await this.describe(personaId);
    if (existing.home && existing.home.conversationId === home.conversationId) return existing.home;
    await this.personaRepo.revise(personaId, { home });
    return home;
  }

  public async setFace(personaId: string, face: PersonaFace): Promise<Persona> {
    await this.describe(personaId);
    const locked = face.locked ? face : lockFace(face);
    return this.personaRepo.revise(personaId, { face: locked });
  }

  public async invokePersona(personaId: string, prompt: string, conversationId?: string | null): Promise<{ personaId: string; output: string; conversationId: string | null }> {
    const persona = await this.describe(personaId);
    if (!prompt.trim()) throw new Error('Invoke prompt is required.');
    if (!this.invoker) {
      const error = new Error('Persona invocation is not wired in this runtime.');
      (error as Error & { code: string }).code = 'persona_invoke_unwired';
      throw error;
    }
    const result = await this.invoker.invoke({ personaId: persona.id, prompt: prompt.trim(), conversationId: conversationId ?? null });
    if (result.conversationId && !persona.home) {
      await this.setHome(persona.id, result.conversationId);
    }
    return result;
  }

  public async listHabits(includeDisabled: boolean): Promise<readonly { personaId: string; habit: PersonaHabit }[]> {
    const personas = await this.personaRepo.list();
    const rows: { personaId: string; habit: PersonaHabit }[] = [];
    for (const persona of personas) {
      for (const habit of persona.habits) {
        if (!includeDisabled && !habit.enabled) continue;
        rows.push({ personaId: persona.id, habit });
      }
    }
    return rows;
  }

  public async placeHabit(personaId: string, habit: PersonaHabit): Promise<PersonaHabit> {
    const persona = await this.describe(personaId);
    const existing = persona.habits.find((item) => item.id === habit.id);
    if (existing) return existing;
    const next = [...persona.habits, habit];
    await this.personaRepo.revise(personaId, { habits: next });
    return habit;
  }

  public async placeHabitFromInput(personaId: string, input: Parameters<typeof createHabit>[0]): Promise<PersonaHabit> {
    return this.placeHabit(personaId, createHabit(input));
  }

  public async pauseHabit(personaId: string, habitId: string): Promise<PersonaHabit> {
    const persona = await this.describe(personaId);
    const target = persona.habits.find((item) => item.id === habitId);
    if (!target) throw new Error(`Habit not found: ${habitId}`);
    const paused: PersonaHabit = { ...target, enabled: false };
    await this.personaRepo.revise(personaId, { habits: replaceHabit(persona.habits, paused) });
    return paused;
  }

  public async dismissHabit(personaId: string, habitId: string): Promise<void> {
    const persona = await this.describe(personaId);
    const exists = persona.habits.some((item) => item.id === habitId);
    if (!exists) throw new Error(`Habit not found: ${habitId}`);
    await this.personaRepo.revise(personaId, { habits: persona.habits.filter((item) => item.id !== habitId) });
  }

  public async listCircles(): Promise<readonly Circle[]> {
    return this.circleRepo.list();
  }

  public async createCircle(input: CreateCircleInput): Promise<Circle> {
    validateCircle(input);
    for (const seat of input.seatPersonaIds) {
      await this.describe(seat);
    }
    const existing = await this.circleRepo.get(input.id);
    if (existing) return existing;
    const circle = createCircle(input);
    await this.circleRepo.create(circle);
    return circle;
  }

  public async renameCircle(circleId: string, displayName: string): Promise<Circle> {
    const circle = await this.getCircle(circleId);
    const all = await this.circleRepo.list();
    const conflict = all.find((item) => item.id !== circleId && item.displayName.trim().toLowerCase() === displayName.trim().toLowerCase());
    if (conflict) throw new Error(`Circle name taken: ${displayName}`);
    const renamed = renameCircle(circle, displayName);
    return this.circleRepo.revise(circleId, renamed);
  }

  public async dismissCircle(circleId: string): Promise<void> {
    await this.getCircle(circleId);
    await this.circleRepo.dismiss(circleId);
  }

  public async postToCircle(circleId: string, input: { authorPersonaId: string; body: string; turnId?: string }): Promise<Circle> {
    const circle = await this.getCircle(circleId);
    const updated = postTurn(circle, input);
    return this.circleRepo.revise(circleId, updated);
  }

  public async chooseSeats(circleId: string, seatPersonaIds: readonly string[]): Promise<Circle> {
    const circle = await this.getCircle(circleId);
    for (const seat of seatPersonaIds) {
      await this.describe(seat);
    }
    const updated = chooseSeats(circle, seatPersonaIds);
    return this.circleRepo.revise(circleId, updated);
  }

  public async pauseCircle(circleId: string): Promise<Circle> {
    const circle = await this.getCircle(circleId);
    return this.circleRepo.revise(circleId, pauseCircle(circle));
  }

  public async resumeCircle(circleId: string): Promise<Circle> {
    const circle = await this.getCircle(circleId);
    return this.circleRepo.revise(circleId, resumeCircle(circle));
  }

  public async deliberateCircle(circleId: string, input: { topic: string }): Promise<DeliberateCircleResult> {
    let circle = await this.getCircle(circleId);
    if (circle.paused) throw new Error('Circle is paused.');
    if (!this.invoker) {
      const error = new Error('Circle deliberation is not wired in this runtime.');
      (error as Error & { code: string }).code = 'circle_invoke_unwired';
      throw error;
    }
    const topic = input.topic.trim();
    if (!topic) throw new Error('Circle deliberation topic is required.');
    const receipts: DeliberateReceipt[] = [];
    let rounds = 0;
    let needsHuman = false;
    if (escalatesToHuman(topic)) needsHuman = true;
    const addressed = addressedSeats(circle, topic);
    for (let roundIndex = 0; roundIndex < circle.policy.maxRounds && !needsHuman; roundIndex += 1) {
      rounds += 1;
      for (const personaId of addressed) {
        if (turnsInRound(circle, circle.round) >= circle.policy.maxMessagesPerTurn) {
          needsHuman = needsHuman || circleNeedsHuman(circle);
          return { circle, receipts, rounds, settled: true, needsHuman };
        }
        const prompt = deliberationPrompt(circle, topic, personaId, addressed);
        const result = await this.invoker.invoke({ personaId, prompt });
        const body = result.output.trim();
        if (!body) continue;
        const updated = postTurn(circle, { authorPersonaId: personaId, body });
        circle = await this.circleRepo.revise(circleId, updated);
        receipts.push({ personaId, body, round: circle.round, isPass: body.toLowerCase() === 'pass' });
        if (escalatesToHuman(body)) {
          needsHuman = true;
          break;
        }
      }
      if (needsHuman) break;
      if (isRoundSettled(circle, circle.round, addressed)) {
        return { circle, receipts, rounds, settled: true, needsHuman };
      }
      if (roundIndex + 1 < circle.policy.maxRounds) {
        circle = advanceRound(circle);
        circle = await this.circleRepo.revise(circleId, circle);
      }
    }
    return { circle, receipts, rounds, settled: isRoundSettled(circle, circle.round, addressed), needsHuman };
  }

  public async attentionSnapshot(): Promise<{ personas: readonly { personaId: string }[]; circles: readonly { circleId: string }[] }> {
    const circles = await this.circleRepo.list();
    const needing = circles.filter((circle) => circleNeedsHuman(circle));
    const personaIds = Array.from(new Set(needing.flatMap((circle) => circle.seatPersonaIds)));
    return {
      personas: personaIds.map((personaId) => ({ personaId })),
      circles: needing.map((circle) => ({ circleId: circle.id })),
    };
  }

  private async getCircle(circleId: string): Promise<Circle> {
    const circle = await this.circleRepo.get(circleId);
    if (!circle) throw new CircleNotFoundError(circleId);
    return circle;
  }
}

function replaceHabit(habits: readonly PersonaHabit[], replacement: PersonaHabit): PersonaHabit[] {
  return habits.map((habit) => (habit.id === replacement.id ? replacement : habit));
}

function deliberationPrompt(circle: Circle, topic: string, personaId: string, addressed: readonly string[]): string {
  const transcript = circle.turns.slice(-6).map((turn) => `@${turn.authorPersonaId}: ${turn.body}`).join('\n');
  const seats = addressed.map((seat) => `@${seat}`).join(', ');
  return [
    `Circle deliberation ${circle.id}, round ${circle.round}.`,
    `Topic: ${topic}`,
    transcript ? `Transcript:\n${transcript}` : '',
    `You are @${personaId} among ${seats}. Respond briefly with your view, or reply "pass" if you have nothing to add. Mention @human only if you are blocked.`,
  ].filter(Boolean).join('\n\n');
}

function normalizePatch(patch: RevisePersonaPatch): RevisePersonaPatch {
  const normalized: RevisePersonaPatch = { ...patch };
  if (patch.isolationMode !== undefined) {
    (normalized as Record<string, unknown>).isolationMode = toCanonicalIsolationMode(patch.isolationMode as string);
  }
  return normalized as RevisePersonaPatch;
}
