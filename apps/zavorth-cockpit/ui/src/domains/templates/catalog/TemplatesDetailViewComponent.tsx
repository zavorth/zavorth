import { Errored, For, Loading, Show } from "solid-js";
import { pathForRoute } from "../../../app-route-paths.ts";
import { Icon } from "../../../components/solid/icon.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { SettingsPage } from "../../../components/solid/settings-ui.tsx";
import { t } from "../../../i18n/index.ts";
import { registerPluginConsentEnglish } from "../../../i18n/locales/en-plugin-consent.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { registerEnglishCatalog } from "../../../lib/reactive/i18n.ts";
import { renderPluginDetailShell as PluginDetailShell } from "../../../pages/plugins/detail-shell.tsx";
import { PluginInstallAction } from "../../../pages/plugins/install-action.tsx";
import { renderPluginCapabilitySection, renderPublisherIdentity } from "../../../pages/plugins/overview.tsx";
import { TemplateArtwork } from "./TemplateArtworkComponent.tsx";
import type { TemplateAddReviewPlan } from "./TemplatesCatalogClient.ts";
import "../../../styles/templates-trust-warning.css";
import type { TemplatesCatalogViewProps } from "./TemplatesCatalogViewProps.ts";
import { TemplateWorkspaceFiles } from "./TemplatesWorkspaceFilesComponent.tsx";

registerEnglishCatalog(registerPluginConsentEnglish);

interface SecurityAuditReport {
  release: string;
  outcome: string;
  overview: string;
  details: string;
}

function extractSecurityAudit(rawWarning: string): SecurityAuditReport | null {
  const segments = rawWarning.trim().split(/\r?\n/u);
  if (
    !/^╭─ ZavorthHub Security Audit ─+╮$/u.test(segments[0] ?? "") ||
    !/^╰─+╯$/u.test(segments.at(-1) ?? "")
  ) {
    return null;
  }
  const interior = segments.slice(1, -1).map((line) => /^│ (.*) │$/u.exec(line)?.[1]?.trim() ?? null);
  if (interior.some((line) => line === null)) {
    return null;
  }
  const cleanLines = interior.filter((line): line is string => Boolean(line));
  const releaseVersion = cleanLines[0];
  const auditOutcome = cleanLines[1]?.match(/^Outcome: (.+)$/u)?.[1];
  const headingLabel = cleanLines[2];
  const isDetailsMultiline = cleanLines.at(-2) === "Details:";
  const detailBody = isDetailsMultiline
    ? cleanLines.at(-1)
    : cleanLines.at(-1)?.match(/^Details: (.+)$/u)?.[1];
  const summaryText = cleanLines.slice(3, isDetailsMultiline ? -2 : -1).join(" ");

  if (!releaseVersion || !auditOutcome || headingLabel !== "Overview:" || !summaryText || !detailBody) {
    return null;
  }
  return { release: releaseVersion, outcome: auditOutcome, overview: summaryText, details: detailBody };
}

