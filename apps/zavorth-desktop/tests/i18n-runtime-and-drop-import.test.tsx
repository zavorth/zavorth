// @vitest-environment jsdom
import { act } from 'react';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, pt, RAW_DICTIONARIES } from '@zavorth/ui';
import {
  localeOverridesStore,
  localeStore,
  missingEntries,
  requestMissingTranslations,
} from '../src/core/i18n/LocaleBus';
import { desktopBridge } from '../src/core/bridge/DesktopBridge';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts';
import { EmptySessionView } from '../src/presentation/zones/workspace/EmptySessionView';
import { ProfileView } from '../src/presentation/zones/profile/ProfileView';
import { SidebarRail } from '../src/presentation/zones/sidebar/SidebarRail';
import { activeSessionIdStore, sessionsStore } from '../src/core/session/SessionBus';
import { $userProfile } from '../src/core/profile/UserProfileStore';

const mountedRoots: Root[] = [];

function mountPt(node: React.ReactElement): HTMLDivElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  mountedRoots.push(root);
  act(() => {
    root.render(
      <I18nProvider locale="pt" overrides={pt}>
        {node}
      </I18nProvider>,
    );
  });
  return host;
}

describe('Phase 10 localization completeness, AI translation gap detection & sidebar drop import', () => {
  beforeEach(() => {
    localStorage.clear();
    localeOverridesStore.set({});
    localeStore.set('pt');
    sessionsStore.set([]);
    activeSessionIdStore.set('');
  });

  afterEach(() => {
    while (mountedRoots.length > 0) {
      const root = mountedRoots.pop();
      act(() => {
        root?.unmount();
      });
    }
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('detects missing dictionary keys via RAW_DICTIONARIES and sends them to AI translation IPC', async () => {
    expect(missingEntries('en')).toEqual({});
    expect(missingEntries('pt')).toEqual({});
    expect(missingEntries('es')).toEqual({});

    const originalEs = RAW_DICTIONARIES.es;
    const { 'chat.empty.fullProfile': _removed, ...partialEs } = originalEs;
    Object.defineProperty(RAW_DICTIONARIES, 'es', {
      value: partialEs,
      configurable: true,
      writable: true,
    });

    try {
      const missingSpanish = missingEntries('es');
      expect(Object.keys(missingSpanish).length).toBe(1);
      expect(missingSpanish['chat.empty.fullProfile']).toBe('Full profile');

      localeStore.set('es');
      const spy = vi
        .spyOn(desktopBridge, 'sendIpc')
        .mockResolvedValue({
          locale: 'es',
          translations: {
            'chat.empty.fullProfile': 'Perfil completo',
          },
        });

      const applied = await requestMissingTranslations();
      expect(applied).toBe(1);
      expect(spy).toHaveBeenCalledWith(IPC_CHANNELS.LOCALE_TRANSLATE, {
        locale: 'es',
        entries: expect.objectContaining({ 'chat.empty.fullProfile': 'Full profile' }),
      });

      const remainingAfter = missingEntries('es');
      expect(remainingAfter['chat.empty.fullProfile']).toBeUndefined();
      expect(Object.keys(remainingAfter).length).toBe(0);
    } finally {
      Object.defineProperty(RAW_DICTIONARIES, 'es', {
        value: originalEs,
        configurable: true,
        writable: true,
      });
    }
  });

  it('renders EmptySessionView and ProfileView completely in Portuguese without hardcoded English leaks', () => {
    $userProfile.set({ ...$userProfile.get(), displayName: 'Ermyson' });

    const homeHost = mountPt(<EmptySessionView onSubmitPrompt={vi.fn()} />);
    const homeText = homeHost.textContent ?? '';
    expect(homeText).toContain('Perfil completo');
    expect(homeText).toContain('Modelos');
    expect(homeText).toContain('Sessões');
    expect(homeText).toContain('Mensagens');
    expect(homeText).toContain('Menos');
    expect(homeText).toContain('Mais');
    expect(homeText).not.toContain('Full profile');
    expect(homeText).not.toContain('Top model');

    const profileHost = mountPt(<ProfileView />);
    const profileText = profileHost.textContent ?? '';
    expect(profileText).toContain('Compartilhar');
    expect(profileText).toContain('Atividade de tokens');
    expect(profileText).toContain('Principais plugins');
    expect(profileText).not.toContain('Token activity');
    expect(profileText).not.toContain('Top plugins');
    expect(profileText).not.toContain('Explore agents');
  });

  it('imports a dropped .json conversation file directly into SidebarRail', async () => {
    const host = mountPt(<SidebarRail />);
    const dropzone = host.querySelector('[data-testid="sidebar-conversation-dropzone"]') as HTMLElement;
    expect(dropzone).toBeTruthy();

    const jsonContent = JSON.stringify({
      title: 'Conversa Importada Drop',
      messages: [
        { role: 'user', content: 'Verificar tradução' },
        { role: 'assistant', content: 'Tudo verificado e funcionando.' },
      ],
    });

    const fakeFile = {
      name: 'chat-export.json',
      text: vi.fn().mockResolvedValue(jsonContent),
    } as unknown as File;

    const dragEventData = {
      types: ['Files'],
      files: [fakeFile],
      dropEffect: 'none',
    };

    await act(async () => {
      const dragEnter = new Event('dragenter', { bubbles: true, cancelable: true });
      Object.defineProperty(dragEnter, 'dataTransfer', { value: dragEventData });
      dropzone.dispatchEvent(dragEnter);
    });

    expect(host.querySelector('[data-testid="sidebar-import-drop-overlay"]')?.textContent).toContain(
      'Solte .json ou .md para importar conversa',
    );

    await act(async () => {
      const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(dropEvent, 'dataTransfer', { value: dragEventData });
      dropzone.dispatchEvent(dropEvent);
      await Promise.resolve();
      await Promise.resolve();
    });

    const sessions = sessionsStore.get();
    expect(sessions.some((s) => s.title === 'Conversa Importada Drop')).toBe(true);
    expect(host.querySelector('[data-testid="sidebar-import-drop-notice"]')?.textContent).toContain(
      'Conversa importada para um novo chat.',
    );
  });
});
