// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

import {
  companionPresetStore,
  companionRoamingStore,
  companionScaleStore,
} from '../src/core/settings/DomainRuntimeConsumers';
import { profilesRegistryStore } from '../src/core/shell/LayoutBus';
import { $desktopWidgets, upsertDesktopWidget } from '../src/core/prism/widgetsStore';
import { $workspaceLayout, closeRightPane } from '../src/core/workspace/workspaceLayoutStorage';
import { OperatorAccountPopover } from '../src/presentation/zones/sidebar/OperatorAccountPopover';
import { PetDexModal } from '../src/presentation/zones/sidebar/PetDexModal';
import {
  StandingGrantsPanel,
  loadStandingGrants,
  saveStandingGrants,
} from '../src/presentation/zones/settings/panels/StandingGrantsPanel';
import {
  VaultSettingsPanel,
  normalizeAllowedHost,
} from '../src/presentation/zones/settings/panels/VaultSettingsPanel';
import { getProviderCapabilities } from '../src/presentation/zones/settings/panels/ProvidersSettingsPanel';
import { buildUsageReportCsv } from '../src/presentation/zones/usage/UsageAndCostsView';
import { ArtifactsLibraryView } from '../src/presentation/zones/artifacts/ArtifactsLibraryView';
import { DomainInteractiveWidgets } from '../src/presentation/zones/settings/panels/DomainInteractiveWidgets';
import { readScopedSetting } from '../src/core/settings/ScopedSettingsStore';
import type { ProviderRecord } from '../src/core/providers/ProviderContracts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Phase 3 — Operator Popover, Pet Dex, Standing Grants, Vault Hosts, Billing Export & Unified Settings', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    localStorage.clear();
    saveStandingGrants([]);
    closeRightPane();
    $desktopWidgets.set({});
    companionPresetStore.set('sentinel');
    companionScaleStore.set(1.0);
    companionRoamingStore.set(false);
    profilesRegistryStore.set([{ id: 'default', label: 'default', isDefault: true }]);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('adds a new account profile and launches Pet Dex from OperatorAccountPopover', async () => {
    const onOpenPetDex = vi.fn();
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <OperatorAccountPopover
            isOpen
            onClose={onClose}
            onOpenPetDex={onOpenPetDex}
            displayName="Zavorth Operator"
            handle="@operator"
          />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="operator-add-account-btn"]') as HTMLButtonElement).click();
    });

    const nameInput = container.querySelector('[data-testid="operator-add-account-name"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(nameInput, 'Prod VPS');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      (container.querySelector('[data-testid="operator-add-account-save"]') as HTMLButtonElement).click();
    });

    expect(profilesRegistryStore.get().some((p) => p.label === 'Prod VPS')).toBe(true);

    await act(async () => {
      (container.querySelector('[data-testid="operator-menu-pet-dex"]') as HTMLButtonElement).click();
    });
    expect(onOpenPetDex).toHaveBeenCalledTimes(1);
  });

  it('updates active companion preset and roaming flag in PetDexModal', async () => {
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <PetDexModal isOpen onClose={vi.fn()} />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="pet-dex-card-orbital"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="pet-dex-roaming-toggle"]') as HTMLInputElement).click();
    });

    expect(companionPresetStore.get()).toBe('orbital');
    expect(companionRoamingStore.get()).toBe(true);
  });

  it('grants and revokes permanent allowances in StandingGrantsPanel', async () => {
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <StandingGrantsPanel />
        </I18nProvider>,
      );
    });

    const input = container.querySelector('[data-testid="standing-grant-input"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'git_status');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      (container.querySelector('[data-testid="standing-grant-add-btn"]') as HTMLButtonElement).click();
    });

    const saved = loadStandingGrants();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.toolPattern).toBe('git_status');

    const revokeBtn = container.querySelector(`[data-testid="standing-grant-revoke-${saved[0]!.id}"]`) as HTMLButtonElement;
    await act(async () => {
      revokeBtn.click();
    });
    expect(loadStandingGrants()).toHaveLength(0);
  });

  it('normalizes and persists allowed network hosts inside VaultSettingsPanel', async () => {
    expect(normalizeAllowedHost('https://API.Example.com/v1/test')).toBe('api.example.com');
    expect(normalizeAllowedHost('   ')).toBeNull();

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <VaultSettingsPanel />
        </I18nProvider>,
      );
    });

    const hostInput = container.querySelector('[data-testid="vault-allowed-host-input"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(hostInput, 'https://api.github.com/repos');
      hostInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      (container.querySelector('[data-testid="vault-allowed-host-add"]') as HTMLButtonElement).click();
    });

    expect(container.querySelector('[data-testid="vault-allowed-host-row-api.github.com"]')).not.toBeNull();
  });

  it('exposes search modality for search-capable providers and generates RFC-4180 usage CSV', () => {
    const perplexityProvider: ProviderRecord = {
      id: 'perplexity',
      name: 'Perplexity',
      type: 'perplexity',
      baseUrl: 'https://api.perplexity.ai',
      enabled: true,
      models: [],
    };
    const caps = getProviderCapabilities(perplexityProvider);
    expect(caps.some((c) => c.id === 'search')).toBe(true);

    const csv = buildUsageReportCsv({
      activity: {
        metrics: {
          totalTokens: 1000,
          peakDailyTokens: 1000,
          longestSessionDuration: '5m',
          longestSessionSeconds: 300,
          currentStreakDays: 1,
          maxStreakDays: 1,
          activeStreak: true,
        },
        heatmap: { weeks: [], totalTrackedTokens: 1000, startDate: '', endDate: '' },
        insights: {
          fastModeUsed: false,
          fastModeSummary: '',
          mostUsedReasoning: 'high',
          skillsExplored: 2,
          totalSkillsUsed: 3,
          totalChats: 4,
        },
        topTools: [],
      },
      billing: {
        generatedAt: '2026-12-06T00:00:00Z',
        sessionsScanned: 2,
        calls: 5,
        inputTokens: 600,
        outputTokens: 400,
        estimatedCostUsd: 0.0125,
        estimatedSavingsUsd: 0.002,
        byModel: [
          {
            modelKey: 'gpt-4.1,turbo',
            calls: 5,
            inputTokens: 600,
            outputTokens: 400,
            estimatedCostUsd: 0.0125,
          },
        ],
      },
      actors: [
        { actor: 'Atlas', mode: 'research', turns: 3, totalTokens: 1000, costUsd: 0.0125 },
      ],
      loading: false,
      error: null,
      lastUpdatedAt: null,
    });
    expect(csv).toContain('"gpt-4.1,turbo"');
    expect(csv).toContain('agent,Atlas,3');
  });

  it('unifies live PrismUI Dashboards inside ArtifactsLibraryView and persists Labs flags', async () => {
    upsertDesktopWidget({ id: 'dash-ops', title: 'Live Ops Dashboard', template: 'metric-grid' });

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <ArtifactsLibraryView />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="artifacts-filter-dashboards"]') as HTMLButtonElement).click();
    });

    expect(container.querySelector('[data-testid="dashboard-card-dash-ops"]')).not.toBeNull();
    await act(async () => {
      (container.querySelector('[data-testid="dashboard-open-dash-ops"]') as HTMLButtonElement).click();
    });
    expect($workspaceLayout.get().isRightPaneOpen).toBe(true);
    expect($workspaceLayout.get().rightPanelTab).toBe('widget');

    // Verify Labs card in execution domain persists toggle
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <DomainInteractiveWidgets domainId="execution" />
        </I18nProvider>,
      );
    });
    const moaToggle = container.querySelector('[data-testid="labs-toggle-moa-routing"]') as HTMLInputElement;
    expect(moaToggle).not.toBeNull();
    await act(async () => {
      moaToggle.click();
    });
    expect(readScopedSetting('labs.moa_routing', false, { scope: 'global' })).toBe(true);
  });
});
