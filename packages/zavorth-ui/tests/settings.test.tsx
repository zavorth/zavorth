// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { SettingsView } from '../src/features/settings/SettingsView';
import { parseSettingsTab, SETTINGS_TABS } from '../src/features/settings/settingsTabs';
import type { SettingsHost, SettingsTabId } from '../src/features/settings/types';
import type { ZavorthLocale } from '../src/i18n/locales';
import { ThemeProvider } from '../src/themes/provider';
import { changeInput, chooseRadio, click, dispatch, render, settle } from './harness';

/**
 * The settings surface is a table of contents beside the panel it names.
 *
 * These suites prove the two halves agree: the rail offers the tabs that
 * exist, the panel answers the tab that is chosen, and a choice about the
 * operator's language reaches the host instead of staying inside the view.
 *
 * They also prove the surface never dresses a failure up as a fact: a
 * machine that cannot be read is not a machine with unknown facts, and a
 * language that cannot be saved is not a language that was saved.
 */

function makeHost(overrides: Partial<SettingsHost> = {}): SettingsHost {
  return {
    locale: 'en',
    followsSystemLocale: false,
    systemLanguageTag: 'en-US',
    onLocaleChange: () => {},
    systemInfoStatus: 'ready',
    systemInfo: {
      appVersion: '2.0.0',
      platform: 'Windows',
      architecture: '64-bit',
      electronVersion: '40.0.0',
      workspacePath: 'C:/work',
    },
    ...overrides,
  };
}

function tabFor(container: HTMLElement, name: string): HTMLElement {
  const tab = [...container.querySelectorAll('.zv-settings__tab')].find((candidate) =>
    candidate.textContent?.trim() === name,
  );

  if (!(tab instanceof HTMLElement)) {
    throw new Error(`The settings rail has no tab named ${name}.`);
  }

  return tab;
}

function localeOptionFor(container: HTMLElement, name: string): HTMLElement {
  const option = [...container.querySelectorAll('.zv-settings__locale-option')].find((candidate) =>
    candidate.querySelector('.zv-settings__locale-label')?.textContent === name,
  );

  if (!(option instanceof HTMLElement)) {
    throw new Error(`The language list has no option named ${name}.`);
  }

  return option;
}

function localeInputFor(container: HTMLElement, name: string): HTMLInputElement {
  const input = localeOptionFor(container, name).querySelector('input[type="radio"]');

  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`The language option named ${name} has no radio button.`);
  }

  return input;
}

describe('the settings registry', () => {
  it('names the tabs the new desktop can honestly offer', () => {
    expect(SETTINGS_TABS.map((tab) => tab.id)).toEqual(['general', 'appearance', 'about']);
  });

  it('separates the about tab from the preferences above it', () => {
    const about = SETTINGS_TABS.find((tab) => tab.id === 'about');
    const general = SETTINGS_TABS.find((tab) => tab.id === 'general');

    expect(about?.gapBefore).toBe(true);
    expect(general?.gapBefore).toBeUndefined();
  });

  it('reads a tab out of a link', () => {
    expect(parseSettingsTab('appearance')).toBe('appearance');
    expect(parseSettingsTab('  ABOUT ')).toBe('about');
  });

  it('refuses a link that names a tab that does not exist', () => {
    expect(parseSettingsTab('providers')).toBeNull();
    expect(parseSettingsTab('')).toBeNull();
    expect(parseSettingsTab(undefined)).toBeNull();
  });
});

