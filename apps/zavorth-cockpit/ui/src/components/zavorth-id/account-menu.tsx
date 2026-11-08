// Connection-aware Zavorth ID account menu. Gateway-verified identity owns the
// header; local browser sign-in controls only the loopback onboarding actions.
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerZavorthIdEnglish } from "../../i18n/locales/en-zavorth-id.ts";
import { copyToClipboard } from "../../lib/clipboard.ts";
import {
  zavorthIdAccount,
  signInWithZavorthId,
  signOutOfZavorthId,
} from "../../lib/zavorth-id/account.ts";
import { signOutOfRemoteZavorthId } from "../../lib/zavorth-id/remote-sign-out.ts";
import type { ZavorthIdStatusResult } from "../../lib/zavorth-id/types.ts";
import {
  zavorthIdErrorToast,
  type ZavorthIdErrorContext,
} from "../../lib/zavorth-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { showToast } from "../../lib/toast.ts";
import { renderSidebarMenuAction } from "../app-sidebar-dropdown.tsx";
import { showConfirmDialog } from "../confirm-dialog.ts";
import { Icon, type IconName } from "../solid/icon.tsx";
import type { MenuEntry } from "../solid/menu.tsx";
import { zavorthNameFromHostname } from "./zavorth-name.ts";

registerEnglishCatalog(registerZavorthIdEnglish);
const VALUE_PREFIX = "zavorth-id:";
const SIGN_IN = `${VALUE_PREFIX}sign-in`;
const MAKE_REACHABLE = `${VALUE_PREFIX}make-reachable`;
const DEVICES = `${VALUE_PREFIX}devices`;
const SIGN_OUT = `${VALUE_PREFIX}sign-out`;
const COPY_LINK = `${VALUE_PREFIX}copy-link`;

/** Derives the compact account header without ever displaying an account ID. */
export function zavorthIdMenuIdentity(status: ZavorthIdStatusResult) {
  const identity = status.connection;
  if (status.channel === "tunnel") {
    if (identity?.kind === "member") {
      const role = t(
        identity.role === "viewer" ? "zavorthId.roleViewer" : "zavorthId.roleOperator",
      );
      return {
        name: identity.email || t("zavorthId.accountFallback"),
        detail: t("zavorthId.memberRoleOnZavorth", {
          role,
          zavorth: status.link.hostname
            ? zavorthNameFromHostname(status.link.hostname)
            : t("zavorthId.thisZavorth"),
        }),
      };
    }
    if (identity?.kind !== "owner") {
      return { name: t("zavorthId.accountFallback"), detail: t("zavorthId.encryptedConnection") };
    }
    const email = identity.accountEmail;
    const name = identity.accountName;
    return {
      name: name || email || t("zavorthId.accountFallback"),
      detail: email ? `${email} · ${t("zavorthId.ownerRole")}` : t("zavorthId.ownerRole"),
    };
  }
  if (zavorthIdAccount()) {
    // Browser storage never supplies the displayed profile; only this RPC does.
    const email = identity?.kind === "local" ? identity.accountEmail : null;
    const name = identity?.kind === "local" ? identity.accountName : null;
    return {
      name: name || email || t("zavorthId.accountFallback"),
      detail: email ? `${email} · ${t("zavorthId.localOperator")}` : t("zavorthId.localOperator"),
    };
  }
  return { name: t("zavorthId.localOperator"), detail: t("zavorthId.thisComputer") };
}

// One noninteractive status row, aligned with the sidebar's existing icon column.
function statusRow(
  id: string,
  label: string,
  icon: IconName,
  detail?: string | null,
  online?: boolean,
): MenuEntry {
  return {
    kind: "content",
    id: `zavorth-id-${id}`,
    content: (
      <div class="sidebar-zavorth-id__status">
        <span class="nav-item__icon" aria-hidden="true">
          <Icon name={icon} />
        </span>
        <span class="sidebar-zavorth-id__lines">
          <span>{label}</span>
          {detail ? <span class="sidebar-zavorth-id__detail">{detail}</span> : undefined}
        </span>
        {online !== undefined ? (
          <span class="sidebar-zavorth-id__pill" data-online={online ? "true" : "false"}>
            {t(online ? "zavorthId.online" : "zavorthId.offline")}
          </span>
        ) : undefined}
      </div>
    ),
  };
}

