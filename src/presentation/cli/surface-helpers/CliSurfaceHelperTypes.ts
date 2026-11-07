/**
 * CLI surface snapshot contracts.
 *
 * Public snapshot types shared by the CLI surface formatting modules:
 * help pages, chat welcome, context, gateway and plane renderers.
 * Pure type declarations — no runtime behavior lives here.
 */

import type { ZavorthCliFlags } from '../ZavorthCliContract.js';

export type CliHelpSnapshot = {
  surface: 'zavorth-cli';
  topic:
    | 'root'
    | 'home'
    | 'hud'
    | 'hatch'
    | 'quickstart'
    | 'constitution'
    | 'disk'
    | 'branch'
    | 'commit'
    | 'pr'
    | 'review'
    | 'acp'
    | 'start'
    | 'demo'
    | 'connectors'
    | 'onboard'
    | 'go'
    | 'zavorthControl'
    | 'chat'
    | 'run'
    | 'continue'
    | 'status'
    | 'doctor'
    | 'templates'
    | 'missions'
    | 'receipts'
    | 'advanced'
    | 'ops'
    | 'sessions'
    | 'nodes'
    | 'reference';
  title: string;
  summary: string;
  sections: Array<{
    title: string;
    entries: Array<{
      command?: string;
      summary: string;
    }>;
  }>;
  notesTitle?: string;
  notes: string[];
};

export type CliHelpTopic = CliHelpSnapshot['topic'];
export type CliHelpPage = Omit<CliHelpSnapshot, 'surface'>;

export type CliContextSnapshot = {
  surface: 'zavorth-cli';
  userId: string;
  platform: ZavorthCliFlags['platform'];
  chatId: string;
  sessionId: string;
  workspace: string;
  workspaceHint: string | null;
  historyFile: string;
  notes: string[];
};

export type CliChatWelcomeSnapshot = {
  surface: 'zavorth-cli';
  title: string;
  summary: string;
  sections: Array<{
    title: string;
    entries: Array<{
      command?: string;
      summary: string;
    }>;
  }>;
  notesTitle?: string;
  notes: string[];
};

export type CliDomainsSnapshot = {
  generatedAt: string;
  summary: {
    total: number;
    initialized: number;
    pending: number;
  };
  domains: Array<{
    id: string;
    label: string;
    initialized: boolean;
    initializedAt: string | null;
    summary?: string;
    metrics?: Record<string, unknown>;
  }>;
};

export type CliStatusSnapshot = {
  generatedAt: string;
  headline: string;
  nextAction: {
    label: string;
    command: string;
    reason: string;
  } | null;
  brief: {
    posture: string;
    headline: string;
  } | null;
  cockpit: {
    status: string;
    headline: string;
    topAlert: string | null;
  } | null;
  gateway: {
    channelsReady: number;
    channelsTotal: number;
    runtimeModesReady: number;
    securityPosture: string;
  } | null;
  domains: {
    total: number;
    initialized: number;
    pending: number;
  } | null;
  platform: {
    plugins: number;
    skills: number;
    mcps: number;
    collections: number;
    recipes: number;
    syncSummary: string | null;
  } | null;
  sessions: {
    total: number;
    historyItems: number;
    pendingPermissions: number;
    sendReady: boolean;
    spawnReady: boolean;
  } | null;
  nodes: {
    total: number;
    paired: number;
    online: number;
    queued: number;
    staleQueued: number;
  } | null;
  transports: {
    status: string;
    healthy: number;
    total: number;
    stale: boolean;
    summary: string | null;
    recommendedAction: string | null;
  } | null;
  llm?: {
    provider: string;
    model: string;
  } | null;
  memoryMetrics?: {
    total: number;
    episodic: number;
    semantic: number;
    procedural: number;
    pressure: string;
  } | null;
  taskOs?: {
    total: number;
    active: number;
    awaitingPermission: number;
  } | null;
  resident?: {
    status: 'live-resident' | 'local' | 'hibernated' | 'not-installed';
    provider: string | null;
    pid: number | null;
    verifiedHeartbeat: boolean;
    details: string;
  } | null;
};
