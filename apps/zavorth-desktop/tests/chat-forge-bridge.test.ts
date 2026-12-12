import { afterEach, describe, expect, it } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nProvider } from '@zavorth/ui';
import {
  $forgeProposals,
  approveForgeProposal,
  previewForgeProposalTab,
  resetForgeProposalsForTests,
} from '../src/core/plugins/ForgeActionCardBridge';
import {
  $activePluginTabId,
  registerPluginTab,
} from '../src/core/plugins/PluginSlotRegistry';
import { ForgeProposalCardDock } from '../src/presentation/zones/composer/ForgeProposalCardDock';
import { ingestForgeToolResult } from '../src/core/plugins/ForgeChatProposalParser';

describe('Phase 6 — Live Chat Stream to ForgeProposalCardDock Bridge', () => {
  afterEach(() => {
    resetForgeProposalsForTests();
    $activePluginTabId.set(null);
  });

  it('ignores non-forge tools and malformed outputs without throwing', () => {
    expect(ingestForgeToolResult({ toolName: 'read_file', output: '{"ok":true}' })).toBeNull();
    expect(ingestForgeToolResult({ toolName: 'zavorth_forge', output: 'not-json' })).toBeNull();
    expect(ingestForgeToolResult({ toolName: 'zavorth_forge', result: { ok: false } })).toBeNull();
    expect($forgeProposals.get()).toHaveLength(0);
  });

  it('surfaces a live ForgePluginProposal into $forgeProposals when zavorth_forge creates a plugin', () => {
    const proposal = ingestForgeToolResult({
      toolName: 'zavorth_forge',
      result: JSON.stringify({
        ok: true,
        receiptId: 'rcpt-42',
        manifestPath: 'plugins/release-dashboard/zavorth.plugin.json',
      }),
    });

    expect(proposal).not.toBeNull();
    expect(proposal?.id).toBe('rcpt-42');
    expect(proposal?.slug).toBe('release-dashboard');
    expect(proposal?.title).toBe('Release Dashboard');
    expect($forgeProposals.get()).toHaveLength(1);
    expect($forgeProposals.get()[0]?.status).toBe('pending');
  });

  it('distinguishes updated plugins when updatedExisting is true and launches preview tab', () => {
    const proposal = ingestForgeToolResult({
      toolName: 'zavorth_forge',
      result: JSON.stringify({
        ok: true,
        receiptId: 'rcpt-43',
        manifestPath: 'plugins/release-dashboard/zavorth.plugin.json',
        uiEntryPath: 'plugins/release-dashboard/ui.html',
        updatedExisting: true,
      }),
    });

    expect(proposal).not.toBeNull();
    expect(proposal?.id).toBe('rcpt-43');
    expect(proposal?.uiEntryPath).toBe('plugins/release-dashboard/ui.html');
    expect(proposal?.updatedExisting).toBe(true);
    expect(proposal?.description).toContain('Updated plugin ready at');

    const disposeTab = registerPluginTab({
      id: 'release-dashboard:tab',
      pluginId: 'release-dashboard',
      title: 'Release Dashboard',
      render: () => null,
    });
    expect(previewForgeProposalTab('rcpt-43')).toBe(true);
    expect($activePluginTabId.get()).toBe('release-dashboard:tab');
    disposeTab();
  });

  it('renders the preview button in ForgeProposalCardDock once a proposal with uiEntryPath is applied', async () => {
    ingestForgeToolResult({
      toolName: 'zavorth_forge',
      result: JSON.stringify({
        ok: true,
        receiptId: 'rcpt-44',
        manifestPath: 'plugins/live-panel/zavorth.plugin.json',
        uiEntryPath: 'plugins/live-panel/ui.html',
      }),
    });
    await approveForgeProposal('rcpt-44');

    const disposeTab = registerPluginTab({
      id: 'live-panel:tab',
      pluginId: 'live-panel',
      title: 'Live Panel',
      render: () => null,
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: Root | null = null;
    await act(async () => {
      root = createRoot(container);
      root.render(
        React.createElement(
          I18nProvider,
          { locale: 'en' },
          React.createElement(ForgeProposalCardDock),
        ),
      );
    });

    const previewBtn = container.querySelector('[data-testid="forge-proposal-preview-rcpt-44"]');
    expect(previewBtn).not.toBeNull();
    await act(async () => {
      (previewBtn as HTMLButtonElement).click();
    });
    expect($activePluginTabId.get()).toBe('live-panel:tab');

    await act(async () => {
      root?.unmount();
    });
    container.remove();
    disposeTab();
  });
});
