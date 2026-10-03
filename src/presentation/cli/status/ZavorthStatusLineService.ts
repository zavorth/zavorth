import { getZavorthSettings } from '../ZavorthSettingsService.js';

export type ZavorthStatusLineSegment = {
  key: string;
  label: string;
  value: string;
  tone: 'brand' | 'info' | 'success' | 'warning' | 'danger' | 'muted';
};

export type ZavorthStatusLineSnapshot = {
  provider: string;
  model: string;
  mode: string;
  workspace: string;
  sessionId: string;
  activeRun: boolean;
  animationsEnabled: boolean;
  theme: string;
  segments: ZavorthStatusLineSegment[];
};

export type ZavorthStatusLineInput = {
  providerLabel?: string | null;
  modelLabel?: string | null;
  mode?: string | null;
  workspace?: string | null;
  sessionId?: string | null;
  activeRun?: boolean;
};

function shortenMiddle(value: string, max = 24): string {
  if (value.length <= max) return value;
  const half = Math.floor((max - 1) / 2);
  return `${value.slice(0, half)}…${value.slice(value.length - half)}`;
}

export function buildStatusLineSnapshot(input: ZavorthStatusLineInput): ZavorthStatusLineSnapshot {
  const settings = getZavorthSettings();
  const provider = input.providerLabel || 'no provider';
  const model = input.modelLabel || 'no model';
  const mode = input.mode || 'daily';
  const workspace = shortenMiddle(input.workspace || 'default');
  const sessionId = shortenMiddle(input.sessionId || 'default', 16);

  const segments: ZavorthStatusLineSegment[] = [
    { key: 'mode', label: 'mode', value: mode, tone: 'brand' },
    { key: 'provider', label: 'model', value: `${provider}/${model}`, tone: 'info' },
  ];
  if (input.activeRun) {
    segments.push({ key: 'run', label: 'run', value: 'active', tone: 'success' });
  }
  segments.push({ key: 'workspace', label: 'ws', value: workspace, tone: 'muted' });
  segments.push({ key: 'session', label: 'session', value: sessionId, tone: 'muted' });

  return {
    provider,
    model,
    mode,
    workspace,
    sessionId: input.sessionId || 'default',
    activeRun: Boolean(input.activeRun),
    animationsEnabled: settings.animationsEnabled,
    theme: settings.theme,
    segments,
  };
}