/* @vitest-environment jsdom */

import { expectDefined } from "@zavorth/normalization-core";
import { describe, expect, it } from "vitest";
import { codexPetSeed } from "./codex-pet-contract.ts";
import { canonicalCodexLook, createCodexPetLook } from "./codex-pet-identity.ts";
import { CODEX_PET_PALETTES } from "./codex-pet-palettes.ts";

describe("codex pet variants", () => {
  it("mixes four stable, distinct donor palettes only for chimera", () => {
    const neutralDate = new Date("2026-07-15T12:00:00");
    let chimeraSeed: number | null = null;
    for (let seed = 0; seed < 20_000; seed++) {
      const look = createCodexPetLook(seed, neutralDate);
      expect(look.chimeraParts === null).toBe(look.palette.id !== "chimera");
      if (look.palette.id === "chimera" && chimeraSeed === null) {
        chimeraSeed = seed;
      }
    }
    const seed = expectDefined(chimeraSeed, "chimera seed");
    const chimera = createCodexPetLook(seed, neutralDate);
    expect(new Set(Object.values(expectDefined(chimera.chimeraParts, "chimera parts"))).size).toBe(
      4,
    );
    expect(createCodexPetLook(seed, neutralDate).chimeraParts).toEqual(chimera.chimeraParts);

    const palette = expectDefined(
      CODEX_PET_PALETTES.find((candidate) => candidate.id === "chimera"),
      "chimera palette",
    );
    expect(canonicalCodexLook(palette).chimeraParts).toEqual({
      body: "#ff4f40",
      clawLeft: "#4a7dfc",
      clawRight: "#f4b840",
      antennae: "#3f9d63",
    });
  });

  it("derives distinct salted seeds per session key, stable within a load", () => {
    expect(codexPetSeed("agent:a:main")).toBe(codexPetSeed("agent:a:main"));
    expect(codexPetSeed("agent:a:main")).not.toBe(codexPetSeed("agent:b:other"));
  });
});
