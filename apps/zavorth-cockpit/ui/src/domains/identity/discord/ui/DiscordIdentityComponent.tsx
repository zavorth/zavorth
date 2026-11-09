import { asOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import { onSettled, Show } from "solid-js";
import { Picker } from "../../../../components/select-picker.ts";
import { SettingsRow, SettingsStatus } from "../../../../components/solid/settings-ui.tsx";
import { projectCallbackOwner } from "../../../../lib/reactive/callback-owner.ts";
import { useApplication } from "../../../../lib/reactive/context.ts";
import { t } from "../../../../lib/reactive/i18n.ts";
import { DiscordIdentityState } from "../DiscordIdentityStateModel.ts";

const SOVEREIGN_CONTROL_STANDARD_WIDTH = "width:340px;max-width:100%;min-width:0";

export function DiscordIdentity() {
  const applicationContext = useApplication();
  const { owner: reactiveOwner, view: stateView } = projectCallbackOwner(
    (notify) => new DiscordIdentityState(notify),
    (instance) => instance,
  );

  const isChannelUnavailable = () =>
    !stateView.read().loading &&
    !stateView.read().selected?.available &&
    !stateView.read().selected?.senderIds.length &&
    !stateView.read().error;

  const isIdentityLinked = () =>
    !stateView.read().loading && Boolean(stateView.read().selected?.senderIds.length);

  onSettled(() => {
    const unsubscribeGateway = applicationContext.gateway.subscribe((snapshot) =>
      reactiveOwner.sync(snapshot),
    );
    const unsubscribeEvents = applicationContext.gateway.subscribeEvents((eventRecord) => {
      if (
        eventRecord.event === "sessions.changed" &&
        asOptionalRecord(eventRecord.payload)?.reason === "profile-identity" &&
        !reactiveOwner.busy &&
        !reactiveOwner.flow
      ) {
        void reactiveOwner.load();
      }
    });

    reactiveOwner.sync(applicationContext.gateway.snapshot);

    return () => {
      unsubscribeGateway();
      unsubscribeEvents();
      reactiveOwner.dispose();
    };
  });

  return (
    <>
      <SettingsRow
        title={t("profilePage.discord.title")}
        description={
          <span class="profile-discord-description">
            <span class="profile-discord-reservation" aria-hidden="true">
              {t("profilePage.discord.unavailable")}
            </span>
            <span>
              {stateView.read().flow ? (
                <SettingsStatus kind="muted" label={t("profilePage.discord.waiting")} />
              ) : isIdentityLinked() ? (
                <span class="settings-row__meta">
                  <SettingsStatus kind="ok" label={t("profilePage.discord.verified")} />
                  <span class="identity-account">
                    {stateView.read().selected?.senderIds.join(", ")}
                  </span>
                </span>
              ) : isChannelUnavailable() ? (
                t("profilePage.discord.unavailable")
              ) : (
                <span
                  class="settings-row__meta"
                  style={{
                    visibility:
                      stateView.read().loading || stateView.read().error ? "hidden" : "visible",
                  }}
                  aria-hidden={
                    stateView.read().loading || stateView.read().error ? "true" : undefined
                  }
                >
                  <SettingsStatus kind="muted" label={t("profilePage.discord.notConnected")} />
                </span>
              )}
            </span>
          </span>
        }
        control={
          <>
            <Show
              when={!stateView.read().loading}
              fallback={
                <button
                  class="btn btn--sm"
                  disabled
                  aria-busy="true"
                  aria-label={t("profilePage.discord.connect")}
                >
                  {t("profilePage.discord.connectShort")}
                </button>
              }
            >
              <Show
                when={stateView.read().selected?.senderIds.length}
                fallback={
                  <Show
                    when={stateView.read().flow}
                    fallback={
                      <button
                        class="btn btn--sm"
                        disabled={
                          !stateView.read().available ||
                          !stateView.read().selected?.available ||
                          stateView.read().busy
                        }
                        aria-label={t("profilePage.discord.connect")}
                        onClick={() => void reactiveOwner.connect()}
                      >
                        {t("profilePage.discord.connectShort")}
                      </button>
                    }
                  >
                    {(flowStream) => (
                      <>
                        <a
                          class="btn btn--sm"
                          href={flowStream().url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("profilePage.discord.continue")}
                        </a>
                        <button
                          class="btn btn--sm"
                          disabled={stateView.read().busy}
                          onClick={() => void reactiveOwner.mutate("cancel")}
                        >
                          {t("common.cancel")}
                        </button>
                      </>
                    )}
                  </Show>
                }
              >
                <button
                  class="btn btn--sm"
                  disabled={!stateView.read().available || stateView.read().busy}
                  onClick={() => void reactiveOwner.mutate("disconnect")}
                >
                  {t("profilePage.discord.disconnect")}
                </button>
              </Show>
            </Show>
          </>
        }
      />
      <Show when={stateView.read().accounts.length > 1}>
        <div class="settings-subrows">
          <SettingsRow
            title={t("profilePage.discord.gatewayAccount")}
            stackedOnNarrow
            control={
              <Picker
                style={SOVEREIGN_CONTROL_STANDARD_WIDTH}
                params={{
                  label: t("profilePage.discord.gatewayAccount"),
                  value: stateView.read().accountId,
                  options: stateView
                    .read()
                    .accounts.map(({ accountId }) => ({ value: accountId, label: accountId })),
                  disabled: stateView.read().busy || Boolean(stateView.read().flow),
                  onChange: (nextId) => {
                    reactiveOwner.accountId = nextId;
                    reactiveOwner.publish();
                  },
                }}
              />
            }
          />
        </div>
      </Show>
      <Show when={stateView.read().error}>
        {(errorMessage) => (
          <div class="settings-row identity-error" role="alert">
            <span class="settings-row__desc">{errorMessage()}</span>
            <div class="settings-row__control">
              <button class="btn btn--sm" onClick={() => void reactiveOwner.load()}>
                {t("common.retry")}
              </button>
            </div>
          </div>
        )}
      </Show>
    </>
  );
}
