import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DiagnosticsSignal } from '../../../../contracts/core/DiagnosticsContract.js';

export type DiagnosticsArtifactRef = {
  artifactId: string;
  contentType: string;
  storageRef: string;
};

export class OpenTelemetryJsonExportAdapter {
  public readonly adapterId = 'otel-json-export';

  public async export(input: {
    artifactDir: string;
    scope: string;
    signals: DiagnosticsSignal[];
    generatedAt: string;
  }): Promise<DiagnosticsArtifactRef> {
    await fs.promises.mkdir(input.artifactDir, { recursive: true });
    const artifactId = `diagnostics.otel.${input.scope}.${randomUUID()}`;
    const storageRef = path.join(input.artifactDir, `${artifactId}.json`);
    await fs.promises.writeFile(
      storageRef,
      JSON.stringify({
        resourceSpans: [{
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'zavorth' } },
              { key: 'zavorth.scope', value: { stringValue: input.scope } },
            ],
          },
          scopeSpans: [{
            scope: {
              name: 'zavorth.intent-model0.diagnostics',
            },
            spans: input.signals.map((signal) => ({
              traceId: this.hashLike(`${signal.name}:${signal.observedAt}`).padEnd(32, '0').slice(0, 32),
              spanId: this.hashLike(signal.name).padEnd(16, '0').slice(0, 16),
              name: signal.name,
              kind: signal.kind,
              startTimeUnixNano: `${Date.parse(signal.observedAt) * 1_000_000}`,
              endTimeUnixNano: `${Date.parse(input.generatedAt) * 1_000_000}`,
              attributes: Object.entries(signal.attributes).map(([key, value]) => ({
                key,
                value: { stringValue: String(value) },
              })),
            })),
          }],
        }],
        metrics: input.signals
          .filter((signal) => signal.kind === 'metric')
          .map((signal) => ({
            name: signal.name,
            unit: signal.unit,
            value: signal.value,
            observedAt: signal.observedAt,
          })),
        generatedAt: input.generatedAt,
        secretValuesSerialized: false,
      }, null, 2),
      'utf8',
    );
    return {
      artifactId,
      contentType: 'application/json',
      storageRef,
    };
  }

  private hashLike(value: string): string {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
    }
    return Math.abs(hash).toString(16);
  }
}

export class PrometheusTextScrapeAdapter {
  public readonly adapterId = 'prometheus-text-scrape';

  public render(signals: DiagnosticsSignal[]): string {
    const lines: string[] = [
      '# HELP zavorth_diagnostics_signal Zavorth diagnostics live signal',
      '# TYPE zavorth_diagnostics_signal gauge',
    ];
    for (const signal of signals.filter((entry) => entry.kind === 'metric' || entry.kind === 'health')) {
      const metricName = this.metricName(signal.name);
      const labels = Object.entries({
        kind: signal.kind,
        unit: signal.unit || '',
      })
        .map(([key, value]) => `${key}="${String(value).replace(/"/g, '\\"')}"`)
        .join(',');
      lines.push(`# HELP ${metricName} ${signal.name}`);
      lines.push(`# TYPE ${metricName} gauge`);
      lines.push(`${metricName}{${labels}} ${this.metricValue(signal.value)}`);
    }
    return `${lines.join('\n')}\n`;
  }

  public scrape(text: string): {
    ok: boolean;
    series: number;
    metricNames: string[];
  } {
    const metricNames = text.split(/\r?\n/)
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => line.split(/[{\s]/)[0])
      .filter(Boolean);
    return {
      ok: metricNames.length > 0,
      series: metricNames.length,
      metricNames,
    };
  }

  private metricName(value: string): string {
    return `zavorth_${value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
  }

  private metricValue(value: DiagnosticsSignal['value']): number {
    if (typeof value === 'number') return value;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === 'healthy') return 1;
    if (value === 'degraded') return 0.5;
    return 0;
  }
}

export interface OtlpLiveExportResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly exportedSpans: number;
  readonly endpoint: string;
}

export type OtlpHttpFetcher = (
  url: string,
  init: { readonly method: string; readonly headers: Record<string, string>; readonly body: string },
) => Promise<{ readonly ok: boolean; readonly status: number }>;

/**
 * Live OTLP/HTTP JSON exporter pushing structured resourceSpans directly to
 * an OpenTelemetry collector endpoint with configurable headers and fetcher.
 */
export class OtlpHttpLiveExporterAdapter {
  public readonly adapterId = 'otlp-http-live-exporter';
  private readonly endpoint: string;
  private readonly headers: Readonly<Record<string, string>>;
  private readonly fetcher: OtlpHttpFetcher;

  constructor(options: {
    readonly endpoint: string;
    readonly headers?: Readonly<Record<string, string>>;
    readonly fetcher?: OtlpHttpFetcher;
  }) {
    this.endpoint = options.endpoint;
    this.headers = options.headers ?? {};
    this.fetcher =
      options.fetcher ??
      (async (url, init) => {
        const res = await fetch(url, init);
        return { ok: res.ok, status: res.status };
      });
  }

  public async exportLive(input: {
    readonly scope: string;
    readonly signals: readonly DiagnosticsSignal[];
    readonly generatedAt: string;
  }): Promise<OtlpLiveExportResult> {
    const payload = {
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'zavorth' } },
              { key: 'zavorth.scope', value: { stringValue: input.scope } },
            ],
          },
          scopeSpans: [
            {
              scope: { name: 'zavorth.otlp.live' },
              spans: input.signals.map((signal, idx) => ({
                traceId: `${Date.parse(signal.observedAt).toString(16)}${idx}`.padEnd(32, '0').slice(0, 32),
                spanId: `${idx + 1}`.padEnd(16, '0').slice(0, 16),
                name: signal.name,
                kind: signal.kind,
                startTimeUnixNano: `${Date.parse(signal.observedAt) * 1_000_000}`,
                endTimeUnixNano: `${Date.parse(input.generatedAt) * 1_000_000}`,
                attributes: Object.entries(signal.attributes).map(([key, value]) => ({
                  key,
                  value: { stringValue: String(value) },
                })),
              })),
            },
          ],
        },
      ],
    };

    const res = await this.fetcher(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...this.headers,
      },
      body: JSON.stringify(payload),
    });

    return {
      ok: res.ok,
      statusCode: res.status,
      exportedSpans: input.signals.length,
      endpoint: this.endpoint,
    };
  }
}

/**
 * Instantiates a live OTLP/HTTP exporter when an endpoint is configured;
 * returns `null` when unconfigured so telemetry stays opt-in.
 */
export function createOtlpLiveExporterIfConfigured(
  config: Readonly<{ endpoint?: string | null; headers?: Readonly<Record<string, string>> }> = {},
): OtlpHttpLiveExporterAdapter | null {
  const endpoint = String(config.endpoint ?? '').trim();
  if (!endpoint) {
    return null;
  }
  return new OtlpHttpLiveExporterAdapter({
    endpoint,
    headers: config.headers,
  });
}
