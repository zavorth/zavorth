// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { MarketplaceView } from '../src/features/marketplace/MarketplaceView';
import type { MarketplaceItem, MarketplaceOperations } from '../src/features/marketplace/types';
import { click, render } from './harness';

describe('MarketplaceView', () => {
  const mockPlugins: MarketplaceItem[] = [
    {
      id: 'platform-telegram',
      name: 'Telegram Platform',
      category: 'plugins',
      section: 'integrations',
      brandIcon: 'telegram',
      description: 'Telegram Bot API channel for status and outbound messaging',
      installed: true,
      version: '2.0.0',
    },
    {
      id: 'platform-discord',
      name: 'Discord Platform',
      category: 'plugins',
      section: 'integrations',
      brandIcon: 'discord',
      description: 'Community server orchestration for Discord',
      installed: false,
      version: '1.4.0',
    },
  ];

  const mockSkills: MarketplaceItem[] = [
    {
      id: 'arquiteto',
      name: 'Arquiteto',
      category: 'skills',
      section: 'installed',
      brandIcon: 'skill-cube',
      description: 'System Architect Engineer — planeja e implementa soluções',
      installed: true,
      filterGroup: 'personal',
    },
  ];

  it('renders marketplace header and tabs correctly', async () => {
    const view = await render(
      <MarketplaceView
        initialPlugins={mockPlugins}
        initialSkills={mockSkills}
      />
    );

    expect(view.container.textContent).toContain('Customize');
    expect(view.container.textContent).toContain('Plugins & Bridges');
    expect(view.container.textContent).toContain('Skills');
    expect(view.container.textContent).toContain('Telegram Platform');
    view.unmount();
  });

  it('switches between plugins and skills tabs', async () => {
    const view = await render(
      <MarketplaceView
        initialPlugins={mockPlugins}
        initialSkills={mockSkills}
      />
    );

    // Initial tab shows plugins
    expect(view.container.textContent).toContain('Telegram Platform');

    // Click Skills tab
    const buttons = Array.from(view.container.querySelectorAll('button'));
    const skillsTab = buttons.find((b) => b.textContent?.includes('Skills'));
    expect(skillsTab).toBeDefined();
    await click(skillsTab!);

    // Skills tab displays Arquiteto
    expect(view.container.textContent).toContain('Arquiteto');
    view.unmount();
  });

  it('handles toggle install with real adapter operations', async () => {
    const togglePluginInstall = vi.fn().mockResolvedValue(true);
    const mockOps: MarketplaceOperations = {
      listPlugins: vi.fn().mockResolvedValue(mockPlugins),
      listSkills: vi.fn().mockResolvedValue(mockSkills),
      togglePluginInstall,
      toggleSkillInstall: vi.fn().mockResolvedValue(true),
    };

    const view = await render(
      <MarketplaceView
        operations={mockOps}
        initialPlugins={mockPlugins}
        initialSkills={mockSkills}
      />
    );

    // Click Uninstall on Telegram Platform
    const buttons = Array.from(view.container.querySelectorAll('button'));
    const uninstallBtn = buttons.find(
      (b) => b.textContent === 'Uninstall' || b.getAttribute('aria-label') === 'Uninstall'
    );
    expect(uninstallBtn).toBeDefined();
    await click(uninstallBtn!);

    expect(togglePluginInstall).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'platform-telegram' }),
      false
    );
    view.unmount();
  });

  it('renders single unified header in skill detail view without duplication', async () => {
    const view = await render(
      <MarketplaceView
        initialSkills={mockSkills}
        initialTab="skills"
      />
    );

    // Click on skill card to enter detail view
    const skillCard = view.container.querySelector('[data-testid="customize-card"]');
    expect(skillCard).toBeDefined();
    await click(skillCard!);

    // Ensure skill detail view rendered
    const detailView = view.container.querySelector('[data-testid="skill-detail-view"]');
    expect(detailView).toBeDefined();

    // Verify exactly ONE h2 title with skill name exists in container
    const titles = Array.from(view.container.querySelectorAll('h2')).filter(
      (h) => h.textContent?.includes('Arquiteto')
    );
    expect(titles).toHaveLength(1);

    // Verify playbook and bottom actions are present; Test Now is omitted without testSkill handler
    expect(view.container.textContent).toContain('Playbook');
    expect(view.container.textContent).toContain('Uninstall');
    expect(view.container.textContent).not.toContain('Test Now');

    view.unmount();
  });

  it('renders Test Now and invokes operations.testSkill when provided', async () => {
    const testSkill = vi.fn().mockResolvedValue({ ok: true });
    const mockOps: MarketplaceOperations = {
      listPlugins: vi.fn().mockResolvedValue(mockPlugins),
      listSkills: vi.fn().mockResolvedValue(mockSkills),
      togglePluginInstall: vi.fn().mockResolvedValue(true),
      toggleSkillInstall: vi.fn().mockResolvedValue(true),
      testSkill,
    };

    const view = await render(
      <MarketplaceView
        operations={mockOps}
        initialSkills={mockSkills}
        initialTab="skills"
      />
    );

    const skillCard = view.container.querySelector('[data-testid="customize-card"]');
    expect(skillCard).toBeDefined();
    await click(skillCard!);

    const buttons = Array.from(view.container.querySelectorAll('button'));
    const testBtn = buttons.find((b) => b.textContent?.includes('Test Now'));
    expect(testBtn).toBeDefined();
    await click(testBtn!);

    expect(testSkill).toHaveBeenCalledWith(expect.objectContaining({ id: 'arquiteto' }));
    view.unmount();
  });

  it('renders providers tab and panel when renderProviders is passed', async () => {
    const view = await render(
      <MarketplaceView
        initialPlugins={mockPlugins}
        initialSkills={mockSkills}
        renderProviders={() => <div data-testid="custom-providers-panel">Active Providers Content</div>}
        activeProvidersCount={7}
      />
    );

    expect(view.container.textContent).toContain('AI Providers');
    expect(view.container.textContent).toContain('Active Providers Content');
    view.unmount();
  });
});
