import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpManifestWriterService } from '../../../src/domain/ecosystem/mcp/McpManifestWriterService.js';
import { TemplatesService } from '../../../src/domain/templates/TemplatesService.js';

function makeService(env: Record<string, string | undefined> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-templates-test-'));
  const manifestPath = path.join(root, 'config', 'mcp-servers.json');
  const scheduled: Array<{ prompt: string; schedule: string; userId: string }> = [];
  const service = new TemplatesService({
    projectRoot: root,
    manifestWriter: new McpManifestWriterService(manifestPath),
    env,
    schedulerEngine: {
      scheduleTaskAsync: async (prompt: string, schedule: string, userId: string) => {
        scheduled.push({ prompt, schedule, userId });
        return { id: `job-${scheduled.length}` };
      },
    },
  });
  return { root, manifestPath, scheduled, service };
}

describe('TemplatesService', () => {
  afterEach(() => {
    // Temp roots are registered by makeService callers via returned root paths.
  });

  it('lists the builtin catalog with localized keys', () => {
    const { root, service } = makeService();
    try {
      const entries = service.listCatalog();
      expect(entries.map((e) => e.id)).toEqual([
        'suporte-24h',
        'dev-autonomo',
        'criador-conteudo',
        'assistente-estudos',
      ]);
      expect(entries[0].nameKey).toBe('templates.suporte-24h.name');
      expect(entries[1].contents.integrations).toContain('template-github');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('builds a review plan with requirements for missing env vars', async () => {
    const { root, service } = makeService({});
    try {
      const plan = await service.buildPlan('dev-autonomo');
      expect(plan).not.toBeNull();
      expect(plan?.creates.some((c) => c.kind === 'agent')).toBe(true);
      expect(plan?.requirements).toContainEqual({ kind: 'env', owner: 'template-github', key: 'GITHUB_TOKEN' });
      expect(plan?.planIntegrity).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('applies a template for real: agent file, skills, automation', async () => {
    const { root, scheduled, service } = makeService();
    try {
      const plan = await service.buildPlan('suporte-24h');
      const result = await service.apply({
        id: 'suporte-24h',
        planIntegrity: plan?.planIntegrity,
        userId: 'tester',
      });
      expect(result.status).toBe('applied');
      expect(result.agentId).toBe('template-suporte-24h');
      expect(result.botDefinition?.instructions).toContain('Support 24/7');
      expect(fs.existsSync(path.join(root, 'data', 'agents', 'template-suporte-24h', 'AGENTS.md'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'data', 'skills', 'triagem-suporte', 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'data', 'skills', 'resposta-suporte', 'SKILL.md'))).toBe(true);
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0].userId).toBe('tester');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('writes MCP integrations to the manifest with env templates', async () => {
    const { root, manifestPath, scheduled, service } = makeService({});
    try {
      const result = await service.apply({ id: 'dev-autonomo', confirmRisk: true });
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<Record<string, unknown>>;
      const github = manifest.find((e) => e.id === 'template-github');
      expect(github).toBeDefined();
      expect((github?.env as Record<string, string>)?.GITHUB_TOKEN).toBe('${env:GITHUB_TOKEN}');
      expect(result.receipts.filter((r) => r.kind === 'mcp')).toHaveLength(2);
      expect(scheduled).toHaveLength(1);
      expect(result.readiness.requirements).toContainEqual({ kind: 'env', owner: 'template-github', key: 'GITHUB_TOKEN' });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('refuses apply when the plan integrity does not match', async () => {
    const { root, service } = makeService();
    try {
      const plan = await service.buildPlan('assistente-estudos');
      const result = await service.apply({ id: 'assistente-estudos', planIntegrity: 'deadbeef' });
      expect(result.ok).toBe(false);
      expect(result.status).toBe('blocked');
      expect(plan?.planIntegrity).not.toBe('deadbeef');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('applies only the selected items: skipped automation is not scheduled', async () => {
    const { root, scheduled, service } = makeService();
    try {
      const result = await service.apply({
        id: 'suporte-24h',
        selection: { skills: ['triagem-suporte'], automations: [] },
        userId: 'tester',
      });
      expect(result.status).toBe('applied');
      expect(scheduled).toHaveLength(0);
      expect(result.receipts.some((r) => r.kind === 'automation')).toBe(false);
      expect(fs.existsSync(path.join(root, 'data', 'skills', 'triagem-suporte', 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'data', 'skills', 'resposta-suporte', 'SKILL.md'))).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('builds a selection-scoped plan without excluded requirements', async () => {
    const { root, service } = makeService({});
    try {
      const plan = await service.buildPlan('dev-autonomo', { integrations: [] });
      expect(plan?.creates.some((c) => c.kind === 'mcp')).toBe(false);
      expect(plan?.requirements).toHaveLength(0);
      expect(plan?.risks).toHaveLength(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('refuses a selection referencing items outside the template', async () => {
    const { root, service } = makeService();
    try {
      const result = await service.apply({
        id: 'suporte-24h',
        selection: { automations: ['weekly-report-that-does-not-exist'] },
      });
      expect(result.ok).toBe(false);
      expect(result.status).toBe('blocked');
      expect(result.error).toContain('do not belong');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
