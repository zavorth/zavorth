export interface PersonaHabit {
  readonly id: string;
  readonly name: string;
  readonly scheduleExpression: string;
  readonly taskPrompt: string;
  readonly targetChannel: string | null;
  readonly enabled: boolean;
  readonly lastRunAt: string | null;
}

export interface CreateHabitInput {
  readonly id: string;
  readonly name: string;
  readonly scheduleExpression: string;
  readonly taskPrompt: string;
  readonly targetChannel?: string | null;
}

const HABIT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function isValidHabitId(value: string): boolean {
  return HABIT_ID_PATTERN.test(value);
}

export function validateHabitInput(input: CreateHabitInput): void {
  if (!isValidHabitId(input.id)) {
    throw new Error(`Invalid habit id: ${input.id}`);
  }
  if (!input.name.trim()) {
    throw new Error('Habit name is required.');
  }
  if (!input.scheduleExpression.trim()) {
    throw new Error('Habit schedule expression is required.');
  }
  if (!input.taskPrompt.trim()) {
    throw new Error('Habit task prompt is required.');
  }
}

export function createHabit(input: CreateHabitInput): PersonaHabit {
  validateHabitInput(input);
  return {
    id: input.id,
    name: input.name.trim(),
    scheduleExpression: input.scheduleExpression.trim(),
    taskPrompt: input.taskPrompt.trim(),
    targetChannel: input.targetChannel ? input.targetChannel.trim() : null,
    enabled: true,
    lastRunAt: null,
  };
}
