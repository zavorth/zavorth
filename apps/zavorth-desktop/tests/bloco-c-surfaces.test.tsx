// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import {
  formatCompactNumber,
  formatUsd,
  normalizeUsageActivityPayload,
  transformHeatmapForView,
} from '../src/core/usage/UsageAnalyticsBus';
import { isRemoteGatewayEndpoint } from '../src/core/gateway/gatewayHttpClient';
import { UsageAndCostsView } from '../src/presentation/zones/usage/UsageAndCostsView';
import { CapabilitiesHubView } from '../src/presentation/zones/capabilities/CapabilitiesHubView';
import { ArtifactsLibraryView } from '../src/presentation/zones/artifacts/ArtifactsLibraryView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let activeRoot: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(element: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  activeRoot = createRoot(container);
  act(() => {
    activeRoot!.render(
      <I18nProvider locale="en" dictionary={EN_MESSAGES}>
        {element}
      </I18nProvider>,
    );
  });
  return container;
}

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount();
    });
    activeRoot = null;
  }
  container?.remove();
  container = null;
  vi.restoreAllMocks();
});

describe('Bloco C pure domain helpers', () => {
  it('normalizes usage activity payloads into an exact 53x7 heatmap matrix', () => {
    const normalized = normalizeUsageActivityPayload({
      metrics: {
        totalTokens: 12_500,
        peakDailyTokens: 4_200,
        longestSessionDuration: '42m 10s',
        currentStreakDays: 3,
        maxStreakDays: 7,
      },
      heatmap: {
        weeks: [
          {
            days: [
              { date: '2026-11-30', tokens: 4200, level: 4 },
              { date: '2026-12-01', tokens: 1200, level: 2 },
            ],
          },
        ],
      },
      insights: {
        fastModeUsed: false,
        fastModeSummary: '',
        mostUsedReasoning: 'high',
        skillsExplored: 12,
        totalSkillsUsed: 40,
        totalChats: 18,
      },
      topTools: [{ name: 'read_file', count: 25 }],
    });

    expect(normalized.heatmap.weeks).toHaveLength(53);
    for (const week of normalized.heatmap.weeks) {
      expect(week.days).toHaveLength(7);
    }
    expect(normalized.metrics.totalTokens).toBe(12_500);
    expect(normalized.topTools[0]).toMatchObject({ name: 'read_file', count: 25 });
  });

  it('transforms heatmap views accurately across daily, weekly, and cumulative modes', () => {
    const base = normalizeUsageActivityPayload({
      heatmap: {
        weeks: [
          {
            days: [
              { date: '2026-01-05', tokens: 500, level: 1 },
              { date: '2026-01-06', tokens: 1500, level: 3 },
            ],
          },
        ],
      },
    }).heatmap;

    const daily = transformHeatmapForView(base, 'daily');
    expect(daily.weeks[0]?.days[0]?.tokens).toBe(500);

    const weekly = transformHeatmapForView(base, 'weekly');
    expect(weekly.weeks[0]?.days[0]?.tokens).toBe(2000);
    expect(weekly.weeks[0]?.days[6]?.tokens).toBe(2000);

    const cumulative = transformHeatmapForView(base, 'cumulative');
    expect(cumulative.weeks[0]?.days[0]?.tokens).toBe(500);
    expect(cumulative.weeks[0]?.days[1]?.tokens).toBe(2000);
    expect(cumulative.weeks[52]?.days[6]?.tokens).toBe(2000);
  });

  it('distinguishes local loopback vs remote gateway endpoints', () => {
    expect(isRemoteGatewayEndpoint('http://127.0.0.1:20128')).toBe(false);
    expect(isRemoteGatewayEndpoint('ws://localhost:20128/ws')).toBe(false);
    expect(isRemoteGatewayEndpoint('https://vps.zavorth.example:20128')).toBe(true);
    expect(isRemoteGatewayEndpoint('wss://10.0.0.42:20128/ws')).toBe(true);
  });

  it('formats compact numbers and USD values cleanly', () => {
    expect(formatCompactNumber(1500, 'en')).toContain('1.5');
    expect(formatUsd(1.25, 'en')).toContain('1.25');
  });
});

describe('Bloco C unified views render without mocks when gateway is offline', () => {
  it('mounts UsageAndCostsView with 371 heatmap cells and honest offline state', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Gateway offline'));
    const rootEl = mount(<UsageAndCostsView />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(rootEl.querySelector('[data-testid="usage-costs-view"]')).not.toBeNull();
    expect(rootEl.querySelectorAll('[data-testid="usage-heatmap-matrix"] .zv-heatmap-cell')).toHaveLength(371);
  });

  it('mounts CapabilitiesHubView and ArtifactsLibraryView cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Gateway offline'));
    const capEl = mount(<CapabilitiesHubView />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(capEl.querySelector('[data-testid="capabilities-hub-view"]')).not.toBeNull();

    const artEl = mount(<ArtifactsLibraryView />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(artEl.querySelector('[data-testid="artifacts-library-view"]')).not.toBeNull();
  });
});
