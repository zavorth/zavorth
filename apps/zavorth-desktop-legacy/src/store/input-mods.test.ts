import { beforeEach, describe, expect, it } from 'vitest';

import {
  addCustomMod,
  applyInputModsPipeline,
  BUILTIN_INPUT_MODS,
  getAllMods,
  isModEnabled,
  removeCustomMod,
  setModEnabled,
  toggleModEnabled,
} from './input-mods';

describe('input-mods store', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('provides high-value, language-agnostic built-in mods', () => {
    expect(BUILTIN_INPUT_MODS.length).toBeGreaterThanOrEqual(3);
    expect(BUILTIN_INPUT_MODS.some((m) => m.id === 'secret_shield')).toBe(true);
    expect(BUILTIN_INPUT_MODS.some((m) => m.id === 'trace_fence_formatter')).toBe(true);
    expect(BUILTIN_INPUT_MODS.some((m) => m.id === 'intent_distiller')).toBe(true);
  });

  it('checks, sets, and toggles mod states cleanly', () => {
    expect(isModEnabled('secret_shield')).toBe(true);
    expect(isModEnabled('intent_distiller')).toBe(false);

    setModEnabled('intent_distiller', true);
    expect(isModEnabled('intent_distiller')).toBe(true);

    const toggled = toggleModEnabled('secret_shield');
    expect(toggled).toBe(false);
    expect(isModEnabled('secret_shield')).toBe(false);
  });

  it('redacts sensitive secrets and API tokens via secret_shield', () => {
    setModEnabled('secret_shield', true);
    const raw = 'Here is the key: sk-proj-1234567890abcdef12345678 and token ghp_1234567890abcdefghijklmnopqrstuvwxyz12';
    const result = applyInputModsPipeline(raw);

    expect(result.activeModIds).toContain('secret_shield');
    expect(result.transformedText).toContain('[REDACTED_API_KEY]');
    expect(result.transformedText).toContain('[REDACTED_GITHUB_TOKEN]');
    expect(result.transformedText).not.toContain('sk-proj-1234567890abcdef12345678');
    expect(result.transformedText).not.toContain('ghp_1234567890abcdefghijklmnopqrstuvwxyz12');
  });

  it('encloses raw multi-line stack traces in fenced trace blocks', () => {
    setModEnabled('trace_fence_formatter', true);
    const raw = 'The service crashed:\n    at processTicksAndRejections (node:internal/process/task_queues:95:5)\n    at async handleRequest (/server.ts:42:10)\nCheck this.';
    const result = applyInputModsPipeline(raw);

    expect(result.activeModIds).toContain('trace_fence_formatter');
    expect(result.transformedText).toContain('```trace');
    expect(result.transformedText).toContain('at processTicksAndRejections');
  });

  it('supports creating, toggling, and removing user-defined custom mods', () => {
    const customMod = addCustomMod('TDD Enforcement', 'Always write tests first and require 100% pass before refactoring');
    expect(customMod.id).toContain('custom_tdd_enforcement');
    expect(isModEnabled(customMod.id)).toBe(true);

    const all = getAllMods();
    expect(all.some((m) => m.id === customMod.id)).toBe(true);

    const pipelineResult = applyInputModsPipeline('Implement user session store');
    expect(pipelineResult.directives.some((d) => d.includes('TDD ENFORCEMENT'))).toBe(true);

    const removed = removeCustomMod(customMod.id);
    expect(removed).toBe(true);
    expect(getAllMods().some((m) => m.id === customMod.id)).toBe(false);
  });
});
