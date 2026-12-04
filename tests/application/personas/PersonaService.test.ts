import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaService } from '../../../src/application/personas/PersonaService.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';

function makeStores(): { personas: PersonaDiskStore; circles: CircleDiskStore; service: PersonaService } {
  const root = path.join(os.tmpdir(), `zavorth-personas-test-${Date.now()}-${Math.random()}`);
  const personasDir = path.join(root, 'personas');
  const circlesDir = path.join(root, 'circles');
  const legacyDir = path.join(root, 'bots-legacy');
  fs.mkdirSync(personasDir, { recursive: true });
  fs.mkdirSync(circlesDir, { recursive: true });
  fs.mkdirSync(legacyDir, { recursive: true });
  const personas = new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false });
  const circles = new CircleDiskStore({ circlesDir });
  const service = new PersonaService({ personas, circles, defaultPersonaId: 'executor' });
  return { personas, circles, service };
}

describe('PersonaService', () => {
  it('brings a persona into being and describes it', async () => {
    const { service } = makeStores();
    const created = await service.bringIntoBeing({
      id: 'researcher', displayName: 'Researcher', vocation: 'Finds answers', systemPrompt: 'You research.', isolationMode: 'direct',
    });
    expect(created.face.seed).toBe('researcher');
    const found = await service.describe('researcher');
    expect(found.displayName).toBe('Researcher');
  });

  it('refuses duplicate bringIntoBeing', async () => {
    const { service } = makeStores();
    const input = { id: 'researcher', displayName: 'Researcher', vocation: 'Finds answers', systemPrompt: 'You research.', isolationMode: 'direct' as const };
    await service.bringIntoBeing(input);
    await expect(service.bringIntoBeing(input)).rejects.toThrow('already exists');
  });

  it('protects the default persona from dismissal', async () => {
    const { service } = makeStores();
    await service.bringIntoBeing({ id: 'executor', displayName: 'Executor', vocation: 'Does', systemPrompt: 'You do.', isolationMode: 'direct' });
    await expect(service.dismiss('executor')).rejects.toThrow('Default persona');
  });

  it('places, pauses and dismisses a habit idempotently', async () => {
    const { service } = makeStores();
    await service.bringIntoBeing({ id: 'researcher', displayName: 'Researcher', vocation: 'Research', systemPrompt: 'R.', isolationMode: 'direct' });
    const first = await service.placeHabitFromInput('researcher', { id: 'morning-brief', name: 'Morning Brief', scheduleExpression: '0 9 * * *', taskPrompt: 'Summarize inbox.' });
    const again = await service.placeHabitFromInput('researcher', { id: 'morning-brief', name: 'Morning Brief', scheduleExpression: '0 9 * * *', taskPrompt: 'Summarize inbox.' });
    expect(again.id).toBe(first.id);
    const paused = await service.pauseHabit('researcher', 'morning-brief');
    expect(paused.enabled).toBe(false);
    await service.dismissHabit('researcher', 'morning-brief');
    await expect(service.pauseHabit('researcher', 'morning-brief')).rejects.toThrow('Habit not found');
  });

  it('creates a circle, posts a turn and pauses it', async () => {
    const { service } = makeStores();
    await service.bringIntoBeing({ id: 'a', displayName: 'A', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'b', displayName: 'B', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    const circle = await service.createCircle({ id: 'c1', displayName: 'Morning Brief', seatPersonaIds: ['a', 'b'] });
    expect(circle.paused).toBe(false);
    const posted = await service.postToCircle('c1', { authorPersonaId: 'a', body: 'Hello' });
    expect(posted.turns).toHaveLength(1);
    const paused = await service.pauseCircle('c1');
    expect(paused.paused).toBe(true);
    await expect(service.postToCircle('c1', { authorPersonaId: 'b', body: 'Hi' })).rejects.toThrow('paused');
  });

  it('rejects a circle rename that collides', async () => {
    const { service } = makeStores();
    await service.bringIntoBeing({ id: 'a', displayName: 'A', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'b', displayName: 'B', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    await service.createCircle({ id: 'c1', displayName: 'One', seatPersonaIds: ['a', 'b'] });
    await service.createCircle({ id: 'c2', displayName: 'Two', seatPersonaIds: ['a', 'b'] });
    await expect(service.renameCircle('c2', 'One')).rejects.toThrow('taken');
  });

  it('fails closed on invoke when the invoker is not wired', async () => {
    const { service } = makeStores();
    await service.bringIntoBeing({ id: 'a', displayName: 'A', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    await expect(service.invokePersona('a', 'hello')).rejects.toMatchObject({ code: 'persona_invoke_unwired' });
  });
});
