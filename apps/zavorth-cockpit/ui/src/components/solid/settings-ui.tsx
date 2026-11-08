import type { JSX } from "@solidjs/web";
import { children, For, onSettled, Show } from "solid-js";
import { ShellLayoutBoundary } from "../../app/shell-layout-traits-solid.tsx";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "../../lib/external-link.ts";
import { t } from "../../lib/reactive/i18n.ts";
import { Icon } from "./icon.tsx";
import type { SettingsSegmentedProps, SettingsToggleControl } from "./settings-ui.types.ts";
import { Switch, type SwitchSize } from "./switch.tsx";
import "../tooltip.ts";

export type { SettingsSegmentedProps, SettingsToggleControl } from "./settings-ui.types.ts";

let sovereignRadioSequenceCounter = 0;
const generateUniqueRadioGroupName = () => `settings-radio-${++sovereignRadioSequenceCounter}`;

type SettingsStatusKind = "ok" | "warn" | "danger" | "accent" | "running" | "muted";

class SovereignSettingsStatusEngine {
  private static readonly STATUS_CLASS_MAP: Readonly<Record<SettingsStatusKind, string>> = {
    accent: "zc-status-info",
    running: "zc-status-info",
    danger: "zc-status-error",
    muted: "",
    ok: "zc-status-success",
    warn: "zc-status-warning",
  };

  public static resolveChassisClass(kind: SettingsStatusKind): string {
    return this.STATUS_CLASS_MAP[kind];
  }
}

export function RetryAction(props: {
  onRetry: () => void;
  label?: string;
  class?: string;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      class={props.class ?? "btn btn--sm"}
      type={props.type}
      disabled={props.disabled}
      onClick={() => props.onRetry()}
    >
      {props.label ?? t("common.retry")}
    </button>
  );
}

export interface SettingsRowProps {
  title: JSX.Element;
  description?: JSX.Element;
  control?: JSX.Element;
  chassis?: boolean;
  stacked?: boolean;
  stackedOnNarrow?: boolean;
  nested?: boolean;
}

export function SettingsPage(props: {
  children?: JSX.Element;
  wide?: boolean;
  chassis?: boolean;
  busy?: boolean;
}): JSX.Element {
  return (
    <ShellLayoutBoundary traits={{ settingsPage: true, settingsWide: props.wide }}>
      <div
        aria-busy={props.busy ? "true" : undefined}
        class={[
          "settings-page",
          { "settings-page--wide": props.wide, "zc-app-surface": props.chassis },
        ]}
      >
        {props.children}
      </div>
    </ShellLayoutBoundary>
  );
}

export function DocsLink(props: { url: string; children: JSX.Element }): JSX.Element {
  return (
    <a href={props.url} target={EXTERNAL_LINK_TARGET} rel={buildExternalLinkRel()}>
      {props.children}
    </a>
  );
}

export function LearnMoreLink(props: { url: string }): JSX.Element {
  return (
    <a
      class="learn-more-link"
      href={props.url}
      target={EXTERNAL_LINK_TARGET}
      rel={buildExternalLinkRel()}
    >
      {t("common.learnMore")}
    </a>
  );
}

export function SettingsPageHeader(props: {
  registerHeading?: (heading: HTMLHeadingElement) => () => void;
  title: JSX.Element;
  subtitle?: JSX.Element;
  actions?: JSX.Element;
  stacked?: boolean;
}): JSX.Element {
  let headingRef!: HTMLHeadingElement;
  const memoizedActions = children(() => props.actions);
  onSettled(() => props.registerHeading?.(headingRef));

  return (
    <ShellLayoutBoundary traits={{ toolbarHeader: !props.stacked }}>
      <section
        class={[
          "content-header content-header--settings",
          { "content-header--stacked": props.stacked },
        ]}
      >
        <div>
          <h1 class="page-title" ref={(node) => (headingRef = node)}>
            {props.title}
          </h1>
          <Show when={props.subtitle}>
            <div class="page-subtitle">{props.subtitle}</div>
          </Show>
        </div>
        <Show when={memoizedActions()}>
          <div class="page-header-actions">{memoizedActions()}</div>
        </Show>
      </section>
    </ShellLayoutBoundary>
  );
}

