import { clientLogger } from './clientLogger';

export function formatTime(isoString: string): string {
  try {
    return new Date(isoString).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch (error: unknown) {
    clientLogger.warn('[formatting] time formatting failed', error);
    return '-';
  }
}

export function formatDuration(ms: number): string {
  if (!ms) return '-';
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function formatDateTime(iso: string): string {
  try {
    const date = new Date(iso);
    return `${date.toLocaleDateString('en-US')}, ${date.toLocaleTimeString('en-US', { hour12: false })}`;
  } catch (error: unknown) {
    clientLogger.warn('[formatting] date formatting failed', error);
    return iso;
  }
}

export function maskSegment(value: string, start = 2, end = 2): string {
  if (!value) return '';
  if (value.length <= start + end) return `${value.slice(0, 1)}***`;
  return `${value.slice(0, start)}***${value.slice(-end)}`;
}

export function maskAccount(account: string): string {
  if (!account || account === '-') return '-';
  const atIndex = account.indexOf('@');
  if (atIndex > 3) return `${account.slice(0, 3)}***${account.slice(atIndex)}`;
  return account.length > 8 ? `${account.slice(0, 5)}***` : account;
}

export function formatApiKeyLabel(apiKeyName?: string, apiKeyId?: string): string {
  if (!apiKeyName && !apiKeyId) return '-';
  const displayName = apiKeyName || 'key';
  return apiKeyId ? `${displayName} (${maskSegment(apiKeyId, 4, 4)})` : displayName;
}

export function maskKey(key: string): string {
  if (!key || key.length < 8) return '***';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export function fmtCompact(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return new Intl.NumberFormat().format(value || 0);
}

export function fmtFull(value: number): string { return new Intl.NumberFormat().format(value || 0); }
export function fmtCost(value: number): string { return `$${(value || 0).toFixed(2)}`; }

export function truncateUrl(url: string, max = 50): string {
  if (!url) return '-';
  try {
    const parsed = new URL(url);
    const display = parsed.hostname + parsed.pathname;
    return display.length > max ? `${display.slice(0, max)}...` : display;
  } catch (error: unknown) {
    clientLogger.warn('[formatting] URL parsing failed', error);
    return url.length > max ? `${url.slice(0, max)}...` : url;
  }
}

export function safePercentage(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
