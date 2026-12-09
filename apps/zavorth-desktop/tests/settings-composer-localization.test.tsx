// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  I18nProvider,
  SettingsView,
  type LocaleDictionary,
  type SettingsHost,
} from '@zavorth/ui';
import {
  DOMAIN_PANEL_DEFINITIONS,
  ManagedDomainPanel,
} from '../src/presentation/zones/settings/panels/ManagedDomainPanels';
import {
  EFFORT_OPTIONS,
  EffortPopover,
} from '../src/presentation/zones/composer/EffortPopover';
import { EFFORT_STEPS, EffortSlider } from '../src/presentation/zones/composer/EffortSlider';
import { ModelSelectorPopover } from '../src/presentation/zones/composer/ModelSelectorPopover';
import { $providers } from '../src/core/providers/ProvidersBus';
import {
  PermissionPopover,
  ZAVORTH_PERMISSION_MODES,
} from '../src/presentation/zones/composer/PermissionPopover';
import {
  effortLevelStore,
  permissionModeStore,
} from '../src/core/session/SessionBus';
import {
  readScopedSetting,
  setActiveProfileId,
} from '../src/core/settings/ScopedSettingsStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function renderNode(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(ui);
  });
  return container;
}

beforeEach(() => {
  localStorage.clear();
  setActiveProfileId('default');
  effortLevelStore.set('high');
  permissionModeStore.set('Workspace Auto');
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('typed settings and composer localization', () => {
  it('localizes Managed Settings copy while preserving option values and domain callbacks', async () => {
    const overrides = {
      'settings.panel.model.title': '[fr] Model title',
      'settings.panel.model.description': '[fr] Panel description',
      'settings.field.model.context_length.label': '[fr] Context length',
      'settings.field.model.context_length.description': '[fr] Field description',
      'statusbar.item.approvalMode': '[fr] Approval mode',
      'statusbar.approvalMode.workspaceAuto': '[fr] Workspace auto',
      'statusbar.approvalMode.askBeforeRunning': '[fr] Ask before running',
      'statusbar.approvalMode.planOnly': '[fr] Plan only',
      'settings.chat.activeEffort': '[fr] Active effort: {effort}',
      'effort.option.high.label': '[fr] High',
    } satisfies LocaleDictionary;

    const modelDefinition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'model');
    expect(modelDefinition).toBeDefined();
    const modelView = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <ManagedDomainPanel definition={modelDefinition!} />
      </I18nProvider>,
    );
    expect(modelView.textContent).toContain('[fr] Model title');
    expect(modelView.textContent).toContain('[fr] Panel description');
    expect(modelView.textContent).toContain('[fr] Context length');
    expect(modelView.textContent).toContain('[fr] Field description');
    expect(modelView.textContent).not.toContain('Context Length');
    expect(modelView.textContent).toContain('(');
    expect(modelView.textContent).not.toContain('(default)');

    act(() => setActiveProfileId('work'));
    expect(modelView.textContent).toContain('(work)');
    act(() => setActiveProfileId('default'));

    const safetyDefinition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'safety');
    expect(safetyDefinition).toBeDefined();
    const onApply = vi.fn(async () => {});
    const localizedSafetyDefinition = {
      ...safetyDefinition!,
      fields: safetyDefinition!.fields.map((field) =>
        field.key === 'safety.approval_mode' ? { ...field, onApply } : field,
      ),
    };
    const safetyView = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <ManagedDomainPanel definition={localizedSafetyDefinition} />
      </I18nProvider>,
    );
    const approvalSelect = safetyView.querySelector(
      '[data-testid="setting-input-safety.approval_mode"]',
    ) as HTMLSelectElement;
    expect(Array.from(approvalSelect.options).map((option) => [option.value, option.textContent])).toEqual([
      ['Workspace Auto', '[fr] Workspace auto'],
      ['Ask Before Running', '[fr] Ask before running'],
      ['Plan Only', '[fr] Plan only'],
    ]);

    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(approvalSelect, 'Plan Only');
      approvalSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await Promise.resolve();
    });
    expect(onApply).toHaveBeenCalledWith('Plan Only');
    expect(approvalSelect.value).toBe('Plan Only');
    expect(
      readScopedSetting('safety.approval_mode', 'Workspace Auto', {
        scope: 'profile',
        profileId: 'default',
      }),
    ).toBe('Plan Only');
    expect(safetyView.textContent).toContain('[fr] Plan only');

    effortLevelStore.set('high');
    const chatDefinition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'chat');
    expect(chatDefinition).toBeDefined();
    const chatView = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <ManagedDomainPanel definition={chatDefinition!} />
      </I18nProvider>,
    );
    expect(chatView.textContent).toContain('[fr] Active effort: [fr] High');
  });

  it('localizes effort controls without changing effort ids, values, hints, or callbacks', () => {
    const overrides = {
      'effort.option.low.label': '[fr] Low',
      'effort.option.high.label': '[fr] High',
      'effort.option.high.description': '[fr] High effort description',
      'effort.popover.dialogLabel': '[fr] Reasoning effort',
      'effort.popover.thinkingEffortHeading': '[fr] Effort',
      'effort.popover.cognitiveBudgetHeading': '[fr] Budget',
      'effort.slider.resetToDefault': '[fr] Reset effort',
    } satisfies LocaleDictionary;

    const onSelectEffort = vi.fn();
    const onClose = vi.fn();
    const popover = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <EffortPopover
          currentEffort="High"
          onSelectEffort={onSelectEffort}
          onClose={onClose}
        />
      </I18nProvider>,
    );
    const dialog = popover.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-label')).toBe('[fr] Reasoning effort');
    expect(popover.textContent).toContain('[fr] Effort');
    expect(popover.textContent).toContain('[fr] Budget');
    expect(popover.textContent).toContain('[fr] High');
    expect(popover.textContent).toContain('[fr] High effort description');
    expect(popover.textContent).toContain('~16k tok');

    const highButton = Array.from(popover.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('[fr] High'),
    )!;
    act(() => highButton.click());
    expect(onSelectEffort).toHaveBeenCalledWith('High');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(EFFORT_OPTIONS.map((option) => option.id)).toEqual([
      'Adaptive',
      'Low',
      'Medium',
      'High',
      'Max',
      'Off',
    ]);

    const onChangeEffort = vi.fn();
    const onReset = vi.fn();
    const slider = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <EffortSlider
          currentEffort="high"
          onChangeEffort={onChangeEffort}
          onReset={onReset}
        />
      </I18nProvider>,
    );
    expect(slider.textContent).toContain('[fr] High');
    expect(slider.textContent).toContain('~16k tokens');
    const reset = slider.querySelector('[aria-label="[fr] Reset effort"]')!;
    expect(reset.getAttribute('title')).toBe('[fr] Reset effort');
    const lowStep = Array.from(slider.querySelectorAll('button')).find((button) =>
      button.getAttribute('title')?.startsWith('[fr] Low'),
    )!;
    act(() => lowStep.click());
    expect(onChangeEffort).toHaveBeenCalledWith('low');
    expect(EFFORT_STEPS.map((step) => step.value)).toEqual(['low', 'medium', 'high', 'max']);
  });

  it('localizes the current effort in the model selector without changing its technical value', () => {
    const previousProviders = $providers.get();
    $providers.set({
      openai: {
        id: 'openai',
        name: 'OpenAI',
        type: 'openai',
        apiType: 'openai-compatible',
        enabled: true,
        isCustom: false,
        baseUrl: 'https://api.openai.com/v1',
        credentialState: 'present',
        priority: 1,
        status: 'connected',
        latencyMs: 42,
        models: [
          {
            id: 'openai-gpt4o',
            name: 'GPT-4o',
            reasoning: true,
            modalities: ['text', 'tools'],
          },
        ],
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    });
    try {
      const overrides = {
        'effort.selector.label': '[fr] Effort',
        'effort.option.high.label': '[fr] High',
      } satisfies LocaleDictionary;
      const view = renderNode(
        <I18nProvider locale="fr" overrides={overrides}>
          <ModelSelectorPopover
            currentModelId="openai-gpt4o"
            currentEffort="high"
            onSelectModel={vi.fn()}
            onSelectEffort={vi.fn()}
            onClose={vi.fn()}
          />
        </I18nProvider>,
      );

      expect(view.textContent).toContain('[fr] Effort');
      expect(view.textContent).toContain('[fr] High');
      expect(EFFORT_STEPS.find((step) => step.value === 'high')?.labelKey).toBe('effort.option.high.label');
    } finally {
      $providers.set(previousProviders);
    }
  });

  it('uses distinct permission mode titles and descriptions while preserving mode ids and callbacks', () => {
    const overrides = {
      'statusbar.approvalMode.workspaceAuto': '[fr] Workspace auto',
      'statusbar.approvalMode.planOnly': '[fr] Plan only',
      'composer.permission.mode.workspaceAuto.description': '[fr] Workspace auto description',
      'composer.permission.mode.guarded.title': '[fr] Guarded',
      'composer.permission.mode.guarded.description': '[fr] Guarded description',
      'composer.permission.mode.plan.title': '[fr] Plan mode',
      'composer.permission.mode.plan.description': '[fr] Plan mode description',
    } satisfies LocaleDictionary;

    const onSelectMode = vi.fn();
    const onClose = vi.fn();
    const view = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <PermissionPopover
          currentMode="Guarded"
          onSelectMode={onSelectMode}
          onClose={onClose}
        />
      </I18nProvider>,
    );
    expect(view.textContent).toContain('[fr] Workspace auto');
    expect(view.textContent).toContain('[fr] Workspace auto description');
    expect(view.textContent).toContain('[fr] Guarded');
    expect(view.textContent).toContain('[fr] Guarded description');
    expect(view.textContent).toContain('[fr] Plan mode');
    expect(view.textContent).toContain('[fr] Plan mode description');
    expect(view.textContent).not.toContain('[fr] Plan only');

    const guardedButton = Array.from(view.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('[fr] Guarded'),
    )!;
    act(() => guardedButton.click());
    expect(onSelectMode).toHaveBeenCalledWith('Guarded');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(ZAVORTH_PERMISSION_MODES.map((mode) => mode.id)).toEqual([
      'Workspace Auto',
      'Guarded',
      'Read-only',
      'Plan Mode',
      'Full Access',
    ]);
  });

  it('localizes the exact Close (Esc) title without changing the accessible close action', () => {
    const overrides = {
      'action.close': '[fr] Close',
      'settings.closeWithShortcut': '[fr] Close (Esc)',
    } satisfies LocaleDictionary;
    const host: SettingsHost = {
      locale: 'fr',
      followsSystemLocale: false,
      systemLanguageTag: 'fr-FR',
      onLocaleChange: vi.fn(),
      systemInfoStatus: 'ready',
      systemInfo: { appVersion: 'test' },
      gateway: { connected: false, url: '' },
    };

    const view = renderNode(
      <I18nProvider locale="fr" overrides={overrides}>
        <SettingsView
          host={host}
          activeTab="general"
          onNavigateBack={vi.fn()}
        />
      </I18nProvider>,
    );
    const close = view.querySelector('.zv-settings__close-btn')!;
    expect(close.getAttribute('title')).toBe('[fr] Close (Esc)');
    expect(close.getAttribute('aria-label')).toBe('[fr] Close');
  });
});
