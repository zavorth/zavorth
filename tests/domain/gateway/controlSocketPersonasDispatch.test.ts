import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handlePersonasMethod, isPersonasMethod } from '../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketPersonasDispatch.js';
import type { PersonaService } from '../../../src/application/personas/PersonaService.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';
import { PersonaService as Service } from '../../../src/application/personas/PersonaService.js';

function makeStores(): { personas: PersonaDiskStore; circles: CircleDiskStore; service: Service } {
  const root = path.join(os.tmpdir(), `zavorth-rpc-test-${Date.now()}-${Math.random()}`);
  const personasDir = path.join(root, 'personas');
  const circlesDir = path.join(root, 'circles');
  const legacyDir = path.join(root, 'bots-legacy');
  fs.mkdirSync(personasDir, { recursive: true });
  fs.mkdirSync(circlesDir, { recursive: true });
  fs.mkdirSync(legacyDir, { recursive: true });
  const personas = new PersonaDiskStore({ personasDir, legacyBotsDir: legacyDir, autoSeed: false });
  const circles = new CircleDiskStore({ circlesDir });
  const service = new Service({ personas, circles, defaultPersonaId: 'executor' });
  return { personas, circles, service };
}

describe('controlSocketPersonasDispatch', () => {
  it('recognizes every personas method and rejects unknown ones', () => {
    expect(isPersonasMethod('personas.list')).toBe(true);
    expect(isPersonasMethod('circles.post')).toBe(true);
    expect(isPersonasMethod('personas.forge')).toBe(true);
    expect(isPersonasMethod('personas.theaDelegate')).toBe(true);
    expect(isPersonasMethod('personas.swarmWorker')).toBe(true);
    expect(isPersonasMethod('session.list')).toBe(false);
  });

  it('fails closed when the service is missing', async () => {
    const result = await handlePersonasMethod('personas.list', {}, { personas: null });
    expect(result).toMatchObject({ success: false, code: 'personas_unavailable' });
  });

  it('validates params and returns typed errors', async () => {
    const fake = { listPersonas: async () => [] } as unknown as PersonaService;
    const result = await handlePersonasMethod('personas.bringIntoBeing', { persona: { id: 'BAD ID!' } }, { personas: fake });
    expect(result.success).toBe(false);
  });

  it('round-trips bringIntoBeing/describe over RPC with idempotent create semantics', async () => {
    const { service } = makeStores();
    const input = { id: 'researcher', displayName: 'Researcher', vocation: 'Finds answers', systemPrompt: 'You research.', isolationMode: 'direct' };
    const first = await handlePersonasMethod('personas.bringIntoBeing', { persona: input }, { personas: service });
    expect(first.success).toBe(true);
    const described = await handlePersonasMethod('personas.describe', { personaId: 'researcher' }, { personas: service });
    expect(described.success).toBe(true);
    expect((described.persona as { displayName?: string }).displayName).toBe('Researcher');
    const again = await handlePersonasMethod('personas.bringIntoBeing', { persona: input }, { personas: service });
    expect(again.success).toBe(false);
  });

  it('surfaces typed not-found errors over RPC', async () => {
    const { service } = makeStores();
    const missing = await handlePersonasMethod('personas.describe', { personaId: 'ghost' }, { personas: service });
    expect(missing).toMatchObject({ success: false, code: 'persona_not_found' });
  });
});
