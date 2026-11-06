import { handlePersonasMethod, isPersonasMethod } from '../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketPersonasDispatch.js';
import type { PersonaService } from '../../../src/application/personas/PersonaService.js';

describe('controlSocketPersonasDispatch', () => {
  it('recognizes every personas method and rejects unknown ones', () => {
    expect(isPersonasMethod('personas.list')).toBe(true);
    expect(isPersonasMethod('circles.post')).toBe(true);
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
});
