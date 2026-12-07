import React, { useCallback, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconActivity,
  IconCpu,
  IconDeviceDesktop,
  IconRefresh,
  IconServer,
} from '@tabler/icons-react';
import { systemInfoStore, loadSystemInfo } from '@/core/settings/SettingsBus';
import { gatewayStatusStore } from '@/core/shell/LayoutBus';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

interface BrowserMemorySnapshot {
  readonly usedMb: number;
  readonly totalMb: number;
}

function readBrowserMemory(): BrowserMemorySnapshot | null {
  if (typeof performance === 'undefined') return null;
  const perf = performance as Performance & {
    readonly memory?: { readonly usedJSHeapSize: number; readonly jsHeapSizeLimit: number };
  };
  if (!perf.memory) return null;
  return {
    usedMb: Math.round(perf.memory.usedJSHeapSize / (1024 * 1024)),
    totalMb: Math.round(perf.memory.jsHeapSizeLimit / (1024 * 1024)),
  };
}

function formatPlatformName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('win')) return 'Windows';
  if (lower.includes('mac') || lower.includes('darwin')) return 'macOS';
  if (lower.includes('linux')) return 'Linux';
  return raw || 'Desktop';
}

export const MachineTelemetrySection: React.FC = () => {
  const t = useTranslator();

  const sysInfo = useStore(systemInfoStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [memory, setMemory] = useState<BrowserMemorySnapshot | null>(() => readBrowserMemory());

  const probeHost = useCallback(async () => {
    setIsProbing(true);
    setMemory(readBrowserMemory());
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const res = await fetchGatewayHttpJson<{ readonly ok?: boolean }>('/api/health');
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setLatencyMs(res.ok ? Math.max(1, Math.round(end - start)) : null);
    } catch {
      setLatencyMs(null);
    } finally {
      setIsProbing(false);
    }
  }, []);

  useEffect(() => {
    void loadSystemInfo();
    void probeHost();
  }, [probeHost]);

  const cpuCores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : null;

  const rawPlatform =
    sysInfo?.platform ||
    (typeof navigator !== 'undefined' ? navigator.platform || 'Desktop' : 'Desktop');
  const platformLabel = formatPlatformName(rawPlatform);
  const archLabel = sysInfo?.architecture || '';
  const isConnected = gatewayStatus.connected || latencyMs !== null;

  const heapPct =
    memory && memory.totalMb > 0
      ? Math.min(100, Math.max(2, Math.round((memory.usedMb / memory.totalMb) * 100)))
      : null;

  return (
    <section
      data-testid="machine-telemetry-section"
      className="mb-6 rounded-2xl border border-zv-line/80 bg-zv-raised/50 overflow-hidden"
    >
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-zv-line/60 bg-zv-surface/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zv-line/70 bg-zv-canvas text-zv-secondary">
            <IconServer size={14} stroke={1.7} />
          </div>
          <div className="min-w-0">
            <h3 className="m-0 text-[13px] font-semibold text-zv-primary leading-tight">
              {t('telemetry.machine.title')}
            </h3>
            <p className="m-0 text-[11px] text-zv-muted truncate">
              {t('telemetry.machine.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              isConnected
                ? 'border-zv-success/35 bg-zv-success-soft text-zv-success'
                : 'border-zv-line bg-zv-canvas text-zv-muted'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isConnected ? 'bg-zv-success-solid' : 'bg-zv-muted/60'
              }`}
            />
            <span>
              {isConnected ? t('telemetry.machine.connected') : t('telemetry.machine.offline')}
            </span>
          </span>

          <button
            type="button"
            onClick={() => void probeHost()}
            disabled={isProbing}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-zv-line/80 bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
          >
            <IconRefresh size={12} className={isProbing ? 'animate-spin' : ''} />
            <span>{t('telemetry.machine.probe')}</span>
          </button>
        </div>
      </div>

      {/* Structured 4-Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zv-line/60 bg-zv-canvas/60">
        {/* Platform & Arch */}
        <div className="px-4 py-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zv-muted">
            <IconDeviceDesktop size={13} stroke={1.6} />
            <span>{t('telemetry.machine.platform')}</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[14px] font-semibold tracking-tight text-zv-primary">
              {platformLabel}
            </span>
            {archLabel && (
              <span className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
                {archLabel}
              </span>
            )}
          </div>
          <p className="m-0 font-mono text-[10.5px] text-zv-muted truncate">
            {sysInfo?.appVersion
              ? `${t('telemetry.machine.version')} ${sysInfo.appVersion}`
              : rawPlatform}
          </p>
        </div>

        {/* CPU Cores */}
        <div className="px-4 py-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zv-muted">
            <IconCpu size={13} stroke={1.6} />
            <span>{t('telemetry.machine.cores')}</span>
          </div>
          <div className="text-[14px] font-semibold tracking-tight text-zv-primary zv-tabular">
            {cpuCores !== null ? `${cpuCores} vCPU` : '—'}
          </div>
          <p className="m-0 text-[10.5px] text-zv-muted truncate">
            {t('telemetry.machine.coresHeap')}
          </p>
        </div>

        {/* JS Heap Memory */}
        <div className="px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zv-muted">
            <span>{t('telemetry.machine.heap')}</span>
            {heapPct !== null && (
              <span className="font-mono text-[10px] text-zv-muted">{heapPct}%</span>
            )}
          </div>
          <div className="text-[14px] font-semibold tracking-tight text-zv-primary zv-tabular">
            {memory ? `${memory.usedMb} MB` : '—'}
          </div>
          {heapPct !== null ? (
            <div className="h-1 w-full rounded-full bg-zv-sunken overflow-hidden">
              <div
                className="h-full rounded-full bg-zv-accent-solid transition-all duration-300"
                style={{ width: `${heapPct}%` }}
              />
            </div>
          ) : (
            <p className="m-0 text-[10.5px] text-zv-muted">—</p>
          )}
        </div>

        {/* Gateway Latency & Endpoint */}
        <div className="px-4 py-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zv-muted">
            <IconActivity size={13} stroke={1.6} />
            <span>{t('telemetry.machine.latency')}</span>
          </div>
          <div className="text-[14px] font-semibold tracking-tight text-zv-primary font-mono zv-tabular">
            {latencyMs !== null ? `${latencyMs} ms` : '—'}
          </div>
          <p
            className="m-0 font-mono text-[10.5px] text-zv-muted truncate"
            title={gatewayStatus.url}
          >
            {gatewayStatus.url || t('telemetry.machine.host')}
          </p>
        </div>
      </div>
    </section>
  );
};