function sanitizeWebUrl(rawEndpoint: string): string | null {
  try {
    const parsed = new URL(rawEndpoint);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

export function renderTemplateTrustWarning(warning: string) {
  const auditReport = extractSecurityAudit(warning);
  const detailLink = auditReport ? sanitizeWebUrl(auditReport.details) : null;
  const outcomeTitle =
    auditReport?.outcome.toLowerCase() === "review"
      ? t("templatesTrustWarning.reviewRequired")
      : auditReport
        ? `${t("templatesTrustWarning.title")}: ${auditReport.outcome}`
        : "";

  return (
    <InlineAlert tone="warning" class="templates-trust-warning" role="alert">
      {auditReport ? (
        <>
          <strong class="templates-trust-warning__title">{outcomeTitle}</strong>
          <p>{auditReport.overview}</p>
          {detailLink ? (
            <a href={detailLink} target="_blank" rel="noopener noreferrer">
              {t("templatesTrustWarning.details")}
            </a>
          ) : undefined}
        </>
      ) : (
        <span class="templates-trust-warning__plain">{warning}</span>
      )}
    </InlineAlert>
  );
}

type TemplatePluginGrants = TemplateAddReviewPlan["pluginReviews"][number]["capabilityGrants"];

function buildGrantSummaryItems(grants: TemplatePluginGrants): string[] {
  const renderAllowed = (flag: boolean) =>
    t(flag ? "pluginConsent.allowed" : "pluginConsent.blocked");
  const items = [
    `${t("pluginConsent.promptInjection")}: ${renderAllowed(grants.hooks.allowPromptInjection.effective)}`,
    `${t("pluginConsent.conversationAccess")}: ${renderAllowed(grants.hooks.allowConversationAccess.effective)}`,
  ];
  if (grants.llm?.allowModelOverride !== undefined) {
    items.push(
      `${t("pluginConsent.modelOverrides")}: ${t("pluginConsent.modelOverride", { value: renderAllowed(grants.llm.allowModelOverride) })}`,
    );
  }
  if (grants.llm?.allowedModels?.length) {
    items.push(t("pluginConsent.allowedModels", { models: grants.llm.allowedModels.join(", ") }));
  }
  if (grants.llm?.allowedCompletionModels?.length) {
    items.push(
      t("pluginConsent.allowedCompletionModels", {
        models: grants.llm.allowedCompletionModels.join(", "),
      }),
    );
  }
  if (grants.llm?.allowAuthProfileOverride !== undefined) {
    items.push(
      t("pluginConsent.authProfileOverride", {
        value: renderAllowed(grants.llm.allowAuthProfileOverride),
      }),
    );
  }
  if (grants.llm?.allowAgentIdOverride !== undefined) {
    items.push(
      t("pluginConsent.agentIdOverride", { value: renderAllowed(grants.llm.allowAgentIdOverride) }),
    );
  }
  if (grants.subagent?.allowModelOverride !== undefined) {
    items.push(
      `${t("pluginConsent.subagentModelOverrides")}: ${t("pluginConsent.modelOverride", { value: renderAllowed(grants.subagent.allowModelOverride) })}`,
    );
  }
  if (grants.subagent?.allowedModels?.length) {
    items.push(
      `${t("pluginConsent.subagentModelOverrides")}: ${t("pluginConsent.allowedModels", { models: grants.subagent.allowedModels.join(", ") })}`,
    );
  }
  return items;
}

function TemplateContents(props: { view: TemplatesCatalogViewProps }) {
  const contents = () => props.view.readDetail()!.contents;
  return (
    <>
      <TemplateWorkspaceFiles
        files={contents().instructions}
        onOpen={(name) =>
          props.view.onOpenPreview("instruction", name ?? contents().instructions[0]!.name)
        }
      />
      {renderPluginCapabilitySection(
        t("templatesCatalog.skillsSection"),
        contents().skills.map((item) => ({
          name: item.name,
          description: item.excerpt,
          onOpen: () => props.view.onOpenPreview("skill", item.name),
        })),
        () => <Icon name="book" />,
      )}
      {renderPluginCapabilitySection(
        t("templatesCatalog.integrations"),
        contents().integrations.map((item) => ({
          name: item.name,
          description:
            item.kind === "plugin"
              ? t("templatesCatalog.version", { version: item.version ?? "" })
              : t("tabs.mcp"),
          trailing:
            item.kind === "plugin" && props.view.installedPluginPackages.has(item.name) ? (
              <span class="plugin-connection-status" role="status">
                <Icon name="check" /> {t("templatesCatalog.installed")}
              </span>
            ) : undefined,
          details: (
            <p>
              {item.kind === "plugin" ? t("tabs.plugin") : t("tabs.mcp")}
              {item.version ? ` · ${item.version}` : ""}
            </p>
          ),
        })),
        () => <Icon name="plug" />,
      )}
      {renderPluginCapabilitySection(
        t("templatesCatalog.automations"),
        contents().automations.map((item) => ({
          name: item.name,
          description: `${item.schedule} · ${item.timezone}`,
          details: (
            <p>
              {item.schedule} · {item.timezone}
            </p>
          ),
        })),
        () => <Icon name="clock" />,
      )}
    </>
  );
}

function ReviewWarning(props: { view: TemplatesCatalogViewProps }) {
  return (
    <Show when={props.view.reviewPlan}>
      <section class="templates-add-consent" aria-label={t("templatesCatalog.reviewTitle")}>
        <h3>{t("templatesCatalog.reviewTitle")}</h3>
        <p>{t("templatesCatalog.reviewDescription")}</p>
        <For
          each={props.view.reviewPlan?.pluginReviews.filter(
            (item) => item.ownerAction === "install",
          )}
        >
          {(item) => (
            <div class="templates-add-consent__item">
              <strong>{item.ref}</strong>
              <span>{t("templatesCatalog.version", { version: item.version })}</span>
              <strong>{t("pluginConsent.grantsTitle")}</strong>
              <ul>
                <For each={buildGrantSummaryItems(item.capabilityGrants)}>
                  {(grant) => <li>{grant}</li>}
                </For>
              </ul>
              <For
                each={Object.entries(item.capabilityGrantsByPluginId).filter(
                  ([id]) => id !== item.pluginId,
                )}
              >
                {([id, grants]) => (
                  <>
                    <strong>{id}</strong>
                    <ul>
                      <For each={buildGrantSummaryItems(grants)}>{(grant) => <li>{grant}</li>}</For>
                    </ul>
                  </>
                )}
              </For>
              <Show when={item.riskWarning}>{renderTemplateTrustWarning(item.riskWarning!)}</Show>
            </div>
          )}
        </For>
        <For each={props.view.reviewPlan?.skillReviews}>
          {(item) => (
            <div class="templates-add-consent__item">
              <strong>{item.ref}</strong>
              <span>{t("templatesCatalog.version", { version: item.version })}</span>
              {renderTemplateTrustWarning(item.riskWarning)}
            </div>
          )}
        </For>
        <div class="templates-add-consent__actions">
          <button type="button" class="btn" onClick={() => props.view.onCancelReview()}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={props.view.applying}
            onClick={() => void props.view.onConfirmReview()}
          >
            {t("templatesCatalog.addAnyway")}
          </button>
        </div>
      </section>
    </Show>
  );
}

export function TemplateAddFeedback(props: { view: TemplatesCatalogViewProps }) {
  return (
    <>
      <Show when={props.view.addError}>
        <InlineAlert tone="danger" role="alert">
          {props.view.addError}
          <Show when={props.view.addedAgentId}>
            <button
              type="button"
              class="btn btn--sm"
              onClick={() => void props.view.onRetryOpenChat()}
            >
              {t("templatesCatalog.openChat")}
            </button>
          </Show>
        </InlineAlert>
      </Show>
      <Show when={!props.view.consentWarning}>
        <ReviewWarning view={props.view} />
      </Show>
      <Show when={props.view.consentWarning}>
        <section class="templates-add-consent" aria-label={t("templatesCatalog.trustReview")}>
          {renderTemplateTrustWarning(props.view.consentWarning!)}
          <div class="templates-add-consent__actions">
            <button type="button" class="btn" onClick={() => props.view.onCancelConsent()}>
              {t("common.cancel")}
            </button>
            <button
              type="button"
              class="btn primary"
              disabled={props.view.applying}
              onClick={() => void props.view.onConfirmConsent()}
            >
              {t("templatesCatalog.addAnyway")}
            </button>
          </div>
        </section>
      </Show>
    </>
  );
}

export function TemplatesDetailView(props: { view: TemplatesCatalogViewProps }) {
  return (
    <zavorth-templates-detail-view>
      <Show when={props.view.selected}>
        {(selected) => {
          const view = () => props.view!;
          const detail = () => view().detail;
          const publisher = () => detail() ?? selected();
          const canAdd = () =>
            view().canAdd &&
            Boolean(detail()) &&
            !view().applying &&
            !view().consentWarning &&
            !view().reviewPlan &&
            !view().addedAgentId;

          return (
            <SettingsPage wide chassis>
              <PluginDetailShell
                id="template-catalog-detail"
                name={detail()?.agentName ?? selected().displayName}
                summary={detail()?.agentDescription ?? selected().summary}
                backHref={pathForRoute("templates", view().basePath)}
                backLabel={t("tabs.templates")}
                onBack={view().onBack}
                icon={<TemplateArtwork src={detail() ? detail()?.iconUrl : selected().iconUrl} />}
                identity={renderPublisherIdentity({
                  name:
                    publisher().ownerHandle === "zavorth" ? "Zavorth" : publisher().ownerHandle,
                  handle: `@${publisher().ownerHandle}`,
                  official: publisher().official,
                })}
                titleAction={
                  <span data-templates-confirm>
                    <PluginInstallAction
                      buttonClass="btn zc-action plugin-catalog-detail__install"
                      primary
                      disabled={!canAdd()}
                      busy={view().applying}
                      actionLabel={t("templatesCatalog.add")}
                      busyLabel={t("templatesCatalog.adding")}
                      onInstall={() => void view().onConfirm()}
                    />
                  </span>
                }
                panel={
                  <>
                    <For each={[view().detailRequest]}>
                      {() => (
                        <Errored
                          fallback={(error) => (
                            <InlineAlert tone="danger" role="alert">
                              {formatUiError(error())}
                              <button
                                type="button"
                                class="btn btn--sm"
                                onClick={() => view().onRetryDetail()}
                              >
                                {t("templatesCatalog.retry")}
                              </button>
                            </InlineAlert>
                          )}
                        >
                          <Loading
                            fallback={
                              <section
                                class="templates-content-skeleton"
                                role="status"
                                aria-label={t("templatesCatalog.contentsLoading")}
                              >
                                <div class="templates-content-skeleton__title skeleton" />
                                <For each={[0, 1, 2, 3]}>
                                  {() => <div class="templates-content-skeleton__row skeleton" />}
                                </For>
                              </section>
                            }
                          >
                            <Show when={view().readDetail()}>
                              <TemplateContents view={view()} />
                            </Show>
                          </Loading>
                        </Errored>
                      )}
                    </For>
                    <TemplateAddFeedback view={view()} />
                  </>
                }
              />
            </SettingsPage>
          );
        }}
      </Show>
    </zavorth-templates-detail-view>
  );
}

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "zavorth-templates-detail-view": HTMLAttributes<HTMLElement>;
    }
  }
}
