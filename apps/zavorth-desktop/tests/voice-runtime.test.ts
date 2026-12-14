// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createVoiceDictationAudioPort, type VoiceDictationAudioSource } from '../electron/bridge/VoiceDictationAudioPort.js';
import { createRuntimeVoiceDictationConsent } from '../electron/bridge/VoiceDictationConsent.js';
import { createRuntimeVoiceDictationComposer, type VoiceDictationRuntimeModules } from '../electron/bridge/VoiceDictationRuntime.js';
import { isZavorthSourceRoot, resolveVoiceRuntimeRoot } from '../electron/runtime-root.js';
import type { VoiceDictationPhaseEvent } from '../electron/bridge/VoiceDictationHost.js';

describe('voice runtime root ladder', () => {
  const sources = (overrides: Partial<Parameters<typeof resolveVoiceRuntimeRoot>[0]> = {}) => ({
    env: {},
    sourceRepoRoot: 'C:/repo',
    activeRuntimeRoot: 'C:/install/agent',
    zavorthHome: 'C:/home/.zavorth',
    isRuntimeRoot: (root: string) => root === 'C:/repo' || root === 'C:/install/agent',
    ...overrides,
  });

  it('explicit env wins, then verified source, then install, then home', () => {
    expect(resolveVoiceRuntimeRoot(sources({ env: { ZAVORTH_PROJECT_ROOT: ' C:/explicit ' } }))).toBe('C:\\explicit');
    expect(resolveVoiceRuntimeRoot(sources())).toBe('C:\\repo');
    expect(resolveVoiceRuntimeRoot(sources({ sourceRepoRoot: 'C:/other' }))).toBe('C:\\install\\agent');
    expect(
      resolveVoiceRuntimeRoot(sources({ sourceRepoRoot: null, activeRuntimeRoot: null })),
    ).toBe('C:\\home\\.zavorth');
    expect(
      resolveVoiceRuntimeRoot({ env: {}, sourceRepoRoot: null, activeRuntimeRoot: null, zavorthHome: null, isRuntimeRoot: () => false }),
    ).toBeUndefined();
  });

  it('recognizes source roots by their markers', () => {
    const deps = {
      directoryExists: (candidate: string) => candidate === '/root',
      fileExists: (candidate: string) => candidate.endsWith('package.json'),
    };
    expect(isZavorthSourceRoot('/root', deps)).toBe(true);
    expect(isZavorthSourceRoot('/missing', deps)).toBe(false);
    expect(isZavorthSourceRoot(null, deps)).toBe(false);
  });
});

describe('voice audio port capture-ended-once', () => {
  it('announces capture end exactly once across repeated stops', async () => {
    const source: VoiceDictationAudioSource = {
      contentType: 'audio/webm',
      start: vi.fn(async () => undefined),
      nextChunk: vi.fn(async () => null),
      stop: vi.fn(async () => undefined),
    };
    const onCaptureEnded = vi.fn();
    const port = createVoiceDictationAudioPort(source, onCaptureEnded);
    await port.stop();
    await port.stop();
    expect(onCaptureEnded).toHaveBeenCalledOnce();
    expect(port.contentType).toBe('audio/webm');
  });
});

describe('voice consent adapter (runtime owner)', () => {
  function fakeRuntime() {
    const accepted = new Map<string, { status: string; acceptedAt: string | null; revokedAt: string | null }>();
    return {
      scopes: ['mic-capture', 'paste-outside'] as const,
      service: {
        getStatus: (userId: string, scope: string) => accepted.get(`${userId}:${scope}`) ?? { status: 'pending', acceptedAt: null, revokedAt: null },
        accept: ({ userId, scope }: { userId: string; scope: string }) => {
          accepted.set(`${userId}:${scope}`, { status: 'accepted', acceptedAt: '2026-01-01T00:00:00Z', revokedAt: null });
        },
      },
    };
  }

  it('reads per-capability status and grants through the owner', () => {
    const runtime = fakeRuntime();
    const consent = createRuntimeVoiceDictationConsent({
      operator: 'cli-operator',
      loadRuntime: () => runtime,
    });
    expect(consent.read().capabilities).toEqual([
      { scope: 'mic-capture', status: 'pending', updatedAt: null },
      { scope: 'paste-outside', status: 'pending', updatedAt: null },
    ]);
    const after = consent.grant('mic-capture');
    expect(after.capabilities[0]).toEqual({ scope: 'mic-capture', status: 'accepted', updatedAt: '2026-01-01T00:00:00Z' });
    expect(after.capabilities[1]?.status).toBe('pending');
  });

  it('refuses unknown scopes loudly', () => {
    const consent = createRuntimeVoiceDictationConsent({ operator: 'op', loadRuntime: () => fakeRuntime() });
    expect(() => consent.grant('everything')).toThrow('Unknown voice consent scope');
  });
});

