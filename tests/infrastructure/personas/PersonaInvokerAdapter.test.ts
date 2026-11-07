import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaInvokerAdapter } from '../../../src/infrastructure/personas/PersonaInvokerAdapter.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import type { PersonaTaskRunner } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';

function makeStores(): PersonaDiskStore {
  const root = path.join(os.tmpdir(), `zavorth-invoker-test-${Date.now()}-${Math.random()}`);
  fs.mkdirSync(root, { recursive: true });
  return new PersonaDiskStore({ personasDir: path.join(root, 'personas'), legacyBotsDir: path.join(root, 'legacy'), autoSeed: false });
}

describe('PersonaInvokerAdapter', () => {
  it('routes a canonical persona through the legacy runner', async () => {
    const store = makeStores();
    await store.initialize();
    const { createPersona } = await import('../../../src/domain/personas/Persona.js');
    await store.create(createPersona({ id: 'a', displayName: 'A', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' }));
    const seen: string[] = [];
    const runner: PersonaTaskRunner = {
      async runPersonaTask(input) {
        seen.push(`${input.persona.id}:${input.persona.name}`);
        return { ok: true, output: 'ok' };
      },
    };
    const invoker = new PersonaInvokerAdapter({ personas: store, runner });
    const result = await invoker.invoke({ personaId: 'a', prompt: 'hello' });
    expect(result.output).toBe('ok');
    expect(seen).toEqual(['a:A']);
  });

  it('maps runner failures to typed errors', async () => {
    const store = makeStores();
    await store.initialize();
    const { createPersona } = await import('../../../src/domain/personas/Persona.js');
    await store.create(createPersona({ id: 'a', displayName: 'A', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' }));
    const failing: PersonaTaskRunner = {
      async runPersonaTask() { return { ok: false, output: '', error: 'boom' }; },
    };
    const invoker = new PersonaInvokerAdapter({ personas: store, runner: failing });
    await expect(invoker.invoke({ personaId: 'a', prompt: 'hello' })).rejects.toThrow('boom');
  });
});
