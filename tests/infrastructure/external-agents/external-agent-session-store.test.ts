import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExternalAgentSessionStore } from '../../../src/infrastructure/external-agents/ExternalAgentSessionStore.js';
import { SessionResumeService } from '../../../src/application/external-agents/SessionResumeService.js';
import { buildResumeArgs } from '../../../src/domain/external-agents/ExternalAgentSessionBinding.js';

describe('ExternalAgentSessionStore', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-store-'));
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeStore(): ExternalAgentSessionStore {
    return new ExternalAgentSessionStore({ projectRoot: tmpDir, now: () => new Date('2026-08-31T00:00:00.000Z') });
  }

  it('returns null when no binding exists', () => {
    expect(makeStore().load('unknown-agent')).toBeNull();
  });

  it('saves, reloads, and clears a binding', () => {
    const store = makeStore();
    store.save('my-agent', 'cli', 'cli-abc123', 'flag');
    const reloaded = new ExternalAgentSessionStore({ projectRoot: tmpDir, now: () => new Date('2026-08-31T00:00:01.000Z') }).load('my-agent');
    expect(reloaded).toMatchObject({ profileId: 'my-agent', transportKind: 'cli', sessionId: 'cli-abc123', useCount: 1 });
    expect(reloaded?.lastUsedAt).toBe('2026-08-31T00:00:00.000Z');

    store.save('my-agent', 'cli', 'cli-abc123', 'flag');
    const touched = makeStore().load('my-agent');
    expect(touched?.useCount).toBe(2);

    store.clear('my-agent');
    expect(makeStore().load('my-agent')).toBeNull();
  });

  it('ignores corrupt binding files', () => {
    const store = makeStore();
    store.save('bad-agent', 'cli', 'cli-xyz', 'flag');
    const bindingFile = path.join(tmpDir, 'data', 'runtime', 'external-agent-sessions', 'bad-agent.json');
    fs.writeFileSync(bindingFile, '{not json', 'utf8');
    expect(store.load('bad-agent')).toBeNull();
  });

  it('rejects unsafe session ids on load', () => {
    const store = makeStore();
    const bindingFile = path.join(tmpDir, 'data', 'runtime', 'external-agent-sessions', 'evil.json');
    const evil = { schemaVersion: 1, binding: { profileId: 'evil', transportKind: 'cli', sessionId: 'x"; rm -rf /', createdAt: '', lastUsedAt: '', useCount: 1 } };
    fs.mkdirSync(path.dirname(bindingFile), { recursive: true });
    fs.writeFileSync(bindingFile, JSON.stringify(evil), 'utf8');
    expect(store.load('evil')).toBeNull();
  });
});

describe('SessionResumeService', () => {
  const now = () => new Date('2026-08-31T00:00:00.000Z');
  const service = new SessionResumeService({ now });

  it('does not attempt resume when mode is none', () => {
    const decision = service.resolve({
      profileId: 'a',
      config: { mode: 'none', flagTemplate: null },
      binding: null,
      transportKind: 'cli',
    });
    expect(decision).toEqual({ attempted: false, applied: false, sessionId: null, resumeArgs: [], reason: null });
  });

  it('attempts but does not apply when there is no binding', () => {
    const decision = service.resolve({
      profileId: 'a',
      config: { mode: 'flag', flagTemplate: '--session {sessionId}' },
      binding: null,
      transportKind: 'cli',
    });
    expect(decision.attempted).toBe(true);
    expect(decision.applied).toBe(false);
    expect(decision.reason).toContain('no previous session binding');
  });

  it('does not apply when the binding transport differs from the invocation transport', () => {
    const decision = service.resolve({
      profileId: 'a',
      config: { mode: 'flag', flagTemplate: '--session {sessionId}' },
      binding: { profileId: 'a', transportKind: 'acp', sessionId: 'acp-1', createdAt: '', lastUsedAt: '', useCount: 1 },
      transportKind: 'cli',
    });
    expect(decision.applied).toBe(false);
    expect(decision.reason).toContain('differs');
  });

  it('applies resume with expanded args when everything matches', () => {
    const decision = service.resolve({
      profileId: 'a',
      config: { mode: 'flag', flagTemplate: '--session {sessionId}' },
      binding: { profileId: 'a', transportKind: 'cli', sessionId: 'cli-abc', createdAt: '', lastUsedAt: '', useCount: 3 },
      transportKind: 'cli',
    });
    expect(decision.applied).toBe(true);
    expect(decision.resumeArgs).toEqual(['--session', 'cli-abc']);
  });

  it('touch increments use count and updates lastUsedAt', () => {
    const touched = service.touch({ profileId: 'a', transportKind: 'cli', sessionId: 'cli-abc', createdAt: '2026-01-01', lastUsedAt: '2026-01-01', useCount: 4 });
    expect(touched.useCount).toBe(5);
    expect(touched.lastUsedAt).toBe('2026-08-31T00:00:00.000Z');
  });
});

describe('buildResumeArgs safety', () => {
  it('expands a safe template', () => {
    expect(buildResumeArgs('--session {sessionId}', 'cli-abc-123')).toEqual(['--session', 'cli-abc-123']);
  });

  it('rejects unsafe session ids (command injection)', () => {
    expect(buildResumeArgs('--session {sessionId}', 'x"; rm -rf /')).toBeNull();
  });

  it('rejects templates without the placeholder', () => {
    expect(buildResumeArgs('--session', 'cli-abc')).toBeNull();
  });

  it('rejects templates with shell metacharacters', () => {
    expect(buildResumeArgs('--session {sessionId} & del /q *', 'cli-abc')).toBeNull();
  });
});
