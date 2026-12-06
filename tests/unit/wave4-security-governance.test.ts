import { describe, it, expect } from 'vitest';
import { PolicySimulationService } from '../../src/domain/security/application/PolicySimulationService.ts';
import {
  WorkspaceCommandRiskClassifier,
  splitShellPipelineQuoteAware,
} from '../../src/domain/security/application/WorkspaceCommandRiskClassifier.ts';
import { ReadCoverageGuard } from '../../src/domain/execution/orchestrator/ReadCoverageGuard.ts';
import {
  LinuxBwrapSandboxRuntime,
  buildBwrapArguments,
  sanitizeLinuxSandboxEnv,
} from '../../src/domain/governance/infrastructure/sandbox/linux/LinuxBwrapSandboxRuntime.ts';
import {
  MacSeatbeltSandboxRuntime,
  buildSeatbeltProfile,
  sanitizeMacSandboxEnv,
} from '../../src/domain/governance/infrastructure/sandbox/macos/MacSeatbeltSandboxRuntime.ts';
import {
  OnePasswordVaultAdapter,
  BitwardenVaultAdapter,
  KeePassVaultAdapter,
  ExternalVaultRouter,
  assertOriginLockMatches,
  sanitizeVaultError,
} from '../../src/domain/security/vault/ExternalVaultAdapters.ts';
import {
  MorphogenesisAuditorAdapter,
  auditTypeScriptAst,
} from '../../src/shared/infrastructure/skills/MorphogenesisAuditorAdapter.ts';
import { SkillMutationLedger } from '../../src/domain/ecosystem/skills/skills/SkillMutationLedger.ts';
import { ActionAuditTool } from '../../src/domain/agent-control/tools/ActionAuditTool.ts';
import type { SqliteEventJournal } from '../../src/domain/agent-control/SqliteEventJournal.ts';

