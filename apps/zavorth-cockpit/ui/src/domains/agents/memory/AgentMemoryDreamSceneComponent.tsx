import { createMemo, For } from "solid-js";
import { CodexSvg } from "../../../components/codex-pet-artwork.tsx";
import { codexPetSeed } from "../../../components/codex-pet-contract.ts";
import { createCodexPetLook } from "../../../components/codex-pet-identity.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { AGENT_DREAM_CONSOLIDATION_KEYS } from "./AgentDreamingService.ts";
import type { DreamingViewProperties } from "./AgentMemoryViewContracts.ts";

const CELESTIAL_SPARKLES: {
  verticalPct: number;
  horizontalPct: number;
  diameterPx: number;
  animationDelaySeconds: number;
  toneVariant: "neutral" | "accent";
}[] = [
  { verticalPct: 8, horizontalPct: 15, diameterPx: 3, animationDelaySeconds: 0, toneVariant: "neutral" },
  { verticalPct: 12, horizontalPct: 72, diameterPx: 2, animationDelaySeconds: 1.4, toneVariant: "neutral" },
  { verticalPct: 22, horizontalPct: 35, diameterPx: 3, animationDelaySeconds: 0.6, toneVariant: "accent" },
  { verticalPct: 18, horizontalPct: 88, diameterPx: 2, animationDelaySeconds: 2.1, toneVariant: "neutral" },
  { verticalPct: 35, horizontalPct: 8, diameterPx: 2, animationDelaySeconds: 0.9, toneVariant: "neutral" },
  { verticalPct: 45, horizontalPct: 92, diameterPx: 2, animationDelaySeconds: 1.7, toneVariant: "neutral" },
  { verticalPct: 55, horizontalPct: 25, diameterPx: 3, animationDelaySeconds: 2.5, toneVariant: "accent" },
  { verticalPct: 65, horizontalPct: 78, diameterPx: 2, animationDelaySeconds: 0.3, toneVariant: "neutral" },
  { verticalPct: 75, horizontalPct: 45, diameterPx: 2, animationDelaySeconds: 1.1, toneVariant: "neutral" },
  { verticalPct: 82, horizontalPct: 60, diameterPx: 3, animationDelaySeconds: 1.8, toneVariant: "accent" },
  { verticalPct: 30, horizontalPct: 55, diameterPx: 2, animationDelaySeconds: 0.4, toneVariant: "neutral" },
  { verticalPct: 88, horizontalPct: 18, diameterPx: 2, animationDelaySeconds: 2.3, toneVariant: "neutral" },
];

export function AgentMemoryDreamSceneComponent(props: DreamingViewProperties) {
  const activeDreamPhrase = () => {
    const rawPhraseKey =
      AGENT_DREAM_CONSOLIDATION_KEYS[props.viewState.dreamIndex] ??
      AGENT_DREAM_CONSOLIDATION_KEYS[0];
    return t(rawPhraseKey).replaceAll("-", "-\u2060");
  };

  const codexAppearance = createMemo(() =>
    createCodexPetLook(codexPetSeed(props.selectedAgentId)),
  );

  const customPaletteVariables = () =>
    `--lob-shell:${codexAppearance().palette.shell};--lob-zavorth:${codexAppearance().palette.zavorth}`;

  return (
    <section class={["dreams", { "dreams--idle": !props.active }]}>
      <For each={CELESTIAL_SPARKLES}>
        {(sparkle) => (
          <div
            class="dreams__star"
            style={`
              top: ${sparkle.verticalPct}%;
              left: ${sparkle.horizontalPct}%;
              width: ${sparkle.diameterPx}px;
              height: ${sparkle.diameterPx}px;
              background: ${sparkle.toneVariant === "accent" ? "var(--accent-muted)" : "var(--text)"};
              animation-delay: ${sparkle.animationDelaySeconds}s;
            `}
          />
        )}
      </For>

      <div class="dreams__moon" />

      {props.active ? (
        <>
          <div class="dreams__bubble">
            <span class="dreams__bubble-text">{activeDreamPhrase()}</span>
          </div>
          <div class="dreams__bubble-dot dreams__bubble-dot--far" />
          <div class="dreams__bubble-dot dreams__bubble-dot--near" />
        </>
      ) : undefined}

      <div class="dreams__glow" />
      <div class="dreams__codex" style={customPaletteVariables()}>
        <CodexSvg look={codexAppearance()} sleeping />
      </div>
      <span class="dreams__z">z</span>
      <span class="dreams__z">z</span>
      <span class="dreams__z">Z</span>
    </section>
  );
}
