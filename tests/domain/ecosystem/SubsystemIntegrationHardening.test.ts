import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserControlLease } from '../../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserControlLease.js';
import { SkillPackageService } from '../../../src/domain/ecosystem/skills/skills/SkillPackageService.js';
import { SkillsListTool } from '../../../src/domain/ecosystem/tools/SkillsToolset.js';
import { ZavorthExternalAgentTool } from '../../../src/domain/execution/infrastructure/tools/ZavorthExternalAgentTool.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { resetSharedExternalAgentGatewayForTests } from '../../../src/domain/execution/application/ExternalAgentGatewayCompositionRoot.js';

describe('Subsystem integration hardening (BrowserControlLease, SkillsListTool, ZavorthExternalAgentTool)', () => {
  const tempDirs: string[] = [];

  afterAll(() => {
    resetSharedExternalAgentGatewayForTests();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  describe('BrowserControlLease post-TTL neutral state re-acquisition', () => {
    test('allows clean human or agent re-acquisition after human TTL expires to holder: null while blocking agent during active human lease', async () => {
      const leaseDir = makeTempDir('zavorth-lease-');
      const lease = new BrowserControlLease({
        leasePath: path.join(leaseDir, 'browser-lease.json'),
        humanLeaseTtlMs: 30,
      });

      try {
        expect(lease.acquire('human', 'user_clicked')).toBe(true);
        // Active human lease must block agent acquisition.
        expect(lease.acquire('agent', 'agent_attempt')).toBe(false);

        // Wait briefly for the 30ms TTL timer to fire.
        await new Promise((resolve) => setTimeout(resolve, 90));
        const afterExpiry = lease.status();
        expect(afterExpiry.holder).toBeNull();
        const persisted = JSON.parse(
          fs.readFileSync(path.join(leaseDir, 'browser-lease.json'), 'utf8'),
        ) as { holder: string | null; reason: string };
        expect(persisted.holder).toBeNull();
        expect(persisted.reason).toBe('human_lease_ttl_expired');

        // Neutral state (holder: null) must NOT deadlock subsequent acquisition.
        expect(lease.acquire('human', 'human_resumed')).toBe(true);
        expect(lease.status().holder).toBe('human');

        // Let TTL expire once more and verify explicit agent re-acquisition also works.
        await new Promise((resolve) => setTimeout(resolve, 90));
        expect(lease.status().holder).toBeNull();
        expect(lease.acquire('agent', 'agent_resumed_explicitly')).toBe(true);
        expect(lease.status().holder).toBe('agent');
      } finally {
        lease.dispose();
      }
    });
  });

  describe('SkillPackageService & SkillsListTool catalog completeness and descriptions', () => {
    test('discovers nested skills, parses multiline/fallback descriptions, and returns full list without truncation', async () => {
      const rootDir = makeTempDir('zavorth-skills-root-');
      const stateDir = makeTempDir('zavorth-skills-state-');

      const skillsToCreate = [
        {
          rel: 'native/skill-a',
          content: '---\nname: skill-a\ndescription: "Single line quoted description"\nversion: 1.0.0\n---\n# Skill A\n',
        },
        {
          rel: 'native/skill-b',
          content: '---\nname: skill-b\ndescription: |\n  Multiline YAML\n  description block.\nversion: 1.2.0\n---\n# Skill B\n',
        },
        {
          rel: 'native/skill-c',
          content: '---\nname: skill-c\nversion: 1.0.0\n---\n# Skill C\n\nFallback paragraph description extracted from body.\n',
        },
        {
          rel: 'native/skill-d',
          content: '# Skill D\n\nNo frontmatter at all, still gets a description.\n',
        },
        {
          rel: 'native/skill-e',
          content: '---\nname: skill-e\ndescription: Fifth skill ensures no 3-entry truncation\n---\n',
        },
      ];

      for (const spec of skillsToCreate) {
        const dir = path.join(rootDir, spec.rel);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'SKILL.md'), spec.content, 'utf8');
      }

      const emptySkillsDir = makeTempDir('zavorth-skills-empty-');
      const service = new SkillPackageService({
        skillsRoot: emptySkillsDir,
        libraryRoot: rootDir,
        stateDir,
      });
      const tool = new SkillsListTool({ service });

      const parsed = JSON.parse(await tool.execute({})) as {
        count: number;
        skills: Array<{ name: string; description: string }>;
      };

      expect(parsed.count).toBe(5);
      expect(parsed.skills).toHaveLength(5);

      const byName = new Map(parsed.skills.map((s) => [s.name, s.description]));
      expect(byName.get('skill-a')).toBe('Single line quoted description');
      expect(byName.get('skill-b')).toBe('Multiline YAML description block.');
      expect(byName.get('skill-c')).toBe('Fallback paragraph description extracted from body.');
      expect(byName.get('skill-d')).toBe('No frontmatter at all, still gets a description.');
      expect(byName.get('skill-e')).toBe('Fifth skill ensures no 3-entry truncation');
    });
  });

  describe('ZavorthExternalAgentTool shared gateway resolution & delegation', () => {
    test('resolves shared gateway by default instead of throwing null gateway error', async () => {
      resetSharedExternalAgentGatewayForTests();
      const tool = new ZavorthExternalAgentTool();
      const listed = await tool.execute({ action: 'list' });
      expect(listed).toContain('### External Agents');
    });

    test('supports delegate action with workspace_dir and wraps output in untrusted_tool_output boundary', async () => {
      const workDir = makeTempDir('zavorth-ext-agent-');
      const gateway = new ZavorthExternalAgentGatewayService({
        projectRoot: workDir,
        registryFile: path.join(workDir, 'registry.json'),
      });
      gateway.registerProfile({
        id: 'codex-helper',
        label: 'Codex Helper',
        adapter: 'cli',
        command: process.execPath,
        args: ['-e', 'console.log("ok")'],
        enableLive: true,
        approvalGranted: true,
      });

      const tool = new ZavorthExternalAgentTool({ gateway });
      const raw = await tool.execute({
        action: 'delegate',
        agent_id: 'codex-helper',
        prompt: 'Audit README.md',
        workspace_dir: workDir,
        approval_granted: false,
        dry_run: true,
      });

      const parsed = JSON.parse(raw) as {
        ok: boolean;
        status: string;
        agentId: string;
        workspaceDir: string;
        output: string;
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.status).toBe('approval-required');
      expect(parsed.agentId).toBe('codex-helper');
      expect(parsed.workspaceDir).toBe(workDir);
      expect(parsed.output).toContain('<untrusted_tool_output>');
      expect(parsed.output).toContain('</untrusted_tool_output>');
    });
  });
});
