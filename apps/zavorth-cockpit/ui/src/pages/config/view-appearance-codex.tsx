import { createMemo, Show } from "solid-js";
import {
  BUILTIN_THEMES,
  resolveThemeBranding,
} from "../../../../packages/gateway-protocol/src/theme.ts";
import { previewCodexChirp } from "../../components/codex-pet-audio.ts";
import { CODEX_PET_PALETTES } from "../../components/codex-pet-palettes.ts";
import { Icon } from "../../components/solid/icon.tsx";
import { registerPreferencesEnglish } from "../../i18n/locales/en-preferences.ts";
import { handleNavigationClick } from "../../lib/navigation-click.ts";
import { projectCodex } from "../../lib/reactive/events-browser.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { LocalToggleRow } from "./local-toggle-row.tsx";
import { SettingsSectionHeader } from "./settings-section-header.tsx";
import type { ConfigProps } from "./view-types.ts";

registerEnglishCatalog(registerPreferencesEnglish);

export function CodexPetSection(props: ConfigProps) {
  const activeTheme = createMemo(
    () =>
      BUILTIN_THEMES.find((theme) => theme.id === props.theme) ??
      props.themeCatalog?.themes.find((theme) => theme.id === props.theme),
  );
  const branding = createMemo(() => resolveThemeBranding(activeTheme()));
  const themeHiddenDescription = createMemo(() =>
    branding().mascot === "none" ? (
      <>
        <br />
        {t("quickSettings.appearance.codexVisitsThemeHidden", {
          theme:
            activeTheme()?.source === "builtin"
              ? t(`configView.themes.${activeTheme()?.id}.label`)
              : (activeTheme()?.name ?? props.theme),
        })}
      </>
    ) : undefined,
  );
  const dex = projectCodex();
  const dexEntries = () => dex.read();
  const seenCount = createMemo(
    () => CODEX_PET_PALETTES.filter((palette) => dexEntries().has(palette.id)).length,
  );
  return (
    <Show when={branding().codex}>
      {(_visible) => {
        return (
          <section class="settings-section">
            <SettingsSectionHeader title={t("configView.appearance.tabIcon.codex")} />
            <div class="settings-group">
              <LocalToggleRow
                config={props}
                setting="codexPetVisits"
                title={t("quickSettings.appearance.codexVisits")}
                hint={t(
                  props.codexPetVisits
                    ? "quickSettings.appearance.codexVisitsOn"
                    : "quickSettings.appearance.codexVisitsOff",
                )}
                extraDescription={themeHiddenDescription()}
              />
              <LocalToggleRow
                config={props}
                setting="codexPetSounds"
                title={t("quickSettings.appearance.codexSounds")}
                hint={t(
                  props.codexPetSounds
                    ? "quickSettings.appearance.codexSoundsOn"
                    : "quickSettings.appearance.codexSoundsOff",
                )}
                onAct={(enabled) => {
                  if (enabled) {
                    previewCodexChirp();
                  }
                }}
              />
              <Show when={props.codexHref}>
                {(href) => (
                  <a
                    class="settings-row settings-row--nav codex__open"
                    href={href()}
                    onClick={(event: MouseEvent) =>
                      handleNavigationClick(event, () => props.onOpenCodex?.())
                    }
                  >
                    <span class="settings-row__text">
                      <span class="settings-row__title">
                        {t("quickSettings.appearance.codex")}
                      </span>
                      <span class="settings-row__desc">
                        {t("quickSettings.appearance.codexSeen", {
                          seen: String(seenCount()),
                          total: String(CODEX_PET_PALETTES.length),
                        })}
                      </span>
                    </span>
                    <span class="settings-row__control">
                      <span class="settings-row__chevron">
                        <Icon name="chevronRight" />
                      </span>
                    </span>
                  </a>
                )}
              </Show>
            </div>
          </section>
        );
      }}
    </Show>
  );
}
