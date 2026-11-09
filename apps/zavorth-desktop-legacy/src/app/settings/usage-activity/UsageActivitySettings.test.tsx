import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { I18nProvider } from '@/i18n';
import { UsageActivitySettings } from './UsageActivitySettings';
import * as stateModule from './use-usage-activity-state';

describe('UsageActivitySettings', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the header and title correctly in English', async () => {
    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <UsageActivitySettings />
        </I18nProvider>
      );
    });
    expect(screen.getByText('Usage & Activity')).toBeDefined();
    expect(
      screen.getByText('Token consumption history, conversations, and most used tools')
    ).toBeDefined();
  });

  it('renders all 5 metric cards with proper internationalized labels', async () => {
    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <UsageActivitySettings />
        </I18nProvider>
      );
    });
    expect(screen.getByText('Total tokens')).toBeDefined();
    expect(screen.getByText('Token peak')).toBeDefined();
    expect(screen.getByText('Longest chat')).toBeDefined();
    expect(screen.getByText('Current streak')).toBeDefined();
    expect(screen.getByText('Longest streak')).toBeDefined();
  });

  it('renders heatmap section, dynamic day labels and filter buttons', async () => {
    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <UsageActivitySettings />
        </I18nProvider>
      );
    });
    expect(screen.getByText('Token activity')).toBeDefined();
    expect(screen.getByText('Mon')).toBeDefined();
    expect(screen.getByText('Wed')).toBeDefined();
    expect(screen.getByText('Fri')).toBeDefined();

    const dailyBtn = screen.getByText('Daily');
    const weeklyBtn = screen.getByText('Weekly');
    const cumulativeBtn = screen.getByText('Cumulative');

    expect(dailyBtn).toBeDefined();
    expect(weeklyBtn).toBeDefined();
    expect(cumulativeBtn).toBeDefined();

    await act(async () => {
      fireEvent.click(weeklyBtn);
    });
    expect(weeklyBtn.className).toContain('text-white font-medium');

    await act(async () => {
      fireEvent.click(cumulativeBtn);
    });
    expect(cumulativeBtn.className).toContain('text-white font-medium');
  });

  it('renders insights of activity and clean empty tools state', async () => {
    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <UsageActivitySettings />
        </I18nProvider>
      );
    });
    expect(screen.getByText('Activity insights')).toBeDefined();
    expect(screen.getByText('Most used tools')).toBeDefined();
    expect(screen.getByText('Fast mode')).toBeDefined();
    expect(screen.getByText('Most used reasoning')).toBeDefined();
    expect(screen.getByText('Skills explored')).toBeDefined();
    expect(screen.getByText('Total skills used')).toBeDefined();
    expect(screen.getByText('Total chats')).toBeDefined();
    expect(screen.getByText('No tool executions recorded yet.')).toBeDefined();
  });

  it('renders dynamic and agnostic tool items when executions exist', async () => {
    vi.spyOn(stateModule, 'useUsageActivityState').mockReturnValue({
      data: {
        metrics: {
          totalTokens: 1250000,
          peakDailyTokens: 450000,
          longestSessionDuration: '14m 20s',
          longestSessionSeconds: 860,
          currentStreakDays: 3,
          maxStreakDays: 7,
          activeStreak: true,
        },
        heatmap: {
          weeks: [],
          totalTrackedTokens: 1250000,
          startDate: '2026-01-01',
          endDate: '2026-09-24',
        },
        insights: {
          fastModeUsed: true,
          fastModeSummary: '4 chats',
          mostUsedReasoning: 'high (80%)',
          skillsExplored: 15,
          totalSkillsUsed: 10,
          totalChats: 8,
        },
        topTools: {
          tools: [
            { name: 'mcp__filesystem__list_directory', count: 42, percentage: 50, iconName: 'mcp_extension' },
            { name: 'run_command', count: 28, percentage: 33, iconName: 'cli_execution' },
            { name: 'custom_plugin_weather', count: 14, percentage: 17, iconName: 'general_capability' },
          ],
          totalInvocations: 84,
        },
      },
      loading: false,
      error: null,
      filter: 'daily',
      setFilter: vi.fn(),
      reload: vi.fn(),
    });

    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <UsageActivitySettings />
        </I18nProvider>
      );
    });

    expect(screen.getByText('mcp__filesystem__list_directory')).toBeDefined();
    expect(screen.getByText('run_command')).toBeDefined();
    expect(screen.getByText('custom_plugin_weather')).toBeDefined();
    expect(screen.getByText('42 executions')).toBeDefined();
    expect(screen.getByText('28 executions')).toBeDefined();
    expect(screen.getByText('14 executions')).toBeDefined();
  });
});
