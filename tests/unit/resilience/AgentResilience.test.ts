import {
  AgentRunToolCallRepair,
  repairMalformedToolArguments,
} from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunToolCallRepair.js';
import { ProviderCredentialPoolService } from '../../../src/domain/providers/domain/ProviderCredentialPoolService.js';
import { ProviderMeshFailoverRouterService } from '../../../src/domain/providers/domain/ProviderMeshFailoverRouterService.js';
import {
  CompactionCooldownTracker,
  runWithCompactionWatchdog,
} from '../../../src/application/services/ContextCompactionService.js';

describe('Wave 5A — Agent Resilience (Tool Repair, Credential Rotation, Compaction Watchdog)', () => {
  test('recovers truncated/malformed JSON tool arguments and coerces schema primitive types', () => {
    const truncated = '```json\n{"path": "src/app.ts", "limit": "25", "dryRun": "true", "tags": ["a", "b",';
    const result = repairMalformedToolArguments(truncated, {
      type: 'object',
      properties: {
        path: { type: 'string' },
        limit: { type: 'integer' },
        dryRun: { type: 'boolean' },
      },
    });

    expect(result.repaired).toBe(true);
    expect(result.args.path).toBe('src/app.ts');
    expect(result.args.limit).toBe(25);
    expect(result.args.dryRun).toBe(true);
    expect(result.args.tags).toEqual(['a', 'b']);

    const repairer = new AgentRunToolCallRepair();
    const repairedCall = repairer.repairToolCall(
      {
        id: 'tc-1',
        name: 'read_file',
        arguments: '{"path": "README.md", "line": "10"' as unknown as Record<string, unknown>,
      },
      new Set(['read_file']),
      {
        type: 'object',
        properties: { line: { type: 'integer' } },
      },
    );
    expect(repairedCall.repaired).toBe(true);
    expect(repairedCall.toolCall.arguments).toEqual({ path: 'README.md', line: 10 });
  });

  test('rotates across healthy credential profiles before failing over to alternate provider', async () => {
    let clock = 1_000_000;
    const pool = new ProviderCredentialPoolService({
      cooldownLadderMs: [10_000, 30_000],
      now: () => clock,
    });
    pool.registerProfile({
      profileId: 'cred-primary',
      providerId: 'provider-alpha',
      kind: 'api_key',
      priority: 1,
    });
    pool.registerProfile({
      profileId: 'cred-secondary',
      providerId: 'provider-alpha',
      kind: 'oauth',
      priority: 2,
    });

    const router = new ProviderMeshFailoverRouterService({ credentialPool: pool });
    const attempted: string[] = [];

    const outcome = await router.executeWithFailover(
      [
        { providerId: 'provider-alpha', model: 'model-a', priority: 1 },
        { providerId: 'provider-beta', model: 'model-b', priority: 2 },
      ],
      async (candidate, profile) => {
        attempted.push(`${candidate.providerId}:${profile?.profileId ?? 'none'}`);
        if (profile?.profileId === 'cred-primary') {
          const err = Object.assign(new Error('Rate limit exceeded'), { status: 429 });
          throw err;
        }
        return 'ok-from-secondary-credential';
      },
    );

    expect(outcome.success).toBe(true);
    expect(outcome.activeProviderId).toBe('provider-alpha');
    expect(outcome.activeCredentialProfileId).toBe('cred-secondary');
    expect(attempted).toEqual(['provider-alpha:cred-primary', 'provider-alpha:cred-secondary']);

    const snapshots = pool.getHealthSnapshots('provider-alpha');
    const primarySnap = snapshots.find((s) => s.profileId === 'cred-primary');
    expect(primarySnap?.healthy).toBe(false);
    expect(primarySnap?.cooldownRemainingMs).toBe(10_000);

    // Advance clock past cooldown: primary recovers automatically.
    clock += 11_000;
    expect(pool.selectProfile('provider-alpha')?.profileId).toBe('cred-primary');
  });

  test('compaction watchdog aborts hung LLM compaction and falls back deterministically', async () => {
    const tracker = new CompactionCooldownTracker();
    let aborted = false;

    const res = await runWithCompactionWatchdog(
      'sess-watchdog-1',
      (signal) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('aborted'));
          });
        }),
      () => 'deterministic-summary',
      { timeoutMs: 60, cooldownTracker: tracker },
    );

    expect(res.timedOut).toBe(true);
    expect(res.usedFallback).toBe(true);
    expect(res.value).toBe('deterministic-summary');
    expect(aborted).toBe(true);
    expect(tracker.check('sess-watchdog-1').consecutiveFailures).toBe(1);

    // Second call during active cooldown bypasses LLM immediately.
    let primaryCalled = false;
    const second = await runWithCompactionWatchdog(
      'sess-watchdog-1',
      async () => {
        primaryCalled = true;
        return 'should-not-run';
      },
      () => 'instant-fallback',
      { timeoutMs: 60, cooldownTracker: tracker },
    );
    expect(primaryCalled).toBe(false);
    expect(second.usedFallback).toBe(true);
    expect(second.reason).toBe('cooldown-active');
    expect(second.value).toBe('instant-fallback');
  });
});
