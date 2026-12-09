import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  WORKSPACE_AUDIENCE_PROFILES,
  resolveWorkspaceAudienceProfile,
} from '@zavorth/core';
import {
  I18nProvider,
  READY_AGENT_TEMPLATES,
  instantiateReadyAgentTemplate,
} from '@zavorth/ui';
import {
  applyAudienceProfile,
  desktopPreferencesStore,
  resetDesktopPreferences,
} from '../src/core/settings/DesktopPreferencesBus';
import { PersonalizeExtensionsSection } from '../src/presentation/zones/marketplace/PersonalizeExtensionsSection';
import { Titlebar } from '../src/presentation/zones/chrome/Titlebar';

describe('Onda 2 — Multi-Audience Profiles & Simple/Advanced Progressive Disclosure', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    resetDesktopPreferences();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('unifies with canonical onboarding profiles without example policy roles and includes UI/UX Design Partner', () => {
    const ids = WORKSPACE_AUDIENCE_PROFILES.map((p) => p.id);
    expect(ids).toEqual(['personal', 'creator', 'developer', 'business', 'power']);
    expect(resolveWorkspaceAudienceProfile('unknown').id).toBe('personal');
    expect(resolveWorkspaceAudienceProfile('politician').id).toBe('personal');
    expect(resolveWorkspaceAudienceProfile('designer').id).toBe('creator');
    expect(resolveWorkspaceAudienceProfile('creator').defaultInterfaceMode).toBe('simple');
    expect(resolveWorkspaceAudienceProfile('developer').defaultInterfaceMode).toBe('advanced');

    const designerTpl = READY_AGENT_TEMPLATES.find((t) => t.id === 'tpl-uiux-designer');
    const policyTpl = READY_AGENT_TEMPLATES.find((t) => t.id === 'tpl-public-policy-strategist');
    expect(designerTpl).toBeDefined();
    expect(policyTpl).toBeUndefined();
    expect(instantiateReadyAgentTemplate(designerTpl!, false).name).toBe('UI/UX Design Partner');
  });

  it('hides developer operations and IDE switcher in Simple mode and reveals on toggle', async () => {
    await applyAudienceProfile('creator', false);
    expect(desktopPreferencesStore.get().audienceProfile).toBe('creator');
    expect(desktopPreferencesStore.get().interfaceMode).toBe('simple');

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <div>
            <Titlebar />
            <PersonalizeExtensionsSection />
          </div>
        </I18nProvider>,
      );
    });

    // Simple mode hides IDE switcher and developer operations by default
    expect(container.querySelector('[data-testid="workspace-ide-mode-toggle"]')).toBeNull();
    expect(container.querySelector('[data-testid="personalize-card-mcp-studio"]')).toBeNull();
    expect(container.querySelector('[data-testid="personalize-card-plugin-kernel"]')).toBeNull();
    expect(container.querySelector('[data-testid="personalize-card-custodian"]')).not.toBeNull();

    // Expanding developer tools reveals advanced operations inline
    const toggleBtn = container.querySelector(
      '[data-testid="personalize-toggle-developer-ops"]',
    ) as HTMLButtonElement | null;
    expect(toggleBtn).not.toBeNull();
    act(() => {
      toggleBtn?.click();
    });
    expect(container.querySelector('[data-testid="personalize-card-mcp-studio"]')).not.toBeNull();

    // Switching back to Developer profile restores advanced mode + IDE switcher
    await act(async () => {
      await applyAudienceProfile('developer', false);
    });
    expect(desktopPreferencesStore.get().interfaceMode).toBe('advanced');
    expect(container.querySelector('[data-testid="workspace-ide-mode-toggle"]')).not.toBeNull();

    act(() => root.unmount());
  });
});
