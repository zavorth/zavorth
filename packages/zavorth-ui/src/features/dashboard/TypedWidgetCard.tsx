import React from 'react';
import type { WidgetSpec } from './WidgetSpec';

export interface TypedWidgetCardProps {
  readonly spec: WidgetSpec;
  readonly updating?: boolean;
  readonly onRefresh?: () => void;
  readonly className?: string;
}

/**
 * Refined monochrome-first typed dashboard widget supporting all 12 canonical
 * kinds (`kpi`, `stats`, `goal`, `bars`, `rank`, `line`, `days`, `status`,
 * `funnel`, `share`, `list`, `text`) with crisp tabular typography and graceful
 * empty baselines.
 */
export const TypedWidgetCard: React.FC<TypedWidgetCardProps> = ({
  spec,
  updating = false,
  className = '',
}) => {
  const items = spec.data ?? [];
  const maxVal = items.reduce((acc, item) => Math.max(acc, Math.abs(item.value)), 1);

  return (
    <article
      data-testid={`typed-widget-${spec.id}`}
      data-widget-kind={spec.kind}
      data-updating={updating ? 'true' : 'false'}
      className={`rounded-2xl border border-zv-line bg-zv-raised p-4 shadow-zv-sm flex flex-col justify-between gap-3.5 transition-all ${
        updating ? 'ring-1 ring-zv-line-strong animate-pulse' : 'hover:border-zv-line-strong'
      } ${className}`}
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold tracking-tight text-zv-primary truncate">
          {spec.title}
        </h3>
        {updating && (
          <span className="h-2 w-2 rounded-full bg-zv-primary animate-ping shrink-0" aria-hidden="true" />
        )}
      </header>

      <div className="flex-1 flex flex-col justify-center gap-2 min-h-[76px]">
        {spec.kind === 'kpi' && (
          <div className="flex items-baseline gap-2.5">
            <span className="text-[30px] font-semibold tracking-tight leading-none text-zv-primary tabular-nums">
              {spec.value ?? '0'}
            </span>
            {spec.delta && (
              <span className="rounded-full bg-zv-sunken border border-zv-line-subtle px-2 py-0.5 text-[11px] font-medium text-zv-secondary tabular-nums">
                {spec.delta}
              </span>
            )}
          </div>
        )}

        {spec.kind === 'goal' && (() => {
          const current = spec.current ?? 0;
          const target = Math.max(1, spec.target ?? 100);
          const pct = Math.min(100, Math.max(0, Math.round((current / target) * 100)));
          return (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-[22px] font-semibold tracking-tight text-zv-primary tabular-nums">
                  {spec.value ?? `${pct}%`}
                </span>
                <span className="text-[11.5px] font-mono text-zv-muted tabular-nums">
                  {`${current} / ${target}`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zv-sunken overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${pct}%`,
                    background: 'var(--zv-alias-surface-inverse)',
                  }}
                />
              </div>
            </div>
          );
        })()}

        {(spec.kind === 'bars' || spec.kind === 'funnel' || spec.kind === 'share') && (
          items.length > 0 ? (
            <div className="flex flex-col gap-2">
              {items.slice(0, 6).map((item) => {
                const pct = Math.max(6, Math.round((Math.abs(item.value) / maxVal) * 100));
                return (
                  <div key={item.label} className="flex items-center gap-2.5 text-[12px]">
                    <span className="w-20 truncate text-zv-secondary font-medium">{item.label}</span>
                    <div className="flex-1 h-2 rounded-full bg-zv-sunken overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          background: 'var(--zv-alias-surface-inverse)',
                          opacity: 0.85,
                        }}
                      />
                    </div>
                    <span className="w-11 text-right font-mono text-[11.5px] text-zv-primary tabular-nums">
                      {item.formatted ?? item.value}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-2 opacity-40" aria-hidden="true">
              {[72, 48, 30].map((w) => (
                <div key={w} className="flex items-center gap-2.5">
                  <div className="h-2 w-14 rounded-full bg-zv-sunken" />
                  <div className="flex-1 h-2 rounded-full bg-zv-sunken overflow-hidden">
                    <div className="h-full rounded-full bg-zv-muted/40" style={{ width: `${w}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {spec.kind === 'line' && (
          <div className="w-full h-16 flex items-end gap-1.5 pt-2">
            {(items.length > 1 ? items : [
              { label: '1', value: 22 },
              { label: '2', value: 38 },
              { label: '3', value: 30 },
              { label: '4', value: 52 },
              { label: '5', value: 44 },
              { label: '6', value: 64 },
            ]).map((item) => {
              const localMax = items.length > 1 ? maxVal : 64;
              const h = Math.max(14, Math.round((Math.abs(item.value) / localMax) * 100));
              return (
                <div
                  key={item.label}
                  title={`${item.label}: ${item.formatted ?? item.value}`}
                  className="flex-1 rounded-t-md transition-all"
                  style={{
                    height: `${h}%`,
                    background: 'var(--zv-alias-surface-inverse)',
                    opacity: items.length > 1 ? 0.82 : 0.2,
                  }}
                />
              );
            })}
          </div>
        )}

        {spec.kind === 'days' && (
          <div className="grid grid-cols-7 gap-1.5">
            {(items.length > 0 ? items.slice(0, 21) : Array.from({ length: 14 }, (_, i) => ({ label: String(i), value: (i % 4) + 1 }))).map((item) => {
              const localMax = items.length > 0 ? maxVal : 4;
              const ratio = Math.min(1, Math.max(0.14, Math.abs(item.value) / localMax));
              return (
                <div
                  key={item.label}
                  title={`${item.label}: ${item.value}`}
                  className="h-4 rounded-[4px]"
                  style={{
                    background: 'var(--zv-alias-surface-inverse)',
                    opacity: items.length > 0 ? ratio : ratio * 0.3,
                  }}
                />
              );
            })}
          </div>
        )}

        {(spec.kind === 'stats' || spec.kind === 'rank' || spec.kind === 'status' || spec.kind === 'list') && (
          items.length > 0 ? (
            <div className="flex flex-col divide-y divide-zv-line-subtle">
              {items.slice(0, 8).map((item, idx) => (
                <div key={item.label} className="flex items-center justify-between gap-2 py-1.5 text-[12px]">
                  <span className="truncate text-zv-secondary">
                    {spec.kind === 'rank' ? `${idx + 1}. ${item.label}` : item.label}
                  </span>
                  <span className="font-mono text-zv-primary tabular-nums shrink-0">
                    {item.formatted ?? item.value}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2 opacity-40" aria-hidden="true">
              <div className="h-2.5 w-3/4 rounded-full bg-zv-sunken" />
              <div className="h-2.5 w-1/2 rounded-full bg-zv-sunken" />
            </div>
          )
        )}

        {spec.kind === 'text' && (
          <p className="m-0 text-[12.5px] leading-relaxed text-zv-secondary">
            {spec.body ?? spec.value ?? '—'}
          </p>
        )}
      </div>

      {spec.provenance && (
        <div
          data-testid={`typed-widget-provenance-${spec.id}`}
          data-provenance-basis={spec.provenance.basis}
          className={`flex flex-wrap items-center justify-between gap-2 border-t border-zv-line-subtle pt-2 text-[10.5px] leading-snug ${
            spec.provenance.basis === 'own-knowledge' ? 'text-zv-warning' : 'text-zv-muted'
          }`}
        >
          <span className="font-medium">
            {spec.provenance.basis === 'own-knowledge'
              ? 'Unverified estimate'
              : spec.provenance.basis === 'read'
                ? 'Verified source'
                : 'Provided data'}
            {spec.provenance.asOf ? ` · ${spec.provenance.asOf}` : ''}
          </span>
          {spec.provenance.sources && spec.provenance.sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {spec.provenance.sources.map((src) =>
                src.url ? (
                  <a
                    key={`${src.label}-${src.url}`}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border border-zv-line-subtle bg-zv-sunken px-2 py-0.5 text-[10px] text-zv-secondary hover:text-zv-primary transition-colors"
                  >
                    {src.label}
                  </a>
                ) : (
                  <span
                    key={src.label}
                    className="rounded-full border border-zv-line-subtle bg-zv-sunken px-2 py-0.5 text-[10px] text-zv-secondary"
                  >
                    {src.label}
                  </span>
                ),
              )}
            </div>
          )}
        </div>
      )}

      {spec.note && (
        <footer className="border-t border-zv-line-subtle pt-2 text-[11.5px] text-zv-muted leading-snug">
          {spec.note}
        </footer>
      )}
    </article>
  );
};
