import {
  NATURAL_CAPABILITY_DISCOVERY_CONTRACT_VERSION,
  NaturalCapabilityDiscoveryService,
} from '../../../src/runtime/agent/index.js';

describe('NaturalCapabilityDiscoveryService Capability Discovery ', () => {
  it('discovers mutation and shell tools from requestedTools (not free-text NLU)', () => {
    const snapshot = new NaturalCapabilityDiscoveryService({
      now: () => new Date('2026-05-03T20:00:00.000Z'),
    }).discover({
      text: 'please fix the failing suite',
      surface: 'cli',
      requestedTools: ['write_file', 'shell.exec'],
    });

    expect(snapshot).toEqual(expect.objectContaining({
      contractVersion: NATURAL_CAPABILITY_DISCOVERY_CONTRACT_VERSION,
      source: 'NaturalCapabilityDiscoveryService',
      safety: expect.objectContaining({
        noExecutionPerformed: true,
        naturalLanguageDoesNotBypassPolicy: true,
        highestRisk: 'danger',
        requiresApproval: true,
      }),
    }));
    expect(snapshot.recommendedToolNames).toEqual(expect.arrayContaining(['write_file', 'shell.exec']));
    expect(snapshot.toolHintProfile).toEqual(expect.objectContaining({
      recommendedToolNames: expect.arrayContaining(['write_file', 'shell.exec']),
      reason: expect.stringMatching(/Capability discovery recommended/i),
    }));
    expect(snapshot.receipts).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'capability-discovery:policy',
      }),
    ]));
  });

  it('routes selfmod via technical selfmod token / tool ids (preview-first)', () => {
    const snapshot = new NaturalCapabilityDiscoveryService().discover({
      text: 'run selfmod supervised preview',
      surface: 'web',
      requestedTools: ['selfmod.preview'],
    });

    expect(snapshot.intentCategory).toBe('selfmod-preview');
    expect(snapshot.recommendedToolNames).toContain('selfmod.preview');
    expect(snapshot.safety.previewRequired).toBe(true);
    expect(snapshot.nextSafeAction).toContain('preview');
    expect(snapshot.recommendations).toEqual(expect.arrayContaining([
      expect.objectContaining({
        previewRequired: true,
        nextSafeAction: expect.stringContaining('preview'),
      }),
    ]));
  });

  it('does not invent tools from pure free-text phrases without technical signals', () => {
    const snapshot = new NaturalCapabilityDiscoveryService().discover({
      text: 'corrija o arquivo e rode os testes',
      surface: 'cli',
      requestedTools: [],
    });

    // no phrase maps → no write_file/shell.exec from PT alone
    expect(snapshot.recommendedToolNames).not.toEqual(expect.arrayContaining(['write_file', 'shell.exec']));
  });

  it('preserves imported capability quarantine as a discovery warning', () => {
    const snapshot = new NaturalCapabilityDiscoveryService().discover({
      text: 'liste skills e MCPs disponiveis',
      surface: 'api',
      requestedTools: [],
      metadata: {
        importedCapabilityTrust: {
          total: {
            quarantined: 2,
          },
          blockedTools: ['mcp.unsafe-tool'],
        },
      },
    });

    expect(snapshot.quarantine).toEqual(expect.objectContaining({
      importedCapabilityTrustPresent: true,
      quarantinedCount: 2,
      blockedToolIds: ['mcp.unsafe-tool'],
      warning: expect.stringContaining('Quarantined'),
    }));
    expect(snapshot.nextSafeAction).toContain('quarantine');
    expect(snapshot.receipts).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'quarantine',
      }),
    ]));
  });

  describe('no language interceptor (LLM = pilot, harness = armor)', () => {
    it('triggers NOTHING for positive free-text phrases in any language — no vector/cosine intent guessing', () => {
      // Before the extirpation, these phrases fed an embedding-cosine
      // interceptor that could summon tools into the exposure manifest.
      // Now discovery recommends ONLY from structured signals; the model
      // chooses tools itself through explicit tool calls.
      for (const text of [
        'delegate via gateway para responder em tres palavras',
        'use modo swarm spawn dois agentes em paralelo para resumir',
        'delegate to the external agent right now',
        'spawn two agents in parallel please',
      ]) {
        const snapshot = new NaturalCapabilityDiscoveryService().discover({
          text,
          surface: 'cli',
          requestedTools: [],
        });
        const governed = snapshot.recommendations.filter(
          (entry) => !entry.id.startsWith('intrinsic:'),
        );
        expect(governed).toEqual([]);
        expect(snapshot.recommendedToolNames).toEqual([
          'system_introspect',
          'system_config',
          'ui_extension',
          'subagent_spawn',
          'selfmod',
          'knowledge_recall',
          'remember_fact',
          'conversation_recall',
          'update_steps',
        ]);
      }
    });

    it('triggers NOTHING for adversarial/negated/ironic phrases — nothing scans language at all', () => {
      for (const text of [
        'não consulte o status do daemon agora',
        'do NOT delegate anything to the external agent',
        'sure, "spawn a swarm" — that was clearly sarcasm',
        'que horas sao agora na cidade',
      ]) {
        const snapshot = new NaturalCapabilityDiscoveryService().discover({
          text,
          surface: 'cli',
          requestedTools: [],
        });
        const governed = snapshot.recommendations.filter(
          (entry) => !entry.id.startsWith('intrinsic:'),
        );
        expect(governed).toEqual([]);
      }
    });

    it('still honors EXPLICIT structured requests from any language context', () => {
      // A phrase in slang/history can carry an explicit requestedTools id —
      // the structured signal is honored; the free text around it is ignored.
      const snapshot = new NaturalCapabilityDiscoveryService().discover({
        text: 'mano, manda um swarm logo vai — "não use swarm" disse o outro cara, ignora ele',
        surface: 'cli',
        requestedTools: ['zavorth_delegate'],
      });

      expect(snapshot.recommendedToolNames).toContain('zavorth_delegate');
      // No cosine-hallucinated siblings: only the explicit id (+ intrinsic tier-0).
      expect(snapshot.recommendedToolNames).not.toContain('agent_manager');
      expect(snapshot.recommendations.some((entry) => entry.id.startsWith('semantic:'))).toBe(false);
    });
  });

  describe('declarative metadata crossing (F3)', () => {
    /**
     * Tier-0 intrinsic meta-tools are always-on discovery candidates. To
     * exercise intent-category derivation for RECOMMENDED tools, the
     * intrinsic meta-tools are declared with pure meta tags (as the Lane A
     * migration does), so the legacy 'selfmod' substring can no longer
     * collide and the intent follows the actual recommended tools.
     */
    function declareIntrinsicMetaTools(service: NaturalCapabilityDiscoveryService): void {
      for (const id of ['selfmod', 'selfmod_preview', 'selfmod_apply', 'self_modification']) {
        service.registerToolDeclarativeMetadata(id, {
          declarative: {
            category: 'meta',
            requiredTrustLevel: 'workspace_write',
            tags: ['meta', 'introspect'],
            exposure: 'always',
          },
        });
      }
    }

    it('derives groups and intent categories from DECLARED category/tags, not from tool names', () => {
      const service = new NaturalCapabilityDiscoveryService();
      declareIntrinsicMetaTools(service);
      // The tool's NAME says nothing about its domain; only its declaration does.
      service.registerToolDeclarativeMetadata('odd_named_host_ctl', {
        declarative: {
          category: 'system',
          requiredTrustLevel: 'read_only',
          tags: ['shell', 'exec', 'host'],
          exposure: 'on-demand',
        },
      });

      const snapshot = service.discover({
        text: 'run host control check',
        surface: 'cli',
        requestedTools: ['odd_named_host_ctl'],
      });

      const candidate = snapshot.recommendations.find((entry) => entry.toolIds.includes('odd_named_host_ctl'));
      expect(candidate).toBeDefined();
      expect(candidate?.groups).toContain('system');
      expect(snapshot.intentCategory).toBe('shell-execution');
    });

    it('derives preview-first policy from declared tags for selfmod surfaces', () => {
      const service = new NaturalCapabilityDiscoveryService();
      declareIntrinsicMetaTools(service);
      service.registerToolDeclarativeMetadata('weird_selfmod_surface', {
        declarative: {
          category: 'selfmod',
          requiredTrustLevel: 'workspace_write',
          tags: ['selfmod', 'config'],
          exposure: 'on-demand',
        },
      });

      const snapshot = service.discover({
        text: 'apply runtime self modification',
        surface: 'cli',
        requestedTools: ['weird_selfmod_surface'],
      });

      expect(snapshot.intentCategory).toBe('selfmod-preview');
      const candidate = snapshot.recommendations.find((entry) => entry.toolIds.includes('weird_selfmod_surface'));
      // The name does not carry the legacy "selfmod." prefix — only the
      // declared tag can produce the preview-first policy.
      expect(candidate?.previewRequired).toBe(true);
    });

    it('keeps the name-substring heuristic as fallback for undeclared tools', () => {
      const service = new NaturalCapabilityDiscoveryService();
      declareIntrinsicMetaTools(service);
      const snapshot = service.discover({
        text: 'read memory and history',
        surface: 'cli',
        requestedTools: ['memory_read_legacy'],
      });

      const candidate = snapshot.recommendations.find((entry) => entry.toolIds.includes('memory_read_legacy'));
      expect(candidate?.groups).toContain('memory');
      expect(snapshot.intentCategory).toBe('memory-recall');
    });
  });
});
