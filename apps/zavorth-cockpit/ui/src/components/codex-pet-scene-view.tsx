import { dynamic, type JSX } from "@solidjs/web";
import { createMemo, Show } from "solid-js";
import { isThemeCritterId } from "../../../packages/gateway-protocol/src/theme.ts";
import { codexHonorific } from "./codex-dex.ts";
import { CodexSvg } from "./codex-pet-artwork.tsx";
import type {
  CodexPasserKind,
  CodexPetLook,
  CodexPetPaletteId,
} from "./codex-pet-contract.ts";
import { createCodexPetLook, codexLookStyle, codexPetName } from "./codex-pet-identity.ts";
import type { CodexPetOwner } from "./codex-pet-owner.ts";
import { codexLanePoint, codexTravelDuration } from "./codex-pet-scene.ts";
import { Balloon, BottleSvg, PASSER_SPRITES, PASSER_TITLES } from "./codex-pet-sprites.tsx";
import { PluginThemeArtwork } from "./plugin-theme-artwork.tsx";
import {
  THEME_CRITTER_SPRITES,
  THEME_CRITTER_TITLES,
  themeCritterBaseStyle,
} from "./theme-flair-artwork.tsx";

const PASSER_SPRITES_BY_KIND: Partial<Record<string, () => JSX.Element>> = {
  ...PASSER_SPRITES,
  ...THEME_CRITTER_SPRITES,
};
const PASSER_LABELS: Partial<Record<string, string>> = {
  ...PASSER_TITLES,
  ...THEME_CRITTER_TITLES,
};

function strangerLookFor(seed: number, own: CodexPetPaletteId): CodexPetLook {
  for (let offset = 1; offset <= 24; offset++) {
    const look = createCodexPetLook((seed + offset * 7919) >>> 0);
    if (look.palette.id !== own) {
      return look;
    }
  }
  return createCodexPetLook((seed + 1) >>> 0);
}

function codexPetSpriteStyle(
  look: CodexPetLook,
  scale: number,
  spotPct: number,
  facing: 1 | -1,
) {
  return [
    codexLookStyle(look),
    `--zc-pet-scale:${scale}`,
    `--zc-pet-x:${spotPct}%`,
    `--zc-pet-face:${facing}`,
  ].join(";");
}

export type CodexPetSceneProps = NonNullable<ReturnType<CodexPetOwner["snapshot"]>["scene"]>;

export function CodexPetScene(props: { scene: CodexPetSceneProps | null }) {
  return <Show when={props.scene}>{(scene) => <Scene {...scene()} />}</Show>;
}

