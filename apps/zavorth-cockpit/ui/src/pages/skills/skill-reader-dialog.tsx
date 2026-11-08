import "../../styles/skill-reader-dialog.css";
import type { JSX } from "@solidjs/web";
import { createMemo, Errored, Loading, Show } from "solid-js";
import { toSanitizedMarkdownHtml } from "../../components/markdown.ts";
import { IconButton } from "../../components/solid/icon-button.tsx";
import { Icon } from "../../components/solid/icon.tsx";
import "../../components/modal-dialog.tsx";
import { InlineAlert } from "../../components/solid/inline-alert.tsx";
import { SanitizedHtml } from "../../components/solid/sanitized-html.tsx";
import { formatUiError } from "../../lib/format-error.ts";
import { t } from "../../lib/reactive/i18n.ts";
import { renderPluginOfficialBadge } from "../plugins/plugin-card.tsx";
import type { SkillsProps } from "./view-types.ts";

export function MarkdownContent(props: {
  content: string;
  changelog?: boolean;
  class?: JSX.HTMLAttributes<HTMLElement>["class"];
  style?: JSX.HTMLAttributes<HTMLElement>["style"];
  onClick?: JSX.EventHandler<HTMLElement, MouseEvent>;
}) {
  return (
    <SanitizedHtml
      tag="article"
      class={["lit-content", props.class]}
      style={props.style}
      onClick={props.onClick}
      html={toSanitizedMarkdownHtml(
        props.content,
        props.changelog ? { codeBlockChrome: "none", mode: "document" } : undefined,
      )}
    />
  );
}

export function SkillReaderDialog(props: {
  label: string;
  onClose: () => void;
  title: JSX.Element;
  width?: string;
  footer?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <zavorth-modal-dialog
      label={props.label}
      style={{ "--zavorth-modal-width": `min(${props.width ?? "1040px"}, calc(100vw - 32px))` }}
      onModal-cancel={() => props.onClose()}
    >
      <div class="zc-dialog skill-reader-dialog">
        <div class="zc-dialog__header">
          <h2 class="zc-dialog__title">{props.title}</h2>
          <IconButton
            size={28}
            class="zc-dialog__close"
            icon="x"
            label={t("skillsPage.close")}
            tooltip={false}
            onClick={() => props.onClose()}
          />
        </div>
        {props.children}
        {props.footer}
      </div>
    </zavorth-modal-dialog>
  );
}

