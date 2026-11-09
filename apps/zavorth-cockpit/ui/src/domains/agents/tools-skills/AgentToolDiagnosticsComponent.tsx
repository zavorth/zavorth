import { For } from "solid-js";
import type { ToolsEffectiveEntry, ToolsEffectiveResult } from "../../../api/types.ts";
import { registerToolDiagnosticsEnglish } from "../../../i18n/locales/en-tool-diagnostics.ts";
import { formatUiExternalText } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { renderAgentPanelFacts } from "../../../pages/agents/panel-ui.tsx";
import type { ToolAccessDiagnosticsData, ToolAccessEntryData } from "./AgentToolsSkillsContracts.ts";

export function renderProfileInheritance(profileEntries: ToolAccessDiagnosticsData["profiles"]) {
  const rootConfigurationProfiles = profileEntries.filter(
    (profileItem) => profileItem.source === "tools.profile" || profileItem.source.endsWith(".tools.profile"),
  );
  const vendorProviderProfiles = profileEntries.filter((profileItem) => !rootConfigurationProfiles.includes(profileItem));

  const formatProfileNode = (profileNode: ToolAccessDiagnosticsData["profiles"][number], nodeLabel: string) => (
    <>
      <div class="agent-profile-tree__label">{nodeLabel}</div>
      <div class="agent-profile-tree__details">
        <div class="agent-profile-tree__value">
          <code>{profileNode.profile}</code>
          {profileNode.active ? <span class="chip">{t("agentTools.activeProfile")}</span> : undefined}
        </div>
        <div class="agent-profile-tree__source">
          <code>
            <For each={profileNode.source.split(".")}>
              {(sourceSegment, indexAccessor) => (
                <>
                  {indexAccessor() > 0 ? (
                    <>
                      .<wbr />
                    </>
                  ) : undefined}
                  {sourceSegment}
                </>
              )}
            </For>
          </code>
        </div>
      </div>
    </>
  );

  return (
    <ul class="agent-profile-tree" role="list">
      <For each={[rootConfigurationProfiles, vendorProviderProfiles]}>
        {(groupedProfileEntries) => {
          const globalProfileEntry = groupedProfileEntries.find((entry) => entry.source.startsWith("tools."));
          const agentProfileEntry = groupedProfileEntries.find((entry) => !entry.source.startsWith("tools."));
          const dominantProfileEntry = globalProfileEntry ?? agentProfileEntry;
          if (!dominantProfileEntry) {
            return undefined;
          }
          const profileClassificationSuffix = groupedProfileEntries === rootConfigurationProfiles ? "" : "Provider";
          return (
            <li class={{ "agent-profile-tree__branch": Boolean(globalProfileEntry && agentProfileEntry) }}>
              {formatProfileNode(dominantProfileEntry, t(`agentTools.profile${globalProfileEntry ? "Global" : "Agent"}${profileClassificationSuffix}`))}
              {globalProfileEntry && agentProfileEntry && (
                <ul role="list">
                  <li>{formatProfileNode(agentProfileEntry, t(`agentTools.profileAgent${profileClassificationSuffix}Override`))}</li>
                </ul>
              )}
            </li>
          );
        }}
      </For>
    </ul>
  );
}

const TOOL_AVAILABILITY_STATUS_KEYS = new Map([
  ["excluded", "agentTools.off"],
  ["allowed", "agentTools.allowedByConfig"],
  ["unavailable", "agentTools.notListed"],
  ["available", "agentTools.inPreview"],
]);

export function resolveToolAvailability(
  diagnosticEntry: ToolAccessEntryData | null,
  activeEffectiveEntry: ToolsEffectiveEntry | null,
  unverifiedDiagnosticReason: string | null,
  activePreviewStatus: string | null,
) {
  return {
    summary:
      activePreviewStatus ||
      t(
        unverifiedDiagnosticReason
          ? "agentTools.unverified"
          : activeEffectiveEntry?.deniedBySession
            ? "agentTools.off"
            : ((diagnosticEntry && TOOL_AVAILABILITY_STATUS_KEYS.get(diagnosticEntry.status)) ??
              (activeEffectiveEntry ? "agentTools.inPreview" : "agentTools.notListed")),
      ),
    reason: activePreviewStatus
      ? undefined
      : (unverifiedDiagnosticReason ??
        (activeEffectiveEntry?.deniedBySession
          ? t("agentTools.sessionRestricted")
          : diagnosticEntry?.reasons.map((reasonItem) => formatUiExternalText(reasonItem.label)).join(" · "))),
  };
}

export function renderToolPolicyDetails(
  diagnosticItem: ToolAccessEntryData | null,
  overallToolAccess: ToolAccessDiagnosticsData | null,
) {
  if (!diagnosticItem || !overallToolAccess) {
    return undefined;
  }
  return (
    <div class="agent-tool-policy">
      {renderAgentPanelFacts([
        [
          "agentTools.checked",
          t(
            overallToolAccess.checked === "live-session"
              ? "agentTools.checkedLive"
              : "agentTools.checkedLocal",
          ),
        ],
        diagnosticItem.reasons.length > 0
          ? [
              "agentTools.policySources",
              <For each={diagnosticItem.reasons}>
                {(policyReason) => (
                  <div>
                    {formatUiExternalText(policyReason.label)}
                    {policyReason.source ? (
                      <>
                        {" "}
                        · <code>{policyReason.source}</code>
                      </>
                    ) : undefined}
                  </div>
                )}
              </For>,
            ]
          : null,
        overallToolAccess.profiles.length > 0
          ? ["agentTools.profileInheritance", renderProfileInheritance(overallToolAccess.profiles)]
          : null,
      ])}
    </div>
  );
}

registerToolDiagnosticsEnglish();
