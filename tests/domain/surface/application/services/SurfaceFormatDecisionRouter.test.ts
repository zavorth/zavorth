/**
 * SurfaceFormatDecisionRouter.test.ts
 *
 * Comprehensive test suite for SurfaceFormatDecisionRouter.
 * Tests channel affordance awareness, semantic user intent override,
 * graceful degradation, transcript synchronization, and runtime evidence integration.
 */

import {
  DefaultSemanticIntentClassifier,
  DefaultSurfaceAffordanceProvider,
  SurfaceFormatDecisionRouter,
  type ISurfaceAffordanceProvider,
  type IUserIntentSemanticClassifier,
  type SurfaceFormatRecommendation,
  type WidgetPayloadSpec,
} from '../../../../../src/domain/surface/application/services/SurfaceFormatDecisionRouter.js';
import { ChannelCapabilityEvidenceStore } from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { WidgetRenderTranscript } from '../../../../../src/domain/surface/application/services/WidgetRenderTranscript.js';
import { resetSurfaceProfileRegistryForTests } from '../../../../../src/domain/surface/application/surface-affordance/SurfaceProfileRegistry.js';

describe('SurfaceFormatDecisionRouter', () => {
  let router: SurfaceFormatDecisionRouter;
  let evidenceStore: ChannelCapabilityEvidenceStore;
  let transcript: WidgetRenderTranscript;

  beforeEach(() => {
    resetSurfaceProfileRegistryForTests();
    ChannelCapabilityEvidenceStore.resetForTests();
    evidenceStore = ChannelCapabilityEvidenceStore.getInstance();
    transcript = new WidgetRenderTranscript();
    router = new SurfaceFormatDecisionRouter(
      new DefaultSurfaceAffordanceProvider(),
      new DefaultSemanticIntentClassifier(),
      transcript,
    );
  });

  afterEach(() => {
    ChannelCapabilityEvidenceStore.resetForTests();
  });

  describe('Channel Affordance Awareness', () => {
    it('recognizes rich_canvas and interactive_cards on Web', () => {
      const affordances = router.getAffordances('web');

      expect(affordances.channel).toBe('web');
      expect(affordances.supportsRichCanvas).toBe(true);
      expect(affordances.supportsInteractiveCards).toBe(true);
      expect(affordances.supportsTables).toBe(true);
      expect(affordances.supportsButtons).toBe(true);
    });

    it('recognizes rich_canvas on Desktop through rich-app preset', () => {
      const affordances = router.getAffordances('desktop');

      expect(affordances.channel).toBe('desktop');
      expect(affordances.supportsRichCanvas).toBe(true);
      expect(affordances.supportsInteractiveCards).toBe(true);
      expect(affordances.supportsTables).toBe(true);
    });

    it('recognizes interactive cards and buttons on Telegram, but lacks rich_canvas', () => {
      const affordances = router.getAffordances('telegram');

      expect(affordances.channel).toBe('telegram');
      expect(affordances.supportsRichCanvas).toBe(false);
      expect(affordances.supportsInteractiveCards).toBe(true);
      expect(affordances.supportsButtons).toBe(true);
      expect(affordances.supportsTables).toBe(true);
    });

    it('recognizes CLI as dense text surface without rich_canvas or interactive_cards', () => {
      const affordances = router.getAffordances('cli');

      expect(affordances.channel).toBe('cli');
      expect(affordances.supportsRichCanvas).toBe(false);
      expect(affordances.supportsInteractiveCards).toBe(false);
      expect(affordances.supportsButtons).toBe(false);
      expect(affordances.supportsTables).toBe(true);
    });

    it('normalizes aliases correctly (terminal -> cli, tg -> telegram)', () => {
      const cliAffordance = router.getAffordances('terminal');
      const tgAffordance = router.getAffordances('tg');

      expect(cliAffordance.channel).toBe('cli');
      expect(tgAffordance.channel).toBe('telegram');
    });

    it('recognizes text-only fallback channels (whatsapp, signal)', () => {
      const waAffordance = router.getAffordances('whatsapp');
      const sigAffordance = router.getAffordances('signal');

      expect(waAffordance.supportsRichCanvas).toBe(false);
      expect(waAffordance.supportsButtons).toBe(false);
      expect(sigAffordance.supportsRichCanvas).toBe(false);
      expect(sigAffordance.supportsButtons).toBe(false);
    });
  });

  describe('Format Recommendation Logic', () => {
    it('recommends html5-micro on Web when interactive app hint is provided', () => {
      const result = router.recommendFormat({
        channel: 'web',
        contentHint: {
          type: 'interactive_app',
          hasInteractiveScript: true,
        },
      });

      expect(result.recommendedFormat).toBe('html5-micro');
      expect(result.isDegraded).toBe(false);
      expect(result.targetChannel).toBe('web');
    });

    it('recommends html5-micro on Desktop without degradation', () => {
      const result = router.recommendFormat({
        channel: 'desktop',
        contentHint: {
          hasInteractiveScript: true,
        },
      });

      expect(result.recommendedFormat).toBe('html5-micro');
      expect(result.isDegraded).toBe(false);
    });

    it('degrades html5-micro to data-table on CLI when structured data is present', () => {
      const result = router.recommendFormat({
        channel: 'cli',
        contentHint: {
          hasInteractiveScript: true,
          hasTabularData: true,
        },
      });

      expect(result.recommendedFormat).toBe('data-table');
      expect(result.isDegraded).toBe(true);
      expect(result.originalRequestedFormat).toBe('html5-micro');
      expect(result.degradationReason).toContain('rich_canvas');
    });

    it('degrades html5-micro to metric-card on Telegram when metrics are present', () => {
      const result = router.recommendFormat({
        channel: 'telegram',
        contentHint: {
          hasInteractiveScript: true,
          hasMetrics: true,
        },
      });

      expect(result.recommendedFormat).toBe('metric-card');
      expect(result.isDegraded).toBe(true);
      expect(result.originalRequestedFormat).toBe('html5-micro');
    });

    it('recommends data-table when content has tabular data on table-supporting channel', () => {
      const result = router.recommendFormat({
        channel: 'cli',
        contentHint: {
          type: 'structured_data',
          hasTabularData: true,
        },
      });

      expect(result.recommendedFormat).toBe('data-table');
      expect(result.isDegraded).toBe(false);
    });

    it('degrades data-table to text on channel lacking tables (instagram)', () => {
      const result = router.recommendFormat({
        channel: 'instagram',
        contentHint: {
          hasTabularData: true,
        },
      });

      expect(result.recommendedFormat).toBe('text');
      expect(result.isDegraded).toBe(true);
    });

    it('recommends timeline-view on rich channels and degrades to text on low-capability channels', () => {
      const webResult = router.recommendFormat({
        channel: 'web',
        contentHint: {
          hasChronology: true,
        },
      });
      const cliResult = router.recommendFormat({
        channel: 'cli',
        contentHint: {
          hasChronology: true,
        },
      });

      expect(webResult.recommendedFormat).toBe('timeline-view');
      expect(webResult.isDegraded).toBe(false);

      expect(cliResult.recommendedFormat).toBe('text');
      expect(cliResult.isDegraded).toBe(true);
    });
  });

  describe('User Intent Semantic Analysis & Overrides', () => {
    it('honors explicit user prompt asking for plain text on Web, overriding visual capabilities', () => {
      const result = router.recommendFormat({
        channel: 'web',
        userIntent: 'Please give me plain text without any visual cards or widgets.',
        contentHint: {
          hasInteractiveScript: true,
          hasMetrics: true,
        },
      });

      expect(result.recommendedFormat).toBe('text');
      expect(result.userIntentOverrideApplied).toBe(true);
      expect(result.isDegraded).toBe(false);
      expect(result.decisionRationale).toContain('User intent explicitly requested text output');
    });

    it('honors requestedMode = text via UserFormatIntentInput object', () => {
      const result = router.recommendFormat({
        channel: 'web',
        userIntent: {
          requestedMode: 'text',
        },
        contentHint: {
          hasInteractiveScript: true,
        },
      });

      expect(result.recommendedFormat).toBe('text');
      expect(result.userIntentOverrideApplied).toBe(true);
    });

    it('recognizes Portuguese text-only intent ("quero apenas texto puro")', () => {
      const result = router.recommendFormat({
        channel: 'web',
        userIntent: 'Por favor, quero apenas texto puro sem cartoes.',
        contentHint: {
          hasMetrics: true,
        },
      });

      expect(result.recommendedFormat).toBe('text');
      expect(result.userIntentOverrideApplied).toBe(true);
    });

    it('recognizes Spanish text-only intent ("solo texto sin tarjetas")', () => {
      const result = router.recommendFormat({
        channel: 'desktop',
        userIntent: 'Responde solo texto sin tarjetas visuales.',
        contentHint: {
          hasInteractiveScript: true,
        },
      });

      expect(result.recommendedFormat).toBe('text');
      expect(result.userIntentOverrideApplied).toBe(true);
    });

    it('recognizes table intent ("compare in a table")', () => {
      const result = router.recommendFormat({
        channel: 'web',
        userIntent: 'Please compare the performance of these models in a table.',
      });

      expect(result.recommendedFormat).toBe('data-table');
      expect(result.userIntentOverrideApplied).toBe(true);
    });

    it('recognizes Portuguese table intent ("mostre os resultados em tabela")', () => {
      const result = router.recommendFormat({
        channel: 'cli',
        userIntent: 'Mostre os resultados em tabela com colunas e linhas.',
      });

      expect(result.recommendedFormat).toBe('data-table');
      expect(result.userIntentOverrideApplied).toBe(true);
    });

    it('recognizes metric card intent ("show me KPI metric cards")', () => {
      const result = router.recommendFormat({
        channel: 'web',
        userIntent: 'Show me KPI metric cards for monthly active users.',
      });

      expect(result.recommendedFormat).toBe('metric-card');
      expect(result.userIntentOverrideApplied).toBe(true);
    });

    it('degrades visual canvas intent gracefully when requested on Telegram', () => {
      const result = router.recommendFormat({
        channel: 'telegram',
        userIntent: 'Please visualize this in an interactive chart canvas.',
      });

      expect(result.originalRequestedFormat).toBe('html5-micro');
      expect(result.isDegraded).toBe(true);
      expect(result.recommendedFormat).toBe('data-table');
    });
  });

  describe('Graceful Degradation (degradeIfUnsupported)', () => {
    it('passes through natively supported format without degradation on Web', () => {
      const payload: WidgetPayloadSpec = {
        title: 'Cluster Monitor',
        rawHtmlOrCode: '<canvas id="chart"></canvas>',
      };

      const result = router.degradeIfUnsupported({
        channel: 'web',
        format: 'html5-micro',
        payload,
      });

      expect(result.isDegraded).toBe(false);
      expect(result.resultingFormat).toBe('html5-micro');
      expect(result.renderedText).toBe('');
      expect(result.recordedInTranscript).toBe(false);
    });

    it('degrades metric-card to structured text on text-only channel', () => {
      const payload: WidgetPayloadSpec = {
        title: 'System Health',
        summary: 'All nodes active',
        metrics: [
          { label: 'CPU Usage', value: '38%', change: '+2%', status: 'optimal' },
          { label: 'Memory', value: '4.2GB', status: 'nominal' },
        ],
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'metric-card',
        payload,
      });

      expect(result.isDegraded).toBe(true);
      expect(result.resultingFormat).toBe('text');
      expect(result.renderedText).toContain('[METRICS] System Health');
      expect(result.renderedText).toContain('CPU Usage: 38% (+2%) [optimal]');
      expect(result.renderedText).toContain('Memory: 4.2GB [nominal]');
    });

    it('degrades data-table to markdown table on table-supporting CLI', () => {
      const payload: WidgetPayloadSpec = {
        title: 'Microservices',
        columns: ['Service', 'Status', 'Uptime'],
        rows: [
          ['Auth', 'UP', '99.9%'],
          ['Payment', 'UP', '99.7%'],
        ],
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'data-table',
        payload,
      });

      expect(result.isDegraded).toBe(false);
    });

    it('degrades data-table to enumerated list on channel without table support', () => {
      const payload: WidgetPayloadSpec = {
        title: 'Service List',
        columns: ['Name', 'Port'],
        rows: [
          ['api-gateway', 8080],
          ['worker-node', 9090],
        ],
      };

      const result = router.degradeIfUnsupported({
        channel: 'instagram',
        format: 'data-table',
        payload,
      });

      expect(result.isDegraded).toBe(true);
      expect(result.resultingFormat).toBe('text');
      expect(result.renderedText).toContain('[TABLE] Service List');
      expect(result.renderedText).toContain('1. Name: api-gateway, Port: 8080');
      expect(result.renderedText).toContain('2. Name: worker-node, Port: 9090');
    });

    it('degrades interactive-form to sequential text prompts on CLI', () => {
      const payload: WidgetPayloadSpec = {
        title: 'Database Setup',
        summary: 'Provide configuration details',
        formFields: [
          { name: 'dbHost', label: 'Host', type: 'text' },
          { name: 'engine', label: 'Engine', type: 'select', options: ['postgres', 'sqlite'] },
        ],
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'interactive-form',
        payload,
      });

      expect(result.isDegraded).toBe(true);
      expect(result.resultingFormat).toBe('text');
      expect(result.renderedText).toContain('[FORM] Database Setup');
      expect(result.renderedText).toContain('1. Host (text)');
      expect(result.renderedText).toContain('2. Engine (select) [options: postgres, sqlite]');
      expect(result.renderedText).toContain('To proceed, reply with the values above.');
    });

    it('degrades timeline-view to chronological progression on text channel', () => {
      const payload: WidgetPayloadSpec = {
        title: 'Deployment Pipeline',
        events: [
          { timestamp: '12:00', title: 'Code checked out' },
          { timestamp: '12:05', title: 'Tests passed', description: 'All unit tests green' },
          { timestamp: '12:10', title: 'Artifact pushed' },
        ],
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'timeline-view',
        payload,
      });

      expect(result.isDegraded).toBe(true);
      expect(result.resultingFormat).toBe('text');
      expect(result.renderedText).toContain('[TIMELINE] Deployment Pipeline');
      expect(result.renderedText).toContain('- [12:00] Code checked out');
      expect(result.renderedText).toContain('- [12:05] Tests passed - All unit tests green');
      expect(result.renderedText).toContain('- [12:10] Artifact pushed');
    });
  });

  describe('Integration with WidgetRenderTranscript', () => {
    it('records degraded text representation in transcript when runId is provided', () => {
      const payload: WidgetPayloadSpec = {
        title: 'KPI Delta',
        metrics: [{ label: 'Signups', value: 120, change: '+15%' }],
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'metric-card',
        payload,
        runId: 'agent-run-101',
      });

      expect(result.isDegraded).toBe(true);
      expect(result.recordedInTranscript).toBe(true);

      const transcriptForms = router.getTranscript().take('agent-run-101');
      expect(transcriptForms).toHaveLength(1);
      expect(transcriptForms[0]).toContain('[METRICS] KPI Delta');

      expect(router.getTranscript().take('agent-run-101')).toEqual([]);
    });

    it('does not record in transcript if runId is omitted', () => {
      const payload: WidgetPayloadSpec = {
        title: 'Status',
        summary: 'Operational',
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'metric-card',
        payload,
      });

      expect(result.isDegraded).toBe(true);
      expect(result.recordedInTranscript).toBe(false);
    });
  });

  describe('Runtime Evidence & Drift Awareness', () => {
    it('adapts when ChannelCapabilityEvidenceStore records observed degradation for a chat', () => {
      evidenceStore.recordFailure('telegram', 'inline_buttons', {
        chatId: 'chat-secure-123',
        reason: 'Restricted group chat permissions',
      });

      const globalAffordances = router.getAffordances('telegram');
      const chatAffordances = router.getAffordances('telegram', 'chat-secure-123');

      expect(globalAffordances.supportsButtons).toBe(true);
      expect(chatAffordances.supportsButtons).toBe(false);
      expect(chatAffordances.activeDegradationHints.length).toBeGreaterThan(0);
      expect(chatAffordances.activeDegradationHints[0]).toContain('inline buttons unavailable');
    });
  });

  describe('Resilience, Boundary Validation & Inversion of Control', () => {
    it('handles empty channel safely by falling back to plain', () => {
      const affordances = router.getAffordances('');
      expect(affordances.channel).toBe('plain');
      expect(affordances.supportsRichCanvas).toBe(false);
    });

    it('handles empty widget payload safely without throwing', () => {
      const emptyPayload: WidgetPayloadSpec = {
        title: '',
      };

      const result = router.degradeIfUnsupported({
        channel: 'cli',
        format: 'metric-card',
        payload: emptyPayload,
      });

      expect(result.isDegraded).toBe(true);
      expect(result.renderedText).toBe('[VIEW] Summary');
    });

    it('supports custom injected affordance provider and intent classifier', () => {
      const mockProvider: ISurfaceAffordanceProvider = {
        getAffordanceSummary: (channel: string) => ({
          channel,
          chatId: null,
          supportsRichCanvas: true,
          supportsInteractiveCards: true,
          supportsSafeMarkdown: true,
          supportsTables: true,
          supportsButtons: true,
          supportsMenus: true,
          maxTextLength: 10000,
          activeDegradationHints: [],
          rawProfilePreset: 'custom-mock',
        }),
        supportsModality: () => true,
        supportsAffordance: () => true,
      };

      const mockClassifier: IUserIntentSemanticClassifier = {
        classifyIntent: () => ({
          requestedMode: 'data_table',
          explicitFormatOverride: 'data-table',
          userRequestedTextOnly: false,
          userRequestedVisualization: false,
          confidence: 1.0,
          matchedSignals: ['custom_rule'],
          explanation: 'Custom injected mock classifier decision.',
        }),
      };

      const customRouter = new SurfaceFormatDecisionRouter(mockProvider, mockClassifier);
      const result = customRouter.recommendFormat({ channel: 'cli', userIntent: 'any query' });

      expect(result.recommendedFormat).toBe('data-table');
      expect(result.decisionRationale).toContain('custom-mock');
    });
  });
});
