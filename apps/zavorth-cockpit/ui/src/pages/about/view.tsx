import { expectDefined } from "@zavorth/normalization-core";
import { For, Show, createMemo, type JSX } from "solid-js";
import type { ControlUiBuildInfo } from "../../build-info.ts";
import { CodexSvg } from "../../components/codex-pet-artwork.tsx";
import { canonicalCodexLook, codexLookStyle } from "../../components/codex-pet-identity.ts";
import { CODEX_PET_PALETTES } from "../../components/codex-pet-palettes.ts";
import { CopyButton } from "../../components/solid/copy-button.tsx";
import {
  BrandIcon,
  Icon,
  type BrandIconName,
  type IconName,
} from "../../components/solid/icon.tsx";
import { SettingsGroup, SettingsPage } from "../../components/solid/settings-ui.tsx";
import { ThemeBrandIcon } from "../../components/theme-brand-icon.tsx";
import { registerAboutEnglish } from "../../i18n/locales/en-about.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "../../lib/external-link.ts";
import { COMMUNITY_DISCORD_URL, OFFICIAL_SUPPORT_URL } from "../../lib/product-links.ts";
import { formatDateTimeMs } from "../../lib/reactive/format.ts";
import { t } from "../../lib/reactive/i18n.ts";
import { themeBrandingProjection } from "../../lib/reactive/theme-branding.ts";
import "../../styles/about.css";
import "../../styles/settings.css";
import "../../components/zavorth-mascot.tsx";

registerAboutEnglish();

export interface SovereignBuildSnapshot {
  version: string | null;
  commit: string | null;
  builtAt: string | null;
  branch?: string | null;
  dirty?: boolean | null;
}

export interface SovereignAboutProps {
  buildInfo: ControlUiBuildInfo;
  gateway: SovereignBuildSnapshot;
  zavorthdWaving: boolean;
  onPokeZavorthd: () => void;
}

const HASH_TRUNCATION_LIMIT = 7;

interface EcosystemResourceLink {
  href: string;
  labelKey: string;
  kind: "icon" | "brand";
  name: IconName | BrandIconName;
}

const SOVEREIGN_ECOSYSTEM_CHANNELS: readonly EcosystemResourceLink[] = [
  {
    href: OFFICIAL_SUPPORT_URL,
    kind: "icon",
    name: "messageSquare",
    labelKey: "aboutPage.linkSupport",
  },
  { href: "https://docs.zavorth.ai", kind: "icon", name: "book", labelKey: "aboutPage.linkDocs" },
  {
    href: "https://docs.zavorth.ai/releases",
    kind: "icon",
    name: "scrollText",
    labelKey: "aboutPage.linkChangelog",
  },
  { href: "https://zavorth.ai", kind: "icon", name: "globe", labelKey: "aboutPage.linkWebsite" },
  {
    href: "https://github.com/zavorth/zavorth",
    kind: "brand",
    name: "github",
    labelKey: "aboutPage.linkGitHub",
  },
  {
    href: COMMUNITY_DISCORD_URL,
    kind: "brand",
    name: "discord",
    labelKey: "aboutPage.linkDiscord",
  },
  { href: "https://x.com/zavorth", kind: "brand", name: "x", labelKey: "aboutPage.linkX" },
];

const TIMESTAMP_LOCALIZATION_PROFILE: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
};

/**
 * Formats build metadata into single-line diagnostic label.
 */
function compileBuildIdentifier(snapshot: SovereignBuildSnapshot): string | null {
  if (snapshot.version && snapshot.commit) {
    return `${snapshot.version} (${snapshot.commit})`;
  }
  return snapshot.version || snapshot.commit;
}

/**
 * Visual diagnostic row representing artifact metadata.
 */
