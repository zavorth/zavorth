import fs from 'fs';
import path from 'path';
import type { ILlmProvider } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';
import {
  SelfModificationGoalPlanner,
  type SelfmodGoalPlan,
} from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationGoalPlanner';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/** Workspace-like policy fixture: docs/src rules, .lock explicitly permitted. */
const POLICY_FIXTURE = {
  schemaVersion: 'zavorth.selfmod-path-policy.v1',
  allowedExtensions: [
    '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.ps1', '.yml', '.yaml', '.lock',
  ],
  rules: [
    { id: 'docs', pattern: 'docs/**', tier: 'standard' },
    {
      id: 'src-core',
      pattern: 'src/**',
      tier: 'core',
      requiresBuildMode: true,
      requiresOwnerOrTrusted: true,
    },
  ],
  blocked: ['node_modules/**', '.git/**', '.env', '.env.*', 'dist/**'],
  validationCommands: [],
  requireValidationCommandsOnApply: false,
  skipDeepBuildValidationForTiers: ['standard'],
  promoteHintOnApply: true,
};

function plannerResponse(changes: Array<{ filePath: string; instruction: string }>): string {
  return JSON.stringify({
    summary: 'Fixture plan.',
    validationPlan: ['build'],
    resourceImpact: { ramIdleMb: 10, diskMb: 5, processCount: 0 },
    changes,
  });
}

