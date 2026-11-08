import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, onSettled, Show } from "solid-js";
import { t } from "../../../../../extensions/workboard/browser/i18n/index.ts";
import { icons } from "../../../../../extensions/workboard/browser/components/icons.tsx";

export type SovereignToastTone = "info" | "error";

export interface SovereignToastProps {
  message: string;
  hidden?: boolean;
  key?: unknown;
  tone?: SovereignToastTone;
  owner?: object;
  outcomeSource?: boolean;
}

interface SovereignToastOutcomeRecord {
  message: string;
  key: unknown;
  dismissed: boolean;
}

const sovereignToastOutcomeRegistry = new WeakMap<object, Partial<Record<SovereignToastTone, SovereignToastOutcomeRecord>>>();

function updateToastOutcomeMetadata(targetOwner: object, properties: SovereignToastProps): void {
  const { message, key, tone = "info" } = properties;
  const ownerOutcomeDictionary = sovereignToastOutcomeRegistry.get(targetOwner) ?? {};
  if (tone === "info") {
    delete ownerOutcomeDictionary.error;
  }
  const priorOutcome = ownerOutcomeDictionary[tone];
  if (!priorOutcome || priorOutcome.message !== message || !Object.is(priorOutcome.key, key)) {
    ownerOutcomeDictionary[tone] = { message, key, dismissed: false };
  }
  sovereignToastOutcomeRegistry.set(targetOwner, ownerOutcomeDictionary);
}

export function ZavorthWorkboardToast(props: SovereignToastProps): JSX.Element {
  const localInstanceOwner = {};
  const [isPresentedSignal, setPresentedSignal] = createSignal(false);
  let hostElementRef: HTMLElement | undefined;
  let cachedMessageText = "";
  let cachedKeyIdentifier: unknown;
  let cachedToneType: SovereignToastTone = "info";
  let activeOwnerObject = localInstanceOwner;
  let timeoutTimerHandle: ReturnType<typeof setTimeout> | undefined;
  let remainingLifetimeDuration = 0;
  let targetDeadlineTimestamp = 0;
  let isPointerHovering = false;
  let isControlFocused = false;
  let isCurrentlyVisible = false;
  let isVisibilitySuppressed = false;

  const pauseTimer = () => {
    if (timeoutTimerHandle === undefined) {
      return;
    }
    clearTimeout(timeoutTimerHandle);
    timeoutTimerHandle = undefined;
    remainingLifetimeDuration = Math.max(0, targetDeadlineTimestamp - performance.now());
  };

  const dismissToast = () => {
    pauseTimer();
    const activeOutcome = sovereignToastOutcomeRegistry.get(activeOwnerObject)?.[cachedToneType];
    if (activeOutcome?.message === cachedMessageText && Object.is(activeOutcome.key, cachedKeyIdentifier)) {
      activeOutcome.dismissed = true;
    }
    isCurrentlyVisible = false;
    setPresentedSignal(false);
    isPointerHovering = false;
    isControlFocused = false;
  };

  const resumeTimer = () => {
    if (!hostElementRef?.isConnected || !isCurrentlyVisible || isVisibilitySuppressed || isPointerHovering || isControlFocused || timeoutTimerHandle !== undefined) {
      return;
    }
    targetDeadlineTimestamp = performance.now() + remainingLifetimeDuration;
    timeoutTimerHandle = setTimeout(dismissToast, remainingLifetimeDuration);
  };

  createEffect(
    () => ({
      message: props.message,
      key: props.key,
      tone: props.tone ?? "info",
      owner: props.owner ?? localInstanceOwner,
      hidden: props.hidden,
      outcomeSource: props.outcomeSource,
    }),
    (incomingState) => {
      isVisibilitySuppressed = Boolean(incomingState.hidden);
      if (
        incomingState.message !== cachedMessageText ||
        !Object.is(incomingState.key, cachedKeyIdentifier) ||
        incomingState.tone !== cachedToneType ||
        incomingState.owner !== activeOwnerObject
      ) {
        pauseTimer();
        cachedMessageText = incomingState.message;
        cachedKeyIdentifier = incomingState.key;
        cachedToneType = incomingState.tone;
        activeOwnerObject = incomingState.owner;
        remainingLifetimeDuration = incomingState.tone === "error" ? 10_000 : 6_000;
      }
      if (incomingState.owner === localInstanceOwner || incomingState.outcomeSource) {
        updateToastOutcomeMetadata(incomingState.owner, incomingState);
      }
      const recordedOutcome = sovereignToastOutcomeRegistry.get(incomingState.owner)?.[incomingState.tone];
      isCurrentlyVisible =
        Boolean(incomingState.message) &&
        !(
          recordedOutcome?.message === incomingState.message &&
          Object.is(recordedOutcome.key, incomingState.key) &&
          recordedOutcome.dismissed
        );
      setPresentedSignal(isCurrentlyVisible);
      if (!isCurrentlyVisible || isVisibilitySuppressed) {
        isPointerHovering = false;
        isControlFocused = false;
        pauseTimer();
      } else {
        resumeTimer();
      }
    },
  );

  onSettled(() => {
    resumeTimer();
    return pauseTimer;
  });

  return (
    <zavorth-workboard-toast
      ref={(el) => {
        hostElementRef = el;
      }}
      hidden={props.hidden}
    >
      <Show when={isPresentedSignal()}>
        <div
          class={props.tone === "error" ? "toast toast--error" : "toast"}
          onMouseEnter={() => {
            isPointerHovering = true;
            pauseTimer();
          }}
          onMouseLeave={() => {
            isPointerHovering = false;
            resumeTimer();
          }}
          onFocusIn={() => {
            isControlFocused = true;
            pauseTimer();
          }}
          onFocusOut={(evt: FocusEvent) => {
            isControlFocused = evt.relatedTarget instanceof Node && Boolean(hostElementRef?.contains(evt.relatedTarget));
            resumeTimer();
          }}
        >
          <span
            class="message"
            role={props.tone === "error" ? "alert" : "status"}
            aria-atomic="true"
          >
            {props.message}
          </span>
          <button type="button" aria-label={t("common.close")} onClick={dismissToast}>
            {icons.x}
          </button>
        </div>
      </Show>
    </zavorth-workboard-toast>
  );
}

export function ZavorthWorkboardErrorToast(props: {
  owner: object;
  error: string | null | undefined;
  hidden?: boolean;
}): JSX.Element {
  return (
    <ZavorthWorkboardToast
      owner={props.owner}
      message={props.error ?? ""}
      key={props.error}
      tone="error"
      hidden={props.hidden}
    />
  );
}
