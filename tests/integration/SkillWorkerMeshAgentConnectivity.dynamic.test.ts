/**
 * Dynamic connectivity suite for skill/worker mesh + agent-first product path.
 * Locks registration, exposure, guidance, and free-text routing invariants.
 */
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { createBootstrapToolRuntime } from '../../src/bootstrap/bootstrapToolRuntime.js';
import {
  isProfileAlwaysExpose,
  resolveExposureProfileName,
  type ToolExposureSubject,
} from '../../src/shared/runtime/agent/tools/ToolExposureProfile.js';
import { formatAgentToolModelGuidance } from '../../src/domain/execution/application/AgentToolModelGuidance.js';
import { preDispatchSharedSurfaceCommand } from '../../src/domain/surface/presentation/shared-surface/SharedSurfaceCommandDispatch.js';
import {
  resetSurfaceAgentFirstMetrics,
  getSurfaceAgentFirstMetrics,
} from '../../src/domain/surface/presentation/shared-surface/SurfaceAgentFirstMode.js';
import { SkillInstallPipelineService } from '../../src/domain/ecosystem/application/SkillInstallPipelineService.js';
import { AgentManagerTool } from '../../src/domain/ecosystem/tools/AgentManagerTool.js';
import { ZavorthSkillMarketplaceTool } from '../../src/domain/ecosystem/tools/ZavorthSkillMarketplaceTool.js';
import { assertTrustedGitSource } from '../../src/domain/ecosystem/skills/marketplace/SkillGitRegistry.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('Skill/worker mesh + agent connectivity (dynamic)', () => {
  const prevExposure = process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE;
  const prevPluginOs = process.env.ZAVORTH_PLUGIN_OS_RUNTIME;
  const prevAgentFirst = process.env.ZAVORTH_TELEGRAM_AGENT_FIRST;

  afterEach(() => {
    if (prevExposure === undefined) delete process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE;
    else process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE = prevExposure;
    if (prevPluginOs === undefined) delete process.env.ZAVORTH_PLUGIN_OS_RUNTIME;
    else process.env.ZAVORTH_PLUGIN_OS_RUNTIME = prevPluginOs;
    if (prevAgentFirst === undefined) delete process.env.ZAVORTH_TELEGRAM_AGENT_FIRST;
    else process.env.ZAVORTH_TELEGRAM_AGENT_FIRST = prevAgentFirst;
  });

  it('bootstrap registers zavorth_skill_marketplace and agent_manager', () => {
    process.env.ZAVORTH_PLUGIN_OS_RUNTIME = '0';
    process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE = 'daily-ops';

    const rt = createBootstrapToolRuntime(asPartial({ log: jest.fn() }));
    const names = rt.toolRuntime.getRegisteredToolNames();

    expect(names).toEqual(expect.arrayContaining(['zavorth_skill_marketplace', 'agent_manager']));
    rt.dispose?.();
  });

  it('daily-ops profile prefers declared mesh surfaces when registered', () => {
    // Exposure is declarative (F3): mesh surfaces that declare exposure
    // 'always' are force-included on daily-ops; declared marketplace bulk
    // surfaces stay deferred to the miss/suggest path until the full
    // profile or config re-includes them.
    const alwaysDeclared: ToolExposureSubject = {
      name: 'mesh_operator_surface',
      metadata: {
        declarative: {
          category: 'mesh',
          requiredTrustLevel: 'read_only',
          tags: ['delegate', 'agent'],
          exposure: 'always',
        },
      },
    };
    const bulkMarketplace: ToolExposureSubject = {
      name: 'zavorth_skill_marketplace_like_surface',
      metadata: {
        declarative: {
          category: 'marketplace',
          requiredTrustLevel: 'read_only',
          tags: ['marketplace', 'install'],
          exposure: 'on-demand',
        },
      },
    };
    expect(isProfileAlwaysExpose('daily-ops', bulkMarketplace)).toBe(false);
    expect(isProfileAlwaysExpose('daily-ops', alwaysDeclared)).toBe(true);
    expect(isProfileAlwaysExpose('full', bulkMarketplace)).toBe(true);
    expect(
      resolveExposureProfileName({
        envValue: 'daily-ops',
      }),
    ).toBe('daily-ops');
  });

  it('agent model guidance mentions marketplace and agent_manager', () => {
    const text = formatAgentToolModelGuidance();
    expect(text).toMatch(/zavorth_skill_marketplace/);
    expect(text).toMatch(/agent_manager/);
  });

  it('preDispatch free text → pass_to_agent; slash stays deterministic', async () => {
    delete process.env.ZAVORTH_TELEGRAM_AGENT_FIRST;
    resetSurfaceAgentFirstMetrics();

    const free = await preDispatchSharedSurfaceCommand({
      ctx: asPartial({
        platform: 'telegram',
        rawText: 'install a skill for memory please',
        userId: 'u1',
        chatId: 'c1',
        isGroup: false,
        reply: async () => undefined,
      }),
      rawText: 'install a skill for memory please',
      parsed: null,
      parse: (t: string) => ({
        command_type: '/task',
        command_args: t,
        normalized_message: t.toLowerCase(),
        explicit_executor: null,
        references_last_task: false,
      }),
      discordSurfacePolicyService: {
        canUseOperationalCommand: () => true,
        formatOperationalCommandDenied: () => 'denied',
        isOperationalCommand: () => false,
      },
    });
    expect(free.kind).toBe('pass_to_agent');

    const slash = await preDispatchSharedSurfaceCommand({
      ctx: asPartial({
        platform: 'telegram',
        rawText: '/approve task-1',
        userId: 'u1',
        chatId: 'c1',
        isGroup: false,
        reply: async () => undefined,
      }),
      rawText: '/approve task-1',
      parsed: {
        command_type: '/approve',
        command_args: 'task-1',
        normalized_message: '/approve task-1',
        explicit_executor: null,
        references_last_task: false,
      },
      parse: (t: string) => ({
        command_type: t.split(' ')[0],
        command_args: t.split(' ').slice(1).join(' '),
        normalized_message: t.toLowerCase(),
        explicit_executor: null,
        references_last_task: false,
      }),
      discordSurfacePolicyService: {
        canUseOperationalCommand: () => true,
        formatOperationalCommandDenied: () => 'denied',
        isOperationalCommand: () => false,
      },
    });
    expect(slash.kind).not.toBe('pass_to_agent');
    expect(slash.kind).toBe('resolved');
    expect(getSurfaceAgentFirstMetrics().naturalSkippedForAgent).toBeGreaterThanOrEqual(1);
  });

  it('skill install without consent is blocked (no silent materialize)', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-skill-dyn-'));
    const fixture = path.join(tmp, 'demo-skill');
    fs.mkdirSync(fixture, { recursive: true });
    fs.writeFileSync(
      path.join(fixture, 'SKILL.md'),
      '---\nname: demo-skill\ndescription: fixture\n---\n# Demo\n',
      'utf8',
    );

    try {
      const pipeline = new SkillInstallPipelineService(asPartial({ projectRoot: tmp }));
      const blocked = await pipeline.apply(asPartial({
        source: fixture,
        consent: false,
      }));
      const status = String((asPartial(blocked))?.status || (asPartial(blocked))?.state || (asPartial(blocked))?.kind || '');
      expect(
        (asPartial(blocked))?.ok === false ||
          /block|deny|consent|preview|required/i.test(status) ||
          /consent/i.test(JSON.stringify(blocked)),
      ).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('agent_manager path register without approval is not auto-granted as registered', async () => {
    const tool = new AgentManagerTool();
    const raw = await tool.execute({
      action: 'register',
      target: path.join(os.tmpdir(), 'no-such-worker-path-xyz-unique'),
    });
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
    expect(text).not.toMatch(/"status"\s*:\s*"registered"/);
  });

  it('skill marketplace blocks force without operator allow', async () => {
    delete process.env.ZAVORTH_SKILL_ALLOW_FORCE;
    delete process.env.ZAVORTH_SKILL_OPERATOR_MODE;
    const tool = new ZavorthSkillMarketplaceTool({ projectRoot: os.tmpdir() });
    const out = await tool.execute({
      action: 'install',
      source: path.join(os.tmpdir(), 'fake-skill-src'),
      consent: true,
      force: true,
    });
    expect(String(out)).toMatch(/force=true is blocked/i);
  });

  it('skill marketplace blocks trust add without operator confirm', async () => {
    delete process.env.ZAVORTH_SKILL_OPERATOR_MODE;
    const tool = new ZavorthSkillMarketplaceTool({ projectRoot: os.tmpdir() });
    const out = await tool.execute({
      action: 'trust',
      query: 'add',
      trust_kind: 'domain',
      trust_pattern: 'evil.example',
    });
    expect(String(out)).toMatch(/operator_confirm/i);
  });

  it('git trust rejects untrusted hosts', () => {
    const bad = assertTrustedGitSource('https://evil.example/repo.git');
    expect(bad.ok).toBe(false);
    const good = assertTrustedGitSource('https://github.com/org/repo.git');
    expect(good.ok).toBe(true);
  });
});
