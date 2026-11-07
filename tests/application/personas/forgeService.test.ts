import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaService } from '../../../src/application/personas/PersonaService.js';
import { ForgeService } from '../../../src/application/personas/ForgeService.js';
import { DynamicPersonaCompilerService, type PersonaSynthesisLlmClient } from '../../../src/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';

function makeStores(): { personas: PersonaDiskStore; circles: CircleDiskStore } {
  const root = path.join(os.tmpdir(), `zavorth-forge-test-${Date.now()}-${Math.random()}`);
  const personasDir = path.join(root, 'personas');
  const circlesDir = path.join(root, 'circles');
  const legacyDir = path.join(root, 'bots-legacy');
  fs.mkdirSync(personasDir, { recursive: true });
  fs.mkdirSync(circlesDir, { recursive: true });
  fs.mkdirSync(legacyDir, { recursive: true });
  return {
    personas: new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false }),
    circles: new CircleDiskStore({ circlesDir }),
  };
}

const DATABASE_LLM_JSON = JSON.stringify({
  id: 'database-specialist',
  name: 'Database Specialist',
  role: 'Database Performance, SQL & Schema Specialist',
  avatar: 'database',
  tools: ['read_file', 'database_query'],
  isolationMode: 'docker',
  systemPrompt: 'You are an elite database engineer specializing in SQL optimization.',
});

function fakeLlm(response: string = DATABASE_LLM_JSON): { client: PersonaSynthesisLlmClient; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    client: {
      async completePrompt(prompt: string): Promise<string> {
        calls.push(prompt);
        return response;
      },
    },
  };
}

describe('ForgeService', () => {
  it('forges a database specialist from intent via the LLM, without keyword fallback', async () => {
    const { personas, circles } = makeStores();
    const service = new PersonaService({ personas, circles, defaultPersonaId: 'executor' });
    const { client, calls } = fakeLlm();
    const forge = new ForgeService({ personas: service, compiler: new DynamicPersonaCompilerService(client) });
    const proposal = await forge.propose({ intent: 'cria um bot de banco de dados' });
    expect(proposal.id).toBe('database-specialist');
    expect(proposal.displayName).toBe('Database Specialist');
    expect(proposal.vocation).toContain('Database');
    expect(proposal.systemPrompt).toContain('database engineer');
    expect(proposal.allowedTools).toContain('database_query');
    expect(proposal.isolationMode).toBe('docker');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('cria um bot de banco de dados');
  });

  it('fails fast without an LLM and forks without contacting the LLM', async () => {
    const { personas, circles } = makeStores();
    const service = new PersonaService({ personas, circles, defaultPersonaId: 'executor' });
    const unwired = new ForgeService({ personas: service, compiler: new DynamicPersonaCompilerService(null) });
    await expect(unwired.propose({ intent: 'make a database bot' })).rejects.toThrow('Forge requires an LLM-enabled compiler.');
    const { client, calls } = fakeLlm();
    const forge = new ForgeService({ personas: service, compiler: new DynamicPersonaCompilerService(client) });
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'D.', isolationMode: 'direct' });
    const forked = await forge.propose({ intent: 'executor-copy', forkFromId: 'executor' });
    expect(forked.id).toBe('executor-copy');
    expect(forked.systemPrompt).toBe('D.');
    expect(calls).toHaveLength(0);
  });

  it('exports and re-imports a persona through .zavorth-persona.json', async () => {
    const { personas, circles } = makeStores();
    const service = new PersonaService({ personas, circles, defaultPersonaId: 'executor' });
    const { client } = fakeLlm();
    const forge = new ForgeService({ personas: service, compiler: new DynamicPersonaCompilerService(client) });
    const proposal = await forge.propose({ intent: 'cria um bot de banco de dados' });
    await service.bringIntoBeing(proposal);
    const { json } = await forge.exportPersona('database-specialist');
    expect(json).toContain('"format": "zavorth-persona"');
    await expect(forge.importPersona(json)).rejects.toThrow('already exists');
    const reimported = await forge.importPersona(json, { id: 'database-specialist-copy' });
    expect(reimported.id).toBe('database-specialist-copy');
    expect(reimported.systemPrompt).toContain('database engineer');
  });
});