// Make reachable is offered only after loopback sign-in.
function makeReachableBlocker(status: ZavorthIdStatusResult): string | undefined {
  if (status.channel !== "local_operator") {
    return t("zavorthId.makeReachableLocalOnly");
  }
  return status.services.loaderDomain ? undefined : t("zavorthId.needsLoaderDomain");
}

/** Status and actions for the single Zavorth ID section; Access lives in Pages. */
export function zavorthIdMenuEntries(status: ZavorthIdStatusResult | null): MenuEntry[] {
  if (!status || status.status.state === "off") {
    return [];
  }
  if (status.channel !== "tunnel" && !zavorthIdAccount()) {
    const blocker =
      status.channel !== "local_operator"
        ? t("zavorthId.signInLocalOnly")
        : !status.services.clientId
          ? t("zavorthId.signInUnconfigured")
          : undefined;
    return [
      {
        id: SIGN_IN,
        label: t("zavorthId.signIn"),
        disabled: Boolean(blocker),
        // Preserve menu-owned selection and keyboard registration, with native button semantics.
        render: (attributes) => (
          <button
            {...attributes}
            type="button"
            role="button"
            class="btn sidebar-zavorth-id__sign-in"
            title={blocker}
            disabled={attributes["aria-disabled"] === "true"}
          >
            {t("zavorthId.signIn")}
          </button>
        ),
      },
    ];
  }
  const entries: MenuEntry[] = [
    {
      kind: "content",
      id: "zavorth-id-title",
      content: <div class="sidebar-customize-menu__title">{t("zavorthId.menuTitle")}</div>,
    },
  ];
  if (status.channel === "tunnel") {
    const connection = status.connection;
    const detail =
      connection?.kind === "owner"
        ? t("zavorthId.thisDevice", {
            label: connection.deviceLabel || t("zavorthId.unnamedDevice"),
          })
        : connection?.kind === "member" && connection.invitedBy
          ? t("zavorthId.invitedBy", {
              owner:
                connection.invitedBy.name ||
                connection.invitedBy.email ||
                t("zavorthId.accountFallback"),
            })
          : null;
    entries.push(statusRow("encrypted", t("zavorthId.encryptedConnection"), "lock", detail));
  } else if (status.link.linked && status.link.hostname && zavorthIdAccount()) {
    entries.push(
      statusRow(
        "reachable",
        t("zavorthId.remoteAccessOn"),
        "radio",
        status.link.hostname,
        status.status.tunnel?.relayOnline === true,
      ),
    );
    if (status.channel === "local_operator") {
      entries.push(renderSidebarMenuAction(COPY_LINK, t("zavorthId.copyRemoteLink"), "link"));
    }
  } else {
    const blocker = makeReachableBlocker(status);
    entries.push(
      renderSidebarMenuAction(MAKE_REACHABLE, t("zavorthId.makeReachable"), "radio", {
        disabled: Boolean(blocker),
        title: blocker,
      }),
    );
  }
  if (status.owner && status.link.linked && (status.channel === "tunnel" || zavorthIdAccount())) {
    entries.push(
      renderSidebarMenuAction(DEVICES, t("zavorthId.yourDevices"), "monitor", {
        details: <span class="sidebar-zavorth-id__count">{status.ownerDeviceCount ?? 0}</span>,
      }),
    );
  }
  return entries;
}