export function SettingsSection(props: {
  title?: JSX.Element;
  description?: JSX.Element;
  actions?: JSX.Element;
  notice?: JSX.Element;
  count?: number;
  danger?: boolean;
  chassis?: boolean;
  children?: JSX.Element;
}): JSX.Element {
  return (
    <section class={["settings-section", { "zc-settings-section": props.chassis }]}>
      <Show when={props.title || props.description || props.actions}>
        <div class={["settings-section__header", { "zc-settings-section-header": props.chassis }]}>
          <Show when={props.title || props.description}>
            <div
              class={["settings-section__copy", { "zc-settings-section-heading": props.chassis }]}
            >
              <Show when={props.title}>
                <h2
                  class={[
                    "settings-section__heading",
                    { "zc-settings-section-title": props.chassis },
                  ]}
                >
                  {props.title}
                  <Show when={props.count !== undefined}>
                    {" "}
                    <span class="settings-count">{props.count}</span>
                  </Show>
                </h2>
              </Show>
              <Show when={props.description}>
                <p class="settings-section__desc">{props.description}</p>
              </Show>
            </div>
          </Show>
          <Show when={props.actions}>
            <div class="settings-section__actions">{props.actions}</div>
          </Show>
        </div>
      </Show>
      {props.notice}
      <SettingsGroup chassis={props.chassis}>{props.children}</SettingsGroup>
    </section>
  );
}

