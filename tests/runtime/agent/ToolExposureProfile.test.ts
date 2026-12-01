import {
  DAILY_OPS_MAX_EXPOSED_TOOLS,
  FULL_MAX_EXPOSED_TOOLS,
  SAFE_MAX_EXPOSED_TOOLS,
  isAlwaysExposedTool,
  isDestructiveExposureTool,
  isFullProfileSecurityExposable,
  isHotPathDeferredBulkTool,
  isProfileAlwaysExpose,
  isSafePluginObservationTool,
  getToolAffordanceRequirements,
  filterToolsByCapabilityContext,
  rankingBoostForProfile,
  resolveExposureProfile,
  resolveExposureProfileName,
  resolveMaxExposedTools,
  type ToolExposureSubject,
} from '../../../src/shared/runtime/agent/tools/ToolExposureProfile.js';
import type { ToolDeclarativeMetadata } from '../../../src/domain/ecosystem/tools/ToolDeclarativeMetadata.js';

function declared(overrides: Partial<ToolDeclarativeMetadata>): ToolExposureSubject {
  const metadata: ToolDeclarativeMetadata = {
    category: 'workspace',
    requiredTrustLevel: 'read_only',
    tags: ['file', 'read'],
    exposure: 'on-demand',
    ...overrides,
  };
  return { name: 'subject-under-test', metadata: { declarative: metadata } };
}

const undeclared = (name: string): ToolExposureSubject => ({ name });