/** Sign-out follows Settings; remote sessions use the loader's actual mechanism. */
export function zavorthIdSignOutEntries(status: ZavorthIdStatusResult | null): MenuEntry[] {
  if (!status || status.status.state === "off") {
    return [];
  }
  const available =
    status.channel === "tunnel"
      ? Boolean(navigator.serviceWorker?.controller)
      : status.channel === "local_operator" && Boolean(zavorthIdAccount());
  return available
    ? [renderSidebarMenuAction(SIGN_OUT, t("zavorthId.signOut"), "arrowRight")]
    : [];
}

// Runs a lazily loaded dialog; a failed load or dialog error shows one toast.
function openDialog(open: () => Promise<unknown>, context: ZavorthIdErrorContext = "open") {
  open().catch((error: unknown) =>
    showToast({
      severity: "error",
      message: zavorthIdErrorToast(error, context),
      durationMs: 12_000,
    }),
  );
}

// Opens Make reachable, with the link code taken from the account when signed in.
function startMakeReachable(client: GatewayBrowserClient, loaderDomain: string) {
  openDialog(async () =>
    (await import("./make-reachable-dialog.tsx")).showMakeReachableDialog({
      client,
      loaderDomain,
      signedIn: zavorthIdAccount(),
    }),
  );
}

// After sign-in on an unlinked zavorth: offer Make reachable (dismissing is "Not now").
function offerMakeReachable(
  client: GatewayBrowserClient,
  status: ZavorthIdStatusResult | null,
  account: string,
) {
  const loaderDomain = status?.services.loaderDomain;
  if (!status || status.link.linked || !loaderDomain || makeReachableBlocker(status)) {
    showToast({ severity: "success", message: t("zavorthId.signedIn", { account }) });
    return;
  }
  showToast({
    severity: "info",
    message: t("zavorthId.reachOffer", { account }),
    actionLabel: t("zavorthId.makeReachable"),
    onAction: () => startMakeReachable(client, loaderDomain),
    durationMs: 30_000,
  });
}

/**
 * Runs an Zavorth ID menu command. Returns false for values it does not own.
 * Call synchronously from the menu selection so the sign-in popup keeps the
 * click's user activation.
 */
export function selectZavorthIdMenuValue(
  value: string,
  context: {
    status: ZavorthIdStatusResult | null;
    client: GatewayBrowserClient | null | undefined;
    basePath: string;
  },
): boolean {
  if (!value.startsWith(VALUE_PREFIX) || !context.status || context.status.status.state === "off") {
    return false;
  }
  const { client, status } = context;
  if (value === DEVICES && client && status?.owner) {
    openDialog(async () =>
      (await import("./owner-devices-dialog.tsx")).showOwnerDevicesDialog({ client }),
    );
  } else if (value === COPY_LINK && status?.channel === "local_operator" && status.link.hostname) {
    void copyToClipboard(`https://${status.link.hostname}`).then((copied) =>
      showToast({
        severity: copied ? "success" : "error",
        message: t(copied ? "zavorthId.remoteLinkCopied" : "zavorthId.remoteLinkCopyFailed"),
      }),
    );
  } else if (value === SIGN_OUT) {
    if (status?.channel === "tunnel") {
      openDialog(signOutOfRemoteZavorthId, "signOut");
    } else {
      openDialog(async () => {
        const confirmed = await showConfirmDialog({
          title: t("zavorthId.signOut"),
          message: t("zavorthId.signOutReachability"),
          confirmLabel: t("zavorthId.signOut"),
        });
        if (confirmed) {
          signOutOfZavorthId();
        }
      }, "signOut");
    }
  } else if (value === SIGN_IN && client) {
    signInWithZavorthId({ client, basePath: context.basePath }).then(
      (signedIn) =>
        offerMakeReachable(client, status, signedIn.email ?? t("zavorthId.accountFallback")),
      (error: unknown) =>
        showToast({
          severity: "error",
          message: zavorthIdErrorToast(error, "signIn"),
          durationMs: 12_000,
        }),
    );
  } else if (value === MAKE_REACHABLE && client && status?.services.loaderDomain) {
    startMakeReachable(client, status.services.loaderDomain);
  }
  return true;
}
