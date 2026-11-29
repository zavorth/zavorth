export type WebAppPolishCheckStatus = 'pass' | 'warn' | 'fail';
export type WebAppPolishAsset = 'html' | 'script' | 'styles' | 'package';

export type WebAppPolishRequirementSpec = {
  id: string;
  title: string;
  asset: WebAppPolishAsset;
  requiredMarkers: string[];
  reason: string;
};

export type WebAppPolishCheck = {
  id: string;
  title: string;
  status: WebAppPolishCheckStatus;
  reason: string;
  asset: WebAppPolishAsset;
  evidence?: string[];
};

export type WebAppPolishSnapshot = {
  gate: 'web-app-polish';
  surface: 'web-app-polish';
  generatedAt: string;
  status: 'ready' | 'attention' | 'blocked';
  summary: {
    ok: boolean;
    passed: number;
    warnings: number;
    failed: number;
    requirements: number;
  };
  requirements: WebAppPolishRequirementSpec[];
  checks: WebAppPolishCheck[];
  contracts: string[];
  commands: {
    inspect: string;
    json: string;
    gate: string;
    webQa: string;
  };
  nextRecommendedGate: {
    stage?: string;
    gate: 'artifact-replay';
    title: string;
    reason: string;
  };
};

/**
 * Requirements are expressed against the dashboard that actually ships at
 * assets/zavorth-control. Every marker below was verified present in the built
 * bundle; nothing is pinned from the retired web-console shell.
 */
export const WEB_APP_POLISH_REQUIREMENTS: WebAppPolishRequirementSpec[] = [
  {
    id: 'canonical-control-entry',
    title: 'canonical /zavorthControl entry',
    asset: 'html',
    requiredMarkers: [
      'id="core-frame"',
      'id="bridge"',
      'id="bridge-path"',
      'id="sector-terminal"',
    ],
    reason:
      'the served dashboard shell must be the canonical surface: it renders its own frame, exposes its bridge state, and keeps the operator terminal sector. The retired web-console shell and /app and /classic are not part of the public surface.',
  },
  {
    id: 'product-command-palette',
    title: 'keyboard-first product navigation',
    asset: 'html',
    requiredMarkers: [
      'id="cmd-palette"',
      'id="cmd-input"',
      'id="search-trigger"',
      'id="export-chat-trigger"',
    ],
    reason: 'the operator reaches commands, search, and export without hunting aliases in the DOM.',
  },
  {
    id: 'operator-cockpit',
    title: 'operator approval read',
    asset: 'html',
    requiredMarkers: [
      'id="trust-rail"',
      'id="trust-pending-rail"',
      'id="trust-diff-rail"',
      'id="approval-context-banner"',
      'id="session-trust-score"',
    ],
    reason: 'the operator gets a fast read of approvals, diffs, and trust before opening details.',
  },
  {
    id: 'session-workspace',
    title: 'session operational workspace',
    asset: 'html',
    requiredMarkers: [
      'id="sector-sessions"',
      'id="artifact-pane"',
      'id="neural-stream"',
      'id="new-session-trigger"',
    ],
    reason: 'sessions, artifacts, and the live agent stream must appear together in one workspace.',
  },
  {
    id: 'operator-terminal',
    title: 'operator terminal and composer',
    asset: 'html',
    requiredMarkers: [
      'id="terminal-view"',
      'id="compose-input"',
      'id="send-btn"',
      'id="compose-settings-panel"',
    ],
    reason: 'the operator terminal must compose, configure, and send without leaving the dashboard.',
  },
  {
    id: 'operational-mesh-sectors',
    title: 'channels, agents, skills, and nodes',
    asset: 'html',
    requiredMarkers: [
      'id="sector-channels"',
      'id="sector-agents"',
      'id="sector-skills"',
      'id="sector-nodes"',
    ],
    reason: 'the operational mesh must be reachable as first-class sectors, not hidden behind one page.',
  },
  {
    id: 'control-session-lifecycle',
    title: 'renewable control session instead of a stored token',
    asset: 'script',
    requiredMarkers: [
      'requestControlSession',
      'renewControlSession',
      'closeControlSession',
      'ensureControlSession',
      'scrubLegacyTokenFromLocation',
    ],
    reason:
      'the dashboard authenticates through the renewable control-session cookie and scrubs a legacy token from the URL; it must never hold a reusable credential in browser storage.',
  },
  {
    id: 'realtime-refresh-loop',
    title: 'realtime updates without manual reload',
    asset: 'script',
    requiredMarkers: [
      'emitDashboardEvents',
      'markRealtimeConnected',
      'scheduleRealtimeReconnect',
      'dashboardEventFromRealtimeEvent',
      'closeRealtimeTransport',
    ],
    reason: 'the shell must stream live state and reconnect on its own instead of requiring a refresh.',
  },
  {
    id: 'interactive-actions',
    title: 'safe interactive actions',
    asset: 'script',
    requiredMarkers: [
      'getOverlayShade',
      'markOverlayOpened',
      'addAttachmentFiles',
      'buildSentAttachmentCards',
      'updateSendAffordance',
    ],
    reason: 'overlays, attachments, and send affordance must be interactive rather than inert markup.',
  },
  {
    id: 'responsive-scannable-layout',
    title: 'responsive and scannable layout',
    asset: 'styles',
    requiredMarkers: [
      'grid-template-columns: repeat(auto-fit',
      '.core-frame',
      '.trust-rail',
      '@media (max-width: 640px)',
      'flex-wrap: wrap',
    ],
    reason: 'the shell frame, the approval rail, and their cards must remain readable on desktop and mobile.',
  },
];

export const WEB_APP_POLISH_PACKAGE_SCRIPTS = [
  'web-surface:check',
  'test:web:qa',
  'test:web:smoke',
  'qa:web-app-polish',
] as const;

export const WEB_APP_POLISH_CONTRACTS = [
  'The canonical web entry is /zavorthControl, served from assets/zavorth-control; /app, /classic, and the retired web-console shell are not part of the public surface.',
  'The dashboard authenticates through the renewable control-session cookie; no reusable token is published to the browser renderer.',
  'Approvals, diffs, artifacts, and the live agent stream must be in the same operational workspace.',
  'Channels, agents, skills, and nodes are first-class sectors of the dashboard.',
  'Web app polish gate validates the shipped static source and does not start a persistent server.',
];