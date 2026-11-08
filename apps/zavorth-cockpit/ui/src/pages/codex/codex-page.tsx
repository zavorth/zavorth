import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import "../../styles/settings.css";
import { pathForRoute } from "../../app-route-paths.ts";
import type { getCodexEntries } from "../../components/codex-dex.ts";
import { CodexSvg } from "../../components/codex-pet-artwork.tsx";
import type { CodexPetPaletteId } from "../../components/codex-pet-contract.ts";
import { canonicalCodexLook, codexLookStyle } from "../../components/codex-pet-identity.ts";
import { CODEX_PALETTE_LORE, codexPaletteName } from "../../components/codex-pet-lore.ts";
import { CODEX_PET_PALETTES } from "../../components/codex-pet-palettes.ts";
import { Icon } from "../../components/solid/icon.tsx";
import { InlineAlert } from "../../components/solid/inline-alert.tsx";
import { SettingsPage, SettingsPageHeader } from "../../components/solid/settings-ui.tsx";
import { SettingsWorkspace } from "../../components/solid/settings-workspace.tsx";
import { registerPreferencesEnglish } from "../../i18n/locales/en-preferences.ts";
import { registerRouteSubtitlesEnglish } from "../../i18n/locales/en-route-subtitles.ts";
import { copyToClipboard } from "../../lib/clipboard.ts";
import { handleNavigationClick } from "../../lib/navigation-click.ts";
import { useApplication } from "../../lib/reactive/context.ts";
import { projectCodex } from "../../lib/reactive/events-browser.ts";
import { registerEnglishCatalog, t, getLocale } from "../../lib/reactive/i18n.ts";
// Page stars must override the shared mini-star rules loaded by codex-pet-look.
import "../../styles/codex.css";
import { listen } from "../../lib/reactive/listener.ts";
import { projectOwner } from "../../lib/reactive/projection.ts";

registerRouteSubtitlesEnglish();

registerEnglishCatalog(registerPreferencesEnglish);

type CodexCopyFeedback = { paletteId: CodexPetPaletteId; status: "copied" | "error" };

function formatCodexDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(getLocale());
}

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "zavorth-codex-page": HTMLAttributes<HTMLElement>;
    }
  }
}

