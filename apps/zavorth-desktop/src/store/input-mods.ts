import { atom, map } from 'nanostores';

export type InputModCategory = 'security' | 'developer' | 'cognition' | 'custom';

export interface InputMod {
  id: string;
  name: string;
  label: string;
  description: string;
  category: InputModCategory;
  enabled: boolean;
  systemDirective?: string;
  transformPrompt?: (text: string) => string;
}

export interface InputModsState {
  enabledModIds: string[];
  customMods: InputMod[];
}

const STORAGE_KEY = 'zavorth_input_mods_state_v1';

export const BUILTIN_INPUT_MODS: InputMod[] = [
  {
    id: 'secret_shield',
    name: 'Secret & Credential Shield',
    label: 'Secret Shield',
    description: 'Redacts leaked tokens, private keys, and sensitive API secrets before reaching models.',
    category: 'security',
    enabled: true,
    transformPrompt: (text: string): string => {
      let sanitized = text;
      sanitized = sanitized.replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,255}\b/g, '[REDACTED_GITHUB_TOKEN]');
      sanitized = sanitized.replace(/\bsk-(?:proj-|ant-|live-)?[a-zA-Z0-9_\-]{20,}\b/g, '[REDACTED_API_KEY]');
      sanitized = sanitized.replace(/\bxox[baprs]-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*/g, '[REDACTED_SLACK_TOKEN]');
      sanitized = sanitized.replace(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');
      return sanitized;
    },
  },
  {
    id: 'trace_fence_formatter',
    name: 'Stack Trace & Code Fencing',
    label: 'Stack Trace Fencer',
    description: 'Encloses raw multi-line stack traces in fenced codeblocks so the LLM reads structure accurately.',
    category: 'developer',
    enabled: true,
    transformPrompt: (text: string): string => {
      if (text.includes('```')) {
        return text;
      }
      const stackTracePattern = /((?:^[ \t]*(?:at\s+[^\n]+|File\s+"[^"]+",\s+line\s+\d+|panic:\s+[^\n]+|Traceback \(most recent call last\):)[\r\n]*)+)/gm;
      if (stackTracePattern.test(text)) {
        return text.replace(stackTracePattern, '\n```trace\n$1\n```\n');
      }
      return text;
    },
  },
  {
    id: 'intent_distiller',
    name: 'Intent & Scope Distillation',
    label: 'Intent Distiller',
    description: 'Directs the agent to isolate core intent, acceptance criteria, and constraints across all languages.',
    category: 'cognition',
    enabled: false,
    systemDirective: '[MOD: INTENT_DISTILLER] Distill user queries into core intent, acceptance criteria, and constraints before executing. Avoid superficial filler.',
  },
];

function initializeDefaultMap(): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const mod of BUILTIN_INPUT_MODS) {
    result[mod.id] = mod.enabled;
  }
  return result;
}

export const $activeInputMods = map<Record<string, boolean>>(initializeDefaultMap());
export const $customInputMods = atom<InputMod[]>([]);

function loadState(): InputModsState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      enabledModIds: BUILTIN_INPUT_MODS.filter((m) => m.enabled).map((m) => m.id),
      customMods: [],
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        enabledModIds: BUILTIN_INPUT_MODS.filter((m) => m.enabled).map((m) => m.id),
        customMods: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<InputModsState>;
    return {
      enabledModIds: Array.isArray(parsed.enabledModIds)
        ? parsed.enabledModIds
        : BUILTIN_INPUT_MODS.filter((m) => m.enabled).map((m) => m.id),
      customMods: Array.isArray(parsed.customMods) ? parsed.customMods : [],
    };
  } catch {
    return {
      enabledModIds: BUILTIN_INPUT_MODS.filter((m) => m.enabled).map((m) => m.id),
      customMods: [],
    };
  }
}

function syncStoreFromState(state: InputModsState): void {
  const modMap: Record<string, boolean> = {};
  for (const mod of BUILTIN_INPUT_MODS) {
    modMap[mod.id] = state.enabledModIds.includes(mod.id);
  }
  for (const mod of state.customMods) {
    modMap[mod.id] = state.enabledModIds.includes(mod.id);
  }
  $activeInputMods.set(modMap);
  $customInputMods.set(state.customMods);
}

function saveState(state: InputModsState): void {
  syncStoreFromState(state);
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Non-fatal fallback for storage quota exceptions
  }
}

// Initial sync on module load
if (typeof window !== 'undefined') {
  syncStoreFromState(loadState());
}

export function getAllMods(): InputMod[] {
  const state = loadState();
  const builtins = BUILTIN_INPUT_MODS.map((mod) => ({
    ...mod,
    enabled: state.enabledModIds.includes(mod.id),
  }));

  const customs = state.customMods.map((mod) => ({
    ...mod,
    enabled: state.enabledModIds.includes(mod.id),
  }));

  return [...builtins, ...customs];
}

export function isModEnabled(id: string): boolean {
  const state = loadState();
  return state.enabledModIds.includes(id);
}

export function setModEnabled(id: string, enabled: boolean): void {
  const state = loadState();
  const set = new Set(state.enabledModIds);
  if (enabled) {
    set.add(id);
  } else {
    set.delete(id);
  }
  saveState({
    ...state,
    enabledModIds: Array.from(set),
  });
}

export function toggleModEnabled(id: string): boolean {
  const currentlyEnabled = isModEnabled(id);
  setModEnabled(id, !currentlyEnabled);
  return !currentlyEnabled;
}

export function addCustomMod(name: string, directiveOrDescription: string): InputMod {
  const state = loadState();
  const slug = name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 32) || 'custom_mod';
  const id = `custom_${slug}_${Date.now().toString(36)}`;

  const newMod: InputMod = {
    id,
    name,
    label: name,
    description: directiveOrDescription,
    category: 'custom',
    enabled: true,
    systemDirective: `[MOD: ${name.toUpperCase()}] ${directiveOrDescription}`,
  };

  const updatedCustoms = [...state.customMods, newMod];
  const updatedEnabled = Array.from(new Set([...state.enabledModIds, id]));

  saveState({
    enabledModIds: updatedEnabled,
    customMods: updatedCustoms,
  });

  return newMod;
}

export function removeCustomMod(id: string): boolean {
  const state = loadState();
  const initialLength = state.customMods.length;
  const filtered = state.customMods.filter((m) => m.id !== id);

  if (filtered.length === initialLength) {
    return false;
  }

  saveState({
    enabledModIds: state.enabledModIds.filter((item) => item !== id),
    customMods: filtered,
  });

  return true;
}

export interface AppliedModsResult {
  text: string;
  transformedText: string;
  directives: string[];
  activeModIds: string[];
  appliedMods: string[];
  modified: boolean;
}

export function applyInputModsPipeline(input: string): AppliedModsResult {
  const mods = getAllMods();
  let transformedText = input;
  const directives: string[] = [];
  const activeModIds: string[] = [];

  for (const mod of mods) {
    if (!mod.enabled) {
      continue;
    }

    activeModIds.push(mod.id);

    if (mod.transformPrompt) {
      transformedText = mod.transformPrompt(transformedText);
    }

    if (mod.systemDirective) {
      directives.push(mod.systemDirective);
    }
  }

  return {
    text: transformedText,
    transformedText,
    directives,
    activeModIds,
    appliedMods: activeModIds,
    modified: transformedText !== input || directives.length > 0,
  };
}
