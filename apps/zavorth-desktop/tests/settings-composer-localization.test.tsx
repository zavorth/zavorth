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
import { $providers } from '../src/core/providers/ProvidersBus';
import { EFFORT_STEPS, EffortSlider } from '../src/presentation/zones/composer/EffortSlider';
import { ModelSelectorPopover } from '../src/presentation/zones/composer/ModelSelectorPopover';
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
      'settings.panel.model.title': 'Modelo localizado',
      'settings.panel.model.description': 'Descrição do painel localizada',
      'settings.field.model.context_length.label': 'Comprimento localizado',
      'settings.field.model.context_length.description': 'Descrição do campo localizada',
      'statusbar.item.approvalMode': 'Aprovação localizada',
      'statusbar.approvalMode.workspaceAuto': 'Automático localizado',
      'statusbar.approvalMode.askBeforeRunning': 'Perguntar localizado',
      'statusbar.approvalMode.planOnly': 'Planejar localizado',
      'settings.chat.activeEffort': 'Esforço ativo: {effort}',
      'effort.option.high.label': 'Alto localizado',
    } satisfies LocaleDictionary;

    const modelDefinition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'model');
    expect(modelDefinition).toBeDefined();
    const modelView = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <ManagedDomainPanel definition={modelDefinition!} />
      </I18nProvider>,
    );
    expect(modelView.textContent).toContain('Modelo localizado');
    expect(modelView.textContent).toContain('Descrição do painel localizada');
    expect(modelView.textContent).toContain('Comprimento localizado');
    expect(modelView.textContent).toContain('Descrição do campo localizada');
    expect(modelView.textContent).not.toContain('Context Length');
    expect(modelView.textContent).toContain('Perfil (Padrão)');
    expect(modelView.textContent).not.toContain('Perfil (default)');

    act(() => setActiveProfileId('work'));
    expect(modelView.textContent).toContain('Perfil (work)');
    expect(modelView.textContent).not.toContain('Perfil (Padrão)');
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
      <I18nProvider locale="pt" overrides={overrides}>
        <ManagedDomainPanel definition={localizedSafetyDefinition} />
      </I18nProvider>,
    );
    const approvalSelect = safetyView.querySelector(
      '[data-testid="setting-input-safety.approval_mode"]',
    ) as HTMLSelectElement;
    expect(Array.from(approvalSelect.options).map((option) => [option.value, option.textContent])).toEqual([
      ['Workspace Auto', 'Automático localizado'],
      ['Ask Before Running', 'Perguntar localizado'],
      ['Plan Only', 'Planejar localizado'],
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
    expect(safetyView.textContent).toContain('Planejar localizado');

    effortLevelStore.set('high');
    const chatDefinition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'chat');
    expect(chatDefinition).toBeDefined();
    const chatView = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <ManagedDomainPanel definition={chatDefinition!} />
      </I18nProvider>,
    );
    expect(chatView.textContent).toContain('Esforço ativo: Alto localizado');
  });

  it('localizes effort controls without changing effort ids, values, hints, or callbacks', () => {
    const overrides = {
      'dialog.effort.title': 'Nível de esforço localizado',
      'effort.low': 'Baixo localizado',
      'effort.medium': 'Médio localizado',
      'effort.high': 'Alto localizado',
      'effort.max': 'Máximo localizado',
      'dialog.effort.maxUsageHint': 'Maior consumo localizado',
      'effort.option.low.label': 'Baixo localizado',
      'effort.option.high.label': 'Alto localizado',
      'effort.slider.resetToDefault': 'Redefinir esforço localizado',
    } satisfies LocaleDictionary;

    const onSelectEffort = vi.fn();
    const onClose = vi.fn();
    const popover = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <EffortPopover
          currentEffort="high"
          onSelectEffort={onSelectEffort}
          onClose={onClose}
        />
      </I18nProvider>,
    );
    const dialog = popover.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-label')).toBe('Nível de esforço localizado');
    expect(popover.textContent).toContain('Nível de esforço localizado');
    expect(popover.textContent).toContain('Alto localizado');
    expect(popover.textContent).toContain('Maior consumo localizado');

    const highButton = Array.from(popover.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Alto localizado'),
    )!;
    act(() => highButton.click());
    expect(onSelectEffort).toHaveBeenCalledWith('high');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(EFFORT_OPTIONS.map((option) => option.id)).toEqual([
      'low',
      'medium',
      'high',
      'max',
    ]);

    const customEffortsPopover = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <EffortPopover
          currentEffort="xhigh"
          supportedEfforts={['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'thinking']}
          onSelectEffort={onSelectEffort}
          onClose={onClose}
        />
      </I18nProvider>,
    );
    expect(customEffortsPopover.textContent).toContain('Minimal');
    expect(customEffortsPopover.textContent).toContain('XHigh');
    expect(customEffortsPopover.textContent).toContain('Thinking');

    const onChangeEffort = vi.fn();
    const onReset = vi.fn();
    const slider = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <EffortSlider
          currentEffort="high"
          onChangeEffort={onChangeEffort}
          onReset={onReset}
        />
      </I18nProvider>,
    );
    expect(slider.textContent).toContain('Alto localizado');
    expect(slider.textContent).toContain('~16k tokens');
    const reset = slider.querySelector('[aria-label="Redefinir esforço localizado"]')!;
    expect(reset.getAttribute('title')).toBe('Redefinir esforço localizado');
    const lowStep = Array.from(slider.querySelectorAll('button')).find((button) =>
      button.getAttribute('title')?.startsWith('Baixo localizado'),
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
        isCustom: true,
        apiKey: 'test-key',
        baseUrl: 'https://api.openai.com/v1',
        priority: 1,
        chatPath: '/chat/completions',
        modelsPath: '/models',
        models: [
          {
            id: 'openai-o3-mini',
            name: 'o3-mini',
            contextLength: 200_000,
            reasoning: true,
            modalities: ['text', 'tools'],
          },
        ],
        status: 'connected',
        updatedAt: Date.now(),
      },
    });
    try {
      const overrides = {
        'effort.selector.label': 'Esforço localizado',
        'effort.option.high.label': 'Alto localizado',
      } satisfies LocaleDictionary;
      const view = renderNode(
        <I18nProvider locale="pt" overrides={overrides}>
          <ModelSelectorPopover
            currentModelId="openai-o3-mini"
            currentEffort="high"
            onSelectModel={vi.fn()}
            onSelectEffort={vi.fn()}
            onClose={vi.fn()}
          />
        </I18nProvider>,
      );

      expect(view.textContent).toContain('Esforço localizado');
      expect(view.textContent).toContain('Alto localizado');
      expect(EFFORT_STEPS.find((step) => step.value === 'high')?.labelKey).toBe('effort.option.high.label');
    } finally {
      $providers.set(previousProviders);
    }
  });

  it('uses distinct permission mode titles and descriptions while preserving mode ids and callbacks', () => {
    const overrides = {
      'statusbar.approvalMode.workspaceAuto': 'Automático localizado',
      'statusbar.approvalMode.planOnly': 'Somente planar localizado',
      'composer.permission.mode.workspaceAuto.description': 'Descrição automática localizada',
      'composer.permission.mode.guarded.title': 'Protegido localizado',
      'composer.permission.mode.guarded.description': 'Descrição protegida localizada',
      'composer.permission.mode.plan.title': 'Modo de plano localizado',
      'composer.permission.mode.plan.description': 'Descrição do modo de plano localizada',
    } satisfies LocaleDictionary;

    const onSelectMode = vi.fn();
    const onClose = vi.fn();
    const view = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <PermissionPopover
          currentMode="Guarded"
          onSelectMode={onSelectMode}
          onClose={onClose}
        />
      </I18nProvider>,
    );
    expect(view.textContent).toContain('Automático localizado');
    expect(view.textContent).toContain('Descrição automática localizada');
    expect(view.textContent).toContain('Protegido localizado');
    expect(view.textContent).toContain('Descrição protegida localizada');
    expect(view.textContent).toContain('Modo de plano localizado');
    expect(view.textContent).toContain('Descrição do modo de plano localizada');
    expect(view.textContent).not.toContain('Somente planar localizado');

    const guardedButton = Array.from(view.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Protegido localizado'),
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
      'action.close': 'Fechar localizado',
      'settings.closeWithShortcut': 'Fechar localizado (Esc)',
    } satisfies LocaleDictionary;
    const host: SettingsHost = {
      locale: 'pt',
      followsSystemLocale: false,
      systemLanguageTag: 'pt-BR',
      onLocaleChange: vi.fn(),
      systemInfoStatus: 'ready',
      systemInfo: { appVersion: 'test' },
      gateway: { connected: false, url: '' },
    };

    const view = renderNode(
      <I18nProvider locale="pt" overrides={overrides}>
        <SettingsView
          host={host}
          activeTab="general"
          onNavigateBack={vi.fn()}
        />
      </I18nProvider>,
    );
    const close = view.querySelector('.zv-settings__close-btn')!;
    expect(close.getAttribute('title')).toBe('Fechar localizado (Esc)');
    expect(close.getAttribute('aria-label')).toBe('Fechar localizado');
  });
});