describe('SelfModificationGoalPlanner (policy-gated, extension-agnostic)', () => {
  const projectRoot = path.join(__dirname, 'tmp', 'selfmod-goal-planner');

  function writeFixture(): void {
    fs.mkdirSync(path.join(projectRoot, 'docs'), { recursive: true });
    fs.mkdirSync(path.join(projectRoot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(projectRoot, 'node_modules', 'evil'), { recursive: true });
    fs.mkdirSync(path.join(projectRoot, 'config'), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, 'docs', 'README.md'), '# Readme\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'docs', 'registry.lock'), 'lock-content\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'src', 'tool.ts'), 'export const tool = 1;\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'src', 'plain.bin'), 'not-an-allowed-extension\n', 'utf8');
    fs.writeFileSync(
      path.join(projectRoot, 'node_modules', 'evil', 'index.js'),
      'module.exports = {};\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(projectRoot, 'config', 'selfmod-path-policy.json'),
      JSON.stringify(POLICY_FIXTURE, null, 2),
      'utf8',
    );
  }

  function createPlanner(chatContent: string): SelfModificationGoalPlanner {
    const provider = asPartial<ILlmProvider>({
      chat: jest.fn().mockResolvedValue({ content: chatContent }),
    });
    return new SelfModificationGoalPlanner({
      projectRoot,
      getProvider: () => provider,
      toRelativePath: (targetPath: string) =>
        path.relative(projectRoot, targetPath).replace(/\\/g, '/'),
    });
  }

  beforeEach(() => {
    writeFixture();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    try {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  it('collects docs/*.md candidates once the policy (not a planner allowlist) governs enumeration', () => {
    const planner = createPlanner('{}');

    const candidates = planner.collectCandidateFiles();

    expect(candidates).toContain('docs/README.md');
    // .md was dropped by the old planner extension allowlist; the policy allows it.
    // Blocked roots never enter enumeration, and policy-denied extensions (src/plain.bin) stay out.
    expect(candidates.some((candidate) => candidate.startsWith('node_modules/'))).toBe(false);
    expect(candidates).not.toContain('src/plain.bin');
    expect(candidates).toContain('src/tool.ts');
  });

  it('suggests docs/*.md for a readme goal with status suggested (validator exists)', async () => {
    const planner = createPlanner(
      plannerResponse([{ filePath: 'docs/README.md', instruction: 'Update the readme section' }]),
    );

    const plan: SelfmodGoalPlan = await planner.planGoalChanges('update the readme');

    expect(plan.changes).toHaveLength(1);
    expect(plan.changes[0].filePath).toBe('docs/README.md');
    expect(plan.changes[0].status).toBe('suggested');
    expect(plan.changes[0].policyTier).toBe('standard');
    expect(plan.changes[0].requiresApproval).toBe(false);
    expect(plan.changes[0].approvalReason).toBeNull();
    expect(plan.requiresApproval).toBe(false);
    expect(plan.approvalReasons).toEqual([]);
  });

  it('sends a policy-permitted candidate with no sandbox validator to the approval gate instead of dropping it', async () => {
    const planner = createPlanner(
      plannerResponse([{ filePath: 'docs/registry.lock', instruction: 'Refresh the lockfile' }]),
    );

    const plan: SelfmodGoalPlan = await planner.planGoalChanges('refresh the registry lockfile');

    expect(plan.changes).toHaveLength(1);
    expect(plan.changes[0].filePath).toBe('docs/registry.lock');
    expect(plan.changes[0].status).toBe('approval-required');
    expect(plan.changes[0].requiresApproval).toBe(true);
    expect(plan.requiresApproval).toBe(true);
    expect(plan.approvalReasons).toEqual([
      expect.objectContaining({
        kind: 'no-validator-for-extension',
        extension: '.lock',
        filePath: 'docs/registry.lock',
        message: 'no validator for extension .lock',
      }),
    ]);
  });

  it('blocks node_modules candidates through the path policy, with the policy reason', async () => {
    const planner = createPlanner(
      plannerResponse([
        { filePath: 'node_modules/evil/index.js', instruction: 'Tweak the vendored dependency' },
      ]),
    );

    const plan: SelfmodGoalPlan = await planner.planGoalChanges('tweak the vendored dependency');

    expect(plan.changes).toHaveLength(0);
    expect(plan.blockedCandidates).toHaveLength(1);
    expect(plan.blockedCandidates[0].filePath).toBe('node_modules/evil/index.js');
    expect(plan.blockedCandidates[0].tier).toBe('blocked');
    expect(plan.blockedCandidates[0].reason).toMatch(/node_modules/);
  });

  it('rejects extensions the policy denies (blocked by policy, not by a planner list)', async () => {
    const planner = createPlanner(
      plannerResponse([{ filePath: 'src/plain.bin', instruction: 'Patch the binary blob' }]),
    );

    const plan: SelfmodGoalPlan = await planner.planGoalChanges('patch the binary blob');

    expect(plan.changes).toHaveLength(0);
    expect(plan.blockedCandidates[0].reason).toMatch(/Extension not allowed for selfmod: \.bin/);
  });

  it('keeps core src candidates plannable with the core-tier note (auth enforced downstream)', async () => {
    const planner = createPlanner(
      plannerResponse([{ filePath: 'src/tool.ts', instruction: 'Harden the tool' }]),
    );

    const plan: SelfmodGoalPlan = await planner.planGoalChanges('harden the tool');

    expect(plan.changes).toHaveLength(1);
    expect(plan.changes[0].filePath).toBe('src/tool.ts');
    expect(plan.changes[0].status).toBe('suggested');
    expect(plan.changes[0].policyTier).toBe('core');
    expect(plan.changes[0].policyNote).toMatch(/BUILD mode and owner\/trusted are enforced/);
    expect(plan.requiresApproval).toBe(false);
  });

  it('returns an empty plan when the model proposes nothing and the goal mentions no path', async () => {
    const planner = createPlanner('{}');

    const plan: SelfmodGoalPlan = await planner.planGoalChanges('update the readme');

    expect(plan.changes).toHaveLength(0);
    expect(plan.blockedCandidates).toEqual([]);
    expect(plan.requiresApproval).toBe(false);
  });

  it('builds a prompt without hand-written folder lists, describing the path policy instead', () => {
    const planner = createPlanner('{}');

    const messages = planner.buildGoalPlannerMessages('update the readme');
    const system = String(messages[0].content);
    const user = String(messages[1].content);

    expect(system).not.toMatch(/src\/, tests\/, config\/ ou scripts\//i);
    expect(system).not.toMatch(/allow(ed)? (top-level )?dirs/i);
    expect(system).toMatch(/self-modification path policy/i);
    // The candidate list itself is policy-derived and now carries docs markdown.
    expect(user).toContain('Candidate files:');
    expect(user).toContain('docs/README.md');
    expect(user).not.toContain('node_modules/evil/index.js');
  });
});
