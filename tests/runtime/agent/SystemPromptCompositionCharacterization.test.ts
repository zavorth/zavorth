type ContextFile = {
  path: string;
  content: string;
  personalUser?: true;
};

type PreparedContextFile = {
  file: ContextFile;
};

type ContextFilesModule = {
  prepareContextFilesForPrompt: (files: readonly ContextFile[]) => PreparedContextFile[];
  buildProjectContextSection: (files: PreparedContextFile[]) => string[];
};

type PromptContribution = {
  stablePrefix?: string;
  sectionOverrides?: {
    interaction_style?: string;
  };
};

type Gpt5PromptOverlayModule = {
  resolveGpt5PromptOverlayMode: (
    config?: unknown,
    legacyPluginConfig?: Record<string, unknown>,
    params?: { providerId?: string },
  ) => 'friendly' | 'off';
  resolveGpt5SystemPromptContribution: (params: {
    providerId?: string;
    modelId?: string;
    legacyPluginConfig?: Record<string, unknown>;
  }) => PromptContribution | undefined;
};

type SystemPromptModule = {
  buildAgentSystemPrompt: (params: {
    workspaceDir: string;
    promptMode?: 'minimal' | 'full' | 'none';
    contextFiles?: ContextFile[];
    promptContribution?: PromptContribution & { dynamicSuffix?: string };
    toolNames?: string[];
    onRenderedCompositionEntries?: (entries: Array<Record<string, unknown>>) => void;
  }) => string;
};

let contextFilesModule: ContextFilesModule;
let gpt5PromptOverlayModule: Gpt5PromptOverlayModule;
let systemPromptModule: SystemPromptModule;

// mock-isolation: Channel catalogs are irrelevant to prompt policy and load the plugin runtime.
jest.mock('../../../apps/zavorth-cockpit/src/channels/ids.js', () => ({ CHANNEL_IDS: [] }));
// mock-isolation: Native channel approval discovery is outside prompt composition.
jest.mock('../../../apps/zavorth-cockpit/src/channels/plugins/native-approval-prompt.js', () => ({
  hasNativeApprovalPromptRuntimeCapability: () => false,
  isKnownNativeApprovalPromptChannel: () => false,
}));
// mock-isolation: Delivery channel discovery is outside prompt composition.
jest.mock('../../../apps/zavorth-cockpit/src/utils/message-channel.js', () => ({
  listDeliverableMessageChannels: () => [],
}));
// mock-isolation: Memory retrieval is external I/O; workspace files are explicit fixtures here.
jest.mock('../../../apps/zavorth-cockpit/src/plugins/memory-state.js', () => ({
  buildMemoryPromptSection: () => [],
}));
// mock-isolation: Delegation behavior has dedicated owner tests outside this policy fixture.
jest.mock('../../../apps/zavorth-cockpit/src/agents/delegation-guidance.js', () => ({
  buildSubagentPromptGuidance: () => ({
    inTurnCollectionGuidance: undefined,
    delegationSection: [],
  }),
}));
// mock-isolation: The fixture supplies already-scoped workspace files.
jest.mock('../../../apps/zavorth-cockpit/src/agents/project-memory-bootstrap.js', () => ({
  filterProjectScopedCuratedContextFiles: ({ contextFiles }: { contextFiles: ContextFile[] }) =>
    contextFiles,
}));
// mock-isolation: Messaging policy has dedicated owner tests and cold-loads channel schemas.
jest.mock('../../../apps/zavorth-cockpit/src/agents/system-prompt-messaging.js', () => ({
  buildAssistantOutputDirectivesSection: () => [],
  buildMessagingSection: () => [],
  resolveSilentReplyPromptMode: () => 'none',
}));
// mock-isolation: Tool discovery is not under test in this policy-only render.
jest.mock('../../../apps/zavorth-cockpit/src/agents/tool-prompt-guidance.js', () => ({
  listToolPromptGuidance: () => [],
}));
// mock-isolation: Session watching is external runtime state, not prompt policy.
jest.mock('../../../apps/zavorth-cockpit/src/agents/watched-sessions-prompt.js', () => ({
  buildWatchedSessionsPromptLines: () => [],
}));

