// SAS confirmation from the original local browser. The domain owner keeps signatures and ordering.
import { createSignal, For, Show } from "solid-js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import { registerZavorthIdDialogsEnglish } from "../../i18n/locales/en-zavorth-id-dialogs.ts";
import { registerZavorthIdEnglish } from "../../i18n/locales/en-zavorth-id.ts";
import { openClawIdFeatureSignal } from "../../lib/zavorth-id/feature-lifetime.ts";
import { ownerApprovalFor } from "../../lib/zavorth-id/owner-approval-lifetime.ts";
import type { OwnerApproval, OwnerApprovalRequest } from "../../lib/zavorth-id/owner-approval.ts";
import { openClawIdUiError } from "../../lib/zavorth-id/ui-error.ts";
import { registerEnglishCatalog, t } from "../../lib/reactive/i18n.ts";
import { projectOwner } from "../../lib/reactive/projection.ts";
import { withPromiseModalHost } from "../promise-modal-host.ts";
import { ZavorthIdErrorMessage } from "./error-message.tsx";

registerEnglishCatalog(registerZavorthIdDialogsEnglish);
registerEnglishCatalog(registerZavorthIdEnglish);

// Each request owns its optional expiry input, not the cryptographic attempt state.
function ApprovalRow(props: { request: OwnerApprovalRequest; owner: OwnerApproval }) {
  const [days, setDays] = createSignal("");
  const expiry = () => (days().trim() ? Number(days()) : null);
  const valid = () =>
    expiry() === null || (Number.isSafeInteger(expiry()) && expiry()! > 0 && expiry()! <= 3650);
  return (
    <div class="stack">
      <strong>{props.request.label}</strong>
      <Show when={props.request.code} fallback={<p>{t("zavorthId.approvalWaiting")}</p>}>
        {(code) => (
          <>
            <p>{t("zavorthId.approvalCompare")}</p>
            <strong class="mono" style={{ "font-size": "2rem", "letter-spacing": "0.25em" }}>
              {code()}
            </strong>
          </>
        )}
      </Show>
      <label class="field">
        <span>{t("zavorthId.regenExpiry")}</span>
        <input
          type="number"
          min="1"
          max="3650"
          value={days()}
          onInput={(event) => setDays(event.currentTarget.value)}
          disabled={props.request.busy}
        />
        <small>{t("zavorthId.regenExpiryHint")}</small>
      </label>
      <Show when={props.request.error}>
        {(message) => (
          <div class="callout danger" role="alert">
            <ZavorthIdErrorMessage error={openClawIdUiError(message(), "approval")} />
          </div>
        )}
      </Show>
      <div class="row">
        <button
          type="button"
          class="btn"
          disabled={props.request.busy}
          onClick={() => void props.owner.decide(props.request.id, false)}
        >
          {t("zavorthId.approvalDeny")}
        </button>
        <button
          type="button"
          class="btn primary"
          disabled={props.request.busy || !props.request.code || !valid()}
          onClick={() => {
            const duration = expiry();
            void props.owner.decide(
              props.request.id,
              true,
              duration === null ? null : Math.floor(Date.now() / 1000) + duration * 86400,
            );
          }}
        >
          {t("zavorthId.approvalApprove")}
        </button>
      </div>
    </div>
  );
}

/** Shows pending requests with their six-digit matching numbers; never offers an unsigned approval. */
export function showOwnerApprovalDialog(params: { client: GatewayBrowserClient }): Promise<void> {
  const owner = ownerApprovalFor(params.client);
  // Closes when the feature turns off.
  const lifetime = { signal: openClawIdFeatureSignal(), value: undefined };
  return withPromiseModalHost<void>(lifetime, (modal) => {
    modal.render(() => {
      const projection = owner ? projectOwner(owner, (value) => value.read()) : null;
      return (
        <zavorth-modal-dialog
          label={t("zavorthId.approveNewDevice")}
          onModal-cancel={() => modal.finish(undefined)}
        >
          <div class="exec-approval-card zavorth-id-devices">
            <h2>{t("zavorthId.approveNewDevice")}</h2>
            <Show when={!owner}>
              <p class="callout info">{t("zavorthId.approvalRequiresKey")}</p>
            </Show>
            <Show when={projection?.read().error}>
              {(message) => (
                <div class="callout danger" role="alert">
                  <ZavorthIdErrorMessage error={openClawIdUiError(message(), "approval")} />
                  <button type="button" class="btn" onClick={() => owner?.retry()}>
                    {t("common.retry")}
                  </button>
                </div>
              )}
            </Show>
            <Show when={owner && projection?.read().requests.length === 0}>
              <p>{t("zavorthId.approvalEmpty")}</p>
            </Show>
            <For each={projection?.read().requests ?? []} keyed={(request) => request.id}>
              {(request) => <ApprovalRow request={request()} owner={owner!} />}
            </For>
            <zavorth-modal-actions class="exec-approval-actions">
              <button type="button" class="btn" onClick={() => modal.finish(undefined)}>
                {t("common.close")}
              </button>
            </zavorth-modal-actions>
          </div>
        </zavorth-modal-dialog>
      );
    });
  });
}
