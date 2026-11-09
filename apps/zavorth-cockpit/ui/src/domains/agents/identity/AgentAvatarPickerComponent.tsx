import {
  action,
  createMemo,
  createOptimistic,
  createSignal,
  Errored,
  For,
  Loading,
  onSettled,
  Show,
} from "solid-js";
import { CodexSvg } from "../../../components/codex-pet-artwork.tsx";
import { canonicalCodexLook, codexLookStyle } from "../../../components/codex-pet-identity.ts";
import { codexPaletteName } from "../../../components/codex-pet-lore.ts";
import {
  CODEX_PALETTE_WEIGHTS,
  CODEX_PET_PALETTES,
} from "../../../components/codex-pet-palettes.ts";
import { AgentIdentityAvatar } from "../../../components/solid/identity-avatar.tsx";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import {
  imageToAvatarDataUrl,
  svgToAvatarDataUrl,
} from "./AgentAvatarImageService.ts";
import type {
  AvatarDataUrlResult,
  AvatarPickerActions,
  AvatarPickerCandidate,
  AvatarPickerFooterState,
  AvatarPickerMode,
  AvatarPickerProps,
} from "./AgentIdentityContracts.ts";
import "../../../pages/agents/avatar-picker.css";

registerEnglishCatalog(registerSettingsEnglish);

type InternalPreparationTask = { paletteId: string } | { prompt: string };
type InternalPreparedResult =
  | AvatarPickerCandidate
  | { paletteId: string; dataUrl: string };

export function requireAvatarImage(conversionResult: AvatarDataUrlResult): string {
  if (!conversionResult.ok) {
    const errorTranslationKey =
      conversionResult.reason === "too-detailed"
        ? "agents.identity.imageTooDetailed"
        : "agents.identity.imageUnusable";
    throw new Error(t(errorTranslationKey));
  }
  return conversionResult.dataUrl;
}