export function CodexPage() {
  let host!: HTMLElement;
  const cards = new Map<string, HTMLElement>();
  const context = useApplication();
  const branding = createMemo(() =>
    projectOwner(context.theme, (theme) => theme.branding, Object.is),
  );
  const entries = projectCodex();
  const seenCount = createMemo(
    () => CODEX_PET_PALETTES.filter((palette) => entries.read().has(palette.id)).length,
  );
  const countLabel = () =>
    t("quickSettings.appearance.codexSeen", {
      seen: String(seenCount()),
      total: String(CODEX_PET_PALETTES.length),
    });
  const [copyFeedback, setCopyFeedback] = createSignal<CodexCopyFeedback | null>(null);
  let disposed = false;
  let copyAttempt = 0;
  let copyResetTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  onSettled(() => () => {
    disposed = true;
    copyAttempt += 1;
    globalThis.clearTimeout(copyResetTimer);
  });
  onSettled(() => {
    const card = cards.get(location.hash);
    if (!card || !host.contains(card)) {
      return undefined;
    }
    const clearHighlight = (event: AnimationEvent) => {
      if (event.target !== card || event.animationName !== "codex-card-highlight") {
        return;
      }
      card.classList.remove("codex-page__card--highlight");
      stopHighlight();
    };
    const stopHighlight = listen(card, "animationend", { handleEvent: clearHighlight });
    card.classList.add("codex-page__card--highlight");
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => card.scrollIntoView({ block: "center" }));
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      stopHighlight();
    };
  });

  async function copyLink(paletteId: CodexPetPaletteId) {
    const attempt = ++copyAttempt;
    setCopyFeedback(null);
    globalThis.clearTimeout(copyResetTimer);
    copyResetTimer = undefined;
    const url = `${location.origin}${location.pathname}#codex-${paletteId}`;
    const copied = await copyToClipboard(url, () => !disposed && attempt === copyAttempt);
    if (disposed || attempt !== copyAttempt) {
      return;
    }
    setCopyFeedback({ paletteId, status: copied ? "copied" : "error" });
    copyResetTimer = globalThis.setTimeout(() => {
      setCopyFeedback(null);
      copyResetTimer = undefined;
    }, 1_500);
  }

  function CodexView(props: { entries: ReturnType<typeof getCodexEntries> }) {
    return (
      <section class="codex-page">
        <span class="sr-only" role="status">
          {copyFeedback()?.status === "copied" ? t("common.copied") : undefined}
        </span>
        {copyFeedback()?.status === "error" && (
          <InlineAlert tone="danger" role="alert">
            {t("common.copyFailed")}
          </InlineAlert>
        )}
        <section class="codex-page__grid" aria-label={countLabel()}>
          <For each={CODEX_PET_PALETTES}>
            {(palette) => {
              const look = canonicalCodexLook(palette);
              const entry = createMemo(() => props.entries.get(palette.id));
              const firstSeen = createMemo(() => {
                const timestamp = entry()?.firstSeenAt;
                return timestamp != null
                  ? t("quickSettings.appearance.codexCardFirstVisited", {
                      date: formatCodexDate(timestamp),
                    })
                  : null;
              });
              const shinySeen = createMemo(() => {
                const timestamp = entry()?.shinySeenAt;
                return timestamp != null
                  ? t("quickSettings.appearance.codexCardShinySeen", {
                      date: formatCodexDate(timestamp),
                    })
                  : null;
              });
              return (
                <article
                  id={`codex-${palette.id}`}
                  ref={(element) => cards.set(`#codex-${palette.id}`, element)}
                  class={["codex-page__card", { "codex-page__card--unseen": !entry() }]}
                >
                  <button
                    type="button"
                    class="codex-page__copy-link"
                    aria-label={t("quickSettings.appearance.codexCardCopyLink")}
                    onClick={() => void copyLink(palette.id)}
                  >
                    <span aria-hidden="true">
                      <Icon
                        name={
                          copyFeedback()?.status === "copied" &&
                          copyFeedback()?.paletteId === palette.id
                            ? "check"
                            : "link"
                        }
                      />
                    </span>
                  </button>
                  <div
                    class={[
                      "codex-page__sprite",
                      "codex-pet",
                      `codex-pet--palette-${palette.id}`,
                      { "codex__mini--unseen": !entry() },
                    ]}
                    style={codexLookStyle(look)}
                  >
                    <CodexSvg look={look} standalone />
                    {entry()?.shinySeenAt != null && (
                      <span class="codex__mini-star codex-page__star" aria-hidden="true">
                        ✦
                      </span>
                    )}
                  </div>
                  <h3>{entry() ? (entry()?.name ?? codexPaletteName(palette.id)) : "?"}</h3>
                  <p class="codex-page__lore">
                    {entry()
                      ? CODEX_PALETTE_LORE[palette.id].flavor
                      : CODEX_PALETTE_LORE[palette.id].hint}
                  </p>
                  <div class="codex-page__dates">
                    {firstSeen() && (
                      <p class="codex-page__date">
                        <time>{firstSeen()}</time>
                      </p>
                    )}
                    {shinySeen() && (
                      <p class="codex-page__date">
                        <time>{shinySeen()}</time>
                      </p>
                    )}
                  </div>
                </article>
              );
            }}
          </For>
        </section>
      </section>
    );
  }

  return (
    <zavorth-codex-page ref={(element) => (host = element)}>
      <SettingsPageHeader
        title={t("tabs.codex")}
        subtitle={branding().read().codex ? t("subtitles.codex") : undefined}
        actions={
          <Show when={branding().read().codex}>
            <span
              class={[
                "codex-page__count",
                { "codex-page__count--complete": seenCount() === CODEX_PET_PALETTES.length },
              ]}
            >
              {countLabel()}
            </span>
          </Show>
        }
      />
      <SettingsWorkspace>
        <SettingsPage wide>
          {branding().read().codex ? (
            <CodexView entries={entries.read()} />
          ) : (
            <section class="settings-section" role="status">
              <p>{t("quickSettings.appearance.codexThemeHidden")}</p>
              <a
                class="btn btn--sm"
                href={pathForRoute("appearance", context.basePath)}
                onClick={(event) =>
                  handleNavigationClick(event, () => context.navigate("appearance"))
                }
              >
                {t("tabs.appearance")}
              </a>
            </section>
          )}
        </SettingsPage>
      </SettingsWorkspace>
    </zavorth-codex-page>
  );
}
