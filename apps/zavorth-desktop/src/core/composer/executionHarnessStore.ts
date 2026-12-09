import { atom } from 'nanostores';
import { createDefaultTranslator } from '@zavorth/ui';

export const NATIVE_HARNESS_ID = 'native';

const tHarness = createDefaultTranslator();

export type ExecutionHarnessId = string;

export interface ExecutionHarnessOption {
  readonly id: ExecutionHarnessId;
  readonly label: string;
  readonly shortLabel: string;
  readonly source?: 'builtin' | 'discovered' | 'custom';
}

const DEFAULT_EXECUTION_HARNESSES: readonly ExecutionHarnessOption[] = [
  { id: NATIVE_HARNESS_ID, label: tHarness('extensions.nativeBadge'), shortLabel: 'Native', source: 'builtin' },
  { id: 'claude-code', label: 'Claude Code', shortLabel: 'Claude', source: 'builtin' },
  { id: 'codex', label: 'Codex CLI', shortLabel: 'Codex', source: 'builtin' },
  { id: 'gemini-cli', label: 'Gemini CLI', shortLabel: 'Gemini', source: 'builtin' },
];

export const $availableExecutionHarnesses = atom<readonly ExecutionHarnessOption[]>(
  DEFAULT_EXECUTION_HARNESSES,
);
export const $activeExecutionHarness = atom<ExecutionHarnessId>(NATIVE_HARNESS_ID);

export function registerExecutionHarness(option: ExecutionHarnessOption): void {
  const normalizedId = option.id.trim();
  if (!normalizedId) return;
  const current = $availableExecutionHarnesses.get();
  const next = current.some((item) => item.id === normalizedId)
    ? current.map((item) => (item.id === normalizedId ? { ...option, id: normalizedId } : item))
    : [...current, { ...option, id: normalizedId }];
  $availableExecutionHarnesses.set(next);
}

export function setDiscoveredExecutionHarnesses(
  discovered: readonly ExecutionHarnessOption[],
): void {
  const nativeOption =
    $availableExecutionHarnesses.get().find((item) => item.id === NATIVE_HARNESS_ID) ??
    DEFAULT_EXECUTION_HARNESSES[0]!;
  const seen = new Set<string>([NATIVE_HARNESS_ID]);
  const merged: ExecutionHarnessOption[] = [nativeOption];
  for (const item of discovered) {
    const id = item.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push({ ...item, id, source: item.source ?? 'discovered' });
  }
  $availableExecutionHarnesses.set(merged);
  if (!seen.has($activeExecutionHarness.get())) {
    $activeExecutionHarness.set(NATIVE_HARNESS_ID);
  }
}

export function setActiveExecutionHarness(harnessId: ExecutionHarnessId): void {
  const normalized = harnessId.trim() || NATIVE_HARNESS_ID;
  $activeExecutionHarness.set(normalized);
}

export function cycleExecutionHarness(current: ExecutionHarnessId): ExecutionHarnessId {
  const options = $availableExecutionHarnesses.get();
  if (options.length === 0) {
    $activeExecutionHarness.set(NATIVE_HARNESS_ID);
    return NATIVE_HARNESS_ID;
  }
  const index = options.findIndex((option) => option.id === current);
  const nextIndex = index === -1 ? 0 : (index + 1) % options.length;
  const next = options[nextIndex]?.id ?? NATIVE_HARNESS_ID;
  $activeExecutionHarness.set(next);
  return next;
}

export function getExecutionHarnessOption(harnessId: ExecutionHarnessId): ExecutionHarnessOption {
  const options = $availableExecutionHarnesses.get();
  return (
    options.find((option) => option.id === harnessId) ??
    options[0] ??
    DEFAULT_EXECUTION_HARNESSES[0]!
  );
}

export function formatHarnessPromptPrefix(harnessId: ExecutionHarnessId, prompt: string): string {
  const trimmed = prompt.trim();
  if (!trimmed || !harnessId || harnessId === NATIVE_HARNESS_ID) {
    return trimmed;
  }
  return `[harness:${harnessId}] ${trimmed}`;
}

export function parseHarnessPromptDirective(text: string): {
  readonly harnessId: string | null;
  readonly prompt: string;
} {
  const match = /^\[harness:([a-zA-Z0-9._-]+)\]\s+([\s\S]*)$/.exec(text.trim());
  if (!match) {
    return { harnessId: null, prompt: text };
  }
  return {
    harnessId: match[1] ?? null,
    prompt: (match[2] ?? '').trim(),
  };
}

export function resetExecutionHarnessStoreForTests(): void {
  $availableExecutionHarnesses.set(DEFAULT_EXECUTION_HARNESSES);
  $activeExecutionHarness.set(NATIVE_HARNESS_ID);
}
