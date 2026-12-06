import React, { useCallback, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useLocale } from '@zavorth/ui';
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

export const MachineTelemetrySection: React.FC = () => {
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));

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

  const platformLabel =
    sysInfo?.platform ||
    (typeof navigator !== 'undefined' ? navigator.platform || 'Desktop' : 'Desktop');

  const isConnected = gatewayStatus.state === 'connected';

  return (
    <section
      data-testid="machine-telemetry-section"
      className="mb-5 rounded-2xl border border-zv-line/65 bg-zv-surface/45 p-4"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <IconActivity size={14} className="text-zv-secondary" />
          <h3 className="m-0 text-[13px] font-semibold text-zv-primary">
            {isPt ? 'Telemetria da Máquina & Host' : 'Machine & Host Telemetry'}
          </h3>
        </div>

        <button
          type="button"
          onClick={() => void probeHost()}
          disabled={isProbing}
          className="inline-flex items-center gap-1 rounded-full border border-zv-line/60 bg-zv-canvas px-2.5 py-1 text-[11px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
        >
          <IconRefresh size={11} className={isProbing ? 'animate-spin' : ''} />
          <span>{isPt ? 'Medir' : 'Probe'}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-zv-line/50 bg-zv-canvas/80 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10.5px] text-zv-muted">
            <IconDeviceDesktop size={12} />
            <span>{isPt ? 'Sistema' : 'Platform'}</span>
          </div>
          <div className="mt-1 font-mono text-[12px] font-semibold text-zv-primary truncate">
            {platformLabel}
            {sysInfo?.arch ? ` · ${sysInfo.arch}` : ''}
          </div>
        </div>

        <div className="rounded-xl border border-zv-line/50 bg-zv-canvas/80 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10.5px] text-zv-muted">
            <IconCpu size={12} />
            <span>{isPt ? 'Núcleos / Memória' : 'Cores / Heap'}</span>
          </div>
          <div className="mt-1 font-mono text-[12px] font-semibold text-zv-primary truncate">
            {cpuCores ? `${cpuCores} cores` : '—'}
            {memory ? ` · ${memory.usedMb}MB` : ''}
          </div>
        </div>

        <div className="rounded-xl border border-zv-line/50 bg-zv-canvas/80 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10.5px] text-zv-muted">
            <IconServer size={12} />
            <span>Zavorth Host</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-zv-primary">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isConnected ? 'bg-zv-success-solid' : 'bg-zv-muted'
              }`}
            />
            <span className="truncate">
              {isConnected
                ? isPt
                  ? 'Conectado'
                  : 'Connected'
                : isPt
                ? 'Offline'
                : 'Offline'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zv-line/50 bg-zv-canvas/80 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10.5px] text-zv-muted">
            <IconActivity size={12} />
            <span>{isPt ? 'Latência / Versão' : 'Latency / Version'}</span>
          </div>
          <div className="mt-1 font-mono text-[12px] font-semibold text-zv-primary truncate">
            {latencyMs !== null ? `${latencyMs}ms` : '—'}
            {sysInfo?.appVersion ? ` · v${sysInfo.appVersion}` : ''}
          </div>
        </div>
      </div>
    </section>
  );
};
