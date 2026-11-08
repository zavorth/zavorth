import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import type { GatewayStatus } from "../../lib/gateway-status.ts";
import { t } from "../../lib/reactive/i18n.ts";

const wordmarkDarkText = new URL(
  "../../assets/brand/zavorth-horizontal-dark-text.svg",
  import.meta.url,
).href;
const wordmarkLightText = new URL(
  "../../assets/brand/zavorth-horizontal-light-text.svg",
  import.meta.url,
).href;

/** Cold connections use the real shell; presented conversations retain their own feedback. */
export function GatewayConnectionView(props: {
  kind: GatewayStatus;
  retryPending: boolean;
  hasFailedAttempt?: boolean;
  reconnectAt?: number;
  onRetry: () => void;
  onReload: () => Promise<boolean>;
}): JSX.Element {
  const state = () => {
    if (props.kind === "connecting" && props.hasFailedAttempt) {
      return "reconnecting";
    }
    if (props.kind === "offline" && props.reconnectAt !== undefined) {
      return "reconnecting";
    }
    if (props.kind === "offline" && props.retryPending) {
      return "connecting";
    }
    if (props.kind === "suspending") {
      return "pausing";
    }
    if (props.kind === "suspended") {
      return "paused";
    }
    if (props.kind === "reload-required") {
      return "reload";
    }
    return props.kind;
  };
  const busy = () => !["offline", "paused", "reload"].includes(state());
  const canRetry = () => state() === "offline" && !props.retryPending;
  // The mascot is the busy indicator; settled, it looks toward the button or up at the news.
  const pose = () =>
    busy() ? "busy" : state() === "offline" ? "error" : state() === "reload" ? "updated" : "rest";
  return (
    <section
      class="gateway-connection-view"
      aria-labelledby="gateway-connection-title"
      data-connection-state={state()}
    >
      <div class="gateway-connection-view__body">
        <GatewayMascot pose={pose()} />
        <h1 id="gateway-connection-title">{t("connection.workspace." + state() + ".title")}</h1>
        <p class="gateway-connection-view__description" role="status" aria-live="polite">
          {t("connection.workspace." + state() + ".description")}
        </p>
        <div class="gateway-connection-view__actions">
          <Show when={canRetry()}>
            <button class="btn primary" type="button" onClick={() => props.onRetry()}>
              {t("connection.workspace.tryAgain")}
            </button>
          </Show>
          <Show when={state() === "reload"}>
            <button class="btn primary" type="button" onClick={() => void props.onReload()}>
              {t("connection.workspace.reloadAction")}
            </button>
          </Show>
        </div>
      </div>
    </section>
  );
}

/** The Zavorth sovereign mascot with emerald chassis, antennas, and cyber digital eyes. */
function GatewayMascot(props: { pose: "busy" | "error" | "updated" | "rest" }): JSX.Element {
  return (
    <span class="gateway-mascot" data-pose={props.pose} aria-hidden="true">
      <span class="gateway-mascot__ground" />
      <svg class="gateway-mascot__figure" viewBox="-2 2 124 112">
        <defs>
          <linearGradient id="gateway-mascot-chassis" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#34d399" />
            <stop offset="60%" stop-color="#10b981" />
            <stop offset="100%" stop-color="#059669" />
          </linearGradient>
          <linearGradient id="gateway-mascot-eye" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#06b6d4" />
            <stop offset="100%" stop-color="#22d3ee" />
          </linearGradient>
        </defs>
        <g class="gateway-mascot__antenna">
          <path d="M44 38 Q32 18 24 16" stroke="#10b981" stroke-width="4.5" stroke-linecap="round" fill="none" />
          <circle cx="23" cy="15" r="5" fill="#22d3ee" />
          <path d="M76 38 Q88 18 96 16" stroke="#10b981" stroke-width="4.5" stroke-linecap="round" fill="none" />
          <circle cx="97" cy="15" r="5" fill="#22d3ee" />
        </g>
        <rect x="14" y="60" width="8" height="22" rx="4" fill="#059669" />
        <rect x="98" y="60" width="8" height="22" rx="4" fill="#059669" />
        <rect x="20" y="34" width="80" height="74" rx="32" fill="url(#gateway-mascot-chassis)" />
        <rect x="30" y="52" width="60" height="28" rx="14" fill="#090d16" />
        <g class="gateway-mascot__eyes">
          <g class="gateway-mascot__lids">
            <ellipse cx="46" cy="66" rx="5.5" ry="6.5" fill="url(#gateway-mascot-eye)" />
            <circle cx="48" cy="64" r="1.8" fill="#ffffff" opacity="0.9" />
            <ellipse cx="74" cy="66" rx="5.5" ry="6.5" fill="url(#gateway-mascot-eye)" />
            <circle cx="76" cy="64" r="1.8" fill="#ffffff" opacity="0.9" />
          </g>
        </g>
        <ellipse cx="60" cy="112" rx="14" ry="3" fill="#22d3ee" opacity="0.8" />
      </svg>
    </span>
  );
}

export function GatewayWordmarkText(props: {
  class: string;
  fill: string;
  label: string;
}): JSX.Element {
  return (
    <svg
      class={props.class}
      viewBox="0 0 567 180"
      fill="none"
      role="img"
      aria-label={props.label}
    >
      <text
        x="20"
        y="120"
        fill={props.fill}
        font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Inter', sans-serif"
        font-size="96"
        font-weight="800"
        letter-spacing="1px"
      >
        ZAVORTH<tspan fill="#10b981">.</tspan>
      </text>
    </svg>
  );
}

export function GatewaySidebarSkeleton(): JSX.Element {
  return (
    <div class="sidebar-connection-skeleton" aria-hidden="true">
      <span class="sidebar-connection-skeleton__brand">
        <img class="sidebar-connection-skeleton__brand-light" src={wordmarkDarkText} alt="" />
        <img class="sidebar-connection-skeleton__brand-dark" src={wordmarkLightText} alt="" />
      </span>
      <div class="sidebar-connection-skeleton__rows">
        <For each={[0, 1, 2, 3]}>
          {() => (
            <span class="sidebar-connection-skeleton__row">
              <span />
              <span />
            </span>
          )}
        </For>
      </div>
    </div>
  );
}

export function GatewayIdentityPlaceholder(props: { kind: "agent" | "user" }): JSX.Element {
  return <span class="gateway-identity-placeholder" data-kind={props.kind} aria-hidden="true" />;
}
