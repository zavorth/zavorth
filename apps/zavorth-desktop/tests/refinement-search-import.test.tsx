// @vitest-environment jsdom
import { act } from 'react';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider, pt, SessionsSidebar } from '@zavorth/ui';
import { AppearancePanel } from '../src/presentation/zones/settings/panels/AppearancePanel';
import { CommandPaletteModal } from '../src/presentation/shell/CommandPaletteModal';
import { EmptySessionView } from '../src/presentation/zones/workspace/EmptySessionView';
import { ScheduleView } from '../src/presentation/zones/schedule/ScheduleView';
import {
  activeSessionIdStore,
  importConversationSession,
  parseImportedConversationText,
  sessionsStore,
} from '../src/core/session/SessionBus';
import { $userProfile } from '../src/core/profile/UserProfileStore';

function mountPt(node: React.ReactElement): HTMLDivElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <I18nProvider locale="pt" catalog={{ ...EN_MESSAGES, ...pt }}>
        {node}
      </I18nProvider>,
    );
  });
  return host;
}

describe('Phase 9 refinement, global message search, conversation import & cron blueprints', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionsStore.set([]);
    activeSessionIdStore.set('');
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('keeps sidebar hover clean with a single ... trigger opening readable labeled menu actions', () => {
    const onDeleteSession = vi.fn();
    const host = mountPt(
      <SessionsSidebar
        sessions={[
          {
            id: 's-menu',
            title: 'Arquitetura Modular',
            isPinned: false,
            createdAt: 1000,
            updatedAt: 2000,
          },
        ]}
        onSelectSession={vi.fn()}
        onTogglePin={vi.fn()}
        onToggleUnreadSession={vi.fn()}
        onArchiveSession={vi.fn()}
        onDeleteSession={onDeleteSession}
      />,
    );

    // Inline row stays uncluttered: no direct unread/delete clutter before opening "..." menu
    expect(host.querySelector('[data-testid="session-actions-menu-trigger-s-menu"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="session-unread-btn-s-menu"]')).toBeNull();
    expect(host.querySelector('[data-testid="session-delete-btn-s-menu"]')).toBeNull();

    act(() => {
      (host.querySelector('[data-testid="session-actions-menu-trigger-s-menu"]') as HTMLButtonElement).click();
    });

    const menu = host.querySelector('[data-testid="session-actions-menu-s-menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('Abrir lado a lado');
    expect(menu?.textContent).toContain('Marcar como não lida');
    expect(menu?.textContent).not.toContain('Adiar');
    expect(menu?.textContent).toContain('Arquivar conversa');
    expect(menu?.textContent).toContain('Excluir conversa');
  });

  it('modernizes AppearancePanel with flagship swatches, expandable extra skins, and clean importer', () => {
    const host = mountPt(<AppearancePanel />);

    // Default renders compact flagship swatches without all 27 pills crowding UI
    expect(host.querySelector('[data-testid="appearance-skin-tokyo-night"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="appearance-skin-nord-frost"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="appearance-skin-synthwave-84"]')).toBeNull();

    const expandBtn = host.querySelector('[data-testid="appearance-toggle-all-skins"]') as HTMLButtonElement;
    expect(expandBtn).not.toBeNull();
    act(() => {
      expandBtn.click();
    });

    expect(host.querySelector('[data-testid="appearance-skin-synthwave-84"]')).not.toBeNull();
    const modsGrid = host.querySelector('[data-testid="appearance-theme-mods-grid"]');
    expect(modsGrid?.textContent).toContain('Partículas');
    expect(modsGrid?.textContent).not.toContain('Warm cream in light mode');
  });

  it('searches across all conversation messages in CommandPaletteModal and focuses target message', () => {
    sessionsStore.set([
      {
        id: 'sess-search-1',
        title: 'Banco PostgreSQL',
        isPinned: false,
        createdAt: 1000,
        updatedAt: 2000,
        messages: [
          {
            id: 'msg-pg-1',
            role: 'user',
            content: 'Precisamos revisar o pool de conexões pgbouncer hoje.',
            timestamp: 1100,
          },
          {
            id: 'msg-pg-2',
            role: 'assistant',
            content: 'Recomendo ajustar max_client_conn para 200.',
            timestamp: 1200,
          },
        ],
      },
    ]);

    const focusSpy = vi.fn();
    window.addEventListener('zavorth:focus-message', focusSpy);

    const onClose = vi.fn();
    const host = mountPt(<CommandPaletteModal isOpen onClose={onClose} />);

    act(() => {
      (host.querySelector('[data-testid="command-palette-mode-messages"]') as HTMLButtonElement).click();
    });

    const input = host.querySelector('[data-testid="command-palette-input"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(input, 'pgbouncer');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const hits = host.querySelectorAll('[data-testid="command-palette-item"]');
    expect(hits.length).toBe(1);
    expect(hits[0]?.textContent).toContain('Banco PostgreSQL');
    expect(hits[0]?.textContent).toContain('pgbouncer');

    act(() => {
      (hits[0] as HTMLElement).click();
    });
    expect(activeSessionIdStore.get()).toBe('sess-search-1');
    expect(onClose).toHaveBeenCalled();

    window.removeEventListener('zavorth:focus-message', focusSpy);
  });

  it('imports JSON and Markdown transcripts cleanly into new workspace sessions', () => {
    const parsedMd = parseImportedConversationText(
      'notes.md',
      '# Migração Cloud\n\n## User\nComo mover o Redis?\n\n## Assistant\nUse snapshot RDB antes da janela.',
    );
    expect(parsedMd?.title).toBe('Migração Cloud');
    expect(parsedMd?.messages.length).toBe(2);

    const createdId = importConversationSession(
      'backup.json',
      JSON.stringify({
        title: 'Auditoria Trimestral',
        messages: [
          { role: 'user', content: 'Verificar tokens expirados' },
          { role: 'assistant', content: 'Todos os segredos estão válidos.' },
        ],
      }),
    );
    expect(createdId).toBeTruthy();
    expect(activeSessionIdStore.get()).toBe(createdId);
    const created = sessionsStore.get().find((s) => s.id === createdId);
    expect(created?.title).toBe('Auditoria Trimestral');
    expect(created?.messages.length).toBe(2);
  });

  it('localizes EmptySessionView greeting and pre-fills ScheduleView starter blueprints', () => {
    $userProfile.set({
      ...$userProfile.get(),
      displayName: 'Eremita',
    });

    const emptyHost = mountPt(<EmptySessionView />);
    expect(emptyHost.textContent).toContain('O que vamos construir, Eremita?');

    const scheduleHost = mountPt(<ScheduleView />);
    const newBtn = scheduleHost.querySelector('[data-testid="schedule-new-btn"]') as HTMLButtonElement;
    expect(newBtn).not.toBeNull();
    act(() => {
      newBtn.click();
    });

    const bpBtn = scheduleHost.querySelector('[data-testid="schedule-blueprint-git-summary"]') as HTMLButtonElement;
    expect(bpBtn).not.toBeNull();
    act(() => {
      bpBtn.click();
    });

    const inputs = scheduleHost.querySelectorAll('form input[type="text"]');
    expect((inputs[0] as HTMLInputElement).value).toBe('Resumo diário de código');
  });
});
