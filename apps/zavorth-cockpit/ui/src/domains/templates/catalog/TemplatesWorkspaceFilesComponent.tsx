import { createMemo, For, Show } from "solid-js";
import { TEMPLATE_BOOTSTRAP_FILE_NAMES } from "../../../../../src/templates/manifest-contract.js";
import { Icon, type IconName } from "../../../components/solid/icon.tsx";
import { SettingsSection } from "../../../components/solid/settings-ui.tsx";
import { Tooltip } from "../../../components/solid/tooltip.tsx";
import { registerTemplatesEnglish } from "../../../i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import type { TemplateCatalogDetail } from "./TemplatesCatalogClient.ts";

registerEnglishCatalog(registerTemplatesEnglish);

const recognizedAgentDocuments = new Set<string>([
  ...TEMPLATE_BOOTSTRAP_FILE_NAMES,
  "BOOTSTRAP.md",
  "USER.md",
  "MEMORY.md",
]);

const documentRoleMetadata = new Map<string, readonly [IconName, string]>([
  ["AGENTS.md", ["scrollText", "agents"]],
  ["SOUL.md", ["palette", "soul"]],
  ["USER.md", ["circleUser", "user"]],
  ["IDENTITY.md", ["bot", "identity"]],
  ["BOOTSTRAP.md", ["flag", "bootstrap"]],
  ["MEMORY.md", ["brain", "memory"]],
  ["TOOLS.md", ["wrench", "tools"]],
  ["HEARTBEAT.md", ["activity", "heartbeat"]],
]);

function resolveFileRolePresentation(fileName: string): readonly [IconName, string] {
  return documentRoleMetadata.get(fileName) ?? ["fileText", "generic"];
}

export function TemplateWorkspaceFiles(props: {
  files: TemplateCatalogDetail["contents"]["instructions"];
  onOpen: (name?: string) => void;
}) {
  const agentRootDocuments = createMemo(() =>
    props.files.filter((item) => recognizedAgentDocuments.has(item.name)),
  );

  const prioritizedFiles = createMemo(() => {
    const primaryTitles = ["SOUL.md", "AGENTS.md"];
    const featured = primaryTitles.flatMap((title) =>
      agentRootDocuments().filter((item) => item.name === title),
    );
    const secondary = agentRootDocuments().filter((item) => !featured.includes(item));
    return [...featured, ...secondary];
  });

  return (
    <Show when={props.files.length > 0}>
      <div class="plugin-capabilities">
        <SettingsSection title={t("templatesCatalog.workspaceFiles")} chassis>
          <For each={prioritizedFiles()}>
            {(fileItem) => {
              const [roleIcon, roleKey] = resolveFileRolePresentation(fileItem.name);
              return (
                <div class="settings-row zc-settings-row templates-workspace-file">
                  <span class="plugin-capability__icon" aria-hidden="true">
                    <Icon name={roleIcon} />
                  </span>
                  <div class="settings-row__text zc-settings-row-content">
                    <div class="templates-workspace-file__title">
                      <button
                        type="button"
                        class="templates-workspace-file__open"
                        onClick={() => props.onOpen(fileItem.name)}
                      >
                        <span class="settings-row__title zc-settings-row-title">
                          {fileItem.name}
                        </span>
                      </button>
                      <Tooltip
                        content={t(`templatesCatalog.filePurpose.${roleKey}`)}
                        openOnClick
                      >
                        <button
                          type="button"
                          class="templates-workspace-file__info"
                          aria-label={t("templatesCatalog.aboutFile", { name: fileItem.name })}
                        >
                          <Icon name="info" />
                        </button>
                      </Tooltip>
                    </div>
                    <Show when={fileItem.excerpt}>
                      <span class="settings-row__desc zc-settings-row-description">
                        {fileItem.excerpt}
                      </span>
                    </Show>
                  </div>
                  <div class="settings-row__control zc-settings-row-control">
                    <span class="settings-row__chevron" aria-hidden="true">
                      <Icon name="chevronRight" />
                    </span>
                  </div>
                </div>
              );
            }}
          </For>

          <Show when={agentRootDocuments().length < props.files.length}>
            <div class="settings-row zc-settings-row templates-workspace-file templates-workspace-file--all">
              <span class="plugin-capability__icon" aria-hidden="true">
                <Icon name="folder" />
              </span>
              <div class="settings-row__text zc-settings-row-content">
                <button
                  type="button"
                  class="templates-workspace-file__open"
                  onClick={() => props.onOpen()}
                >
                  <span class="settings-row__title zc-settings-row-title">
                    {t("templatesCatalog.viewAll")}
                  </span>
                </button>
              </div>
              <div class="settings-row__control zc-settings-row-control">
                <span class="settings-row__chevron" aria-hidden="true">
                  <Icon name="chevronRight" />
                </span>
              </div>
            </div>
          </Show>
        </SettingsSection>
      </div>
    </Show>
  );
}
