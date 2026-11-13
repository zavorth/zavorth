import React, { useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { SettingsView } from '@zavorth/ui';
import type { SettingsHost } from '@zavorth/ui';

import { localePreferenceStore, localeStore, setLocale } from '@/core/i18n/LocaleBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import {
  closeSettings,
  loadSystemInfo,
  setSettingsTab,
  settingsNoticeStore,
  settingsTabStore,
  systemInfoStatusStore,
  systemInfoStore,
} from '@/core/settings/SettingsBus';

export interface SettingsSurfaceProps {
  readonly className?: string;
}

/**
 * The desktop's settings.
 *
 * The surface belongs to the design system; this adapter gives it what only
 * the desktop knows: the language the operator picked and the facts about the
 * machine. The tab is owned here too, because the desktop is what writes it
 * into the address bar.
 */
export const SettingsSurface: React.FC<SettingsSurfaceProps> = ({ className }) => {
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const activeTab = useStore(settingsTabStore);
  const notice = useStore(settingsNoticeStore);
  const systemInfo = useStore(systemInfoStore);
  const systemInfoStatus = useStore(systemInfoStatusStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  useEffect(() => {
    void loadSystemInfo();
  }, []);

  const host = useMemo<SettingsHost>(
    () => ({
      locale,
      followsSystemLocale: localePreference === null,
      systemLanguageTag: typeof navigator === 'undefined' ? null : navigator.language,
      onLocaleChange: async (next) => {
        await setLocale(next);
      },
      systemInfoStatus,
      systemInfo: systemInfo
        ? {
          appVersion: systemInfo.appVersion,
          platform: systemInfo.platform,
          architecture: systemInfo.architecture,
          electronVersion: systemInfo.electronVersion,
          workspacePath: activeWorkspace.path,
        }
        : undefined,
      onRetrySystemInfo: () => {
        void loadSystemInfo();
      },
    }),
    [activeWorkspace.path, locale, localePreference, systemInfo, systemInfoStatus],
  );

  return (
    <SettingsView
      host={host}
      activeTab={activeTab}
      onTabChange={setSettingsTab}
      onNavigateBack={closeSettings}
      noticeKey={notice ?? undefined}
      className={className}
    />
  );
};