export function ZavorthHubDetailDialog(props: { view: SkillsProps; installLocked: boolean }) {
  const reference = createMemo(() => props.view.state.zavorthhubDetailRef);
  const detail = createMemo(() => props.view.readZavorthHubDetail());
  const skillIconUrl = () => {
    const icon = detail()?.skill?.icon;
    return icon ? props.view.state.zavorthhubIconUrls?.[icon] : undefined;
  };
  const profileImageUrl = () => {
    const image = detail()?.owner?.image;
    return skillIconUrl() || !image ? undefined : props.view.state.zavorthhubIconUrls?.[image];
  };
  const detailImageUrl = () => skillIconUrl() ?? profileImageUrl();
  const installResult = createMemo(() => {
    const result = props.view.state.zavorthhubInstallMessage;
    return props.view.showInventory !== false && result?.ref === reference() ? result : null;
  });
  const installed = () => installResult()?.kind === "success";
  const pendingTitle = () => <span class="exec-approval-title">{reference()}</span>;
  return (
    <SkillReaderDialog
      label={
        // The shell remains openable while its async content is pending.
        props.view.state.zavorthhubDetail?.skill?.displayName ??
        reference() ??
        t("skillsPage.notFound")
      }
      onClose={() => props.view.onZavorthHubDetailClose()}
      title={
        <span class="zavorthhub-skill-detail__identity">
          <Errored fallback={pendingTitle}>
            <Loading on={reference()} fallback={pendingTitle()}>
              <Show when={detailImageUrl()}>
                {(url) => (
                  <img
                    class={[
                      "zavorthhub-skill-icon zavorthhub-skill-icon--detail",
                      { "zavorthhub-skill-icon--profile": Boolean(profileImageUrl()) },
                    ]}
                    src={url()}
                    alt=""
                  />
                )}
              </Show>
              <span class="exec-approval-title">{detail()?.skill?.displayName ?? reference()}</span>
              <Show when={detail()?.skill?.isOfficial}>{renderPluginOfficialBadge()}</Show>
            </Loading>
          </Errored>
        </span>
      }
      footer={
        <Errored fallback={() => null}>
          <Loading on={reference()}>
            <Show when={detail()?.skill}>
              {(skill) => (
                <>
                  <Show when={installResult()}>
                    {(result) => (
                      <InlineAlert
                        tone={result().kind === "error" ? "danger" : "success"}
                        tabindex={0}
                        class="skill-reader-dialog__notice"
                      >
                        {result().text}
                      </InlineAlert>
                    )}
                  </Show>
                  <zavorth-modal-actions class="zc-dialog__footer exec-approval-actions skill-reader-dialog__actions">
                    <button
                      class={["btn", { primary: !installed() }]}
                      disabled={props.installLocked || installed()}
                      onClick={() => {
                        const ref = reference();
                        if (ref) {
                          props.view.onZavorthHubInstall(ref);
                        }
                      }}
                    >
                      <Show when={installed()}>
                        <Icon name="check" />
                      </Show>
                      {props.view.state.skillOperation?.kind === "zavorthhub" &&
                      props.view.state.skillOperation.ref === (reference() ?? "")
                        ? t("skillsPage.installing")
                        : installed()
                          ? t("skillsPage.installed")
                          : props.view.showInventory === false
                            ? t("skillLibrary.import")
                            : t("skillsPage.installNamed", { name: skill().displayName })}
                    </button>
                  </zavorth-modal-actions>
                </>
              )}
            </Show>
          </Loading>
        </Errored>
      }
    >
      <div class="zc-dialog__body skill-reader-dialog__body zavorthhub-skill-detail__body">
        <Errored
          fallback={(error) => (
            <InlineAlert tone="danger" class="skill-reader-dialog__error" role="alert">
              <span aria-hidden="true">
                <Icon name="alertTriangle" />
              </span>
              <span>{formatUiError(error())}</span>
            </InlineAlert>
          )}
        >
          <Loading
            on={reference()}
            fallback={
              <div class="muted" role="status">
                {t("common.loading")}
              </div>
            }
          >
            <Show
              when={detail()?.skill}
              fallback={
                <div class="muted" role="status">
                  {t("skillsPage.notFound")}
                </div>
              }
            >
              {(skill) => (
                <>
                  <div>{skill().summary ?? ""}</div>{" "}
                  <Show when={detail()?.owner?.displayName || detail()?.latestVersion}>
                    <div
                      class="zavorthhub-skill-detail__meta muted"
                      style={{ "letter-spacing": "normal" }}
                    >
                      <Show when={detail()?.owner?.displayName}>
                        {t("skillsPage.by")} {detail()?.owner?.displayName}
                        <Show when={detail()?.owner?.handle}> (@{detail()?.owner?.handle})</Show>
                      </Show>
                      {detail()?.owner?.displayName && detail()?.latestVersion ? " · " : undefined}
                      <Show when={detail()?.latestVersion}>
                        {(version) => <>{t("skillsPage.latest", { version: version().version })}</>}
                      </Show>
                    </div>
                  </Show>{" "}
                  <Show when={detail()?.latestVersion?.changelog}>
                    {(changelog) => (
                      <MarkdownContent
                        class="zavorthhub-skill-detail__changelog sidebar-markdown"
                        content={changelog()}
                        changelog
                      />
                    )}
                  </Show>{" "}
                  <Show when={detail()?.metadata?.os}>
                    {(os) => (
                      <div class="zavorthhub-skill-detail__meta muted">
                        {t("skillsPage.platforms", { platforms: os().join(", ") })}
                      </div>
                    )}
                  </Show>{" "}
                </>
              )}
            </Show>
          </Loading>
        </Errored>
      </div>
    </SkillReaderDialog>
  );
}
