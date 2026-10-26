import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import {
  WorkspaceInvariantChecker,
  Type2SpeculativeReflectionService,
  ZavorthSpeculativeAutonomyService,
  type Type2SpeculativePlanCandidate,
} from '../../src/domain/execution/autonomy/ZavorthSpeculativeAutonomyService.js';

describe('Type-2 Speculative Reflection for Irreversible Actions (Phase 4)', () => {
  let tmpWorkspace: string;

  beforeEach(() => {
    tmpWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-spec-reflection-test-'));
    fs.writeFileSync(path.join(tmpWorkspace, 'package.json'), '{"name": "test-pkg"}', 'utf8');
    fs.writeFileSync(path.join(tmpWorkspace, 'tsconfig.json'), '{"compilerOptions": {}}', 'utf8');
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpWorkspace, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  describe('WorkspaceInvariantChecker', () => {
    const checker = new WorkspaceInvariantChecker();

    it('passes for safe, well-formed writes within workspace', () => {
      const report = checker.check({
        workspaceRoot: tmpWorkspace,
        writes: [
          {
            path: 'src/utils.ts',
            content: 'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
          },
        ],
      });

      expect(report.passed).toBe(true);
      expect(report.violations.length).toBe(0);
      expect(report.summary).toContain('satisfy workspace invariants');
    });

    it('fails when protected file is truncated to empty (no_data_loss)', () => {
      const report = checker.check({
        workspaceRoot: tmpWorkspace,
        writes: [
          {
            path: 'package.json',
            content: '   ',
          },
        ],
      });

      expect(report.passed).toBe(false);
      const violation = report.violations.find((v) => v.invariantId === 'no_data_loss');
      expect(violation).toBeDefined();
      expect(violation?.severity).toBe('critical');
    });

    it('fails when plain text secret token is detected in write (no_secrets_in_diff)', () => {
      const report = checker.check({
        workspaceRoot: tmpWorkspace,
        writes: [
          {
            path: 'src/config.ts',
            content: 'export const token = "ghp_123456789012345678901234567890123456";\n',
          },
        ],
      });

      expect(report.passed).toBe(false);
      const violation = report.violations.find((v) => v.invariantId === 'no_secrets_in_diff');
      expect(violation).toBeDefined();
      expect(violation?.severity).toBe('critical');
    });

    it('fails when file has catastrophic syntax errors (clean_syntax)', () => {
      const report = checker.check({
        workspaceRoot: tmpWorkspace,
        writes: [
          {
            path: 'src/broken.ts',
            content: 'function { class def = ;;',
          },
        ],
      });

      expect(report.passed).toBe(false);
      const violation = report.violations.find((v) => v.invariantId === 'clean_syntax');
      expect(violation).toBeDefined();
      expect(violation?.severity).toBe('critical');
    });

    it('fails when target path escapes workspace boundary (isolated_effects)', () => {
      const report = checker.check({
        workspaceRoot: tmpWorkspace,
        writes: [
          {
            path: '../../outside.ts',
            content: 'export const escape = true;\n',
          },
        ],
      });

      expect(report.passed).toBe(false);
      const violation = report.violations.find((v) => v.invariantId === 'isolated_effects');
      expect(violation).toBeDefined();
    });
  });

  describe('Type2SpeculativeReflectionService & DiffApprovalCard', () => {
    it('evaluates candidate plans and recommends the safest viable plan', async () => {
      const reflection = new Type2SpeculativeReflectionService();

      const candidates: Type2SpeculativePlanCandidate[] = [
        {
          planId: 'plan-destructive',
          label: 'Wipe package.json',
          strategy: 'conservative',
          description: 'Destructive truncation',
          writes: [{ path: 'package.json', content: '' }],
        },
        {
          planId: 'plan-surgical',
          label: 'Surgical Helper Addition',
          strategy: 'minimal-surgical',
          description: 'Adds clean helper function',
          writes: [
            {
              path: 'src/helper.ts',
              content: 'export function helper(): string { return "ok"; }\n',
            },
          ],
        },
        {
          planId: 'plan-balanced',
          label: 'Balanced Update',
          strategy: 'balanced',
          description: 'Adds another module',
          writes: [
            {
              path: 'src/module.ts',
              content: 'export const version = 1;\n',
            },
          ],
        },
      ];

      const result = await reflection.evaluate({
        workspaceRoot: tmpWorkspace,
        task: 'Refactor core helpers',
        candidates,
      });

      expect(result.evaluatedCount).toBe(3);
      expect(result.viableCount).toBe(2);
      expect(result.recommendedPlan?.planId).toBe('plan-surgical');

      const card = result.approvalCard;
      expect(card.recommendedPlanId).toBe('plan-surgical');
      expect(card.invariantPassed).toBe(true);
      expect(card.options.map((o) => o.action)).toEqual([
        'approve',
        'reject',
        'defer',
        'custom_feedback',
      ]);
      expect(card.diffPreview).toContain('src/helper.ts');
    });

    it('wires into ZavorthSpeculativeAutonomyService reflectIrreversibleAction', async () => {
      const autonomy = new ZavorthSpeculativeAutonomyService();

      const result = await autonomy.reflectIrreversibleAction({
        workspaceRoot: tmpWorkspace,
        task: 'Safely add logging module',
        candidates: [
          {
            planId: 'plan-logger',
            label: 'Add logger',
            strategy: 'minimal-surgical',
            description: 'Adds logger',
            writes: [
              {
                path: 'src/logger.ts',
                content: 'export function log(msg: string): void { console.log(msg); }\n',
              },
            ],
          },
        ],
      });

      expect(result.viableCount).toBe(1);
      expect(result.recommendedPlan?.planId).toBe('plan-logger');
      expect(result.approvalCard.invariantPassed).toBe(true);
    });

    it('generates unified diff for workspace patches', async () => {
      const reflection = new Type2SpeculativeReflectionService();
      fs.writeFileSync(path.join(tmpWorkspace, 'sample.txt'), 'hello world\n', 'utf8');

      const result = await reflection.evaluate({
        workspaceRoot: tmpWorkspace,
        task: 'Patch sample file',
        candidates: [
          {
            planId: 'plan-patch',
            label: 'Replace world with zavorth',
            strategy: 'minimal-surgical',
            description: 'Patch',
            patches: [
              {
                path: 'sample.txt',
                hunks: [{ search: 'hello world', replace: 'hello zavorth' }],
                replacements: [{ search: 'hello world', replace: 'hello zavorth' }],
              },
            ],
          },
        ],
      });

      expect(result.viableCount).toBe(1);
      expect(result.approvalCard.diffPreview).toContain('sample.txt');
      expect(result.approvalCard.diffPreview).toContain('+hello zavorth');
    });

    it('executes validationCommands and rejects candidate on command failure', async () => {
      const reflection = new Type2SpeculativeReflectionService();

      const result = await reflection.evaluate({
        workspaceRoot: tmpWorkspace,
        task: 'Validate with commands',
        candidates: [
          {
            planId: 'plan-failing-cmd',
            label: 'Fails dry-run command',
            strategy: 'conservative',
            description: 'Non-zero exit code',
            writes: [{ path: 'test.txt', content: 'ok' }],
            validationCommands: ['node -e "process.exit(1)"'],
          },
          {
            planId: 'plan-passing-cmd',
            label: 'Passes dry-run command',
            strategy: 'minimal-surgical',
            description: 'Zero exit code',
            writes: [{ path: 'test.txt', content: 'ok' }],
            validationCommands: ['node -e "process.exit(0)"'],
          },
        ],
      });

      expect(result.evaluatedCount).toBe(2);
      expect(result.viableCount).toBe(1);
      expect(result.recommendedPlan?.planId).toBe('plan-passing-cmd');
      expect(result.approvalCard.summary).toContain('dry-run verified');
      expect(result.approvalCard.dryRunExecuted).toBe(true);
    });

    it('supports configurable validation policy with custom prefixes and validators', async () => {
      const reflection = new Type2SpeculativeReflectionService({
        validationPolicy: {
          allowedPrefixes: ['custom-runner'],
          customValidator: (cmd) => cmd.startsWith('custom-runner') || cmd.startsWith('node '),
        },
      });

      const result = await reflection.evaluate({
        workspaceRoot: tmpWorkspace,
        task: 'Validate with custom policy',
        candidates: [
          {
            planId: 'plan-custom',
            label: 'Custom test runner',
            strategy: 'conservative',
            description: 'Custom runner passes',
            writes: [{ path: 'test-custom.txt', content: 'hello' }],
            validationCommands: ['node -e "process.exit(0)"'],
          },
        ],
      });

      expect(result.viableCount).toBe(1);
      expect(result.candidateResults[0].dryRunPassed).toBe(true);
    });
  });
});

