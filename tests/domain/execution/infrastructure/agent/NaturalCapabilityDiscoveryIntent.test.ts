import {
  NaturalCapabilityDiscoveryService,
  literalToolIdsFromText,
} from '../../../../../src/domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';

/**
 * Regression net for the discovery intent contract: the intent category must
 * answer THE QUERY, never the always-on Tier-0 intrinsic meta-tools (they are
 * ambient capability, not intent); and tools the request literally names must
 * become recommendations even when no requestedTools list carries them.
 */

describe('Natural capability discovery — intent is the query, never the ambient intrinsics', () => {
  it('extracts literally named tool ids and ignores prose', () => {
    expect(literalToolIdsFromText('use write_file and shell.exec.')).toEqual([
      'write_file',
      'shell.exec',
    ]);
    expect(literalToolIdsFromText('nao rode nada de nada, obrigado')).toEqual([]);
    expect(literalToolIdsFromText('olha isso aqui https://example.com/artigo')).toEqual([]);
    expect(literalToolIdsFromText('veja www.example.org/docs')).toEqual([]);
    expect(literalToolIdsFromText('')).toEqual([]);
  });

  it('recommends tools the request literally names', () => {
    const snapshot = new NaturalCapabilityDiscoveryService().discover({
      text: 'write_file and shell.exec',
      surface: 'cli',
      requestedTools: [],
    });
    expect(snapshot.toolHintProfile.recommendedToolNames).toEqual(
      expect.arrayContaining(['write_file', 'shell.exec']),
    );
  });

  it('classifies inspection requests as inspection, not by the always-on selfmod intrinsic', () => {
    const snapshot = new NaturalCapabilityDiscoveryService().discover({
      text: 'analise o repositorio e resuma os arquivos principais',
      surface: 'cli',
      requestedTools: ['read_file'],
    });
    expect(snapshot.toolHintProfile.intentCategory).toBe('workspace-inspection');
  });

  it('still classifies genuine selfmod queries as selfmod-preview', () => {
    const snapshot = new NaturalCapabilityDiscoveryService().discover({
      text: 'improve Zavorth with selfmod.preview',
      surface: 'cli',
      requestedTools: [],
    });
    expect(snapshot.toolHintProfile.intentCategory).toBe('selfmod-preview');
  });
});