function SovereignBuildDiagnosticCard(props: {
  headline: string;
  accessibilityTag: string;
  artifact: SovereignBuildSnapshot;
}): JSX.Element {
  const formattedBuildTime = createMemo(() =>
    formatDateTimeMs(Date.parse(props.artifact.builtAt ?? ""), TIMESTAMP_LOCALIZATION_PROFILE, ""),
  );

  return (
    <div class="settings-row about-build">
      <div class="settings-row__text">
        <span class="settings-row__title">{props.headline}</span>
        <dl class="about-build__facts" aria-label={props.accessibilityTag}>
          <div class="about-build__fact about-build__fact--version">
            <dt class="sr-only">{t("aboutPage.version")}</dt>
            <dd>
              <Show when={props.artifact.version} fallback={t("aboutPage.unavailable")}>
                {(versionValue) => (
                  <code dir="ltr" title={versionValue()}>
                    {versionValue()}
                  </code>
                )}
              </Show>
            </dd>
          </div>

          <Show when={props.artifact.commit}>
            {(gitCommit) => (
              <div class="about-build__fact">
                <dt class="sr-only">{t("aboutPage.commit")}</dt>
                <dd>
                  <code dir="ltr" title={gitCommit()}>
                    {gitCommit().slice(0, HASH_TRUNCATION_LIMIT)}
                  </code>
                </dd>
              </div>
            )}
          </Show>

          <Show when={props.artifact.branch}>
            {(gitBranch) => (
              <div class="about-build__fact">
                <dt class="sr-only">{t("aboutPage.branch")}</dt>
                <dd>
                  <code dir="ltr" title={gitBranch()}>
                    {gitBranch()}
                    {props.artifact.dirty === true ? "*" : ""}
                  </code>
                </dd>
              </div>
            )}
          </Show>

          <Show when={formattedBuildTime() && props.artifact.builtAt}>
            {(timestampIso) => (
              <div class="about-build__fact">
                <dt class="sr-only">{t("aboutPage.built")}</dt>
                <dd>
                  <time dir="auto" datetime={timestampIso()} title={timestampIso()}>
                    {formattedBuildTime()}
                  </time>
                </dd>
              </div>
            )}
          </Show>
        </dl>
      </div>

      <Show when={compileBuildIdentifier(props.artifact)}>
        {(serializedReport) => (
          <div class="settings-row__control">
            <CopyButton text={serializedReport()} idleLabel={t("aboutPage.copyBuild")} />
          </div>
        )}
      </Show>
    </div>
  );
}

/**
 * Sovereign Cockpit About presentation view.
 */
export function AboutView(props: SovereignAboutProps): JSX.Element {
  const brandState = themeBrandingProjection;
  const companionPalette =
    CODEX_PET_PALETTES.find((pal) => pal.id === "crimson") ??
    expectDefined(CODEX_PET_PALETTES[0], "about codex palette");
  const petAppearance = canonicalCodexLook(companionPalette);

  return (
    <SettingsPage>
      <section class="about-identity">
        {brandState.read().brandIcon !== "zavorth" ? (
          <span class="about-identity__mark" aria-hidden="true">
            <ThemeBrandIcon branding={brandState.read()} aria-hidden="true" />
          </span>
        ) : (
          <div class="about-identity__mascot-frame">
            <zavorth-mascot mood="happy" prop:size={80} class="about-identity__mascot" />
            <button
              type="button"
              class={["about-identity__zavorthd", { "about-identity__zavorthd--wave": props.zavorthdWaving }]}
              style={codexLookStyle(petAppearance)}
              aria-label={t("aboutPage.waveHello")}
              onClick={() => props.onPokeZavorthd()}
            >
              <CodexSvg look={petAppearance} />
            </button>
          </div>
        )}
        <div class="about-identity__text">
          <h2 class="about-identity__name">{brandState.read().brandName}</h2>
          <p class="about-identity__tagline">{t("aboutPage.tagline")}</p>
        </div>
      </section>

      <SettingsGroup>
        <SovereignBuildDiagnosticCard
          headline={t("aboutPage.artifactTitle")}
          accessibilityTag={t("aboutPage.artifactDetails")}
          artifact={props.buildInfo}
        />
        <SovereignBuildDiagnosticCard
          headline={t("aboutPage.gateway")}
          accessibilityTag={t("aboutPage.gateway")}
          artifact={props.gateway}
        />
      </SettingsGroup>

      <Show when={brandState.read().communityLinks}>
        <nav aria-label={t("aboutPage.linksLabel")}>
          <SettingsGroup>
            <For each={SOVEREIGN_ECOSYSTEM_CHANNELS}>
              {(channel) => (
                <a
                  class="settings-row settings-row--nav about-link"
                  href={channel.href}
                  target={EXTERNAL_LINK_TARGET}
                  rel={buildExternalLinkRel()}
                >
                  <span class="about-link__icon" aria-hidden="true">
                    {channel.kind === "brand" ? (
                      <BrandIcon name={channel.name as BrandIconName} />
                    ) : (
                      <Icon name={channel.name as IconName} />
                    )}
                  </span>
                  <span class="settings-row__text">
                    <span class="settings-row__title">{t(channel.labelKey)}</span>
                  </span>
                  <span class="settings-row__chevron">
                    <Icon name="arrowUpRight" />
                  </span>
                </a>
              )}
            </For>
          </SettingsGroup>
        </nav>
      </Show>

      <p class="about-footer">{t("aboutPage.license")}</p>
    </SettingsPage>
  );
}
