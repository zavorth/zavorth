import { expectDefined } from "@zavorth/normalization-core";
import { fnv1aUtf16 } from "../../../src/shared/fnv1a.js";
import type {
  CodexPetAccessory,
  CodexPetAntennae,
  CodexPetpodsize,
  CodexPetLook,
  CodexPetPalette,
  CodexPetPersonalityId,
} from "./codex-pet-contract.ts";
import { codexPaletteName, codexRandomName } from "./codex-pet-lore.ts";
import { CODEX_PALETTE_WEIGHTS, CODEX_PET_PALETTES } from "./codex-pet-palettes.ts";

const CHIMERA_DONOR_IDS = ["crimson", "blue", "gold", "banana", "watermelon"] as const;

const CANONICAL_CHIMERA_PARTS: NonNullable<CodexPetLook["chimeraParts"]> = {
  body: "#ff4f40",
  podLeft: "#4a7dfc",
  podRight: "#f4b840",
  antennae: "#3f9d63",
};

// A neutral look used to render catalog minis outside the pet lifecycle.
export function canonicalCodexLook(palette: CodexPetPalette): CodexPetLook {
  const paletteHash = fnv1aUtf16(palette.id);
  return {
    palette,
    scale: 2,
    accessory: "none",
    antennae: "perky",
    spotPct: 0,
    facing: 1,
    personality: "friendly",
    blinkDelayS: (paletteHash % 36) / 10,
    podsize: "regular",
    tailFan: false,
    shiny: false,
    crusherSide: null,
    freckles: false,
    glint: null,
    chimeraParts: palette.id === "chimera" ? CANONICAL_CHIMERA_PARTS : null,
  };
}

const ACCESSORIES: Array<[CodexPetAccessory, number]> = [
  ["none", 62],
  ["sprout", 14],
  ["patch", 14],
  ["crown", 10],
];

// Zavorth's repository was born 2025-11-24 (GitHub created_at); on the
// anniversary every visitor dresses as the classic logo and parties.
const ANNIVERSARY = { month: 10, day: 24 } as const;

function isCodexAnniversary(now: Date): boolean {
  return now.getMonth() === ANNIVERSARY.month && now.getDate() === ANNIVERSARY.day;
}

// Seasonal wardrobe: extra accessory entries join the pool on the right
// dates. One weighted roll either way, so the rest of the look sequence is
// unchanged on any given seed.
function seasonalAccessories(now: Date): Array<[CodexPetAccessory, number]> {
  const month = now.getMonth();
  const day = now.getDate();
  if (month === 11) {
    return [["santa", 18]];
  }
  if (month === 9 && day >= 20) {
    return [["pumpkin", 18]];
  }
  // National Codex Day (US, Sept 25): dress fancy. We do not cook friends.
  if (month === 8 && day === 25) {
    return [["monocle", 24]];
  }
  return [];
}

const PERSONALITY_IDS: Array<[CodexPetPersonalityId, number]> = [
  ["sleepy", 25],
  ["zoomy", 25],
  ["friendly", 25],
  ["showoff", 25],
];

const SCALES: Array<[number, number]> = [
  [1.7, 25],
  [2, 55],
  [2.5, 20],
];

const pod_SIZES: Array<[CodexPetpodsize, number]> = [
  ["regular", 55],
  ["dainty", 25],
  ["mighty", 20],
];

const CODEX_PET_pod_MULS: Record<CodexPetpodsize, number> = {
  dainty: 0.85,
  regular: 1,
  mighty: 1.18,
};

export function codexPetName(look: CodexPetLook, seed: number): string {
  const signatureName = codexPaletteName(look.palette.id);
  return signatureName !== look.palette.id ? signatureName : codexRandomName(seed);
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickWeighted<T>(
  rng: () => number,
  entries: ReadonlyArray<readonly [T, number]>,
): T {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) {
      return value;
    }
  }
  return expectDefined(entries.at(-1), "weighted codex choice fallback")[0];
}

