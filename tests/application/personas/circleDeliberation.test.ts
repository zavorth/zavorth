import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaService } from '../../../src/application/personas/PersonaService.js';
import type { PersonaInvoker, PersonaInvokeInput, PersonaInvokeResult } from '../../../src/domain/personas/PersonaInvoker.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';

function makeStores(invoker?: PersonaInvoker): { service: PersonaService } {
  const root = path.join(os.tmpdir(), `zavorth-deliberate-test-${Date.now()}-${Math.random()}`);
  const personasDir = path.join(root, 'personas');
  const circlesDir = path.join(root, 'circles');
  const legacyDir = path.join(root, 'bots-legacy');
  fs.mkdirSync(personasDir, { recursive: true });
  fs.mkdirSync(circlesDir, { recursive: true });
  fs.mkdirSync(legacyDir, { recursive: true });
  const personas = new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false });
  const circles = new CircleDiskStore({ circlesDir });
  const service = new PersonaService({ personas, circles, invoker: invoker ?? null, defaultPersonaId: 'executor' });
  return { service };
}

function fakeInvoker(outputs: string[]): { invoker: PersonaInvoker; calls: PersonaInvokeInput[] } {
  const calls: PersonaInvokeInput[] = [];
  let index = 0;
  const invoker: PersonaInvoker = {
    async invoke(input: PersonaInvokeInput): Promise<PersonaInvokeResult> {
      calls.push(input);
      const output = outputs[Math.min(index, outputs.length - 1)] ?? 'pass';
      index += 1;
      return { personaId: input.personaId, output, conversationId: input.conversationId ?? null };
    },
  };
  return { invoker, calls };
}

describe('PersonaService deliberateCircle', () => {
  it('runs serial rounds and settles when everyone passes', async () => {
    const { invoker, calls } = fakeInvoker(['pass', 'pass']);
    const { service } = makeStores(invoker);
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'D.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds', systemPrompt: 'R.', isolationMode: 'direct' });
    await service.createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    const result = await service.deliberateCircle('council', { topic: 'Ship the feature?' });
    expect(result.settled).toBe(true);
    expect(result.needsHuman).toBe(false);
    expect(result.receipts).toHaveLength(2);
    expect(result.circle.turns.map((turn) => turn.authorPersonaId)).toEqual(['executor', 'researcher']);
    expect(calls).toHaveLength(2);
  });

  it('respects @handle routing and stops with needsHuman on @human', async () => {
    const { invoker } = fakeInvoker(['I need @human to decide']);
    const { service } = makeStores(invoker);
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'D.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds', systemPrompt: 'R.', isolationMode: 'direct' });
    await service.createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    const result = await service.deliberateCircle('council', { topic: '@executor should we ship?' });
    expect(result.needsHuman).toBe(true);
    expect(result.receipts.map((receipt) => receipt.personaId)).toEqual(['executor']);
  });

  it('throws a typed error when the invoker is unwired and when paused', async () => {
    const { service } = makeStores();
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'D.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds', systemPrompt: 'R.', isolationMode: 'direct' });
    await service.createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    await expect(service.deliberateCircle('council', { topic: 'Hello?' })).rejects.toThrow('not wired');
    const { invoker } = fakeInvoker(['ok']);
    const wired = makeStores(invoker).service;
    await wired.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'D.', isolationMode: 'direct' });
    await wired.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds', systemPrompt: 'R.', isolationMode: 'direct' });
    await wired.createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    await wired.pauseCircle('council');
    await expect(wired.deliberateCircle('council', { topic: 'Hello?' })).rejects.toThrow('paused');
  });

  it('exposes escalated circles in attentionSnapshot', async () => {
    const { invoker } = fakeInvoker(['blocked, asking @human']);
    const { service } = makeStores(invoker);
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'D.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds', systemPrompt: 'R.', isolationMode: 'direct' });
    await service.createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    await service.deliberateCircle('council', { topic: '@executor go ahead?' });
    const snapshot = await service.attentionSnapshot();
    expect(snapshot.circles.map((entry) => entry.circleId)).toEqual(['council']);
  });
});
