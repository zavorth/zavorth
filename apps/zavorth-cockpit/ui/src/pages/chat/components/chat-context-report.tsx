import { Show, createMemo, onSettled, type Element } from "solid-js";
import type { GatewaySessionRow } from "../../../api/types.ts";
import type { ApplicationGateway } from "../../../app/gateway.ts";
import type { SystemPromptLineageCopy } from "../../../components/solid/system-prompt-lineage.tsx";
import { registerChatDetailsEnglish } from "../../../i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "../../../i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import { projectOwner } from "../../../lib/reactive/projection.ts";
import { buildSystemPromptLineageVocabulary } from "../../../lib/system-prompt-lineage.ts";
import { sessionContextReportsForGateway } from "../../../lib/session-context-report.ts";
import { showToast } from "../../../lib/toast.ts";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

export const contextLabelKeys = {
  messages: "contextMessages",
  files: "contextFiles",
  tools: "contextTools",
  skills: "contextSkills",
  system: "contextSystem",
} as const;
export const contextGroupLabelKeys = {
  "agent-workspace": "contextAgentWorkspace",
  "execution-project": "contextProject",
  personal: "contextPersonal",
  other: "contextOtherFiles",
  zavorth: "contextSystemTools",
  mcp: "contextMcpTools",
  client: "contextClientTools",
  "unknown-tools": "contextTools",
} as const;

export type ContextReportProps = {
  gateway: ApplicationGateway;
  session: GatewaySessionRow;
  agentId?: string;
  used: number;
  presented?: boolean;
};

/** Chat owns the lineage wording; the shared view stays copy-agnostic. */
export function chatSystemPromptLineageCopy(): SystemPromptLineageCopy {
  return {
    title: t("chat.sessionDetails.contextLineageTitle"),
    sources: t("chat.sessionDetails.contextLineageSources"),
    stages: t("chat.sessionDetails.contextLineageStages"),
    unknown: t("chat.sessionDetails.contextLineageUnknown"),
    unknownNote: t("chat.sessionDetails.contextLineageUnknownNote"),
    emptyNote: t("chat.sessionDetails.contextLineageEmpty"),
    hashNote: t("chat.sessionDetails.contextLineageHashNote"),
    conflict: t("chat.sessionDetails.contextLineageConflict"),
    chars: t("chat.sessionDetails.contextLineageChars"),
    bytes: t("chat.sessionDetails.contextLineageBytes"),
    omitted: (count) =>
      t("chat.sessionDetails.contextLineageOmitted", { count: String(count) }),
    dispositions: {
      injected: t("chat.sessionDetails.contextLineageInjected"),
      missing: t("chat.sessionDetails.contextLineageMissing"),
      truncated: t("chat.sessionDetails.contextLineageTruncated"),
      dropped: t("chat.sessionDetails.contextLineageDropped"),
      excluded: t("chat.sessionDetails.contextLineageExcluded"),
      unknown: t("chat.sessionDetails.contextLineageUnknown"),
    },
    outcomes: {
      winner: t("chat.sessionDetails.contextLineageWinner"),
      overridden: t("chat.sessionDetails.contextLineageOverridden"),
      merged: t("chat.sessionDetails.contextLineageMerged"),
      unknown: t("chat.sessionDetails.contextLineageUnknown"),
    },
    vocabulary: buildSystemPromptLineageVocabulary(t),
  };
}
type ContextReportSnapshot = ReturnType<ReturnType<typeof sessionContextReportsForGateway>["get"]>;

/** Both presentations consume the same read owner; the callback retains its DOM across updates. */
export function ChatContextReport(
  props: ContextReportProps & {
    children: (read: () => ContextReportSnapshot, refresh: () => Promise<void>) => Element;
  },
) {
  const binding = createMemo(
    () => ({
      gateway: props.gateway,
      sessionKey: props.session.key,
      agentId: props.agentId,
      sessionId: props.session.sessionId,
      model: props.session.activeModel || props.session.model,
      provider: props.session.modelProvider,
    }),
    {
      equals: (a, b) =>
        a.gateway === b.gateway &&
        a.sessionKey === b.sessionKey &&
        a.agentId === b.agentId &&
        a.sessionId === b.sessionId &&
        a.model === b.model &&
        a.provider === b.provider,
    },
  );
  return (
    <Show when={binding()} keyed>
      {(identity) => {
        const owner = {};
        const reports = sessionContextReportsForGateway(identity.gateway);
        const target = () => ({ ...identity, used: props.used });
        const view = projectOwner(reports, (store) => store.get(target()));
        const result = view.read;
        let retained = true;
        onSettled(() => () => {
          retained = false;
          reports.unwatch(owner);
        });
        const demand = createMemo(() => (props.presented !== false ? target() : undefined), {
          equals: (previous, next) => previous?.used === next?.used,
        });
        const refresh = async () => {
          const outcome = await reports.refresh(target());
          if (
            retained &&
            props.presented !== false &&
            (outcome === "failed" || outcome === "offline")
          ) {
            showToast({
              message: t(
                outcome === "offline"
                  ? "chat.sessionDetails.contextOffline"
                  : "chat.sessionDetails.contextError",
              ),
              severity: "warning",
            });
          }
        };
        return (
          <>
            <Show when={demand()} keyed>
              {(current) => {
                onSettled(() => {
                  reports.watch(owner, current);
                  return () => {
                    if (retained) {
                      reports.watch(owner, current, false);
                    }
                  };
                });
                return null;
              }}
            </Show>
            {props.children(result, refresh)}
          </>
        );
      }}
    </Show>
  );
}
