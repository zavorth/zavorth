import type { JSX } from "@solidjs/web";
import { createUniqueId } from "solid-js";
import { Icon } from "../../../components/solid/icon.tsx";
import { Menu, type MenuEntry } from "../../../components/solid/menu.tsx";
import { copyToClipboard } from "../../../lib/clipboard.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { showToast } from "../../../lib/toast.ts";

async function executeAgentIdCopy(identifier: string): Promise<void> {
  const isSuccessful = await copyToClipboard(identifier);
  showToast({
    severity: isSuccessful ? "success" : "error",
    message: t(isSuccessful ? "common.copied" : "common.copyFailed"),
  });
}

export interface AgentMenuProps {
  agentId: string | null;
  defaultLabel: string;
  defaultDisabled: boolean;
  pinLabel: string;
  deleteDisabled: boolean;
  onDelete: (agentId: string) => void;
  showPhoneActions: boolean;
  createLabel: string;
  createDisabled: boolean;
  createDisabledReason?: string;
  onCreate: () => void;
  refreshLabel: string;
  refreshDisabled: boolean;
  onSetDefault: (agentId: string) => void;
  onTogglePinned: (agentId: string) => void;
  onRefresh: () => void;
}

export function AgentsPageMenu(props: AgentMenuProps): JSX.Element {
  const componentInstanceId = createUniqueId();

  const assembleMenuEntries = (): MenuEntry[] => [
    ...(props.showPhoneActions
      ? [
          {
            id: "create",
            label: props.createLabel,
            disabled: props.createDisabled,
            focusableWhenDisabled: Boolean(props.createDisabledReason),
            details: props.createDisabledReason,
          },
        ]
      : []),
    ...(props.agentId
      ? [
          { id: "copy", label: t("agents.copyId") },
          { id: "default", label: props.defaultLabel, disabled: props.defaultDisabled },
          { id: "pin", label: props.pinLabel },
          {
            id: "delete",
            label: t("common.delete"),
            icon: <Icon name="trash" />,
            variant: "danger" as const,
            disabled: props.deleteDisabled,
          },
        ]
      : []),
    ...(props.showPhoneActions
      ? [{ id: "refresh", label: props.refreshLabel, disabled: props.refreshDisabled }]
      : []),
  ];

  return (
    <Menu
      id={componentInstanceId}
      lazy
      class="agents-page-menu"
      label={t("browser.moreActions")}
      placement="bottom-end"
      pointerFocus="trigger"
      triggerClass="btn btn--sm agents-page-menu__trigger"
      trigger={<Icon name="moreHorizontal" />}
      items={assembleMenuEntries()}
      onSelect={(selectedAction) => {
        const currentTargetId = props.agentId;
        if (selectedAction.id === "create") {
          props.onCreate();
        } else if (selectedAction.id === "refresh") {
          props.onRefresh();
        } else if (currentTargetId && selectedAction.id === "copy") {
          void executeAgentIdCopy(currentTargetId);
        } else if (currentTargetId && selectedAction.id === "default") {
          props.onSetDefault(currentTargetId);
        } else if (currentTargetId && selectedAction.id === "pin") {
          props.onTogglePinned(currentTargetId);
        } else if (currentTargetId && selectedAction.id === "delete") {
          props.onDelete(currentTargetId);
        }
      }}
    />
  );
}

export const AgentMenuComponent = AgentsPageMenu;
