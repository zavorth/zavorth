import { describe, it, expect } from '@jest/globals';

import {
  allZavorthFailureKinds,
  classifyZavorthFailureKind,
} from '../../../../src/presentation/cli/ZavorthCliFailureExplanation.js';
import {
  operationalKindFromMessage,
  type OperationalHeuristicKind,
} from '../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';

describe('classifyZavorthFailureKind — delegation to the unified classifier (phase U1)', () => {
  it('keeps every historical CLI kind reachable with identical token behavior', () => {
    const cases: Array<[string, ReturnType<typeof classifyZavorthFailureKind>]> = [
      ['stdin is not a tty', 'non-interactive-terminal'],
      ['non interactive prompt required', 'non-interactive-terminal'],
      ['connect ETIMEDOUT 127.0.0.1:4311', 'timeout'],
      ['the operation timed out', 'timeout'],
      ['action blocked by safety policy', 'policy-blocked'],
      ['not allowed by posture', 'policy-blocked'],
      ['EACCES: operation not permitted', 'permission-required'],
      ['required approval missing', 'permission-required'],
      ['no provider or api key configured', 'provider-not-configured'],
      ['credential secret missing for model', 'provider-not-configured'],
      ['ECONNREFUSED: runtime listener not running on port', 'runtime-not-running'],
      ['zavorthcontrol host did not answer', 'runtime-not-running'],
      ['invalid cwd outside project root', 'invalid-workspace'],
      ['workspace enoent', 'invalid-workspace'],
      ['missing config file .env', 'missing-config'],
      ['required setting not configured', 'missing-config'],
      ['a totally unknown situation', 'unexpected-error'],
    ];
    for (const [message, kind] of cases) {
      expect(classifyZavorthFailureKind(new Error(message))).toBe(kind);
    }
  });

  it('still folds the error code field into the heuristic input', () => {
    const error = Object.assign(new Error('cannot continue'), { code: 'ENOENT' });
    expect(classifyZavorthFailureKind(error)).toBe('invalid-workspace');
  });

  it('is exactly the kebab-case view over operationalKindFromMessage', () => {
    const kindByOperational: Record<OperationalHeuristicKind, ReturnType<typeof classifyZavorthFailureKind>> = {
      missing_config: 'missing-config',
      runtime_not_running: 'runtime-not-running',
      provider_not_configured: 'provider-not-configured',
      permission_required: 'permission-required',
      policy_blocked: 'policy-blocked',
      invalid_workspace: 'invalid-workspace',
      non_interactive_terminal: 'non-interactive-terminal',
      unexpected: 'unexpected-error',
      timeout: 'timeout',
    };
    for (const message of [
      'stdin is not a tty',
      'connect ETIMEDOUT',
      'blocked by policy',
      'EPERM operation not permitted',
      'provider api key missing',
      'listener not running',
      'invalid cwd outside project root',
      'missing .env config',
      'nothing matches at all',
    ]) {
      const operational = operationalKindFromMessage(message);
      expect(classifyZavorthFailureKind(new Error(message))).toBe(kindByOperational[operational]);
    }
  });

  it('keeps the nine public kinds and their defaults intact', () => {
    expect(allZavorthFailureKinds()).toEqual([
      'missing-config',
      'runtime-not-running',
      'provider-not-configured',
      'permission-required',
      'policy-blocked',
      'timeout',
      'invalid-workspace',
      'non-interactive-terminal',
      'unexpected-error',
    ]);
  });
});
