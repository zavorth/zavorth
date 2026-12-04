import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonaService } from '../../../src/application/personas/PersonaService.js';
import { PersonaPipelineService } from '../../../src/application/personas/PersonaPipelineService.js';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore.js';
import { CircleDiskStore } from '../../../src/infrastructure/personas/CircleDiskStore.js';
import type { PersonaInvoker } from '../../../src/domain/personas/PersonaInvoker.js';

const echoInvoker: PersonaInvoker = {
  async invoke(input) {
    return { personaId: input.personaId, output: `echo:${input.prompt}`, conversationId: null };
  },
};

function makeService(): PersonaService {
  const root = path.join(os.tmpdir(), `zavorth-pipeline-test-${Date.now()}-${Math.random()}`);
  fs.mkdirSync(root, { recursive: true });
  const personas = new PersonaDiskStore({ personasDir: path.join(root, 'personas'), legacyBotsDir: path.join(root, 'legacy'), autoSeed: false });
  const circles = new CircleDiskStore({ circlesDir: path.join(root, 'circles') });
  return new PersonaService({ personas, circles, invoker: echoInvoker, defaultPersonaId: 'executor' });
}

describe('PersonaPipelineService', () => {
  it('chains two personas and returns receipts', async () => {
    const service = makeService();
    await service.bringIntoBeing({ id: 'a', displayName: 'A', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    await service.bringIntoBeing({ id: 'b', displayName: 'B', vocation: 'V', systemPrompt: 'P.', isolationMode: 'direct' });
    const pipeline = new PersonaPipelineService({ personas: service, invoker: echoInvoker });
    const result = await pipeline.execute({ chain: ['a', 'b'], initialPrompt: 'hello' });
    expect(result.ok).toBe(true);
    expect(result.chain).toEqual(['a', 'b']);
    expect(result.finalOutput).toBe('echo:echo:hello');
    expect(result.receipts).toHaveLength(2);
  });

  it('fails closed with fewer than two stages', async () => {
    const service = makeService();
    const pipeline = new PersonaPipelineService({ personas: service, invoker: echoInvoker });
    const result = await pipeline.execute({ chain: ['a'] });
    expect(result.ok).toBe(false);
  });
});
