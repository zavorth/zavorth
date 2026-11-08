// "Your devices" from the account menu (OCF-280): the zavorth's active owner
// devices, who approved each one, which one is this browser, and Revoke for the
// others. Revoking also removes the devices the revoked one approved; the dialog
// names them first. Device keys are per zavorth, so a removal applies to this zavorth.
import "./owner-devices-dialog.css";
import { createSignal, For, Show } from "solid-js";
import {
  displayFingerprint,
  fingerprint,
} from "../../../../packages/zavorth-id-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerZavorthIdDialogsEnglish } from "../../i18n/locales/en-zavorth-id-dialogs.ts";
import { registerZavorthIdEnglish } from "../../i18n/locales/en-zavorth-id.ts";
import { zavorthIdFeatureSignal } from "../../lib/zavorth-id/feature-lifetime.ts";
import {
  approverOf,
  devicesApprovedBy,
  signOwnerDeviceRevocation,
  thisOwnerDevice,
} from "../../lib/zavorth-id/owner-devices.ts";
import type {
  ZavorthIdStatusResult,
  ZavorthIdOwnerDevice,
  ZavorthIdPeopleLink,
} from "../../lib/zavorth-id/types.ts";
import { zavorthIdUiError, type ZavorthIdUiError } from "../../lib/zavorth-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { ZavorthIdErrorMessage } from "./error-message.tsx";
import { showOwnerApprovalDialog } from "./owner-approval-dialog.tsx";

registerEnglishCatalog(registerZavorthIdDialogsEnglish);
registerEnglishCatalog(registerZavorthIdEnglish);

type Link = ZavorthIdPeopleLink;

// Reads the owner-only link state (devices change after every revocation).
async function readLink(client: GatewayBrowserClient): Promise<Link> {
  return (await client.request<{ link: Link }>("zavorthId.people", {})).link;
}

// The owner key's display fingerprint, as printed on the recovery kit.
async function ownerFingerprint(link: Link): Promise<string | null> {
  try {
    // SAFETY: fingerprint rejects a malformed key, which the catch below turns into null.
    return link.rootPub ? displayFingerprint(await fingerprint(link.rootPub as never)) : null;
  } catch {
    return null;
  }
}

/** One device row with an inline, explained Revoke. */
function DeviceRow(props: {
  device: ZavorthIdOwnerDevice;
  isThisBrowser: boolean;
  approver: ReturnType<typeof approverOf>;
  approved: ZavorthIdOwnerDevice[];
  canRevoke: boolean;
  busy: boolean;
  onRevoke: () => void;
}) {
  const [confirming, setConfirming] = createSignal(false);
  return (
    <div role="listitem" class="row zavorth-id-devices__row">
      <div class="stack zavorth-id-devices__text">
        <strong class="zavorth-id-devices__label">
          {props.device.label}
          <Show when={props.isThisBrowser}>
            <span class="chip">{t("zavorthId.thisBrowser")}</span>
          </Show>
        </strong>
        <div class="muted zavorth-id-devices__hint">
          {props.device.peerKeys.length > 0
            ? t("zavorthId.deviceRemote")
            : t("zavorthId.deviceLocal")}
        </div>
        <div class="muted zavorth-id-devices__hint">
          {props.approver.kind === "kit"
            ? t("zavorthId.approvedByKit")
            : props.approver.kind === "device"
              ? t("zavorthId.approvedByDevice", { device: props.approver.label })
              : t("zavorthId.approvedByRemoved")}
        </div>
        <Show when={confirming()}>
          <p class="muted zavorth-id-devices__hint" role="note">
            {props.approved.length > 0
              ? t("zavorthId.revokeCascade", {
                  device: props.device.label,
                  devices: props.approved.map((device) => device.label).join(", "),
                })
              : t("zavorthId.revokeOne", { device: props.device.label })}
          </p>
        </Show>
      </div>
      <Show when={props.canRevoke && !props.isThisBrowser}>
        <Show
          when={confirming()}
          fallback={
            <button
              type="button"
              class="btn btn--sm"
              disabled={props.busy}
              onClick={() => setConfirming(true)}
            >
              {t("zavorthId.revoke")}
            </button>
          }
        >
          <button type="button" class="btn btn--sm" onClick={() => setConfirming(false)}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            class="btn btn--sm danger"
            disabled={props.busy}
            onClick={() => props.onRevoke()}
          >
            {t("zavorthId.revokeConfirm", { device: props.device.label })}
          </button>
        </Show>
      </Show>
    </div>
  );
}