export function AgentAvatarPickerComponent(props: AvatarPickerProps) {
  const [activeMode, setActiveMode] = createSignal<AvatarPickerMode>("bot", { equals: false });
  const [generationPromptText, setGenerationPromptText] = createSignal("");
  const [selectedPaletteId, setSelectedPaletteId] = createSignal<string | null>(null);
  const [generatedCandidate, setGeneratedCandidate] = createSignal<AvatarPickerCandidate | null>(null);

  let operationSequenceCounter = 0;
  let hiddenNativeFileInput: HTMLInputElement | undefined;

  onSettled(() => () => {
    operationSequenceCounter += 1;
  });

  const currentFooterDescriptor = (): AvatarPickerFooterState => ({
    mode: activeMode(),
    canGenerate: Boolean(generationPromptText().trim()),
    generated: Boolean(generatedCandidate()),
    busy: isOperationBusy(),
  });

  const prepareAvatarGraphic = async (
    preparationTask: InternalPreparationTask,
  ): Promise<InternalPreparedResult> => {
    if ("paletteId" in preparationTask) {
      const { loadCodexImage } = await import("../../../components/codex-image.ts");
      const loadedImageElement = await loadCodexImage(preparationTask.paletteId);
      if (!loadedImageElement) {
        throw new Error(t("agents.identity.imageUnusable"));
      }
      const dataUrlResult = imageToAvatarDataUrl(
        loadedImageElement,
        loadedImageElement.naturalWidth,
        loadedImageElement.naturalHeight,
      );
      return {
        paletteId: preparationTask.paletteId,
        dataUrl: requireAvatarImage(dataUrlResult),
      };
    }

    const remoteGeneratedAvatar = await props.onGenerate(preparationTask.prompt);
    const convertedSvgDataUrl = await svgToAvatarDataUrl(remoteGeneratedAvatar.svg);
    return {
      name: remoteGeneratedAvatar.name,
      description: remoteGeneratedAvatar.description,
      dataUrl: requireAvatarImage(convertedSvgDataUrl),
    };
  };

  const commandExecutionModel = createMemo(() => {
    activeMode();
    const [isOptimisticallyBusy, setOptimisticallyBusy] = createOptimistic(false);
    const [pendingActionPromise, setPendingActionPromise] = createSignal<Promise<void>>();
    const settledExecutionResult = createMemo(() => pendingActionPromise()?.then(() => null));

    const executePreparationAction = action(function* (
      asyncPreparation: Promise<InternalPreparedResult>,
      targetEpoch: number,
    ) {
      setOptimisticallyBusy(true);
      const preparedEntity: InternalPreparedResult = yield asyncPreparation;
      if (operationSequenceCounter !== targetEpoch || props.disabled) {
        return;
      }
      if ("paletteId" in preparedEntity) {
        props.onSelect(preparedEntity.dataUrl);
        setSelectedPaletteId(preparedEntity.paletteId);
      } else {
        if (props.footerGeneration) {
          props.onSelect(preparedEntity.dataUrl);
          setSelectedPaletteId(null);
        }
        setGeneratedCandidate(preparedEntity);
      }
    });

    return {
      isBusy: isOptimisticallyBusy,
      settledResult: settledExecutionResult,
      dispatch(task: InternalPreparationTask) {
        const dispatchEpoch = ++operationSequenceCounter;
        setGeneratedCandidate(null);
        const asyncWork = prepareAvatarGraphic(task);
        const actionRun = executePreparationAction(asyncWork, dispatchEpoch);
        void actionRun.catch(() => undefined);
        void setPendingActionPromise(actionRun);
        return actionRun;
      },
    };
  });

  const isOperationBusy = () => commandExecutionModel().isBusy();

  const switchActiveTab = (nextTab: AvatarPickerMode) => {
    operationSequenceCounter += 1;
    setGeneratedCandidate(null);
    setActiveMode(nextTab);
  };

  const triggerPresetSelection = (paletteId: string) =>
    commandExecutionModel().dispatch({ paletteId });

  const triggerAvatarGeneration = async () => {
    const rawPrompt = generationPromptText().trim();
    if (!rawPrompt || props.disabled) {
      return;
    }
    await commandExecutionModel()
      .dispatch({ prompt: rawPrompt })
      .catch(() => undefined);
  };

  const resetPickerState = () => {
    operationSequenceCounter += 1;
    setActiveMode(activeMode());
    setGenerationPromptText("");
    setSelectedPaletteId(null);
    setGeneratedCandidate(null);
    props.onReset?.();
  };

  onSettled(() => {
    const actionRegistry: AvatarPickerActions = {
      generate: triggerAvatarGeneration,
      reset: resetPickerState,
      footerState: currentFooterDescriptor,
    };
    props.onActionsReady?.(actionRegistry);
    return () => props.onActionsReady?.(null);
  });

  return (
    <div class="avatar-picker" aria-label={t("agents.identity.avatarPicker")}>
      <div class="avatar-picker__panel">
        <div
          class="avatar-picker__tabs"
          role="group"
          aria-label={t("agents.identity.avatarSource")}
        >
          <For each={["bot", "generate", "upload"] as const}>
            {(tabIdentifier) => (
              <button
                type="button"
                class="avatar-picker__tab"
                aria-pressed={activeMode() === tabIdentifier ? "true" : "false"}
                disabled={props.disabled}
                onClick={() => switchActiveTab(tabIdentifier)}
              >
                {t(
                  `agents.identity.avatar${
                    tabIdentifier === "bot"
                      ? "Bot"
                      : tabIdentifier === "generate"
                        ? "Generate"
                        : "Upload"
                  }`,
                )}
              </button>
            )}
          </For>
        </div>

        <Show when={activeMode() === "generate" && !props.footerGeneration}>
          <div class="avatar-picker__preview">
            <Show
              when={isOperationBusy() && activeMode() === "generate"}
              fallback={
                <Show
                  when={generatedCandidate()?.dataUrl ?? props.avatar}
                  fallback={
                    <div
                      class="avatar-picker__sprite codex-pet codex-pet--palette-crimson"
                      style={codexLookStyle(canonicalCodexLook(CODEX_PALETTE_WEIGHTS[0][0]))}
                    >
                      <CodexSvg
                        look={canonicalCodexLook(CODEX_PALETTE_WEIGHTS[0][0])}
                        standalone
                      />
                    </div>
                  }
                >
                  {(resolvedAvatarSource) => (
                    <AgentIdentityAvatar
                      agent={{
                        id: props.agentId,
                        avatar: resolvedAvatarSource(),
                        name: generatedCandidate()?.name ?? t("agents.identity.avatarPreview"),
                      }}
                    />
                  )}
                </Show>
              }
            >
              <div
                class="avatar-picker__ghost avatar-picker__sprite codex-pet"
                aria-hidden="true"
              >
                <CodexSvg look={canonicalCodexLook(CODEX_PALETTE_WEIGHTS[0][0])} standalone />
              </div>
            </Show>
          </div>
        </Show>

        <Show when={activeMode() === "bot"}>
          <div class="avatar-picker__grid" aria-label={t("agents.identity.avatarPresets")}>
            <For each={CODEX_PET_PALETTES}>
              {(petPalette) => (
                <button
                  type="button"
                  class="avatar-picker__preset"
                  aria-label={codexPaletteName(petPalette.id)}
                  title={codexPaletteName(petPalette.id)}
                  aria-pressed={selectedPaletteId() === petPalette.id ? "true" : "false"}
                  disabled={props.disabled || isOperationBusy()}
                  onClick={() => void triggerPresetSelection(petPalette.id)}
                >
                  <div
                    class={[
                      "avatar-picker__sprite",
                      "codex-pet",
                      `codex-pet--palette-${petPalette.id}`,
                    ]}
                    style={codexLookStyle(canonicalCodexLook(petPalette))}
                  >
                    <CodexSvg look={canonicalCodexLook(petPalette)} standalone />
                  </div>
                </button>
              )}
            </For>
          </div>
        </Show>

        <Show when={activeMode() === "generate"}>
          <div class="avatar-picker__body">
            <label class="field">
              <span class="sr-only">{t("agents.identity.avatarPrompt")}</span>
              <textarea
                rows="4"
                maxlength="8000"
                value={generationPromptText()}
                disabled={props.disabled || isOperationBusy()}
                placeholder={t("agents.identity.avatarPrompt")}
                onInput={(inputEvent) => {
                  if (generatedCandidate() && props.footerGeneration) {
                    setGeneratedCandidate(null);
                    props.onReset?.();
                  }
                  setGenerationPromptText(inputEvent.currentTarget.value);
                }}
              />
            </label>
            <Show when={props.footerGeneration ? null : generatedCandidate()}>
              {(candidateItem) => (
                <div class="avatar-picker__candidate">
                  <strong>{candidateItem().name}</strong>
                  <p>{candidateItem().description}</p>
                  <div class="avatar-picker__actions">
                    <button
                      type="button"
                      class="btn"
                      onClick={() => setGeneratedCandidate(null)}
                    >
                      {t("agents.identity.avatarDiscard")}
                    </button>
                    <button
                      type="button"
                      class="btn primary"
                      disabled={props.disabled}
                      onClick={() => {
                        props.onSelect(candidateItem().dataUrl);
                        setSelectedPaletteId(null);
                        setGeneratedCandidate(null);
                      }}
                    >
                      {t("agents.identity.avatarUse")}
                    </button>
                  </div>
                </div>
              )}
            </Show>
            <Show when={!generatedCandidate() && !props.footerGeneration}>
              <button
                type="button"
                class="btn avatar-picker__generate"
                disabled={props.disabled || isOperationBusy() || !generationPromptText().trim()}
                onClick={() => void triggerAvatarGeneration()}
              >
                {isOperationBusy()
                  ? t("agents.identity.avatarGenerating")
                  : t("agents.identity.avatarGenerate")}
              </button>
            </Show>
          </div>
        </Show>

        <Show when={activeMode() === "upload"}>
          <div class="avatar-picker__body avatar-picker__upload">
            <p>{t("agents.identity.avatarUploadHint")}</p>
            <button
              type="button"
              class="btn"
              disabled={props.disabled}
              onClick={() => hiddenNativeFileInput?.click()}
            >
              {t("agents.identity.chooseImage")}
            </button>
            <input
              ref={(inputRef) => {
                hiddenNativeFileInput = inputRef;
              }}
              type="file"
              accept="image/*"
              hidden
              disabled={props.disabled}
              onChange={(fileChangeEvent) => {
                const targetPickedFile = fileChangeEvent.currentTarget.files?.[0];
                fileChangeEvent.currentTarget.value = "";
                if (targetPickedFile && !props.disabled) {
                  operationSequenceCounter += 1;
                  setSelectedPaletteId(null);
                  setGeneratedCandidate(null);
                  props.onUpload(targetPickedFile);
                }
              }}
            />
          </div>
        </Show>

        <Show when={isOperationBusy() && activeMode() === "bot"}>
          <p class="avatar-picker__status sr-only" role="status">
            {t("agents.identity.avatarPreparing")}
          </p>
        </Show>

        <Show when={!isOperationBusy()}>
          <Loading>
            <Errored
              fallback={(caughtErr) => (
                <p class="avatar-picker__error" role="alert">
                  {formatUiError(caughtErr())}
                </p>
              )}
            >
              {commandExecutionModel().settledResult()}
            </Errored>
          </Loading>
        </Show>
      </div>
    </div>
  );
}

export { AgentAvatarPickerComponent as AvatarPicker };
