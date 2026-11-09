import { createMemo, For, Show } from "solid-js";
import { normalizeToolPolicyName } from "../../../../../src/agents/tool-policy-shared.ts";
import type { ToolsEffectiveResult } from "../../../api/types.ts";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import {
  SettingsSection,
  SettingsEmpty,
  SettingsLoadingSkeleton,
} from "../../../components/solid/settings-ui.tsx";
import type { AgentToolEntry, AgentToolSection } from "../../../lib/agents/tool-catalog.ts";
import { formatUiExternalText } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import {
  resolveToolAvailability,
  renderToolPolicyDetails,
} from "./AgentToolDiagnosticsComponent.tsx";
import type { EffectivePreviewFactSet, EffectivePreviewState } from "./AgentToolsSkillsContracts.ts";

export function renderToolMetaBadges(badgeLabels: string[]) {
  if (badgeLabels.length === 0) {
    return undefined;
  }
  return (
    <div class="agent-tool-badges">
      <For each={badgeLabels}>{(badgeText) => <span class="settings-row__value">{badgeText}</span>}</For>
    </div>
  );
}

export function buildToolPresentation(toolSection: AgentToolSection, targetTool: AgentToolEntry) {
  const originSource = targetTool.source ?? toolSection.source;
  const pluginIdentifier = targetTool.pluginId ?? toolSection.pluginId;
  const sourceLabelText =
    originSource === "plugin" && pluginIdentifier
      ? t("agentTools.plugin", { id: pluginIdentifier })
      : t("agentTools.builtIn");
  return { sourceLabel: sourceLabelText };
}

export function toToolAnchorId(rawToolId: string) {
  const sanitizedIdentifier = normalizeToolPolicyName(rawToolId).replace(/[^a-z0-9_-]+/g, "-");
  return `agent-tool-${sanitizedIdentifier}`;
}

const RUNTIME_CHIP_DISPLAY_LIMIT = 12;

function renderEffectiveToolBadge(toolItem: {
  source: "core" | "plugin" | "channel" | "mcp";
  pluginId?: string;
  channelId?: string;
}) {
  if (toolItem.source === "plugin") {
    return toolItem.pluginId
      ? t("agentTools.plugin", { id: toolItem.pluginId })
      : t("agentTools.pluginSource");
  }
  if (toolItem.source === "channel") {
    return toolItem.channelId
      ? t("agentTools.channelSource", { id: toolItem.channelId })
      : t("agentTools.channel");
  }
  if (toolItem.source === "mcp") {
    return "MCP";
  }
  return t("agentTools.builtIn");
}

export function resolvePreviewTools(effectiveResult: ToolsEffectiveResult | null): EffectivePreviewFactSet {
  const combinedTools = (effectiveResult?.groups ?? []).flatMap((groupItem) => groupItem.tools);
  return {
    active: new Map(combinedTools.map((tItem) => [normalizeToolPolicyName(tItem.id), tItem] as const)),
    available: new Map(
      combinedTools
        .filter((tItem) => !tItem.deniedBySession)
        .map((tItem) => [normalizeToolPolicyName(tItem.id), tItem] as const),
    ),
    diagnostics: new Map(
      (effectiveResult?.toolAccess?.tools ?? []).map((tItem) => [normalizeToolPolicyName(tItem.id), tItem] as const),
    ),
  };
}

export type EffectivePreview = EffectivePreviewState;

function previewStatus(previewState: EffectivePreviewState) {
  return previewState.status ? t(`agentTools.${previewState.status}`) : null;
}

