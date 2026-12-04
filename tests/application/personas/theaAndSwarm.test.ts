import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaService } from '../../../src/application/personas/PersonaService.js';
import { TheaService } from '../../../src/application/personas/TheaService.js';
import { SwarmPersonaAdapter, SWARM_PERSONA_ROLE_ID } from '../../../src/application/personas/SwarmPersonaAdapter.js';
import type { PersonaInvoker, PersonaInvokeInput, PersonaInvokeResult } from '../../../src/domain/personas/PersonaInvoker.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';

function makeStores(invoker?: PersonaInvoker): { service: PersonaService } {
  const root = path.join(os.tmpdir(), `zavorth-phase8-test-${Date.now()}-${Math.random()}`);
  const personasDir = path.join(root, 'personas');
  const circlesDir = path.join(root, 'circles');
  const legacyDir = path.join(root, 'bots-legacy');
  fs.mkdirSync(personasDir, { recursive: true });
  fs.mkdirSync(circlesDir, { recursive: true });
  fs.mkdirSync(legacyDir, { recursive: true });
  const personas = new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false });
  const circles = new CircleDiskStore({ circlesDir });
  return { service: new PersonaService({ personas, circles, invoker: invoker ?? null, defaultPersonaId: 'executor' }) };
}

function fakeInvoker(output = 'Done.'): PersonaInvoker {
  return {
    async invoke(input: PersonaInvokeInput): Promise<PersonaInvokeResult> {
      return { personaId: input.personaId, output: `${output}`, conversationId: input.conversationId ?? null };
    },
  };
}

describe('TheaService', () => {
  it('knows the roster and delegates to the persona home', async () => {
    const { service } = makeStores(fakeInvoker('Research complete.'));
    await service.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds answers', systemPrompt: 'R.', isolationMode: 'direct' });
    const thea = new TheaService({ personas: service });
    expect(await thea.rosterContext()).toContain('@researcher');
    const result = await thea.delegate('researcher', 'Summarize the docs.');
    expect(result.output).toBe('Research complete.');
    expect(result.personaId).toBe('researcher');
  });
});

describe('SwarmPersonaAdapter', () => {
  it('accepts personas as swarm workers with role swarm-bot', async () => {
    expect(SWARM_PERSONA_ROLE_ID).toBe('swarm-bot');
    const { service } = makeStores(fakeInvoker('Task done.'));
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Ships code', systemPrompt: 'E.', allowedTools: ['read_file'], isolationMode: 'direct' });
    const adapter = new SwarmPersonaAdapter({ personas: service });
    const worker = await adapter.describeWorker('executor');
    expect(worker.agentId).toBe('executor');
    expect(worker.capabilities).toEqual(['read_file']);
    expect(worker.status).toBe('available');
    const result = await adapter.invokeWorker('executor', 'Ship the feature.');
    expect(result.worker.agentId).toBe('executor');
    expect(result.output).toBe('Task done.');
  });
});
