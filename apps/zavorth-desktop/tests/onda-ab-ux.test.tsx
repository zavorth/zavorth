import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BotsSidebar,
  DecisionCard,
  I18nProvider,
  MarketplaceView,
  ProceduralAvatar,
  READY_AGENT_TEMPLATES,
  SidebarWorkingBallsBadge,
  type BotSummary,
} from '@zavorth/ui';
import { BotExchangeMarker } from '../src/presentation/zones/conversations/BotExchangeMarker';
import { SideQuestionPanel } from '../src/presentation/zones/conversations/SideQuestionPanel';
import { SidebarQuotaWidget } from '../src/presentation/zones/sidebar/SidebarQuotaWidget';
import { EmptySessionView } from '../src/presentation/zones/workspace/EmptySessionView';
import { ProfileView } from '../src/presentation/zones/profile/ProfileView';
import { ZavorthMascot } from '../src/presentation/components/ZavorthMascot';
import { ZavorthLoadingScreen } from '../src/presentation/components/ZavorthLoadingScreen';
import { BotCreatorView } from '../src/presentation/zones/bots/BotCreatorView';
import { ScheduleView } from '../src/presentation/zones/schedule/ScheduleView';
import { projectJobsForDate } from '../src/presentation/zones/schedule/ScheduleCalendarView';
import { RoomSharedTablesView } from '../src/presentation/zones/conversations/RoomSharedTablesView';
import { RoomFileLibraryView } from '../src/presentation/zones/conversations/RoomFileLibraryView';
import { MachineTelemetrySection } from '../src/presentation/zones/usage/MachineTelemetrySection';
import { VaultSettingsPanel } from '../src/presentation/zones/settings/panels/VaultSettingsPanel';