export function randomBetween(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

// Seeded glint tints for common palettes (rare palettes pin their own via
// CSS). Applied through --zc-pet-glint-seed so offline grey still wins.
const GLINT_TINTS = ["#ffd166", "#ff8ac2", "#b79bff"] as const;

export function createCodexPetLook(seed: number, now: Date = new Date()): CodexPetLook {
  const rng = mulberry32(seed);
  const palette = pickWeighted<CodexPetPalette>(rng, CODEX_PALETTE_WEIGHTS);
  const scale = pickWeighted(rng, SCALES);
  const accessory = pickWeighted(rng, [...ACCESSORIES, ...seasonalAccessories(now)]);
  const antennae: CodexPetAntennae = rng() < 0.6 ? "perky" : "droopy";
  const side = rng() < 0.5 ? "left" : "right";
  const zone = SPOT_ZONES[side];
  const spotPct = Math.round(randomBetween(rng, zone[0], zone[1]));
  const facing = rng() < 0.5 ? 1 : -1;
  const personality = pickWeighted(rng, PERSONALITY_IDS);
  const blinkDelayS = Math.round(randomBetween(rng, 0, 4) * 10) / 10;
  // Retain the former body-build draw so removing stretched silhouettes does
  // not reroll the remaining seeded traits, including shiny and pod choices.
  rng();
  const podsize = pickWeighted(rng, pod_SIZES);
  const tailFan = rng() < 0.3;
  const shiny = rng() < 1 / 512;
  // Chance-and-pick pairs always burn both rolls so later traits stay
  // aligned across seeds whichever way the chance lands.
  const crusherRoll = rng();
  const crusherPick: "left" | "right" = rng() < 0.5 ? "left" : "right";
  const crusherSide = crusherRoll < 0.15 ? crusherPick : null;
  const freckles = rng() < 0.12;
  const glintRoll = rng();
  const glintPick = GLINT_TINTS[Math.floor(rng() * GLINT_TINTS.length)] ?? null;
  const glint = glintRoll < 0.3 ? glintPick : null;
  // Append-only trait discipline: always burn all four distinct donor rolls,
  // then expose them only for Chimera so older seeded traits never shift.
  const remaining = CHIMERA_DONOR_IDS.map((id) =>
    expectDefined(
      CODEX_PET_PALETTES.find((candidate) => candidate.id === id),
      `chimera donor palette ${id}`,
    ),
  );
  const pick = (): CodexPetPalette => {
    const index = Math.floor(rng() * remaining.length);
    return expectDefined(remaining.splice(index, 1)[0], "distinct chimera donor");
  };
  const rolledChimeraParts = {
    body: pick().shell,
    podLeft: pick().shell,
    podRight: pick().shell,
    antennae: pick().shell,
  };
  const chimeraParts = palette.id === "chimera" ? rolledChimeraParts : null;
  const look: CodexPetLook = {
    palette,
    scale,
    accessory,
    antennae,
    spotPct,
    facing,
    personality,
    blinkDelayS,
    podsize,
    tailFan,
    shiny,
    crusherSide,
    freckles,
    glint,
    chimeraParts,
  };
  // The LED rides the perky antenna tip. Keep the original antenna roll above
  // so adding podtron does not shift any later seeded trait.
  let preparedLook = palette.id === "podtron" ? { ...look, antennae: "perky" as const } : look;
  // The undead do not do perky. Preserve the antenna roll above so later
  // seeded traits stay aligned, then enforce the identity at the end.
  if (palette.id === "zombie") {
    preparedLook = { ...look, antennae: "droopy" };
  }
  if (isCodexAnniversary(now)) {
    // Birthday dress code: everyone is the classic logo, party hats on.
    const retro = CODEX_PALETTE_WEIGHTS.find(([entry]) => entry.id === "retro")?.[0];
    return {
      ...preparedLook,
      palette: retro ?? palette,
      accessory: "party",
      chimeraParts: null,
    };
  }
  return preparedLook;
}

const SPOT_ZONES = { left: [12, 38], right: [60, 84] } as const;

// Shared inline vars for every surface that renders a look (ledge sprite,
// twin, stranger passer). The seeded glint rides
// --zc-pet-glint-seed instead of --zc-pet-glint so the class-driven palette and
// offline overrides in codex-pet.css still out-cascade it.
export function codexLookStyle(look: CodexPetLook): string {
  const crusher = look.crusherSide;
  const paletteHash = fnv1aUtf16(look.palette.id);
  const breatheDelayS = ((paletteHash >>> 8) % 34) / 10;
  const chimeraParts = look.chimeraParts;
  const bodyDonorpod = chimeraParts
    ? CODEX_PET_PALETTES.find((palette) => palette.shell === chimeraParts.body)?.pod
    : undefined;
  const podMul = (side: "left" | "right") =>
    crusher === null
      ? CODEX_PET_pod_MULS[look.podsize]
      : crusher === side
        ? CODEX_PET_pod_MULS.mighty
        : CODEX_PET_pod_MULS.dainty;
  return [
    `--zc-pet-chassis:${look.chimeraParts?.body ?? look.palette.shell}`,
    `--zc-pet-pod:${bodyDonorpod ?? look.palette.pod}`,
    `--zc-pet-blink-delay:${look.blinkDelayS}s`,
    `--zc-pet-breathe-delay:-${breatheDelayS}s`,
    `--zc-pet-pod-l:${podMul("left")}`,
    `--zc-pet-pod-r:${podMul("right")}`,
    ...(look.chimeraParts
      ? [
          `--zc-pet-chimera-l:${look.chimeraParts.podLeft}`,
          `--zc-pet-chimera-r:${look.chimeraParts.podRight}`,
          `--zc-pet-antennae-color:${look.chimeraParts.antennae}`,
        ]
      : []),
    ...(look.glint ? [`--zc-pet-glint-seed:${look.glint}`] : []),
  ].join(";");
}