/**
 * Shows the zavorth's owner devices. Only an owner device (a browser holding its
 * key) can revoke; this browser can't revoke itself. Resolves when closed.
 */
export function showOwnerDevicesDialog(params: { client: GatewayBrowserClient }): Promise<void> {
  // Closes when the feature turns off.
  const lifetime = { signal: zavorthIdFeatureSignal(), value: undefined };
  return withPromiseModalHost<void>(lifetime, (modal) => {
    modal.render(() => {
      const [link, setLink] = createSignal<Link | null>(null);
      const [ownPub, setOwnPub] = createSignal<string | null>(null);
      const [ownerFp, setOwnerFp] = createSignal<string | null>(null);
      const [localOperator, setLocalOperator] = createSignal(false);
      const [busy, setBusy] = createSignal(false);
      const [error, setError] = createSignal<ZavorthIdUiError | null>(null);
      const refresh = async () => {
        try {
          const [next, status] = await Promise.all([
            readLink(params.client),
            params.client.request<ZavorthIdStatusResult>("zavorthId.status", {}),
          ]);
          setLocalOperator(status.channel === "local_operator" && next.linked);
          setOwnPub((await thisOwnerDevice(next).catch(() => undefined))?.devicePub ?? null);
          setOwnerFp(await ownerFingerprint(next));
          setLink(next);
        } catch (failure) {
          setError(zavorthIdUiError(failure, "devices"));
        }
      };
      const revoke = async (device: ZavorthIdOwnerDevice) => {
        const current = link();
        if (!current || busy()) {
          return;
        }
        setBusy(true);
        setError(null);
        try {
          const statement = await signOwnerDeviceRevocation(current, device);
          await params.client.request("zavorthId.authority", { action: "submit", statement });
        } catch (failure) {
          setError(zavorthIdUiError(failure, "remove"));
        } finally {
          setBusy(false);
          await refresh();
        }
      };
      void refresh();
      const devices = () => link()?.ownerDevices ?? [];
      return (
        <zavorth-modal-dialog
          label={t("zavorthId.yourDevices")}
          description={t("zavorthId.yourDevicesBody")}
          onModal-cancel={() => modal.finish(undefined)}
        >
          <div class="exec-approval-card zavorth-id-devices">
            <div class="exec-approval-title">{t("zavorthId.yourDevices")}</div>
            <p class="muted zavorth-id-devices__hint">{t("zavorthId.yourDevicesBody")}</p>
            <Show when={error()}>
              {(message) => (
                <div class="callout danger" role="alert">
                  <ZavorthIdErrorMessage error={message()} />
                </div>
              )}
            </Show>
            <Show when={link() && !ownPub()}>
              <div class="callout info" role="note">
                {localOperator()
                  ? t("zavorthId.approvalRequiresKey")
                  : t("zavorthId.notOwnerDevice")}
              </div>
            </Show>
            <div
              class="list zavorth-id-devices__list"
              role="list"
              style={{ "max-height": "50vh", "overflow-y": "auto" }}
            >
              <For each={devices()}>
                {(device) => (
                  <DeviceRow
                    device={device}
                    isThisBrowser={device.devicePub === ownPub()}
                    approver={approverOf(devices(), device)}
                    approved={devicesApprovedBy(devices(), device)}
                    canRevoke={Boolean(ownPub())}
                    busy={busy()}
                    onRevoke={() => void revoke(device)}
                  />
                )}
              </For>
            </div>
            <Show when={localOperator() && ownPub()}>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  modal.finish(undefined);
                  void showOwnerApprovalDialog({ client: params.client });
                }}
              >
                {t("zavorthId.approveNewDevice")}
              </button>
            </Show>
            <Show when={ownerFp()}>
              {(fp) => (
                <div class="muted zavorth-id-devices__hint">
                  <p>{t("zavorthId.recoveryKitLine")}</p>
                  <details>
                    <summary>{t("zavorthId.securityDetails")}</summary>
                    {t("zavorthId.kitOwnerFingerprint")}: {fp()}
                  </details>
                </div>
              )}
            </Show>
            <zavorth-modal-actions class="exec-approval-actions">
              <button
                type="button"
                class="btn primary"
                autofocus
                onClick={() => modal.finish(undefined)}
              >
                {t("common.close")}
              </button>
            </zavorth-modal-actions>
          </div>
        </zavorth-modal-dialog>
      );
    });
  });
}
