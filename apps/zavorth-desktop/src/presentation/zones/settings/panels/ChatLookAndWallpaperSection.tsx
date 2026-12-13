import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconRefresh } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { importThemeFromInput } from '@/core/theme/CustomThemeBus';
import {
  chatLookStore,
  loadSyncedChatLook,
  updateChatLook,
  type ChatDensityLook,
  type ChatTextSize,
  type ChatWallpaperPreset,
  type LayoutSkinId,
} from '@/core/theme/ChatLookSettingsBus';
import {
  $responseTonePreset,
  setResponseTonePreset,
  type ResponseTonePreset,
} from '@/core/personalization/responseToneStore';

interface WatchedThemeEntry {
  readonly id: string;
  readonly name: string;
  readonly rawJson: string;
}

export const ChatLookAndWallpaperSection: React.FC = () => {
  const t = useTranslator();
  const prefs = useStore(chatLookStore);
  const responseTone = useStore($responseTonePreset);
  const [watchedCount, setWatchedCount] = useState<number | null>(null);
  const [reloadingThemes, setReloadingThemes] = useState(false);

  useEffect(() => {
    void loadSyncedChatLook();
  }, []);

  const handleReloadWatchedThemes = async () => {
    setReloadingThemes(true);
    try {
      const res = await fetchGatewayHttpJson<{
        readonly ok?: boolean;
        readonly themes?: readonly WatchedThemeEntry[];
      }>('/api/appearance/watched-themes');
      const themes = res.data?.themes;
      if (res.ok && Array.isArray(themes)) {
        setWatchedCount(themes.length);
        for (const theme of themes) {
          importThemeFromInput(theme.rawJson);
        }
      }
    } finally {
      setReloadingThemes(false);
    }
  };

  return (
    <div
      data-testid="chat-look-personalization-section"
      className="pt-4 mt-4 border-t border-zv-line-subtle flex flex-col gap-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[12.5px] font-medium text-zv-primary">
            Conversation Layout
          </div>
          <div className="text-[11px] text-zv-muted">
            Customize message density, font scale, navigation shell, and backdrop.
          </div>
        </div>
        <button
          type="button"
          data-testid="reload-watched-themes-btn"
          disabled={reloadingThemes}
          onClick={() => void handleReloadWatchedThemes()}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-raised px-2.5 text-[11px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-50 cursor-pointer"
        >
          <IconRefresh size={12} className={reloadingThemes ? 'animate-spin' : ''} />
          <span>
            {watchedCount === null ? 'Sync themes/*.json' : `${watchedCount} local theme(s)`}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <label className="flex flex-col gap-1 text-[11px] text-zv-secondary">
          <span>Message Layout</span>
          <select
            data-testid="chat-look-channel-style"
            value={prefs.channelStyle}
            onChange={(e) => void updateChatLook({ channelStyle: e.target.value as ChatDensityLook })}
            className="h-8 rounded-lg border border-zv-line bg-zv-sunken px-2 text-[11.5px] text-zv-primary outline-none"
          >
            <option value="comfortable">{t('conversations.ui.lookComfortable')}</option>
            <option value="left">Left Aligned</option>
            <option value="bubbles">{t('conversations.ui.lookBubbles')}</option>
            <option value="compact">{t('conversations.ui.lookCompact')}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-zv-secondary">
          <span>Text Size</span>
          <select
            data-testid="chat-look-text-size"
            value={prefs.textSize}
            onChange={(e) => void updateChatLook({ textSize: e.target.value as ChatTextSize })}
            className="h-8 rounded-lg border border-zv-line bg-zv-sunken px-2 text-[11.5px] text-zv-primary outline-none"
          >
            <option value="xs">Extra Small</option>
            <option value="sm">Small</option>
            <option value="md">{t('common.default')}</option>
            <option value="lg">Large</option>
            <option value="xl">Extra Large</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-zv-secondary">
          <span>{t('commandPalette.category.navigation')}</span>
          <select
            data-testid="chat-look-layout-skin"
            value={prefs.layoutSkin}
            onChange={(e) => void updateChatLook({ layoutSkin: e.target.value as LayoutSkinId })}
            className="h-8 rounded-lg border border-zv-line bg-zv-sunken px-2 text-[11.5px] text-zv-primary outline-none"
          >
            <option value="classic">Classic Sidebar</option>
            <option value="compact-rail">Compact Rail</option>
            <option value="floating-pill">Floating Pill</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-zv-secondary">
          <span>Backdrop</span>
          <select
            data-testid="chat-look-wallpaper"
            value={prefs.wallpaper}
            onChange={(e) => void updateChatLook({ wallpaper: e.target.value as ChatWallpaperPreset })}
            className="h-8 rounded-lg border border-zv-line bg-zv-sunken px-2 text-[11.5px] text-zv-primary outline-none"
          >
            <option value="none">Clean Solid</option>
            <option value="sky">Sky Gradient</option>
            <option value="warm-paper">Warm Paper</option>
            <option value="midnight-mesh">Midnight Mesh</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-zv-secondary">
          <span>Response Tone</span>
          <select
            data-testid="chat-look-response-tone"
            value={responseTone}
            onChange={(e) => setResponseTonePreset(e.target.value as ResponseTonePreset)}
            className="h-8 rounded-lg border border-zv-line bg-zv-sunken px-2 text-[11.5px] text-zv-primary outline-none"
          >
            <option value="balanced">{t('common.default')}</option>
            <option value="direct">Direct</option>
            <option value="didactic">Didactic</option>
            <option value="analytical">Analytical</option>
            <option value="creative">{t('conversations.ui.creative')}</option>
          </select>
        </label>
      </div>
    </div>
  );
};