describe('voice dictation composer binding', () => {
  function fakeModules(runResult: {
    status: 'completed' | 'consent-denied';
    transcript: string | null;
    error: string | null;
    pending: string[];
  }): VoiceDictationRuntimeModules & {
    pushed: Uint8Array[];
    closed: () => number;
    started: () => number;
    composedWith: () => { userId?: string; projectRoot?: string } | null;
  } {
    const pushed: Uint8Array[] = [];
    let closes = 0;
    let starts = 0;
    let composed: { userId?: string; projectRoot?: string } | null = null;

    class FakePcm {
      contentType = 'audio/webm';
      async start() {
        starts += 1;
      }
      async nextChunk() {
        return null;
      }
      async stop() {
        closes += 1;
      }
      push(bytes: Uint8Array) {
        pushed.push(bytes);
      }
      close() {
        void this.stop();
      }
    }

    return {
      pushed,
      closed: () => closes,
      started: () => starts,
      composedWith: () => composed,
      VoiceDictationPcmAudioAdapter: FakePcm,
      VoiceDictationSurfaceAdapter: class {
        constructor(_options: { sink: { emit: (event: { phase: string }) => void } }) {
          void _options;
        }
      },
      VoiceOsPasteBridge: class {
        async pasteIntoFocusedField() {
          return undefined;
        }
      },
      composeVoiceDictation: (input) => {
        composed = { userId: input.userId, projectRoot: input.projectRoot };
        return {
          service: {
            run: async () => {
              // The core closes the audio port when the capture is over.
              await input.host.audio.stop();
              return {
                status: runResult.status,
                transcript: runResult.transcript,
                error: runResult.error,
                receipt: { consent: { pending: runResult.pending } },
              };
            },
          },
        };
      },
    };
  }

  it('maps frames, capture end and receipt pending scopes through', async () => {
    const modules = fakeModules({ status: 'completed', transcript: 'hello world', error: null, pending: [] });
    const phases: VoiceDictationPhaseEvent[] = [];
    const composer = createRuntimeVoiceDictationComposer({
      operator: 'cli-operator',
      resolveProjectRoot: () => 'C:/repo',
      clipboard: { writeText: vi.fn() },
      loadRuntime: () => modules,
    });
    const session = composer({ onPhase: (event) => phases.push(event) });
    session.pushFrame(new Uint8Array([1, 2]));
    session.endCapture();
    const outcome = await session.run();
    expect(modules.pushed).toHaveLength(1);
    expect(modules.started()).toBe(1);
    expect(modules.composedWith()).toEqual({ userId: 'cli-operator', projectRoot: 'C:/repo' });
    expect(outcome).toEqual({
      status: 'completed',
      transcript: 'hello world',
      error: null,
      pendingConsentScopes: [],
    });
    expect(phases).toEqual([{ phase: 'capture-ended' }]);
  });

  it('carries consent-denied pending scopes from the receipt', async () => {
    const modules = fakeModules({ status: 'consent-denied', transcript: null, error: 'denied', pending: ['mic-capture'] });
    const composer = createRuntimeVoiceDictationComposer({
      operator: 'op',
      clipboard: { writeText: vi.fn() },
      loadRuntime: () => modules,
    });
    const outcome = await composer({ onPhase: () => undefined }).run();
    expect(outcome.status).toBe('consent-denied');
    expect(outcome.pendingConsentScopes).toEqual(['mic-capture']);
  });
});