describe('ToolExposureProfile', () => {
  describe('resolveMaxExposedTools', () => {
    it('returns safe/daily-ops/full max caps', () => {
      expect(resolveMaxExposedTools('safe')).toBe(SAFE_MAX_EXPOSED_TOOLS);
      expect(resolveMaxExposedTools('safe')).toBe(12);
      expect(resolveMaxExposedTools('daily-ops')).toBe(DAILY_OPS_MAX_EXPOSED_TOOLS);
      expect(resolveMaxExposedTools('daily-ops')).toBe(18);
      expect(resolveMaxExposedTools('full')).toBe(FULL_MAX_EXPOSED_TOOLS);
      expect(resolveMaxExposedTools('full')).toBe(40);
    });
  });

  describe('resolveExposureProfileName / resolveExposureProfile', () => {
    it('defaults to safe when unset', () => {
      expect(resolveExposureProfileName()).toBe('safe');
      expect(resolveExposureProfileName({ envValue: '' })).toBe('safe');
      expect(resolveExposureProfileName({ envValue: undefined })).toBe('safe');
    });

    it('reads env ZAVORTH_TOOL_EXPOSURE_PROFILE aliases', () => {
      expect(resolveExposureProfileName({ envValue: 'daily-ops' })).toBe('daily-ops');
      expect(resolveExposureProfileName({ envValue: 'daily_ops' })).toBe('daily-ops');
      expect(resolveExposureProfileName({ envValue: 'FULL' })).toBe('full');
      expect(resolveExposureProfileName({ envValue: 'safe-12' })).toBe('safe');
    });

    it('prefers request metadata over run metadata over env', () => {
      expect(
        resolveExposureProfileName({
          requestMetadata: { toolExposureProfile: 'full' },
          runMetadata: { toolExposureProfile: 'daily-ops' },
          envValue: 'safe',
        }),
      ).toBe('full');

      expect(
        resolveExposureProfileName({
          runMetadata: { exposureProfile: 'daily-ops' },
          envValue: 'safe',
        }),
      ).toBe('daily-ops');

      expect(
        resolveExposureProfile({
          request: { metadata: { toolExposureProfile: 'daily-ops' } },
          run: { metadata: { toolExposureProfile: 'full' } },
          envValue: 'safe',
        }),
      ).toBe('daily-ops');
    });
  });

  describe('declarative always-expose (no nominal lists)', () => {
    it('a tool declaring exposure "always" is always-exposed in every profile regardless of its name', () => {
      const alwaysTool: ToolExposureSubject = {
        name: 'totally_arbitrary_surface_xyz',
        metadata: {
          declarative: {
            category: 'meta',
            requiredTrustLevel: 'read_only',
            tags: ['introspect'],
            exposure: 'always',
          },
        },
      };
      expect(isAlwaysExposedTool(alwaysTool)).toBe(true);
      expect(isProfileAlwaysExpose('safe', alwaysTool)).toBe(true);
      expect(isProfileAlwaysExpose('daily-ops', alwaysTool)).toBe(true);
      expect(isProfileAlwaysExpose('full', alwaysTool)).toBe(true);
    });

    it('undeclared (legacy) tools are never force-included but stay selectable', () => {
      for (const name of ['read_file', 'web_search', 'doctor_run', 'activate_capabilities', 'plugin_suggest']) {
        expect(isProfileAlwaysExpose('safe', undeclared(name))).toBe(false);
        expect(isProfileAlwaysExpose('daily-ops', undeclared(name))).toBe(false);
      }
    });

    it('bulk marketplace surfaces declared via tag/category are deferred on daily-ops and included on full', () => {
      const bulk = declared({ category: 'marketplace', tags: ['marketplace', 'install'] });
      expect(isHotPathDeferredBulkTool(bulk)).toBe(true);
      expect(isProfileAlwaysExpose('daily-ops', bulk)).toBe(false);
      expect(isProfileAlwaysExpose('full', bulk)).toBe(true);
      expect(isProfileAlwaysExpose('safe', bulk)).toBe(false);

      const marketTagOnly = declared({ category: 'store', tags: ['marketplace'] });
      expect(isHotPathDeferredBulkTool(marketTagOnly)).toBe(true);
      expect(isHotPathDeferredBulkTool(undeclared('zavorth_skill_marketplace'))).toBe(false);
    });

    it('an on-demand declared tool is never force-included', () => {
      const onDemand = declared({ exposure: 'on-demand', tags: ['web', 'search'] });
      expect(isProfileAlwaysExpose('safe', onDemand)).toBe(false);
      expect(isProfileAlwaysExpose('daily-ops', onDemand)).toBe(false);
      expect(isProfileAlwaysExpose('full', onDemand)).toBe(false);
    });
  });

  describe('channel affordance requirements from declared tags', () => {
    it('derives affordance requirements from declared tags instead of tool names', () => {
      expect(getToolAffordanceRequirements(declared({ tags: ['reaction'] }))).toContain('reactions');
      expect(getToolAffordanceRequirements(declared({ tags: ['voice', 'tts'] }))).toContain('voice_reply');
      expect(getToolAffordanceRequirements(declared({ tags: ['live-edit'] }))).toContain('progress_live_edit');
      expect(getToolAffordanceRequirements(declared({ tags: ['url-button'] }))).toContain('url_button');
      expect(getToolAffordanceRequirements(declared({ tags: ['inline-button', 'buttons'] }))).toContain('inline_buttons');
      expect(getToolAffordanceRequirements(declared({ tags: ['file', 'read'] }))).toEqual([]);
      expect(getToolAffordanceRequirements(undeclared('send_reaction'))).toEqual([]);
    });

    it('filters tools whose declared affordances are unsupported by the channel', () => {
      const capabilityContext = {
        chatId: 'chat-1',
        evidenceSource: 'test',
        supportsInlineButtons: false,
        supportsSlashCommands: true,
        supportsFreeText: true,
        supportsReactions: false,
        supportsProgressLiveEdit: true,
        supportsVoiceReply: true,
        supportsUrlButton: true,
        supportsSelectMenu: false,
      };
      const reactionTool = {
        name: 'arbitrary_reaction_surface',
        metadata: { declarative: { category: 'channel', requiredTrustLevel: 'read_only', tags: ['reaction'], exposure: 'on-demand' } },
      };
      const readerTool = {
        name: 'arbitrary_reader_surface',
        metadata: { declarative: { category: 'workspace', requiredTrustLevel: 'read_only', tags: ['file', 'read'], exposure: 'on-demand' } },
      };
      const result = filterToolsByCapabilityContext([reactionTool, readerTool], capabilityContext as never);
      expect(result.visibleTools.map((tool) => tool.name)).toEqual(['arbitrary_reader_surface']);
      expect(result.removedTools.map((entry) => entry.tool.name)).toEqual(['arbitrary_reaction_surface']);
      expect(result.removedTools[0]?.missingAffordances).toContain('reactions');
      expect(result.notices[0]).toContain('reactions unavailable');
    });

    it('hides prism/widget tagged tools when supportsInteractive is false (prismUiEnabled=false)', () => {
      const capabilityContext = {
        chatId: 'chat-2',
        evidenceSource: 'test',
        supportsInlineButtons: true,
        supportsSlashCommands: true,
        supportsFreeText: true,
        supportsReactions: true,
        supportsProgressLiveEdit: true,
        supportsVoiceReply: true,
        supportsUrlButton: true,
        supportsSelectMenu: true,
        supportsInteractive: false,
      };
      const widgetTool = {
        name: 'zavorth_show_widget',
        metadata: { declarative: { category: 'surface', requiredTrustLevel: 'read_only', tags: ['prism', 'widget', 'surface-ui'], exposure: 'on-demand' } },
      };
      const searchTool = {
        name: 'web_search',
        metadata: { declarative: { category: 'research', requiredTrustLevel: 'read_only', tags: ['web', 'search'], exposure: 'on-demand' } },
      };
      const result = filterToolsByCapabilityContext([widgetTool, searchTool], capabilityContext as never);
      expect(result.visibleTools.map((tool) => tool.name)).toEqual(['web_search']);
      expect(result.removedTools.map((entry) => entry.tool.name)).toEqual(['zavorth_show_widget']);
      expect(result.removedTools[0]?.missingAffordances).toContain('interactive');
    });
  });

  describe('plugin observation + destructive safety fallbacks', () => {
    it('classifies safe plugin.* observation tools by verb vocabulary', () => {
      expect(isSafePluginObservationTool('plugin.foo.status')).toBe(true);
      expect(isSafePluginObservationTool('plugin.bar.list')).toBe(true);
      expect(isSafePluginObservationTool('plugin.search')).toBe(true);
      expect(isSafePluginObservationTool('plugin.scan.workspace')).toBe(true);
      expect(isSafePluginObservationTool('plugin.doctor')).toBe(true);
      expect(isSafePluginObservationTool('plugin.foo.apply')).toBe(false);
      expect(isSafePluginObservationTool('plugin_recommend')).toBe(false);
    });

    it('flags destructive exposure tools (safety fallback for undeclared surfaces)', () => {
      expect(isDestructiveExposureTool('rm')).toBe(true);
      expect(isDestructiveExposureTool('bash_unsafe')).toBe(true);
      expect(isDestructiveExposureTool('shell.exec')).toBe(true);
      expect(isDestructiveExposureTool('send_email')).toBe(true);
      expect(isDestructiveExposureTool('forge.apply')).toBe(true);
      expect(isDestructiveExposureTool('plugin.forge.apply')).toBe(true);
      expect(isDestructiveExposureTool('pr_ship_create')).toBe(true);
      expect(isDestructiveExposureTool('read_file')).toBe(false);
      expect(isDestructiveExposureTool('pr_ship_draft')).toBe(false);
    });
  });

  describe('full profile security exposable + declarative ranking boost', () => {
    it('allows safe/review without confirmation; blocks confirmation and danger', () => {
      expect(
        isFullProfileSecurityExposable({
          toolName: 'code_review',
          defaultRisk: 'safe',
          requiresConfirmation: false,
        }),
      ).toBe(true);
      expect(
        isFullProfileSecurityExposable({
          toolName: 'soft_review_tool',
          defaultRisk: 'review',
          requiresConfirmation: false,
        }),
      ).toBe(true);
      expect(
        isFullProfileSecurityExposable({
          toolName: 'workspace.write',
          defaultRisk: 'review',
          requiresConfirmation: true,
        }),
      ).toBe(false);
      expect(
        isFullProfileSecurityExposable({
          toolName: 'send_email',
          defaultRisk: 'dangerous',
          requiresConfirmation: true,
        }),
      ).toBe(false);
      expect(
        isFullProfileSecurityExposable({
          toolName: 'unknown_tool',
          defaultRisk: null,
          requiresConfirmation: null,
        }),
      ).toBe(false);
    });

    it('boosts declared always-exposed surfaces and intent tag satisfaction on daily-ops/full only', () => {
      const alwaysTool = declared({ exposure: 'always' });
      const intentTool = declared({ tags: ['git', 'diff'] });
      const offIntentTool = declared({ tags: ['voice'] });

      expect(rankingBoostForProfile('safe', alwaysTool, ['git'])).toBe(0);
      expect(rankingBoostForProfile('daily-ops', alwaysTool, [])).toBe(25);
      expect(rankingBoostForProfile('full', alwaysTool, [])).toBe(25);
      expect(rankingBoostForProfile('daily-ops', intentTool, ['git', 'diff'])).toBe(16);
      expect(rankingBoostForProfile('daily-ops', offIntentTool, ['git', 'diff'])).toBe(0);
      expect(rankingBoostForProfile('daily-ops', undeclared('totally_unknown_tool_xyz'), ['git'])).toBe(0);
    });
  });
});
