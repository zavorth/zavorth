import { describe, it, expect, beforeEach } from '@jest/globals';
import { ProjectEvolutionMemoryService } from '../../src/shared/infrastructure/storage/ProjectEvolutionMemoryService.js';

describe('ProjectEvolutionMemoryService', () => {
  beforeEach(() => {
    ProjectEvolutionMemoryService.clearRules();
  });

  it('should list baseline clean-code rules on init', () => {
    const rules = ProjectEvolutionMemoryService.listRules();
    expect(rules.length).toBeGreaterThanOrEqual(2);
    expect(rules.some((r) => r.rule.includes('SOLID'))).toBe(true);
  });

  it('should add and format project-specific learned rules', () => {
    const added = ProjectEvolutionMemoryService.addRule('code_style', 'Prefer pure functions and immutability across all reducers');
    expect(added.id).toBeDefined();
    expect(added.category).toBe('code_style');

    const promptContext = ProjectEvolutionMemoryService.getSystemPromptMemoryContext();
    expect(promptContext).toContain('Prefer pure functions and immutability');
  });

  it('should archive rules via supersedeRule without removing them from disk', () => {
    const first = ProjectEvolutionMemoryService.addRule('testing', 'Use Jest for all test suites');
    const second = ProjectEvolutionMemoryService.addRule('testing', 'Use Vitest for all test suites');

    const superseded = ProjectEvolutionMemoryService.supersedeRule(first.id, second.id, 'Migration to Vitest');
    expect(superseded).toBe(true);
    expect(ProjectEvolutionMemoryService.supersedeRule('missing_rule_id', second.id)).toBe(false);

    // Default listing excludes archived rules
    const activeRules = ProjectEvolutionMemoryService.listRules();
    expect(activeRules.some((r) => r.id === first.id)).toBe(false);
    expect(activeRules.some((r) => r.id === second.id)).toBe(true);

    // includeSuperseded returns the archived rule with the full chain
    const archived = ProjectEvolutionMemoryService.listRules({ includeSuperseded: true })
      .find((r) => r.id === first.id);
    expect(archived?.status).toBe('superseded');
    expect(archived?.supersededBy).toBe(second.id);
    expect(archived?.supersededAt).toBeDefined();
    expect(archived?.supersededReason).toBe('Migration to Vitest');

    // Idempotent re-archival by the same successor
    expect(ProjectEvolutionMemoryService.supersedeRule(first.id, second.id)).toBe(true);

    // Archived rules never leak into the system prompt context
    const promptContext = ProjectEvolutionMemoryService.getSystemPromptMemoryContext();
    expect(promptContext).not.toContain('Use Jest for all test suites');
    expect(promptContext).toContain('Use Vitest for all test suites');
  });
});