describe('Onda A + B — ProceduralAvatar 2.0, Sidebar Needs-You/Unified +, DecisionCard A/B/C/D + Timer, BotExchangeMarker', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  });

  const mount = (node: React.ReactElement): HTMLDivElement => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(<I18nProvider locale="pt">{node}</I18nProvider>);
    });
    return container;
  };

  it('renders ProceduralAvatar moods and SidebarWorkingBallsBadge', () => {
    const el = mount(
      <div>
        <ProceduralAvatar name="CTO" mood="thinking" showWorkingBadge={true} />
        <SidebarWorkingBallsBadge />
      </div>,
    );
    const avatar = el.querySelector('[data-avatar-mood="thinking"]');
    expect(avatar).toBeTruthy();
    expect(el.querySelectorAll('[data-testid="avatar-working-balls"]').length).toBe(2);
  });

  it('renders DecisionCard A/B/C/D keycaps, supports letter keyboard shortcut, and shows live waiting timer', () => {
    const onSubmit = vi.fn();
    const el = mount(
      <DecisionCard
        id="dec-abcd-1"
        title="Por onde você quer começar?"
        status="pending"
        statusLabel="Pendente"
        createdAt={Date.now() - 12_000}
        questions={[
          {
            id: 'q1',
            question: 'Por onde você quer começar?',
            isMultiSelect: false,
            allowWriteIn: true,
            options: [
              { id: 'opt-a', label: 'Organizar minhas tarefas', description: 'Listar e priorizar' },
              { id: 'opt-b', label: 'Pesquisar um tema', description: 'Buscar informações' },
              { id: 'opt-c', label: 'Criar um documento', description: 'Texto ou relatório' },
            ],
          },
        ]}
        onSubmitAnswers={onSubmit}
      />,
    );

    expect(el.querySelector('[data-testid="decision-option-keycap-A"]')?.textContent).toBe('A');
    expect(el.querySelector('[data-testid="decision-option-keycap-B"]')?.textContent).toBe('B');
    expect(el.querySelector('[data-testid="decision-option-keycap-C"]')?.textContent).toBe('C');

    const timer = el.querySelector('[data-testid="decision-wait-timer-dec-abcd-1"]');
    expect(timer?.textContent).toContain('Aguardando sua resposta');

    const card = el.querySelector('section')!;
    expect(card.contains(timer)).toBe(false);
    act(() => {
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    });
    const pressedBtn = el.querySelector('button[aria-pressed="true"]');
    expect(pressedBtn?.textContent).toContain('Pesquisar um tema');
  });

  it('renders BotsSidebar Needs-You group, working balls badge on busy bot, and unified + menu', () => {
    const bots: BotSummary[] = [
      { id: 'bot-1', name: 'Organizador', role: 'Tasks', color: '#3b82f6' },
      { id: 'bot-2', name: 'CTO', role: 'Architecture', color: '#ef4444' },
    ];
    const el = mount(
      <BotsSidebar
        bots={bots}
        waitingBotIds={new Set(['bot-1'])}
        workingBotIds={new Set(['bot-2'])}
        onSpawnBotSession={vi.fn()}
        onCreateBot={vi.fn()}
        onCreateGroup={vi.fn()}
        onCreateFolder={vi.fn()}
      />,
    );

    expect(el.querySelector('[data-testid="sidebar-needs-you-group"]')?.textContent).toContain('Organizador');
    expect(el.querySelector('[data-testid="bots-unified-create-trigger"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="avatar-working-balls"]')).toBeTruthy();
  });

  it('renders BotExchangeMarker in both single and grouped multi-agent formats', () => {
    const bots: BotSummary[] = [
      { id: 'cto', name: 'CTO', role: 'Tech', color: '#ef4444' },
      { id: 'qa', name: 'QA', role: 'Quality', color: '#3b82f6' },
    ];
    const el = mount(
      <div>
        <BotExchangeMarker
          bots={bots}
          exchange={{
            fromId: 'zavorth',
            fromName: 'Zavorth',
            targets: [{ id: 'cto', name: 'CTO', status: 'completed' }],
            timestamp: 1700000000000,
          }}
        />
        <BotExchangeMarker
          bots={bots}
          exchange={{
            fromId: 'zavorth',
            fromName: 'Zavorth',
            targets: [
              { id: 'cto', name: 'CTO', status: 'completed' },
              { id: 'qa', name: 'QA', status: 'working' },
            ],
            timestamp: 1700000000000,
          }}
        />
      </div>,
    );
    const markers = el.querySelectorAll('[data-testid="bot-exchange-marker"]');
    expect(markers).toHaveLength(2);
    expect(markers[0]?.textContent).toContain('CTO');
    expect(markers[1]?.textContent).toMatch(/2 (agentes|agents)/);
  });

  it('renders SidebarQuotaWidget only when real quota entries are present', () => {
    const emptyEl = mount(<SidebarQuotaWidget initialEntries={[]} />);
    expect(emptyEl.querySelector('[data-testid="sidebar-quota-widget"]')).toBeNull();

    const populatedEl = mount(
      <SidebarQuotaWidget
        initialEntries={[
          { id: 'openai:1', name: 'ChatGPT Plus', provider: 'openai', percentRemaining: 74, resetAt: null },
        ]}
      />,
    );
    const widget = populatedEl.querySelector('[data-testid="sidebar-quota-widget"]');
    expect(widget?.textContent).toContain('ChatGPT Plus');
    expect(widget?.textContent).toContain('74%');
  });

  it('submits isolated questions in SideQuestionPanel and renders the answer', async () => {
    const onAsk = vi.fn().mockResolvedValue('Resposta isolada sem poluir o chat.');
    const el = mount(
      <SideQuestionPanel
        open={true}
        channelName="geral"
        agent={{ id: 'cto', name: 'CTO', role: 'Tech', color: '#ef4444' }}
        onClose={vi.fn()}
        onAskQuestion={onAsk}
      />,
    );
    const input = el.querySelector('[data-testid="side-question-input"]') as HTMLTextAreaElement;
    const submit = el.querySelector('[data-testid="side-question-submit"]') as HTMLButtonElement;
    expect(input).toBeTruthy();

    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(input, 'Qual a arquitetura?');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      submit.click();
    });

    expect(onAsk).toHaveBeenCalledWith('Qual a arquitetura?');
    expect(el.textContent).toContain('Resposta isolada sem poluir o chat.');
  });

  it('renders reformulated EmptySessionView with live activity card, ZavorthMascot, ProfileView + edit drawer, and ZavorthLoadingScreen', () => {
    const el = mount(
      <div>
        <EmptySessionView />
        <ZavorthMascot size={32} />
        <ProfileView />
        <ZavorthLoadingScreen visible={true} />
      </div>,
    );
    expect(el.querySelector('[data-testid="home-activity-card"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="zavorth-mascot"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="profile-view"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="zavorth-loading-screen"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="zavorth-crew-lineup"]')).toBeTruthy();

    const editBtn = el.querySelector('[data-testid="profile-edit-trigger"]') as HTMLButtonElement;
    act(() => {
      editBtn.click();
    });
    expect(el.querySelector('[data-testid="profile-edit-drawer"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="profile-custom-color-input"]')).toBeTruthy();
  });

  it('renders Wave C BotCreatorView advanced config (fallback, reasoning, 3-tier permissions, AGENTS.md, export)', () => {
    const onCreated = vi.fn();
    const el = mount(<BotCreatorView onBotCreated={onCreated} />);
    const toggle = el.querySelector('[data-testid="bot-advanced-config-toggle"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    act(() => {
      toggle.click();
    });
    expect(el.querySelector('[data-testid="bot-advanced-config-panel"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="bot-fallback-model-select"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="bot-reasoning-effort-group"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="bot-permission-mode-group"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="bot-agents-md-input"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="bot-export-template-button"]')).toBeTruthy();
  });

  it('renders Wave D MarketplaceView Ready Agents tab with 18 OpenBot-inspired presets and installs in 1 click', () => {
    expect(READY_AGENT_TEMPLATES.length).toBeGreaterThanOrEqual(18);
    const onInstall = vi.fn();
    const el = mount(<MarketplaceView initialTab="agents" onInstallAgentTemplate={onInstall} />);
    expect(el.querySelector('[data-testid="tab-agents"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="marketplace-ready-agents"]')).toBeTruthy();

    const installBtn = el.querySelector('[data-testid="install-ready-agent-tpl-personal-organizer"]') as HTMLButtonElement;
    expect(installBtn).toBeTruthy();
    act(() => {
      installBtn.click();
    });
    expect(onInstall).toHaveBeenCalledTimes(1);
    const createdBot = onInstall.mock.calls[0]?.[0] as BotSummary;
    expect(createdBot.name).toBeTruthy();
    expect(createdBot.agentsMd).toBeTruthy();
  });

  it('implements Wave E ScheduleView with Calendar (Month/Week/Day), Webhooks, and Execution History', () => {
    const monday = new Date(2026, 11, 7, 10, 0, 0); // Monday
    const sunday = new Date(2026, 11, 6, 10, 0, 0); // Sunday
    const weekdayJobs = [
      { id: 'j1', name: 'Morning Standup', schedule: '30 9 * * 1-5', prompt: 'Summarize updates', enabled: true },
      { id: 'j2', name: 'Daily Backup', schedule: '0 22 * * *', prompt: 'Check backup', enabled: true },
    ];
    expect(projectJobsForDate(weekdayJobs, monday).map((o) => o.job.id)).toEqual(['j1', 'j2']);
    expect(projectJobsForDate(weekdayJobs, sunday).map((o) => o.job.id)).toEqual(['j2']);

    const el = mount(<ScheduleView />);
    const calTab = el.querySelector('[data-testid="schedule-view-calendar"]') as HTMLButtonElement;
    const webhooksTab = el.querySelector('[data-testid="schedule-view-webhooks"]') as HTMLButtonElement;
    const historyTab = el.querySelector('[data-testid="schedule-view-history"]') as HTMLButtonElement;
    expect(calTab).toBeTruthy();
    expect(webhooksTab).toBeTruthy();
    expect(historyTab).toBeTruthy();

    act(() => calTab.click());
    expect(el.querySelector('[data-testid="schedule-calendar-view"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="calendar-scale-week"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="calendar-scale-day"]')).toBeTruthy();

    act(() => webhooksTab.click());
    expect(el.querySelector('[data-testid="schedule-webhooks-panel"]')).toBeTruthy();

    act(() => historyTab.click());
    expect(el.querySelector('[data-testid="schedule-history-panel"]')).toBeTruthy();
  });

  it('implements Wave F Shared Tables, Room File Library, Machine Telemetry, and Vault Per-Agent Approvals', () => {
    const el = mount(
      <div>
        <RoomSharedTablesView channelId="ch-test" channelName="geral" />
        <RoomFileLibraryView channelId="ch-test" channelName="geral" messages={[]} />
        <MachineTelemetrySection />
        <VaultSettingsPanel />
      </div>,
    );
    expect(el.querySelector('[data-testid="channel-tables-view"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="channel-files-view"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="machine-telemetry-section"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="vault-agent-approvals"]')).toBeTruthy();

    const createBtn = el.querySelector('[data-testid="room-table-create-btn"]') as HTMLButtonElement;
    act(() => createBtn.click());
    const confirmBtn = el.querySelector('[data-testid="room-table-confirm-btn"]') as HTMLButtonElement;
    act(() => confirmBtn.click());
    expect(el.querySelector('[data-testid="room-table-add-row"]')).toBeTruthy();
  });
});
