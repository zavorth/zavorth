import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaService } from '../../src/application/personas/PersonaService.js';
import { ForgeService } from '../../src/application/personas/ForgeService.js';
import { TheaService } from '../../src/application/personas/TheaService.js';
import { SwarmPersonaAdapter } from '../../src/application/personas/SwarmPersonaAdapter.js';
import { DynamicPersonaCompilerService, type PersonaSynthesisLlmClient } from '../../src/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import type { PersonaInvoker, PersonaInvokeInput, PersonaInvokeResult } from '../../src/domain/personas/PersonaInvoker.js';
import { PersonaDiskStore } from '../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../src/infrastructure/personas/CircleDiskStore.js';

function makeStores(root?: string): { personas: PersonaDiskStore; circles: CircleDiskStore; root: string } {
  const base = root ?? path.join(os.tmpdir(), `zavorth-smoke-${Date.now()}-${Math.random()}`);
  const personasDir = path.join(base, 'personas');
  const circlesDir = path.join(base, 'circles');
  const legacyDir = path.join(base, 'bots-legacy');
  fs.mkdirSync(personasDir, { recursive: true });
  fs.mkdirSync(circlesDir, { recursive: true });
  fs.mkdirSync(legacyDir, { recursive: true });
  return {
    root: base,
    personas: new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false }),
    circles: new CircleDiskStore({ circlesDir }),
  };
}

function proposalJson(id: string, name: string, role: string): string {
  return JSON.stringify({ id, name, role, avatar: 'orb', tools: ['read_file'], isolationMode: 'docker', systemPrompt: `You are ${name}.` });
}

function fakeLlm(responses: string[]): { client: PersonaSynthesisLlmClient; calls: string[] } {
  const calls: string[] = [];
  let index = 0;
  return {
    calls,
    client: {
      async completePrompt(prompt: string): Promise<string> {
        calls.push(prompt);
        const response = responses[Math.min(index, responses.length - 1)] ?? responses[responses.length - 1]!;
        index += 1;
        return response;
      },
    },
  };
}

function fakeInvoker(outputs: string[]): PersonaInvoker {
  let index = 0;
  return {
    async invoke(input: PersonaInvokeInput): Promise<PersonaInvokeResult> {
      const output = outputs[Math.min(index, outputs.length - 1)] ?? 'pass';
      index += 1;
      return { personaId: input.personaId, output, conversationId: input.conversationId ?? null };
    },
  };
}

describe('Personas cutover smoke (fresh home)', () => {
  it('forges 3, pins homes, deliberates with @human, fires habits, reports via Thea/Swarm, persists across restart', async () => {
    const { personas, circles, root } = makeStores();
    const { client, calls } = fakeLlm([
      proposalJson('researcher', 'Researcher', 'Finds answers'),
      proposalJson('executor', 'Executor', 'Ships code'),
      proposalJson('librarian', 'Librarian', 'Keeps memory'),
    ]);
    const service = new PersonaService({ personas, circles, invoker: fakeInvoker(['Here is my view.', 'I need @human to decide']), defaultPersonaId: 'executor' });
    const forge = new ForgeService({ personas: service, compiler: new DynamicPersonaCompilerService(client) });

    const researcher = await service.bringIntoBeing(await forge.propose({ intent: 'persona de pesquisa' }));
    const executor = await service.bringIntoBeing(await forge.propose({ intent: 'persona de codigo' }));
    const librarian = await service.bringIntoBeing(await forge.propose({ intent: 'persona de memoria' }));
    expect(researcher.id).toBe('researcher');
    expect(executor.id).toBe('executor');
    expect(librarian.id).toBe('librarian');
    expect(calls).toHaveLength(3);

    await service.setHome('researcher', 'home-conversation-1');
    await service.setHome('executor', 'home-conversation-2');
    await service.placeHabitFromInput('researcher', { id: 'morning-brief', name: 'Morning Brief', scheduleExpression: '0 9 * * *', taskPrompt: 'Summarize inbox.' });
    await service.createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });

    const deliberation = await service.deliberateCircle('council', { topic: 'Ship the feature?' });
    expect(deliberation.receipts.length).toBeGreaterThan(0);
    expect(deliberation.needsHuman).toBe(true);

    const thea = new TheaService({ personas: service });
    expect(await thea.rosterContext()).toContain('@researcher');
    await thea.delegate('researcher', 'Summarize the docs.');

    const swarm = new SwarmPersonaAdapter({ personas: service });
    const worker = await swarm.invokeWorker('executor', 'Ship it.');
    expect(worker.worker.agentId).toBe('executor');

    const reopened = makeStores(root);
    const restarted = new PersonaService({ personas: reopened.personas, circles: reopened.circles, defaultPersonaId: 'executor' });
    expect((await restarted.listPersonas()).map((persona) => persona.id).sort()).toEqual(['executor', 'librarian', 'researcher']);
    expect((await restarted.describe('researcher')).home?.conversationId).toBe('home-conversation-1');
    expect((await restarted.listCircles()).map((circle) => circle.id)).toEqual(['council']);
    expect((await restarted.listHabits(true)).map((row) => row.habit.id)).toContain('morning-brief');
  });
});
