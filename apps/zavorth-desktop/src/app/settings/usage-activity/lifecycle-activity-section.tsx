import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { fetchLifecycleActivity } from '@/api/lifecycle-activity';
import type { LifecycleActivityData } from './lifecycle-types';

const REFRESH_INTERVAL_MS = 15_000;
const MAX_VISIBLE_EVENTS = 15;

const EVENT_PAYLOAD_KEYS = ['namespace', 'proposalId', 'subsystemId', 'entityId', 'grantId'] as const;

function summarizeEventPayload(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null) {
    return '';
  }
  const record = payload as Record<string, unknown>;
  for (const key of EVENT_PAYLOAD_KEYS) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  return '';
}

function formatOccurredAt(occurredAt: string, locale: string): string {
  const parsed = new Date(occurredAt);
  if (Number.isNaN(parsed.getTime())) {
    return occurredAt;
  }
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(parsed);
}

function formatRefreshStatus(
  copy: { neverRefreshed: string; refreshedAgo: (seconds: number) => string },
  lastUpdatedMs: number | null,
): string {
  if (lastUpdatedMs === null) {
    return copy.neverRefreshed;
  }
  const seconds = Math.max(0, Math.round((Date.now() - lastUpdatedMs) / 1000));
  return copy.refreshedAgo(seconds);
}

export function LifecycleActivitySection(): React.ReactElement {
  const { locale, t } = useI18n();
  const copy = t.settings.lifecycleActivity;
  const [data, setData] = useState<LifecycleActivityData | null>(null);
  const [connecting, setConnecting] = useState(true);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const snapshot = await fetchLifecycleActivity();
    if (snapshot) {
      setData(snapshot);
      setLastUpdatedMs(Date.now());
      setConnecting(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => {
      void refresh();
    }, REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(interval);
    };
  }, [refresh]);

  const events = data ? data.events.slice(-MAX_VISIBLE_EVENTS).reverse() : [];
  const grants = data ? data.activeGrants : [];

  return (
    <div className="mt-10 rounded-xl border border-white/8 bg-[#17181c] p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#ededed]">{copy.title}</h3>
          <p className="mt-0.5 text-[12.5px] text-[#9a9ca3]">{copy.subtitle}</p>
        </div>
        <span className="text-[11.5px] text-[#9a9ca3]" data-testid="lifecycle-refresh-status">
          {connecting ? copy.connecting : formatRefreshStatus(copy, lastUpdatedMs)}
        </span>
      </div>

      <div className="mt-4">
        <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#7d8087]">{copy.grantsTitle}</h4>
        {grants.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {grants.map((grant) => (
              <span
                key={grant.grantId}
                className="rounded-md border border-[#10b981]/35 bg-[#10b981]/10 px-2 py-0.5 text-[11.5px] text-[#a7f3d0]"
                title={`${grant.namespace} · ${grant.grantedAt}`}
              >
                {grant.namespace} · {grant.scope}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-[12.5px] text-[#9a9ca3]">{connecting ? copy.connecting : copy.grantsEmpty}</p>
        )}
      </div>

      <div className="mt-4">
        <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#7d8087]">{copy.eventsTitle}</h4>
        {events.length > 0 ? (
          <ul className="mt-2 divide-y divide-white/5">
            {events.map((entry, index) => (
              <li
                key={`${entry.occurredAt}-${entry.event}-${index}`}
                className="flex items-center gap-3 py-1.5"
              >
                <span className="shrink-0 text-[11.5px] tabular-nums text-[#7d8087]">
                  {formatOccurredAt(entry.occurredAt, locale)}
                </span>
                <span className="shrink-0 rounded-md bg-[#26272c] px-2 py-0.5 text-[11.5px] font-medium text-[#c7cbd1]">
                  {entry.event}
                </span>
                <span className="truncate text-[12.5px] text-[#9a9ca3]">{summarizeEventPayload(entry.payload)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[12.5px] text-[#9a9ca3]">{connecting ? copy.connecting : copy.empty}</p>
        )}
      </div>
    </div>
  );
}