beforeAll(async () => {
  // Runtime paths keep the root test typecheck outside the Cockpit program graph.
  const contextFilesPath = '../../../apps/zavorth-cockpit/src/agents/system-prompt-context-files.js';
  const gpt5PromptOverlayPath = '../../../apps/zavorth-cockpit/src/agents/gpt5-prompt-overlay.js';
  const systemPromptPath = '../../../apps/zavorth-cockpit/src/agents/system-prompt.js';
  const [contextFiles, gpt5PromptOverlay] = await Promise.all([
    import(contextFilesPath),
    import(gpt5PromptOverlayPath),
  ]);
  contextFilesModule = contextFiles as ContextFilesModule;
  gpt5PromptOverlayModule = gpt5PromptOverlay as Gpt5PromptOverlayModule;
  systemPromptModule = jest.requireActual(systemPromptPath) as SystemPromptModule;
});

describe('system prompt composition characterization', () => {
  it('keeps shared USER.md before the personal overlay and states the overlay precedence', () => {
    const files = contextFilesModule.prepareContextFilesForPrompt([
      { path: '/workspace/MEMORY.md', content: 'durable facts' },
      { path: '/workspace/USER.md', content: 'shared preferences' },
      {
        path: '/workspace/users/grey/USER.md',
        content: 'personal preferences',
        personalUser: true,
      },
      { path: '/workspace/SOUL.md', content: 'persona' },
    ]);

    expect(files.map(({ file }) => file.content)).toEqual([
      'persona',
      'shared preferences',
      'personal preferences',
      'durable facts',
    ]);

    const projectContext = contextFilesModule.buildProjectContextSection(files).join('\n');
    expect(projectContext).toContain('overrides conflicting shared preferences, not higher-priority rules');
    expect(projectContext.indexOf('shared preferences')).toBeLessThan(
      projectContext.indexOf('personal preferences'),
    );
  });

  it('retains the residual TOOLS.md ordering for context supplied outside the native loader', () => {
    const files = contextFilesModule.prepareContextFilesForPrompt([
      { path: '/workspace/BOOTSTRAP.md', content: 'bootstrap' },
      { path: '/workspace/TOOLS.md', content: 'tools' },
      { path: '/workspace/USER.md', content: 'user' },
    ]);

    expect(files.map(({ file }) => file.content)).toEqual(['user', 'tools', 'bootstrap']);
  });

  it('keeps provider execution guidance without overriding the workspace persona', () => {
    const defaultContribution = gpt5PromptOverlayModule.resolveGpt5SystemPromptContribution({
      providerId: 'openai',
      modelId: 'gpt-5.2',
    });
    const legacyFriendlyContribution = gpt5PromptOverlayModule.resolveGpt5SystemPromptContribution({
      providerId: 'openai',
      modelId: 'gpt-5.2',
      legacyPluginConfig: { personality: 'friendly' },
    });

    expect(defaultContribution?.sectionOverrides).toEqual({});
    expect(legacyFriendlyContribution?.sectionOverrides).toEqual({});
    expect(defaultContribution?.stablePrefix).toContain('<completion_contract>');
    expect(gpt5PromptOverlayModule.resolveGpt5PromptOverlayMode()).toBe('off');
  });

  it('keeps the behavior contract when the legacy overlay is off and skips other model families', () => {
    const contribution = gpt5PromptOverlayModule.resolveGpt5SystemPromptContribution({
      providerId: 'openai',
      modelId: 'gpt-5.2',
      legacyPluginConfig: { personality: 'off' },
    });

    expect(contribution?.sectionOverrides).toEqual({});
    expect(contribution?.stablePrefix).toContain('<completion_contract>');
    expect(
      gpt5PromptOverlayModule.resolveGpt5SystemPromptContribution({
        providerId: 'openai',
        modelId: 'gpt-4.1',
      }),
    ).toBeUndefined();
  });

  it('publishes declared core and provider lineage from the real renderer', () => {
    let entries: Array<Record<string, unknown>> = [];
    systemPromptModule.buildAgentSystemPrompt({
      workspaceDir: '/workspace',
      promptMode: 'full',
      contextFiles: [],
      toolNames: ['sessions_spawn'],
      promptContribution: {
        stablePrefix: 'provider stable private text',
        dynamicSuffix: 'provider dynamic private text',
        sectionOverrides: { interaction_style: 'provider interaction private text' },
      },
      onRenderedCompositionEntries: (observed) => {
        entries = observed;
      },
    });

    const bySource = new Map(entries.map((entry) => [entry.sourceId, entry]));
    expect(bySource.get('core.response_language')).toMatchObject({
      layer: 'core',
      cacheRegion: 'dynamic',
      disposition: 'injected',
      conflict: {
        key: 'response-language',
        outcome: 'winner',
        winnerSourceId: 'core.response_language',
      },
    });
    expect(bySource.get('core.delegation_policy')).toMatchObject({
      layer: 'core',
      disposition: 'excluded',
      conflict: {
        key: 'delegation',
        outcome: 'unknown',
      },
    });
    expect(bySource.get('provider.contribution.stable')).toMatchObject({
      layer: 'provider',
      cacheRegion: 'stable',
      disposition: 'injected',
    });
    expect(bySource.get('provider.contribution.dynamic')).toMatchObject({
      cacheRegion: 'dynamic',
      disposition: 'injected',
    });
    expect(bySource.get('provider.section.interaction_style')).toMatchObject({
      disposition: 'injected',
      conflict: {
        key: 'provider.section.interaction_style',
        outcome: 'winner',
        winnerSourceId: 'provider.section.interaction_style',
      },
    });
    expect(JSON.stringify(entries)).not.toContain('private text');
  });

  it('owns one dynamic response-language rule below the stable cache prefix', () => {
    const render = (dynamicSuffix: string) => {
      const prompt = systemPromptModule.buildAgentSystemPrompt({
        workspaceDir: '/workspace',
        promptMode: 'minimal',
        contextFiles: [
          {
            path: '/workspace/SOUL.md',
            content: 'Serious, direct, dryly ironic. Never fake-friendly.',
          },
          {
            path: '/workspace/USER.md',
            content: 'Name: Grey. UI locale: en-US.',
          },
        ],
        promptContribution: { dynamicSuffix },
      });
      const boundary = '\n<!-- ZAVORTH_CACHE_BOUNDARY -->\n';
      const boundaryIndex = prompt.indexOf(boundary);
      expect(boundaryIndex).toBeGreaterThan(-1);
      return {
        stablePrefix: prompt.slice(0, boundaryIndex),
        dynamicSuffix: prompt.slice(boundaryIndex + boundary.length),
      };
    };

    const firstTurn = render('First turn context');
    const nextTurn = render('Second turn context');
    const languageSections = nextTurn.dynamicSuffix.match(/## Response Language/gu) ?? [];

    expect(languageSections).toHaveLength(1);
    expect(nextTurn.dynamicSuffix).toContain('explicit language request');
    expect(nextTurn.dynamicSuffix).toContain("current user message's language");
    expect(nextTurn.dynamicSuffix).toContain('not fixed response-language overrides');
    expect(firstTurn.stablePrefix).toBe(nextTurn.stablePrefix);
    expect(firstTurn.stablePrefix).not.toContain('## Response Language');
    expect(firstTurn.dynamicSuffix).toContain('First turn context');
    expect(nextTurn.dynamicSuffix).toContain('Second turn context');
  });
});