function Sprite(props: CodexPetSceneProps & { twin: boolean }) {
  const visual = createMemo(() => {
    const args = props;
    const twin = props.twin;
    const lane = args.scene[args.anchor] ?? args.scene.top!;
    // On the month/day anniversary of this palette's first EpistemicCodex visit,
    // the party hat overrides whatever accessory the seed rolled.
    const dressed =
      args.anniversary && args.look.accessory !== "party"
        ? { ...args.look, accessory: "party" as const }
        : args.look;
    const classes = [
      "codex-pet",
      `codex-pet--${args.mode}`,
      `codex-pet--palette-${args.look.palette.id}`,
      twin ? "codex-pet--twin" : "",
      dressed.accessory === "party" ? "codex-pet--party" : "",
      args.look.shiny ? "codex-pet--shiny" : "",
      args.elder ? "codex-pet--elder" : "",
      args.presence === "leaving" ? "codex-pet--away" : "",
      args.entering ? "codex-pet--entering" : "",
      args.entering && args.entrance !== "walk" ? `codex-pet--enter-${args.entrance}` : "",
      args.grumpy ? "codex-pet--grumpy" : "",
      args.vigil ? "codex-pet--vigil" : "",
      args.act ? `codex-pet--act-${args.act}` : "",
    ];
    // The twin tags along on the parent's trailing side and copies every act
    // a beat later (--zc-pet-act-delay feeds each act's animation-delay).
    const point = codexLanePoint(lane, args.spotPct);
    if (twin) {
      point.x = Math.max(lane.start, Math.min(lane.end, point.x - args.facing * 28));
    }
    const scale = twin ? args.look.scale * 0.55 : args.look.scale;
    const style = `${codexPetSpriteStyle(args.look, scale, args.spotPct, args.facing)};--zc-pet-x:${point.x}px;--zc-pet-y:${point.y}px${twin ? ";--zc-pet-act-delay:0.18s" : ""}`;
    const travel = args.travel;
    const travelStyle = travel
      ? `--zc-pet-from-x:${travel.from.x - travel.to.x}px;--zc-pet-from-y:${travel.from.y - travel.to.y}px;--zc-pet-travel-ms:${codexTravelDuration(travel)}ms${twin ? ";animation-delay:0.18s" : ""}`
      : "";
    // Milestone honorifics come from the load-start familiarity snapshot, so
    // a title never pops mid-visit; it is simply there next time.
    const honorific = codexHonorific(args.familiarityVisits);
    const baseName = args.nameOverride ?? codexPetName(args.look, args.seed);
    const titled = honorific ? `${honorific} ${baseName}` : baseName;
    const name = args.look.shiny ? `✦ ${titled}` : titled;
    // The twin travels light; only the resident pet hauls the moving bindle.
    const bindle = args.movingDay && !twin;
    const title = twin
      ? `${name} Jr.`
      : bindle
        ? `${name} · just moved in`
        : args.flavor
          ? `${name} · ${args.flavor}`
          : name;
    return { dressed, classes, style, travel, travelStyle, bindle, title };
  });
  return (
    <div
      class={[
        "codex-pet__motion",
        visual().travel && `codex-pet__motion--${visual().travel?.hop ? "hop" : "walk"}`,
      ]}
      style={visual().travelStyle}
    >
      <div
        ref={(element) => {
          if (!props.twin) {
            props.onSprite?.(element);
          }
        }}
        class={visual().classes}
        style={visual().style}
        aria-hidden="true"
        title={visual().title}
        onPointerDown={(event) => {
          // Keep the composer focused before the context menu captures its return target.
          if (event.button === 2) {
            event.preventDefault();
          }
          props.onPointerDown(event);
        }}
        onPointerUp={(event) => props.onPointerUp(event)}
        onPointerCancel={() => props.onPointerCancel()}
        onPointerLeave={() => props.onPointerCancel()}
        onContextMenu={(event) => props.onContextMenu(event)}
      >
        <div class="codex-pet__body">
          <CodexSvg
            look={visual().dressed}
            grumpy={props.grumpy}
            bindle={visual().bindle}
            sailorCap={props.sailorDay}
          />
          <Show when={props.entering && props.entrance === "balloon"}>
            <Balloon />
          </Show>
          <Show when={props.entering && props.entrance === "bubble"}>
            <span class="codex-pet__entry-bubble" />
          </Show>
          <Show when={props.look.shiny}>
            <span class="codex-pet__sparkle" style="--i:0;left:12%;bottom:64%">
              ✦
            </span>
            <span class="codex-pet__sparkle" style="--i:1;left:76%;bottom:82%">
              ✦
            </span>
          </Show>
          <span class="codex-pet__z" style="--i:0">
            z
          </span>
          <span class="codex-pet__z" style="--i:1">
            z
          </span>
          <span class="codex-pet__z" style="--i:2">
            Z
          </span>
          <span class="codex-pet__bubble" style="--i:0" />
          <span class="codex-pet__bubble" style="--i:1" />
          <span class="codex-pet__bubble" style="--i:2" />
          <span class="codex-pet__heart">♥</span>
          <svg class="codex-pet__broom" viewBox="0 0 24 40" aria-hidden="true">
            <path d="M12 2 L12 24" stroke="#8a5a2b" stroke-width="3" stroke-linecap="round" />
            <path d="M6 24 L18 24 L21 38 L3 38 Z" fill="#e8b04b" />
            <path
              d="M7.5 28 L6.5 36 M12 28 L12 36 M16.5 28 L17.5 36"
              stroke="#b6791f"
              stroke-width="1.5"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

function Scene(args: CodexPetSceneProps) {
  const view = createMemo(() => {
    const showSprites = args.residentEnabled && args.presence !== "out";
    // The shell may outlive the visit while it fades, but dismissal and the
    // visits setting silence it like everything else.
    const showShell =
      args.residentEnabled &&
      args.shellVisible &&
      args.visitsEnabled &&
      !args.dismissed &&
      (args.shellAnchor === "top" || (args.floorEnabled && args.scene.floor !== null));
    const passerArtwork =
      args.passer && !isThemeCritterId(args.passer.kind)
        ? args.critterArtwork?.[args.passer.kind]
        : undefined;
    const stranger = args.passer?.kind === "stranger" && !passerArtwork;
    const showPasser =
      args.passer !== null &&
      args.visitsEnabled &&
      (args.residentEnabled || !stranger) &&
      !args.dismissed &&
      (args.passer.anchor === "top" || (args.floorEnabled && args.scene.floor !== null));
    // The bottle washes ashore whether or not the pet is around; it belongs to
    // the ledge, not the visit. Like every sprite here it is intentionally
    // aria-hidden and pointer-only, with fortunes on the native-tooltip channel
    // (no i18n surface); it must not join the tab order, where a surprise
    // easter-egg button would degrade keyboard flow.
    const showBottle = args.bottle !== null && args.visitsEnabled && !args.dismissed;
    // The abandoned shell: the pre-molt silhouette, frozen and slowly fading.
    const shellStyle = codexPetSpriteStyle(
      args.look,
      args.shellScale,
      args.shellSpotPct,
      args.facing,
    );
    const shellPoint = codexLanePoint(args.scene[args.shellAnchor], args.shellSpotPct);
    // A pass-through visitor: crosses the ledge once and is gone. Strangers
    // are other codexs (never your palette); everyone else is at most
    // codex-adjacent. None perch, none count for the EpistemicCodex.
    const passerLook = stranger ? strangerLookFor(args.seed, args.look.palette.id) : args.look;
    const passerClasses = args.passer
      ? [
          "codex-pet codex-pet--passer",
          stranger
            ? `codex-pet--palette-${passerLook.palette.id}`
            : `codex-pet--${args.passer.kind}`,
          stranger && passerLook.shiny ? "codex-pet--shiny" : "",
          args.passer.direction === 1 ? "codex-pet--passer-ltr" : "codex-pet--passer-rtl",
          args.passer.hops && args.scene.passage ? "codex-pet--passer-hop" : "",
        ]
      : "";
    const passerLane = args.passer ? args.scene[args.passer.anchor] : null;
    const passingGap =
      args.passer?.hops && args.scene.passage
        ? args.scene.passage
        : [passerLane?.start ?? 0, passerLane?.end ?? 0];
    const fromX = args.passer?.direction === 1 ? passingGap[0] : passingGap[1];
    const toX = args.passer?.direction === 1 ? passingGap[1] : passingGap[0];
    const passerStyle = args.passer
      ? `${passerBaseStyle(args.passer.kind, args.passer.direction, passerLook, Boolean(passerArtwork))};--zc-pet-cross:${args.passer.crossMs}ms;--zc-pet-cross-from:${fromX}px;--zc-pet-cross-to:${toX}px;--zc-pet-y:${passerLane?.y ?? 0}px`
      : "";
    const passerSprite =
      args.passer && Object.hasOwn(PASSER_SPRITES_BY_KIND, args.passer.kind)
        ? PASSER_SPRITES_BY_KIND[args.passer.kind]
        : undefined;
    const passerTitle =
      args.passer && Object.hasOwn(PASSER_LABELS, args.passer.kind)
        ? PASSER_LABELS[args.passer.kind]
        : undefined;
    const bottlePoint = codexLanePoint(args.scene.top, args.bottle?.spotPct ?? 50);
    return {
      showSprites,
      showShell,
      showPasser,
      showBottle,
      shellStyle,
      shellPoint,
      passerLook,
      passerArtwork,
      stranger,
      passerClasses,
      passerStyle,
      passerSprite,
      passerTitle,
      bottlePoint,
    };
  });
  // dynamic owns tracking of the selected factory and retains a crossing's nodes.
  const Passer = dynamic(() => view().passerSprite);
  return (
    <Show when={args.scene.top}>
      <Show when={view().showShell}>
        <div
          class="codex-pet codex-pet--shell"
          style={`${view().shellStyle};--zc-pet-x:${view().shellPoint.x}px;--zc-pet-y:${view().shellPoint.y}px`}
          aria-hidden="true"
        >
          <div class="codex-pet__body">
            <CodexSvg look={args.look} shell />
          </div>
        </div>
      </Show>
      <Show when={view().showBottle && args.bottle}>
        {(bottle) => (
          <div
            class={["codex-bottle", { "codex-bottle--open": bottle().opened }]}
            style={`--zc-pet-x:${view().bottlePoint.x}px`}
            title={bottle().opened ? bottle().fortune : "a message in a bottle"}
            aria-hidden="true"
            onPointerDown={() => args.onBottleOpen()}
          >
            <BottleSvg opened={bottle().opened} />
          </div>
        )}
      </Show>
      <Show when={view().showSprites}>
        <Sprite {...args} twin={false} />
      </Show>
      <Show when={view().showSprites && args.twinPlanned}>
        <Sprite {...args} twin />
      </Show>
      <Show when={view().showPasser}>
        <div
          class={view().passerClasses}
          style={view().passerStyle}
          aria-hidden="true"
          title={view().passerArtwork?.title ?? view().passerTitle ?? args.passer?.kind}
        >
          <div class="codex-pet__body">
            <Show
              when={view().passerArtwork}
              fallback={
                <Show when={view().stranger} fallback={<Passer />}>
                  <CodexSvg look={view().passerLook} standalone />
                </Show>
              }
            >
              {(artwork) => <PluginThemeArtwork url={artwork().url} class="codex-pet__svg" />}
            </Show>
          </div>
        </div>
      </Show>
    </Show>
  );
}

// Non-codex passers ignore the perch variables and carry fixed sprite
// proportions; strangers reuse the full look pipeline (capped size so a
// visiting grail does not upstage the resident).
function passerBaseStyle(
  kind: CodexPasserKind,
  direction: 1 | -1,
  passerLook: CodexPetLook,
  pluginArtwork: boolean,
): string {
  if (pluginArtwork) {
    return `--zc-pet-scale:1.8;--zc-pet-w:1;--zc-pet-h:1;--zc-pet-face:${direction}`;
  }
  if (kind === "stranger") {
    return codexPetSpriteStyle(passerLook, Math.min(passerLook.scale, 2), 0, direction);
  }
  if (isThemeCritterId(kind)) {
    return themeCritterBaseStyle(kind, direction);
  }
  const fixed: Partial<Record<string, string>> = {
    crab: "--zc-pet-scale:2;--zc-pet-w:1;--zc-pet-h:0.82;--zc-pet-face:1",
    snail: `--zc-pet-scale:1.7;--zc-pet-w:1;--zc-pet-h:0.9;--zc-pet-face:${direction}`,
    duck: `--zc-pet-scale:1.9;--zc-pet-w:1;--zc-pet-h:1;--zc-pet-face:${direction}`,
    jellyfish: "--zc-pet-scale:1.7;--zc-pet-w:0.9;--zc-pet-h:1.1;--zc-pet-face:1",
  };
  return (
    (Object.hasOwn(fixed, kind) ? fixed[kind] : undefined) ??
    `--zc-pet-scale:1.8;--zc-pet-w:1;--zc-pet-h:1;--zc-pet-face:${direction}`
  );
}
