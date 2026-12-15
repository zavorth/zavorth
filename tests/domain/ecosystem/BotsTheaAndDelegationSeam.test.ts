import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BotManageTool } from '../../../src/domain/ecosystem/tools/BotManageTool.js';
import { PersonaService } from '../../../src/application/personas/PersonaService.js';
import { TheaService } from '../../../src/application/personas/TheaService.js';
import { SwarmPersonaAdapter } from '../../../src/application/personas/SwarmPersonaAdapter.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';
import { createCircle, postTurn, chooseSeats } from '../../../src/domain/personas/Circle.js';
import { SparkRegistryService } from '../../../src/domain/ecosystem/sparks/application/services/SparkRegistryService.js';
import type { PersonaInvoker, PersonaInvokeInput, PersonaInvokeResult } from '../../../src/domain/personas/PersonaInvoker.js';

describe('Frente A — Bots, Salas/Circles, Thea & Persona Delegation Seam', () => {
  const tempDirs: string[] = [];

  afterAll(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  it('BotManageTool respects ZAVORTH_HOME and persists addressable builder + auditor bots', async () => {
    const fakeHome = makeTempDir('zavorth-bots-home-');
    const prevHome = process.env.ZAVORTH_HOME;
    process.env.ZAVORTH_HOME = fakeHome;

    try {
      const tool = new BotManageTool();
      const createdBuilder = JSON.parse(
        await tool.execute({
          action: 'create',
          name: 'Builder',
          role: 'Implements clean TypeScript modules',
          systemPrompt: 'Ship clean, tested modules.',
          mayAddress: ['auditor'],
          isolationMode: 'direct',
        }),
      ) as { ok?: boolean; bot?: { id: string; mayAddress: string[] } };
      expect(createdBuilder.bot?.id).toBe('builder');
      expect(createdBuilder.bot?.mayAddress).toEqual(['auditor']);

      const createdAuditor = JSON.parse(
        await tool.execute({
          action: 'create',
          name: 'Auditor',
          role: 'Audits code and runs verification tests',
          systemPrompt: 'Verify every requirement with zero assumptions.',
          mayAddress: ['builder'],
          isolationMode: 'direct',
        }),
      ) as { ok?: boolean; bot?: { id: string; mayAddress: string[] } };
      expect(createdAuditor.bot?.id).toBe('auditor');
      expect(createdAuditor.bot?.mayAddress).toEqual(['builder']);

      // Verify files persisted under ZAVORTH_HOME/bots (NOT user ~/.zavorth/bots)
      expect(fs.existsSync(path.join(fakeHome, 'bots', 'builder', 'persona.json'))).toBe(true);
      expect(fs.existsSync(path.join(fakeHome, 'bots', 'auditor', 'persona.json'))).toBe(true);

      const listed = JSON.parse(await tool.execute({ action: 'list' })) as {
        count?: number;
        bots?: Array<{ id: string }>;
      };
      const ids = (listed.bots ?? []).map((b) => b.id);
      expect(ids).toContain('builder');
      expect(ids).toContain('auditor');
    } finally {
      if (prevHome === undefined) delete process.env.ZAVORTH_HOME;
      else process.env.ZAVORTH_HOME = prevHome;
    }
  });

  it('TheaService, PersonaService, Circle deliberation, and SwarmPersonaAdapter interoperate end-to-end', async () => {
    const root = makeTempDir('zavorth-thea-circle-');
    const personasDir = path.join(root, 'personas');
    const circlesDir = path.join(root, 'circles');
    const legacyDir = path.join(root, 'bots-legacy');
    fs.mkdirSync(personasDir, { recursive: true });
    fs.mkdirSync(circlesDir, { recursive: true });
    fs.mkdirSync(legacyDir, { recursive: true });

    const invocations: Array<{ personaId: string; prompt: string }> = [];
    const invoker: PersonaInvoker = {
      async invoke(input: PersonaInvokeInput): Promise<PersonaInvokeResult> {
        invocations.push({ personaId: input.personaId, prompt: input.prompt });
        return {
          personaId: input.personaId,
          output: `[${input.personaId}] handled: ${input.prompt}`,
          conversationId: input.conversationId ?? 'conv-1',
        };
      },
    };

    const personas = new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false });
    const circles = new CircleDiskStore({ circlesDir });
    const service = new PersonaService({ personas, circles, invoker, defaultPersonaId: 'builder' });

    await service.bringIntoBeing({
      id: 'builder',
      displayName: 'Builder',
      vocation: 'Builds modules',
      systemPrompt: 'Build cleanly.',
      allowedTools: ['workspace.read', 'workspace.write', 'execute_code'],
      isolationMode: 'direct',
    });
    await service.bringIntoBeing({
      id: 'auditor',
      displayName: 'Auditor',
      vocation: 'Audits modules',
      systemPrompt: 'Audit strictly.',
      allowedTools: ['workspace.read', 'execute_code'],
      isolationMode: 'direct',
    });

    const thea = new TheaService({ personas: service });
    const roster = await thea.rosterContext();
    expect(roster).toContain('@builder');
    expect(roster).toContain('@auditor');

    const del1 = await thea.delegate('builder', 'Create slugify.mjs');
    expect(del1.output).toContain('[builder]');

    const swarmAdapter = new SwarmPersonaAdapter({ personas: service });
    const auditRes = await swarmAdapter.invokeWorker('auditor', 'Audit slugify.mjs');
    expect(auditRes.output).toContain('[auditor]');
    expect(invocations).toHaveLength(2);

    // Circle (Sala) multi-bot seat & turn flow
    let circle = createCircle({ id: 'vibe-room', displayName: 'Vibe Room', seatPersonaIds: ['builder', 'auditor'] });
    circle = chooseSeats(circle, ['builder', 'auditor']);
    circle = postTurn(circle, { authorPersonaId: 'builder', body: '@auditor please verify slugify.mjs' });
    circle = postTurn(circle, { authorPersonaId: 'auditor', body: 'All 4 tests passed.' });
    expect(circle.turns).toHaveLength(2);
  });

  it('SparkRegistryService initializes Thea companion spark with desktop isolation and SOUL prompt', () => {
    const registry = new SparkRegistryService({ persistenceDir: makeTempDir('zavorth-sparks-') });
    const thea = registry.getOrCreateTheaSpark();
    expect(thea.id).toBe('thea');
    expect(thea.name).toBe('Thea');
    expect(thea.isolationMode).toBe('desktop');
    expect(thea.metadata?.isThea).toBe(true);
    expect(thea.allowedDomains).toEqual(expect.arrayContaining(['browser', 'desktop', 'filesystem', 'web']));
  });
});