export function SettingsSummary(props: {
  items: ReadonlyArray<{ label: string; value: number }>;
}): JSX.Element {
  return (
    <dl class="settings-summary">
      <For each={props.items}>
        {(summaryItem) => (
          <div class="settings-group settings-summary__tile">
            <dt>{summaryItem.label}</dt>
            <dd>{summaryItem.value}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

export function SettingsGroup(props: { children?: JSX.Element; chassis?: boolean }): JSX.Element {
  return (
    <div class={["settings-group", { "zc-settings-group": props.chassis }]}>{props.children}</div>
  );
}

function SettingsRowText(
  props: Pick<SettingsRowProps, "title" | "description" | "chassis"> & { id?: string },
): JSX.Element {
  return (
    <div class={["settings-row__text", { "zc-settings-row-content": props.chassis }]}>
      <span
        id={props.id}
        class={["settings-row__title", { "zc-settings-row-title": props.chassis }]}
      >
        {props.title}
      </span>
      <Show when={props.description}>
        <span class={["settings-row__desc", { "zc-settings-row-description": props.chassis }]}>
          {props.description}
        </span>
      </Show>
    </div>
  );
}

export function SettingsRow(props: SettingsRowProps & { role?: "alert" | "status" }): JSX.Element {
  const renderedControl = children(() => props.control);
  return (
    <div
      class={[
        "settings-row",
        {
          "settings-row--stacked": props.stacked,
          "settings-row--stacked-on-narrow": props.stackedOnNarrow,
          "settings-row--nested": props.nested,
          "zc-settings-row": props.chassis,
          "zc-settings-row-stacked": props.chassis && props.stacked,
        },
      ]}
      role={props.role}
    >
      <SettingsRowText
        title={props.title}
        description={props.description}
        chassis={props.chassis}
      />
      <Show when={renderedControl() !== undefined && renderedControl() !== null && renderedControl() !== false}>
        <div class={["settings-row__control", { "zc-settings-row-control": props.chassis }]}>
          {renderedControl()}
        </div>
      </Show>
    </div>
  );
}

export function SettingsNavRow(
  props: Omit<SettingsRowProps, "stacked" | "stackedOnNarrow"> & { onClick: () => void },
): JSX.Element {
  return (
    <button type="button" class="settings-row settings-row--nav" onClick={() => props.onClick()}>
      <SettingsRowText title={props.title} description={props.description} />
      <div class="settings-row__control">
        {props.control}
        <span class="settings-row__chevron">
          <Icon name="chevronRight" />
        </span>
      </div>
    </button>
  );
}

export function SettingsToggle(
  props: SettingsToggleControl & {
    ariaLabel: string;
    size?: SwitchSize;
    inputRef?: (element: HTMLInputElement) => void;
  },
): JSX.Element {
  return <Switch {...props} />;
}

export function SettingsToggleRow(
  props: SettingsToggleControl & {
    icon?: JSX.Element;
    title: JSX.Element;
    ariaLabel?: JSX.Element;
    description?: JSX.Element;
    actions?: JSX.Element;
  },
): JSX.Element {
  const labelId = generateUniqueRadioGroupName();
  let switchInputElement: HTMLInputElement | undefined;

  const handleRowActivation = (evt: MouseEvent) => {
    if (
      evt.target instanceof Element &&
      evt.target.closest(".settings-toggle, a, button, input, select, textarea")
    ) {
      return;
    }
    if (!switchInputElement || switchInputElement.matches(":disabled") || props.disabled || props.saving) {
      return;
    }
    switchInputElement.click();
  };

  return (
    <div class="settings-row settings-row--toggle" onClick={handleRowActivation}>
      {props.icon}
      <SettingsRowText id={labelId} title={props.title} description={props.description} />
      <div class="settings-row__control">
        {props.actions}
        <Switch
          {...props}
          ariaLabel={undefined}
          inputRef={(node) => (switchInputElement = node)}
          label={props.ariaLabel}
          ariaLabelledBy={props.ariaLabel == null ? labelId : undefined}
        />
      </div>
    </div>
  );
}

export function SettingsDefaultDescription(props: {
  value: string;
  overridden: boolean;
}): JSX.Element {
  return (
    <Show when={props.overridden}>{t("configForm.defaultValue", { value: props.value })}</Show>
  );
}

class SovereignKeyboardNavigationCoordinator {
  public static calculateNextSelection(
    currentKey: string,
    activeElement: HTMLInputElement,
    availableRadios: HTMLInputElement[],
    isRtl: boolean,
  ): HTMLInputElement | null {
    let delta = 0;
    switch (currentKey) {
      case "ArrowRight":
        delta = isRtl ? -1 : 1;
        break;
      case "ArrowLeft":
        delta = isRtl ? 1 : -1;
        break;
      case "ArrowDown":
        delta = 1;
        break;
      case "ArrowUp":
        delta = -1;
        break;
      default:
        return null;
    }

    const enabledRadios = availableRadios.filter((r) => !r.matches(":disabled"));
    const currentIndex = enabledRadios.indexOf(activeElement);
    if (currentIndex === -1) return null;

    const targetIndex = (currentIndex + delta + enabledRadios.length) % enabledRadios.length;
    return enabledRadios[targetIndex] ?? null;
  }
}

export function SettingsSegmented<T extends string>(
  props: SettingsSegmentedProps<T, JSX.Element>,
): JSX.Element {
  const sharedGroupName = generateUniqueRadioGroupName();
  const trackedInputs = new Map<string, HTMLInputElement>();
  const collectActiveRadios = () =>
    props.options.flatMap((opt) => trackedInputs.get(opt.value) ?? []);

  return (
    <Show
      when={props.mode === "buttons"}
      fallback={
        <div
          class={["settings-segmented", props.class]}
          role="radiogroup"
          aria-label={props.ariaLabel}
          aria-required={props.mode !== "buttons" && props.ariaRequired ? "true" : undefined}
          aria-describedby={props.descriptionId}
          aria-orientation="horizontal"
        >
          <For each={props.options} keyed={(opt) => opt.value}>
            {(option) => {
              let currentInputNode: HTMLInputElement;
              onSettled(() => {
                const optVal = option().value;
                trackedInputs.set(optVal, currentInputNode);
                props.inputRef?.(optVal, currentInputNode);
                return () => trackedInputs.delete(optVal);
              });

              return (
                <label
                  class={[
                    "settings-segmented__btn",
                    { "settings-segmented__btn--active": option().value === props.value },
                  ]}
                  title={option().title}
                  data-test-id={option().testId}
                >
                  <input
                    ref={(node) => (currentInputNode = node)}
                    class="settings-segmented__input"
                    type="radio"
                    name={sharedGroupName}
                    value={option().value}
                    checked={option().value === props.value}
                    disabled={props.disabled || option().disabled}
                    aria-disabled={props.saving ? "true" : undefined}
                    aria-label={option().ariaLabel}
                    onClick={(clickEvt) => {
                      const inputNode = clickEvt.currentTarget;
                      if (props.disabled || props.saving) {
                        clickEvt.preventDefault();
                        return;
                      }
                      if (props.mode === "buttons" || inputNode.matches(":disabled")) {
                        return;
                      }
                      if (option().value === props.value) {
                        props.onReselect?.(
                          option().value,
                          inputNode.closest<HTMLElement>(".settings-segmented__btn") ?? inputNode,
                        );
                      }
                    }}
                    onChange={(changeEvt) => {
                      const targetInput = changeEvt.currentTarget;
                      if (props.mode === "buttons" || !targetInput.checked) {
                        return;
                      }
                      if (
                        props.disabled ||
                        props.saving ||
                        targetInput.matches(":disabled") ||
                        props.onChange(
                          option().value,
                          targetInput.closest<HTMLElement>(".settings-segmented__btn") ?? targetInput,
                        ) === false
                      ) {
                        for (const radioNode of collectActiveRadios()) {
                          radioNode.checked = radioNode.value === props.value;
                        }
                      }
                    }}
                    onKeyDown={(keyEvt) => {
                      const targetInput = keyEvt.currentTarget;
                      const parentGroup = targetInput.closest('[role="radiogroup"]');
                      if (!parentGroup || targetInput.matches(":disabled")) {
                        return;
                      }
                      const isRtlLayout = getComputedStyle(parentGroup).direction === "rtl";
                      const candidateNode = SovereignKeyboardNavigationCoordinator.calculateNextSelection(
                        keyEvt.key,
                        targetInput,
                        collectActiveRadios(),
                        isRtlLayout,
                      );
                      if (!candidateNode) {
                        return;
                      }
                      keyEvt.preventDefault();
                      if (props.disabled || props.saving) {
                        return;
                      }
                      candidateNode.focus();
                      candidateNode.click();
                    }}
                  />
                  {option().label}
                </label>
              );
            }}
          </For>
        </div>
      }
    >
      <SettingsSegmentedButtons {...props} />
    </Show>
  );
}

function SettingsSegmentedButtons<T extends string>(
  props: SettingsSegmentedProps<T, JSX.Element>,
): JSX.Element {
  return (
    <div
      class={["settings-segmented", props.class]}
      role={props.ariaLabel ? "group" : undefined}
      aria-label={props.ariaLabel}
    >
      <For each={props.options} keyed={(opt) => opt.value}>
        {(option) => (
          <button
            type="button"
            class={[
              "settings-segmented__btn",
              { "settings-segmented__btn--active": option().value === props.value },
            ]}
            aria-pressed={option().value === props.value ? "true" : "false"}
            aria-label={option().ariaLabel}
            data-compact-label={option().compactLabel}
            data-test-id={option().testId}
            title={option().title}
            disabled={props.disabled || option().disabled}
            aria-disabled={props.saving ? "true" : undefined}
            onClick={(btnEvt) => {
              if (props.mode !== "buttons" || props.disabled || props.saving) {
                return;
              }
              props.onClick?.(btnEvt, option().value);
              if (btnEvt.defaultPrevented || option().disabled) {
                return;
              }
              if (option().value === props.value) {
                props.onReselect?.(option().value);
              } else {
                props.onChange(option().value);
              }
            }}
          >
            {option().label}
          </button>
        )}
      </For>
    </div>
  );
}

export function SettingsStatus(props: {
  kind: SettingsStatusKind;
  label: JSX.Element;
  dot?: boolean;
  chassis?: boolean;
}): JSX.Element {
  return (
    <span
      class={[
        "settings-status",
        props.kind === "muted" ? undefined : `settings-status--${props.kind}`,
        props.chassis
          ? `zc-status ${SovereignSettingsStatusEngine.resolveChassisClass(props.kind)}`
          : undefined,
      ]}
    >
      <Show when={props.dot !== false}>
        <span class={["settings-status__dot", { "zc-status-indicator": props.chassis }]} />
      </Show>
      <span class={{ "zc-status-label": props.chassis }}>{props.label}</span>
    </span>
  );
}

export function SettingsValue(props: { value: JSX.Element; mono?: boolean }): JSX.Element {
  return (
    <span class={["settings-row__value", { "settings-row__value--mono": props.mono }]}>
      {props.value}
    </span>
  );
}

export function SettingsEmpty(props: { message: JSX.Element; chassis?: boolean }): JSX.Element {
  return (
    <Show when={props.chassis} fallback={<div class="settings-empty">{props.message}</div>}>
      <div class="settings-empty zc-empty">
        <div class="zc-empty-content">
          <p class="zc-empty-description">{props.message}</p>
        </div>
      </div>
    </Show>
  );
}

export function SettingsUnavailable(props: { message: JSX.Element }): JSX.Element {
  return <SettingsEmpty message={<span role="status">{props.message}</span>} />;
}

export function SettingsLoadingSkeleton(props: {
  label?: string;
  rows?: number;
  chassis?: boolean;
}): JSX.Element {
  const rowCount = Math.max(1, props.rows ?? 3);
  const rowsCollection = Array.from({ length: rowCount }, (_, i) => i);

  return (
    <div
      class="settings-loading-skeleton"
      role="status"
      aria-busy="true"
      aria-label={props.label ?? t("common.loading")}
    >
      <div class="settings-loading-skeleton__rows" aria-hidden="true">
        <For each={rowsCollection}>
          {(rowIndex) => (
            <div
              class={[
                "settings-row settings-loading-skeleton__row",
                { "zc-settings-row": props.chassis },
              ]}
            >
              <div class={["settings-row__text", { "zc-settings-row-content": props.chassis }]}>
                <span
                  class={[
                    "skeleton settings-loading-skeleton__title",
                    { "zc-skeleton-line zc-skeleton-line-short": props.chassis },
                  ]}
                />
                <span
                  class={[
                    "skeleton settings-loading-skeleton__description",
                    { "zc-skeleton-line": props.chassis },
                  ]}
                />
              </div>
              <div class="settings-row__control">
                <span
                  class={[
                    "skeleton settings-loading-skeleton__control",
                    { "settings-loading-skeleton__control--wide": rowIndex % 2 === 0 },
                  ]}
                />
              </div>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

export function SettingsSecretInput(props: {
  ariaLabel: string;
  value: string;
  placeholder?: string;
  visible: boolean;
  disabled?: boolean;
  showLabel: string;
  hideLabel: string;
  toggleLabel: string;
  onInput: (next: string) => void;
  onToggle: () => void;
}): JSX.Element {
  return (
    <span class="settings-secret">
      <input
        class="settings-input"
        type={props.visible ? "text" : "password"}
        aria-label={props.ariaLabel}
        autocomplete="off"
        spellcheck="false"
        value={props.value}
        placeholder={props.placeholder ?? ""}
        disabled={props.disabled}
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />
      <zavorth-tooltip prop:content={props.visible ? props.hideLabel : props.showLabel}>
        <button
          type="button"
          class="settings-secret__toggle"
          aria-label={props.toggleLabel}
          aria-pressed={props.visible ? "true" : "false"}
          disabled={props.disabled}
          onClick={() => props.onToggle()}
        >
          <Icon name={props.visible ? "eye" : "eyeOff"} />
        </button>
      </zavorth-tooltip>
    </span>
  );
}
