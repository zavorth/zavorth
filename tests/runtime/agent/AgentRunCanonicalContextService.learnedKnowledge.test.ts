import { jest } from '@jest/globals';
import type { AgentRunCanonicalContextCorrelation } from '../../../src/domain/execution/infrastructure/agent/AgentRunCanonicalContextService';
import { AgentRunCanonicalContextService } from '../../../src/domain/execution/infrastructure/agent/AgentRunCanonicalContextService';;
import type { UniversalAgentRequest } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type {
  LearnedKnowledgePack,
  LearnedKnowledgePlaneService,
} from '../../../src/domain/memory/learned-knowledge/index.js';

describe('AgentRunCanonicalContextService with Learned Knowledge Plane', () => {
  const correlation: AgentRunCanonicalContextCorrelation = {
    traceId: 'trace-test-1',
    sessionId: 'session-test-1',
  };

  it('injects learned knowledge pack into memoryPrompt when enabled and userMessage is provided', () => {
    const mockPack: LearnedKnowledgePack = {
      version: 'learned-knowledge-pack/1',
      generatedAt: new Date().toISOString(),
      userId: 'test-user',
      userMessage: 'what did we say about database migration?',
      intent: { workflows: 1, conversation: 1, 'about-you': 1, knowledge: 1 },
      hits: [
        {
          pillar: 'conversation',
          sourceId: 'turn-123',
          title: 'Database migration discussion',
          snippet: 'We decided on SQLite FTS5 for session continuum.',
          score: 85,
          trust: 'local-continuum',
        },
      ],
      injectBlock: '<untrusted-learned-knowledge>\n## Prior chat\nWe decided on SQLite FTS5 for session continuum.\n</untrusted-learned-knowledge>',
      budget: {
        tokenBudget: 1200,
        estimatedTokens: 30,
        truncated: false,
      },
      pillarsQueried: ['workflows', 'conversation', 'about-you', 'knowledge'],
      safety: {
        untrustedContext: true,
        noToolAuthority: true,
        secretsRedacted: true,
        noKeywordIntentRouting: true,
      },
    };

    const mockService = {
      buildPack: jest.fn().mockReturnValue(mockPack),
    } as unknown as LearnedKnowledgePlaneService;

    const contextService = new AgentRunCanonicalContextService({
      learnedKnowledgePlaneService: mockService,
    });

    const request: UniversalAgentRequest = {
      id: 'req-1',
      text: 'what did we say about database migration?',
      userId: 'test-user',
      channel: 'telegram',
      workspace: '/workspace/test',
    };

    const result = contextService.buildMetadata(request, correlation);

    expect(mockService.buildPack).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'test-user',
        userMessage: 'what did we say about database migration?',
        surface: 'telegram',
        projectRoot: '/workspace/test',
      }),
    );

    expect(result.canonicalContext.memoryPrompt).toContain('<untrusted-learned-knowledge>');
    expect(result.canonicalContext.memoryPrompt).toContain('We decided on SQLite FTS5 for session continuum.');
    expect(result.canonicalContext.profile.depth).toBe('cold');
    expect(result.canonicalContext.profile.includeCold).toBe(true);

    const summary = result.metadata.canonicalContextSummary as Record<string, unknown>;
    expect(summary.hasMemoryPrompt).toBe(true);

    const coldContext = result.metadata.coldContext as Record<string, unknown>;
    expect(coldContext.learnedKnowledgePackSummary).toEqual(
      expect.objectContaining({
        version: 'learned-knowledge-pack/1',
        hitCount: 1,
        tokenEstimate: 30,
        truncated: false,
      }),
    );
  });

  it('gracefully degrades when no userMessage is provided', () => {
    const mockService = {
      buildPack: jest.fn(),
    } as unknown as LearnedKnowledgePlaneService;

    const contextService = new AgentRunCanonicalContextService({
      learnedKnowledgePlaneService: mockService,
    });

    const request: UniversalAgentRequest = {
      id: 'req-2',
      text: '',
      userId: 'test-user',
      channel: 'desktop',
    };

    const result = contextService.buildMetadata(request, correlation);

    expect(mockService.buildPack).not.toHaveBeenCalled();
    expect(result.canonicalContext.memoryPrompt).toBeNull();
  });

  it('preserves existing memoryPrompt alongside learned knowledge inject', () => {
    const mockPack: LearnedKnowledgePack = {
      version: 'learned-knowledge-pack/1',
      generatedAt: new Date().toISOString(),
      userId: 'test-user',
      userMessage: 'hello',
      intent: { workflows: 1, conversation: 1, 'about-you': 1, knowledge: 1 },
      hits: [],
      injectBlock: '<untrusted-learned-knowledge>recalled fact</untrusted-learned-knowledge>',
      budget: { tokenBudget: 1200, estimatedTokens: 10, truncated: false },
      pillarsQueried: ['workflows', 'conversation', 'about-you', 'knowledge'],
      safety: {
        untrustedContext: true,
        noToolAuthority: true,
        secretsRedacted: true,
        noKeywordIntentRouting: true,
      },
    };

    const mockService = {
      buildPack: jest.fn().mockReturnValue(mockPack),
    } as unknown as LearnedKnowledgePlaneService;

    const contextService = new AgentRunCanonicalContextService({
      learnedKnowledgePlaneService: mockService,
    });

    const request: UniversalAgentRequest = {
      id: 'req-3',
      text: 'hello',
      userId: 'test-user',
      channel: 'voice',
      metadata: {
        memoryPrompt: 'Existing Mnemos cognitive instructions.',
      },
    };

    const result = contextService.buildMetadata(request, correlation);

    expect(result.canonicalContext.memoryPrompt).toContain('Existing Mnemos cognitive instructions.');
    expect(result.canonicalContext.memoryPrompt).toContain('<untrusted-learned-knowledge>recalled fact</untrusted-learned-knowledge>');
  });

  it('fails safely without throwing if LearnedKnowledgePlaneService throws', () => {
    const mockService = {
      buildPack: jest.fn().mockImplementation(() => {
        throw new Error('Database disk I/O error');
      }),
    } as unknown as LearnedKnowledgePlaneService;

    const contextService = new AgentRunCanonicalContextService({
      learnedKnowledgePlaneService: mockService,
    });

    const request: UniversalAgentRequest = {
      id: 'req-4',
      text: 'tell me about architecture',
      userId: 'test-user',
      channel: 'discord',
    };

    expect(() => {
      const result = contextService.buildMetadata(request, correlation);
      expect(result.canonicalContext.memoryPrompt).toBeNull();
    }).not.toThrow();
  });
});
