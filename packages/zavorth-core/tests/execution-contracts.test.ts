import { describe, expect, it } from 'vitest';
import {
  EXECUTION_MODES,
  mapExecutionModeToSecurityTier,
  normalizeExecutionMode,
} from '../src/domain/execution-contracts';

describe('execution-contracts', () => {
  it('normalizes canonical and legacy posture aliases', () => {
    expect(normalizeExecutionMode('Read-only')).toBe('read_only');
    expect(normalizeExecutionMode('chat')).toBe('read_only');
    expect(normalizeExecutionMode('Plan Mode')).toBe('plan');
    expect(normalizeExecutionMode('Guarded')).toBe('guarded');
    expect(normalizeExecutionMode('assistant')).toBe('guarded');
    expect(normalizeExecutionMode('Workspace Auto')).toBe('workspace_auto');
    expect(normalizeExecutionMode('builder')).toBe('workspace_auto');
    expect(normalizeExecutionMode('Full Access')).toBe('full_access');
    expect(normalizeExecutionMode('operator')).toBe('full_access');
  });

  it('fails closed on unknown or non-string execution modes', () => {
    expect(normalizeExecutionMode('yolo')).toBeNull();
    expect(normalizeExecutionMode('')).toBeNull();
    expect(normalizeExecutionMode(null)).toBeNull();
    expect(normalizeExecutionMode(42)).toBeNull();
  });

  it('maps every ExecutionMode to its expected SecurityTier', () => {
    expect(EXECUTION_MODES).toEqual([
      'read_only',
      'plan',
      'guarded',
      'workspace_auto',
      'full_access',
    ]);
    expect(mapExecutionModeToSecurityTier('read_only')).toBe('read_only');
    expect(mapExecutionModeToSecurityTier('plan')).toBe('read_only');
    expect(mapExecutionModeToSecurityTier('guarded')).toBe('workspace');
    expect(mapExecutionModeToSecurityTier('workspace_auto')).toBe('execute');
    expect(mapExecutionModeToSecurityTier('full_access')).toBe('privileged');
  });
});
