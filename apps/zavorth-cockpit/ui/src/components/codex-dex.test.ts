/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as dex from "./codex-dex.ts";

beforeEach(() => {
  // Vitest storage must be an own value property for getSafeLocalStorage.
  vi.stubGlobal("localStorage", window.localStorage);
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

function repeat(count: number, action: () => void) {
  for (let i = 0; i < count; i++) {
    action();
  }
}

describe("codex", () => {
  it("records palettes once and round-trips through storage", () => {
    expect(dex.getCodex().size).toBe(0);
    dex.recordCodexVisit("crimson");
    dex.recordCodexVisit("gold");
    dex.recordCodexVisit("crimson");
    expect([...dex.getCodex()].toSorted()).toEqual(["crimson", "gold"]);
  });

  it("migrates v1 array entries and backfills memories on the next visit", () => {
    localStorage.setItem("zavorth.control.codex.v1", JSON.stringify(["crimson"]));
    const migrated = dex.getCodexEntries().get("crimson");
    expect(migrated).toEqual({ firstSeenAt: null, name: null, shinySeenAt: null });
    expect(dex.getCodex().has("crimson")).toBe(true);
    dex.recordCodexVisit("crimson", { name: "Pinchy" });
    const backfilled = dex.getCodexEntries().get("crimson");
    expect(backfilled?.name).toBe("Pinchy");
    expect(backfilled?.firstSeenAt).not.toBeNull();
  });

  it("logs the first shiny sighting once, even on settled entries", () => {
    dex.recordCodexVisit("gold", { name: "Goldie" });
    expect(dex.getCodexEntries().get("gold")?.shinySeenAt).toBeNull();
    const before = Date.now();
    dex.recordCodexVisit("gold", { name: "Impostor", shiny: true });
    const shinySeenAt = dex.getCodexEntries().get("gold")?.shinySeenAt;
    expect(shinySeenAt).toBeGreaterThanOrEqual(before);
    expect(dex.getCodexEntries().get("gold")?.name).toBe("Goldie");
    dex.recordCodexVisit("gold", { shiny: true });
    expect(dex.getCodexEntries().get("gold")?.shinySeenAt).toBe(shinySeenAt);
  });

  it("tolerates corrupt storage", () => {
    localStorage.setItem("zavorth.control.codex.v1", "{not json");
    expect(dex.getCodex().size).toBe(0);
    dex.recordCodexVisit("blue");
    expect(dex.getCodex().has("blue")).toBe(true);
  });
  it("tiers by visit count and grows wary of frequent shooing", () => {
    expect(dex.getCodexFamiliarity()).toMatchObject({ tier: "shy", wary: false });
    repeat(3, dex.recordCodexArrivalStats);
    expect(dex.getCodexFamiliarity().tier).toBe("regular");
    repeat(12, dex.recordCodexArrivalStats);
    expect(dex.getCodexFamiliarity().tier).toBe("friend");
    repeat(3, dex.recordCodexShoo);
    expect(dex.getCodexFamiliarity().wary).toBe(false);
    repeat(3, dex.recordCodexShoo);
    expect(dex.getCodexFamiliarity().wary).toBe(true);
  });
  it("awards honorifics at visit milestones", () => {
    const titles = [null, null, "Sir", "Sir", "Captain", "Elder", "Elder"];
    expect([0, 49, 50, 99, 100, 250, 9001].map(dex.codexHonorific)).toEqual(titles);
  });

  it("recognizes first-visit anniversaries by month and day", () => {
    const first = new Date("2025-07-09T15:30:00").getTime();
    const anniversary = (date: string, start: number | null = first) =>
      dex.isCodexFirstVisitAnniversary(start, new Date(date));
    expect(anniversary("2026-07-09T09:00:00")).toBe(true);
    expect(anniversary("2027-07-09T21:00:00")).toBe(true);
    expect(anniversary("2026-07-10T09:00:00")).toBe(false);
    expect(anniversary("2026-06-09T09:00:00")).toBe(false);
    expect(anniversary("2026-07-09T09:00:00", null)).toBe(false);
  });
});