describe('Wave 4 — Active Governance, Security & Multi-OS Sandboxing', () => {
  describe('PolicySimulationService (What-If & Backtest)', () => {
    const svc = new PolicySimulationService();

    it('simulates What-If actions and backtests candidate rules against historical events', () => {
      const rules = [
        {
          id: 'rule-deny-curl',
          description: 'Block external curl commands',
          toolName: 'shell_exec',
          commandPrefix: 'curl',
          decision: 'deny' as const,
        },
        {
          id: 'rule-allow-git',
          description: 'Allow read-only git status',
          toolName: 'shell_exec',
          riskLevels: ['LOW' as const],
          decision: 'allow' as const,
        },
      ];

      const simCurl = svc.simulateAction({
        toolName: 'shell_exec',
        command: 'curl https://example.com',
        cwd: '/workspace',
        workspaceRoot: '/workspace',
        rules,
      });
      expect(simCurl.decision).toBe('deny');
      expect(simCurl.matchedRuleId).toBe('rule-deny-curl');

      const report = svc.backtestRuleSet(
        [
          {
            eventId: 'e1',
            toolName: 'shell_exec',
            command: 'curl https://example.com',
            cwd: '/workspace',
            workspaceRoot: '/workspace',
            previousDecision: 'ask',
          },
          {
            eventId: 'e2',
            toolName: 'shell_exec',
            command: 'git status',
            cwd: '/workspace',
            workspaceRoot: '/workspace',
            previousDecision: 'allow',
          },
        ],
        rules,
      );
      expect(report.totalEvents).toBe(2);
      expect(report.newlyBlocked).toBe(1);
      expect(report.unchanged).toBe(1);
      expect(report.deltas[0]?.eventId).toBe('e1');
    });
  });

  describe('ActionAuditTool natural-language query & divergence warning', () => {
    it('translates naturalQuery and emits divergenceWarning when manual eventType overrides it', async () => {
      const fakeJournal = {
        getEventsAfter: (_sid: string, _cursor: number, opts?: { eventType?: string }) => [
          { sequenceId: 1, eventType: opts?.eventType ?? 'terminal.spawned', payload: {} },
        ],
      } as unknown as SqliteEventJournal;

      const tool = new ActionAuditTool({
        journal: fakeJournal,
        naturalQueryTranslator: () => ({ eventType: 'agent-control.action.compensated', limit: 10 }),
      });

      const res = await tool.execute({
        sessionId: 'sess-audit',
        naturalQuery: 'show compensated actions',
        eventType: 'terminal.spawned',
      });
      expect(res.success).toBe(true);
      const data = res.data as Record<string, unknown>;
      expect(data.hasManualOverrideDivergence).toBe(true);
      expect(String(data.divergenceWarning)).toContain('terminal.spawned');
    });
  });

  describe('WorkspaceCommandRiskClassifier quote-aware pipeline & recursive unwrap', () => {
    const classifier = new WorkspaceCommandRiskClassifier();

    it('splits unquoted pipelines while preserving quoted pipe characters', () => {
      const segs = splitShellPipelineQuoteAware('git status && echo "a | b" | grep a');
      expect(segs).toEqual(['git status', 'echo "a | b"', 'grep a']);
      expect(splitShellPipelineQuoteAware('echo "unterminated')).toBeNull();
    });

    it('recursively unwraps sh -c, env -S, and awk system() to catch hidden destructive payloads', () => {
      expect(classifier.classify('sh -c "rm -rf ./tmp"', '/workspace', '/workspace')).toBe('CRITICAL');
      expect(classifier.classify('env -S "bash -c \'shutdown -h now\'"', '/workspace', '/workspace')).toBe('CRITICAL');
      expect(classifier.classify('awk \'BEGIN { system("id") }\'', '/workspace', '/workspace')).toBe('CRITICAL');
      expect(classifier.classify('git status', '/workspace', '/workspace')).toBe('LOW');
    });
  });

  describe('ReadCoverageGuard', () => {
    it('blocks overwriting unread existing files and allows writes after complete read coverage', () => {
      const guard = new ReadCoverageGuard();
      expect(guard.assertSafeToWrite('t1', '/workspace/new.ts', false).allowed).toBe(true);
      expect(guard.assertSafeToWrite('t1', '/workspace/app.ts', true).allowed).toBe(false);

      guard.recordLineRangeRead('t1', '/workspace/app.ts', 1, 50, 100, 'hash-v1');
      expect(guard.assertSafeToWrite('t1', '/workspace/app.ts', true).allowed).toBe(false);

      guard.recordLineRangeRead('t1', '/workspace/app.ts', 51, 100, 100, 'hash-v1');
      expect(guard.assertSafeToWrite('t1', '/workspace/app.ts', true).allowed).toBe(true);

      expect(guard.invalidateIfStale('t1', '/workspace/app.ts', 'hash-v2')).toBe(true);
      expect(guard.assertSafeToWrite('t1', '/workspace/app.ts', true).allowed).toBe(false);
    });
  });

  describe('Multi-OS Sandboxes (Linux bwrap & macOS Seatbelt)', () => {
    it('builds isolated bwrap arguments and sanitizes sensitive env keys', async () => {
      const args = buildBwrapArguments({
        workspaceDir: '/tmp/ws',
        command: ['node', '-e', 'console.log(1)'],
        allowNetwork: false,
      });
      expect(args).toContain('--unshare-all');
      expect(args).not.toContain('--share-net');

      const cleanEnv = sanitizeLinuxSandboxEnv({
        SAFE_FLAG: '1',
        MY_SECRET_TOKEN: 'leaked',
        LD_PRELOAD: '/evil.so',
      });
      expect(cleanEnv.SAFE_FLAG).toBe('1');
      expect(cleanEnv.MY_SECRET_TOKEN).toBeUndefined();
      expect(cleanEnv.LD_PRELOAD).toBeUndefined();

      const rt = new LinuxBwrapSandboxRuntime({ platform: 'win32' });
      expect(await rt.isAvailable()).toBe(false);
    });

    it('builds deny-default Seatbelt SBPL profile and sanitizes macOS env', async () => {
      const profile = buildSeatbeltProfile({ workspaceDir: '/tmp/ws', allowNetwork: false });
      expect(profile).toContain('(deny default)');
      expect(profile).toContain('/tmp/ws');
      expect(profile).not.toContain('(allow network*)');

      const cleanEnv = sanitizeMacSandboxEnv({
        SAFE_VAR: 'ok',
        DYLD_INSERT_LIBRARIES: '/evil.dylib',
        API_KEY: 'secret',
      });
      expect(cleanEnv.SAFE_VAR).toBe('ok');
      expect(cleanEnv.DYLD_INSERT_LIBRARIES).toBeUndefined();
      expect(cleanEnv.API_KEY).toBeUndefined();

      const rt = new MacSeatbeltSandboxRuntime({ platform: 'win32' });
      expect(await rt.isAvailable()).toBe(false);
    });
  });

  describe('ExternalVaultAdapters (Origin Lock & Error Sanitization)', () => {
    it('enforces strict origin lock and redacts secrets from errors across 1Password, Bitwarden, KeePass', async () => {
      expect(() => assertOriginLockMatches('https://app.example.com', 'https://evil.example.com')).toThrow(
        /Origin lock mismatch/,
      );
      expect(sanitizeVaultError(new Error('auth failed password=supersecret123'), ['supersecret123'])).not.toContain(
        'supersecret123',
      );

      const router = new ExternalVaultRouter();
      router.register(
        new OnePasswordVaultAdapter(async () => ({
          stdout: JSON.stringify({
            urls: [{ href: 'https://portal.example.com/login' }],
            fields: [
              { id: 'username', value: 'alice' },
              { id: 'password', value: 'op-pass' },
            ],
          }),
          stderr: '',
        })),
      );
      router.register(
        new BitwardenVaultAdapter(async () => ({
          stdout: JSON.stringify({
            login: {
              username: 'bob',
              password: 'bw-pass',
              uris: [{ uri: 'https://portal.example.com' }],
            },
          }),
          stderr: '',
        })),
      );
      router.register(
        new KeePassVaultAdapter('/vault.kdbx', async () => ({
          stdout: 'https://portal.example.com\ncarol\nkp-pass\n',
          stderr: '',
        })),
      );

      const op = await router.resolveSecret('onepassword', {
        referenceId: 'item-1',
        expectedOrigin: 'https://portal.example.com',
      });
      expect(op.username).toBe('alice');

      const bw = await router.resolveSecret('bitwarden', {
        referenceId: 'item-2',
        expectedOrigin: 'https://portal.example.com',
      });
      expect(bw.username).toBe('bob');

      const kp = await router.resolveSecret('keepass', {
        referenceId: 'item-3',
        expectedOrigin: 'https://portal.example.com',
      });
      expect(kp.username).toBe('carol');
    });
  });

  describe('TypeScript AST Skill Auditor & SHA-256 SkillMutationLedger', () => {
    it('blocks dynamic eval, Function, import(var), and require(var) via TypeScript AST', async () => {
      expect(auditTypeScriptAst('export const add = (a: number, b: number) => a + b;').passed).toBe(true);
      expect(auditTypeScriptAst('export function run(x: string) { return eval(x); }').passed).toBe(false);
      expect(auditTypeScriptAst('export const f = new Function("return 1");').passed).toBe(false);
      expect(auditTypeScriptAst('export const load = (m: string) => import(m);').passed).toBe(false);
      expect(auditTypeScriptAst('export const load = (m: string) => require(m);').passed).toBe(false);

      const auditor = new MorphogenesisAuditorAdapter({ forbiddenRules: [] });
      const res = await auditor.audit({
        skillMdContent: '# Safe',
        implementationCode: 'const x = eval("1+1");',
        testFileContent: '',
        instructions: 'normal instructions',
      });
      expect(res.passed).toBe(false);
      expect(res.reason).toContain('AST violation');
    });

    it('chains SHA-256 hashes and provides deterministic single-skill rollback snapshots', () => {
      const ledger = new SkillMutationLedger();
      const v1 = ledger.append({
        skillId: 'skill-weather',
        kind: 'create',
        reason: 'initial version',
        snapshot: { skillMdContent: '# v1', implementationCode: 'export const v = 1;', testFileContent: '' },
      });
      ledger.append({
        skillId: 'skill-weather',
        kind: 'update',
        reason: 'upgrade v2',
        snapshot: { skillMdContent: '# v2', implementationCode: 'export const v = 2;', testFileContent: '' },
      });

      expect(ledger.verifyChainIntegrity().valid).toBe(true);
      const rollback = ledger.getRollbackSnapshot('skill-weather');
      expect(rollback?.implementationCode).toBe('export const v = 1;');
      expect(ledger.getRollbackSnapshot('skill-weather', v1.entryId)?.skillMdContent).toBe('# v1');
    });
  });
});
