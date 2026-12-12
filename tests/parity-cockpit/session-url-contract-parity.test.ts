/**
 * Cockpit parity evidence (ADR-058 Fase 3): session-url-contract.
 *
 * The canonical package at packages/session-url-contract is the successor of
 * apps/zavorth-cockpit/packages/session-url-contract (byte-identical sources
 * at audit time). These pins cover the session-key grammar cockpit
 * consumers relied on.
 */
import { describe, expect, it } from '@jest/globals';
import {
  buildAgentMainSessionKey,
  DEFAULT_MAIN_KEY,
  normalizeMainKey,
  parseAgentSessionKeyParts,
} from '@zavorth/session-url-contract';
import { isIncognitoSessionKey } from '@zavorth/session-url-contract/session-key';

describe('session-url-contract parity (cockpit successor)', () => {
  it('splits agent session keys into owner and rest without altering the tail', () => {
    expect(parseAgentSessionKeyParts('agent:codex:main')).toEqual({ agentId: 'codex', rest: 'main' });
    expect(parseAgentSessionKeyParts('agent:codex:subagent:abc:def')).toEqual({
      agentId: 'codex',
      rest: 'subagent:abc:def',
    });
    expect(parseAgentSessionKeyParts('plain-session')).toBeNull();
    expect(parseAgentSessionKeyParts('agent::main')).toBeNull();
    expect(parseAgentSessionKeyParts('agent:codex:')).toBeNull();
  });

  it('builds main session keys with the default main key', () => {
    expect(DEFAULT_MAIN_KEY).toBe('main');
    expect(buildAgentMainSessionKey({ agentId: 'codex' })).toBe('agent:codex:main');
    expect(buildAgentMainSessionKey({ agentId: 'codex', mainKey: 'Dashboard' })).toBe('agent:codex:dashboard');
    expect(normalizeMainKey(undefined)).toBe('main');
    expect(normalizeMainKey('  ')).toBe('main');
  });

  it('classifies incognito session keys', () => {
    expect(isIncognitoSessionKey('agent:main:subagent:incognito-abc123')).toBe(true);
    expect(isIncognitoSessionKey('agent:main:main')).toBe(false);
    expect(isIncognitoSessionKey(undefined)).toBe(false);
  });
});