export function ToolRuntime(props: {
  preview: EffectivePreviewState;
  sessionKey: string;
  onJump: (event: Event, anchorId: string) => void;
}) {
  const allAvailableTools = () => [...(props.preview.facts?.available.values() ?? [])];
  const displayedTools = () => allAvailableTools().slice(0, RUNTIME_CHIP_DISPLAY_LIMIT);
  const overflowToolCount = () => allAvailableTools().length - displayedTools().length;

  const availabilityContent = () => {
    const activePreviewStatus = props.preview.status ? props.preview : null;
    return activePreviewStatus ? (
      activePreviewStatus.status === "previewLoading" ? (
        <SettingsLoadingSkeleton label={t(`agentTools.${activePreviewStatus.empty}`)} rows={2} />
      ) : (
        <SettingsEmpty message={t(`agentTools.${activePreviewStatus.empty}`)} />
      )
    ) : allAvailableTools().length === 0 ? (
      <SettingsEmpty message={t("agentTools.emptyPreview")} />
    ) : (
      <div class="agents-panel-body">
        <div class="agent-tools-runtime">
          <For each={displayedTools()} keyed={(tool) => tool.id}>
            {(toolItem) => {
              const currentAnchorId = () => toToolAnchorId(toolItem().id);
              return (
                <a
                  class="agent-tools-runtime-chip"
                  href={`#${currentAnchorId()}`}
                  onClick={(event: Event) => props.onJump(event, currentAnchorId())}
                >
                  <span class="mono" translate="no">
                    {toolItem().label}
                  </span>
                  <span class="agent-tools-runtime-chip__meta">
                    {renderEffectiveToolBadge(toolItem())}
                  </span>
                </a>
              );
            }}
          </For>
          {overflowToolCount() > 0 ? (
            <span
              class="agent-tools-runtime-chip agent-tools-runtime-chip--more"
              title={t("agentTools.morePreviewTitle", {
                count: String(overflowToolCount()),
              })}
            >
              {t("agentTools.morePreview", {
                count: String(overflowToolCount()),
              })}
            </span>
          ) : undefined}
        </div>
      </div>
    );
  };

  return (
    <SettingsSection
      title={t("agentTools.previewTitle")}
      description={
        <>
          {t("agentTools.previewSubtitle")}{" "}
          <span class="mono">{props.sessionKey || t("agentTools.noSession")}</span>
        </>
      }
    >
      <Show when={props.preview.result?.notices?.length}>
        <div class="agent-tools-notices">
          <For each={props.preview.result?.notices}>
            {(noticeItem) => (
              <InlineAlert
                tone={noticeItem.severity === "warning" ? "warning" : "info"}
                style={{ "margin-top": "12px" }}
              >
                {formatUiExternalText(noticeItem.message)}
              </InlineAlert>
            )}
          </For>
        </div>
      </Show>
      {availabilityContent()}
    </SettingsSection>
  );
}

export function ToolListed(props: { preview: EffectivePreviewState }) {
  return <code>{previewStatus(props.preview) ?? props.preview.facts?.available.size ?? 0}</code>;
}

export function ToolPreview(props: {
  preview: EffectivePreviewState;
  tool: AgentToolEntry;
  part: "details" | "policy";
  configDirty: boolean;
}) {
  const currentStatusNotice = () => previewStatus(props.preview);
  const unverifiedNoticeReason = () =>
    currentStatusNotice() ?? (props.configDirty ? t("agentTools.unsavedAvailability") : null);
  const diagnosticToolAccess = () => (unverifiedNoticeReason() ? null : (props.preview.result?.toolAccess ?? null));
  const activeToolRecord = () =>
    props.preview.facts?.active.get(normalizeToolPolicyName(props.tool.id)) ?? null;
  const targetDiagnostic = () =>
    unverifiedNoticeReason()
      ? null
      : (props.preview.facts?.diagnostics.get(normalizeToolPolicyName(props.tool.id)) ?? null);

  const calculatedAvailability = createMemo(
    () => resolveToolAvailability(targetDiagnostic(), activeToolRecord(), unverifiedNoticeReason(), currentStatusNotice()),
    { lazy: true },
  );

  const summaryLabelText = () => {
    const unverifiedAlert = unverifiedNoticeReason();
    if (unverifiedAlert) {
      return unverifiedAlert;
    }
    const matchingActiveEntry = activeToolRecord();
    return matchingActiveEntry?.deniedBySession
      ? t("agentTools.sessionRestricted")
      : matchingActiveEntry
        ? t("agentTools.previewVia", { source: renderEffectiveToolBadge(matchingActiveEntry) })
        : calculatedAvailability().reason || calculatedAvailability().summary;
  };

  return (
    <>{props.part === "details" ? summaryLabelText() : renderToolPolicyDetails(targetDiagnostic(), diagnosticToolAccess())}</>
  );
}