describe('the settings surface', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('opens on the general tab and answers it', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    expect(view.container.querySelector('.zv-settings__locale-list')).not.toBeNull();
    expect(view.container.querySelector('.zv-theme-picker')).toBeNull();

    view.unmount();
  });

  it('switches to the appearance tab and shows the theme picker', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'Appearance'));

    expect(view.container.querySelector('.zv-theme-picker')).not.toBeNull();
    expect(view.container.querySelector('.zv-settings__locale-list')).toBeNull();

    view.unmount();
  });

  it('keeps the brightness in one radio group, so the arrows walk it', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'Appearance'));

    const radios = [...view.container.querySelectorAll('.zv-theme-picker__mode-input')];
    const names = new Set(radios.map((radio) => radio.getAttribute('name')));
    const checked = radios.filter((radio) => (radio as HTMLInputElement).checked);

    expect(radios.length).toBe(3);
    expect(names.size).toBe(1);
    expect(checked.length).toBe(1);

    view.unmount();
  });

  it('takes the brightness the operator chose', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'Appearance'));

    const dark = [...view.container.querySelectorAll('.zv-theme-picker__mode')].find(
      (candidate) => candidate.textContent?.trim() === 'Dark',
    );
    const input = dark?.querySelector('input[type="radio"]');

    if (!(input instanceof HTMLInputElement)) {
      throw new Error('The brightness group has no dark choice.');
    }

    await chooseRadio(input);

    expect(document.documentElement.getAttribute('data-zv-mode')).toBe('dark');

    view.unmount();
  });

  it('shows the facts of the machine in the about tab', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'About'));

    const facts = view.container.textContent ?? '';
    expect(facts).toContain('2.0.0');
    expect(facts).toContain('Windows');
    expect(facts).toContain('64-bit');

    view.unmount();
  });

  it('says that the facts are still being read', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost({ systemInfoStatus: 'loading', systemInfo: undefined })} />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'About'));

    expect(view.container.textContent).toContain('Reading the information of this installation');
    expect(view.container.querySelector('.zv-settings__facts')).toBeNull();

    view.unmount();
  });

  it('offers another attempt when the facts could not be read', async () => {
    let attempts = 0;
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost({
            systemInfoStatus: 'error',
            systemInfo: undefined,
            onRetrySystemInfo: () => {
              attempts += 1;
            },
          })}
        />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'About'));

    expect(view.container.textContent).toContain('could not be read');

    const retry = [...view.container.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === 'Retry',
    );
    if (!(retry instanceof HTMLElement)) {
      throw new Error('The failed about panel offers no attempt.');
    }

    await click(retry);

    expect(attempts).toBe(1);

    view.unmount();
  });

  it('says that the window cannot read the facts at all', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost({ systemInfoStatus: 'unavailable', systemInfo: undefined })} />
      </ThemeProvider>,
    );

    await click(tabFor(view.container, 'About'));

    expect(view.container.textContent).toContain('cannot read the information');
    expect(view.container.textContent).not.toContain('Unknown');

    view.unmount();
  });

  it('marks the chosen language as the selection', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost({ locale: 'pt' })} />
      </ThemeProvider>,
    );

    const portuguese = localeInputFor(view.container, 'Português');
    const english = localeInputFor(view.container, 'English');

    expect(portuguese.checked).toBe(true);
    expect(portuguese.closest('.zv-settings__locale-option')?.className).toContain('is-active');
    expect(english.checked).toBe(false);

    view.unmount();
  });

  it('tells the host which language the operator chose', async () => {
    const chosen: (ZavorthLocale | null)[] = [];
    const host = makeHost({
      onLocaleChange: (locale) => {
        chosen.push(locale);
      },
    });

    const view = await render(
      <ThemeProvider>
        <SettingsView host={host} />
      </ThemeProvider>,
    );

    await chooseRadio(localeInputFor(view.container, 'Português'));

    expect(chosen).toEqual(['pt']);

    view.unmount();
  });

  it('lets the operator hand the language back to the system', async () => {
    const chosen: (ZavorthLocale | null)[] = [];
    const host = makeHost({
      followsSystemLocale: false,
      onLocaleChange: (locale) => {
        chosen.push(locale);
      },
    });

    const view = await render(
      <ThemeProvider>
        <SettingsView host={host} />
      </ThemeProvider>,
    );

    await chooseRadio(localeInputFor(view.container, 'Follow the system'));

    expect(chosen).toEqual([null]);

    view.unmount();
  });

  it('says that the language could not be saved, and offers another attempt', async () => {
    let attempts = 0;
    const host = makeHost({
      onLocaleChange: () => {
        attempts += 1;
        return Promise.reject(new Error('the disk refused the write'));
      },
    });

    const view = await render(
      <ThemeProvider>
        <SettingsView host={host} />
      </ThemeProvider>,
    );

    await chooseRadio(localeInputFor(view.container, 'Português'));

    expect(view.container.textContent).toContain('could not be saved');

    const retry = [...view.container.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === 'Retry',
    );
    if (!(retry instanceof HTMLElement)) {
      throw new Error('The failed language change offers no attempt.');
    }

    await click(retry);

    expect(attempts).toBe(2);

    view.unmount();
  });

  it('lets the newest language choice own the screen', async () => {
    const releases: Array<() => void> = [];
    const host = makeHost({
      onLocaleChange: () =>
        new Promise<void>((resolve) => {
          releases.push(resolve);
        }),
    });

    const view = await render(
      <ThemeProvider>
        <SettingsView host={host} />
      </ThemeProvider>,
    );

    await chooseRadio(localeInputFor(view.container, 'Português'));
    await chooseRadio(localeInputFor(view.container, 'English'));

    // The first choice answers late. It must not clear the state of the choice
    // the operator is still waiting for.
    releases[0]?.();
    await settle();

    expect(view.container.querySelector('[role="status"]')?.textContent).toContain(
      'Saving the language choice',
    );
    expect(localeInputFor(view.container, 'English').checked).toBe(true);

    releases[1]?.();
    await settle();

    expect(view.container.querySelector('[role="status"]')).toBeNull();

    view.unmount();
  });

  it('names the language the system asks for', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost({ followsSystemLocale: true, systemLanguageTag: 'pt-BR' })}
        />
      </ThemeProvider>,
    );

    expect(view.container.textContent).toContain('System language:');

    view.unmount();
  });

  it('names the script of the language the system asks for', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost({ followsSystemLocale: true, systemLanguageTag: 'zh-Hant' })}
        />
      </ThemeProvider>,
    );

    const hint = view.container.querySelector('.zv-settings__locale-hint')?.textContent ?? '';

    expect(hint).toContain('Traditional Chinese');

    view.unmount();
  });

  it('says that the language is being saved while the choice is on its way', async () => {
    let release: (() => void) | undefined;
    const host = makeHost({
      onLocaleChange: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    });

    const view = await render(
      <ThemeProvider>
        <SettingsView host={host} />
      </ThemeProvider>,
    );

    await chooseRadio(localeInputFor(view.container, 'Português'));

    const status = view.container.querySelector('[role="status"]');
    expect(status?.textContent).toContain('Saving the language choice');

    release?.();
    await settle();

    expect(view.container.querySelector('[role="status"]')).toBeNull();

    view.unmount();
  });

  it('says that the language the system asks for is not available', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost({ followsSystemLocale: true, systemLanguageTag: 'is-IS' })}
        />
      </ThemeProvider>,
    );

    const hint = view.container.querySelector('.zv-settings__locale-hint')?.textContent ?? '';

    expect(hint).toContain('not available');
    expect(hint).toContain('using');

    view.unmount();
  });

  it('narrows the language list down to what the operator typed', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    const search = view.container.querySelector('.zv-settings__locale-search input');
    if (!(search instanceof HTMLInputElement)) {
      throw new Error('The language panel has no search field.');
    }

    await changeInput(search, 'portu');

    const labels = [...view.container.querySelectorAll('.zv-settings__locale-label')].map(
      (label) => label.textContent,
    );

    expect(labels).toContain('Português');
    expect(labels).not.toContain('Deutsch');

    view.unmount();
  });

  it('finds a language by the name the operator reads in their own language', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost({ locale: 'pt' })} />
      </ThemeProvider>,
    );

    const search = view.container.querySelector('.zv-settings__locale-search input');
    if (!(search instanceof HTMLInputElement)) {
      throw new Error('The language panel has no search field.');
    }

    await changeInput(search, 'chinês');

    const labels = [...view.container.querySelectorAll('.zv-settings__locale-label')].map(
      (label) => label.textContent,
    );

    expect(labels).toContain('简体中文');

    view.unmount();
  });

  it('keeps the languages in one radio group, so the arrows walk them', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} />
      </ThemeProvider>,
    );

    const radios = [...view.container.querySelectorAll('.zv-settings__locale-input')];
    const names = new Set(radios.map((radio) => radio.getAttribute('name')));

    expect(radios.length).toBeGreaterThan(1);
    expect(names.size).toBe(1);

    view.unmount();
  });

  it('follows the tab the host owns', async () => {
    const requested: SettingsTabId[] = [];
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost()}
          activeTab="appearance"
          onTabChange={(tab) => requested.push(tab)}
        />
      </ThemeProvider>,
    );

    expect(view.container.querySelector('.zv-theme-picker')).not.toBeNull();

    await click(tabFor(view.container, 'About'));

    expect(requested).toEqual(['about']);
    expect(view.container.querySelector('.zv-theme-picker')).not.toBeNull();

    view.unmount();
  });

  it('tells the operator when the section asked for does not exist', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView host={makeHost()} noticeKey="settings.notice.unknownTab" />
      </ThemeProvider>,
    );

    expect(view.container.querySelector('.zv-settings__notice')?.textContent).toContain(
      'The requested section does not exist',
    );

    view.unmount();
  });

  it('filters navigation tabs based on search query', async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost()}
          extraTabs={[
            {
              id: 'shortcuts',
              label: 'Shortcuts',
              icon: 'chrome.keyboard',
              keywords: ['keybinds', 'keyboard', 'hotkeys'],
              render: () => <div data-testid="shortcuts-panel">Shortcuts</div>,
            },
            {
              id: 'haptics',
              label: 'Haptics & Audio',
              icon: 'chrome.volume',
              keywords: ['sound', 'audio', 'vibration', 'tick'],
              render: () => <div data-testid="haptics-panel">Haptics</div>,
            },
          ]}
        />
      </ThemeProvider>,
    );

    const searchInput = view.container.querySelector('[data-testid="settings-search-input"]');
    expect(searchInput).not.toBeNull();

    // Search for "haptics"
    await changeInput(searchInput as HTMLInputElement, 'haptics');

    const tabs = [...view.container.querySelectorAll('.zv-settings__tab-label')].map(
      (el) => el.textContent?.trim(),
    );
    expect(tabs).toContain('Haptics & Audio');
    expect(tabs).not.toContain('General');
    expect(tabs).not.toContain('Appearance');

    // Search for "keyboard" (matches keyword of shortcuts)
    await changeInput(searchInput as HTMLInputElement, 'keyboard');
    const filteredTabs = [...view.container.querySelectorAll('.zv-settings__tab-label')].map(
      (el) => el.textContent?.trim(),
    );
    expect(filteredTabs).toContain('Shortcuts');
    expect(filteredTabs).not.toContain('Haptics & Audio');

    // Search for nonexistent term shows empty state
    await changeInput(searchInput as HTMLInputElement, 'nonexistent-query-xyz');
    expect(view.container.querySelector('[data-testid="settings-empty-search"]')).not.toBeNull();
    expect(view.container.textContent).toContain('No settings match "nonexistent-query-xyz".');

    // Clearing restores all tabs
    await changeInput(searchInput as HTMLInputElement, '');
    const restoredTabs = [...view.container.querySelectorAll('.zv-settings__tab-label')].map(
      (el) => el.textContent?.trim(),
    );
    expect(restoredTabs).toContain('General');
    expect(restoredTabs).toContain('Appearance');
    expect(restoredTabs).toContain('Shortcuts');
    expect(restoredTabs).toContain('Haptics & Audio');

    view.unmount();
  });

  it('navigates to first matched tab on Enter keypress in search input', async () => {
    const requested: string[] = [];
    const view = await render(
      <ThemeProvider>
        <SettingsView
          host={makeHost()}
          onTabChange={(tab) => requested.push(tab)}
          extraTabs={[
            {
              id: 'haptics',
              label: 'Haptics & Audio',
              icon: 'chrome.volume',
              keywords: ['sound', 'audio', 'vibration', 'tick'],
              render: () => <div data-testid="haptics-panel">Haptics</div>,
            },
          ]}
        />
      </ThemeProvider>,
    );

    const searchInput = view.container.querySelector(
      '[data-testid="settings-search-input"]',
    ) as HTMLInputElement;

    await changeInput(searchInput, 'vibration');

    // Trigger Enter key
    await dispatch(
      searchInput,
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await settle();

    expect(requested).toContain('haptics');

    view.unmount();
  });
});
