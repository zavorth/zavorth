/* @vitest-environment jsdom */

import { expectDefined } from "@zavorth/normalization-core";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { loadSettings, settingsKeyForGateway } from "../app/settings.ts";
import { waitForSolid } from "../test-helpers/solid-settle.ts";
import { getCodex, getCodexEntries } from "./codex-dex.ts";
import { resolveCodexPetMode, resolveCodexRunOutcome } from "./codex-pet-contract.ts";
import { canonicalCodexLook, createCodexPetLook } from "./codex-pet-identity.ts";
import { renderCodexSvg } from "./codex-pet-look.tsx";
import { CODEX_PET_PALETTES } from "./codex-pet-palettes.ts";
import { pickCodexEntrance, resolveCodexLoadIdentity } from "./codex-pet-plans.ts";
import {
  advanceUntil,
  arrive,
  createPet,
  spritePresent,
  type CodexPetElement,
} from "./codex-pet.test-support.ts";

const paletteById = (id: string) =>
  expectDefined(
    CODEX_PET_PALETTES.find((entry) => entry.id === id),
    id,
  );
const activity = (status: "done" | "failed", lastActivityAt: number, endedAt?: number) => ({
  status,
  lastActivityAt,
  ...(endedAt === undefined ? {} : { endedAt }),
});

function paletteSvg(
  id: string,
  options: Parameters<typeof renderCodexSvg>[1] = {},
  accessory: "none" | "crown" = "none",
) {
  const palette = paletteById(id);
  return renderCodexSvg(
    { ...canonicalCodexLook(palette), accessory },
    { standalone: true, ...options },
  );
}

const summer = new Date("2026-07-09T12:00:00");
const neutralDate = new Date("2026-07-15T12:00:00");
const identityOf = (seed: number) =>
  resolveCodexLoadIdentity(seed, createCodexPetLook(seed, neutralDate));
const friends = {
  gold: { firstSeenAt: 1, name: "Goldenrod" },
  watermelon: { firstSeenAt: 2, name: "Pips" },
};
function rememberDex(
  entries: Record<string, { firstSeenAt: number; name: string; shinySeenAt?: number }>,
) {
  localStorage.setItem("zavorth.control.codex.v1", JSON.stringify(entries));
}
async function expectPresenceAfter(
  element: CodexPetElement,
  present: boolean,
  maxMs: number,
  selector = ".codex-pet",
) {
  const hasExpectedPresence = () => (element.querySelector(selector) !== null) === present;
  expect(await advanceUntil(element, hasExpectedPresence, maxMs)).toBe(true);
}
async function visitingPet(seed = 42, mode?: Parameters<typeof createPet>[1]) {
  const element = createPet(seed, mode);
  await arrive(element);
  return element;
}
async function tick(element: CodexPetElement, ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await element.updateComplete;
}
async function expectClassAfter(element: CodexPetElement, suffix: string, maxMs = 10_000) {
  const hasClass = () => spriteClasses(element).includes(`codex-pet--${suffix}`);
  expect(await advanceUntil(element, hasClass, maxMs, 100)).toBe(true);
}
async function openDismissMenu(
  element: CodexPetElement,
  options: MouseEventInit = {},
  selector = ".codex-pet",
) {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...options });
  element.querySelector(selector)?.dispatchEvent(event);
  await element.updateComplete;
  await settleDismissMenu(element);
}
async function settleDismissMenu(element: CodexPetElement) {
  await vi.dynamicImportSettled();
  await waitForSolid(() => {
    const firstItem = element.querySelector('.codex-pet-dismiss-menu [role="menuitem"]');
    expect(firstItem).not.toBeNull();
    expect(document.activeElement).toBe(firstItem);
  });
}

function selectDismissal(element: CodexPetElement, value: "dismiss" | "dismiss-permanently") {
  expectDefined(
    element.querySelector<HTMLButtonElement>(`[role="menuitem"][data-value="${value}"]`),
    `${value} menu item`,
  ).click();
}

function poke(element: CodexPetElement): void {
  const sprite = element.querySelector(".codex-pet");
  sprite?.dispatchEvent(new MouseEvent("pointerdown", { button: 0, bubbles: true }));
  sprite?.dispatchEvent(new MouseEvent("pointerup", { button: 0, bubbles: true }));
}

function spriteClasses(element: CodexPetElement): string {
  return element.querySelector(".codex-pet")?.className ?? "";
}

async function advanceUntilAct(element: CodexPetElement, maxMs: number): Promise<string | null> {
  let act: string | null = null;
  await advanceUntil(
    element,
    () => {
      act = /codex-pet--act-([a-z]+)/.exec(spriteClasses(element))?.[1] ?? null;
      return act !== null;
    },
    maxMs,
    200,
  );
  return act;
}

async function startVigilOnlyRun() {
  // Seed 0 opts out of scheduled visits and passers, so vigil is the only
  // presence owner when the run finishes.
  const element = createPet(0, "busy");
  await element.updateComplete;
  expect(spritePresent(element)).toBe(false);
  await tick(element, 600_500);
  expect(spriteClasses(element)).toContain("codex-pet--vigil");
  return element;
}

async function updatePet(element: CodexPetElement, props: Partial<CodexPetElement>) {
  Object.assign(element, props);
  await element.updateComplete;
}

afterEach(async () => {
  document.body.replaceChildren();
  await Promise.resolve();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("seasonal wardrobe", () => {
  it.each([
    ["2026-12-10", ["santa"]],
    ["2026-10-25", ["pumpkin"]],
    ["2026-07-15", []],
    ["2026-09-25", ["monocle"]],
  ] as const)("respects seasonal accessories on %s", (date, expected) => {
    const accessories = new Set(
      Array.from(
        { length: 400 },
        (_, seed) => createCodexPetLook(seed, new Date(`${date}T12:00:00`)).accessory,
      ),
    );
    const seasonal = new Set(["santa", "pumpkin", "party", "monocle"]);
    expect([...accessories].filter((accessory) => seasonal.has(accessory))).toEqual(expected);
  });
  it("dresses everyone as the classic logo on the repo anniversary", () => {
    expect(createCodexPetLook(7, new Date("2026-11-24T12:00:00"))).toMatchObject({
      palette: { id: "retro" },
      accessory: "party",
    });
    expect(createCodexPetLook(7, new Date("2026-11-25T12:00:00")).accessory).not.toBe("party");
  });
});

describe("connection and run outcomes", () => {
  it.each<[boolean, Parameters<typeof resolveCodexPetMode>[1], string]>([
    [false, [{ hasActiveRun: true }], "offline"],
    [true, null, "idle"],
    [true, [{ hasActiveRun: false }, { hasActiveRun: true }], "busy"],
  ])("resolves connected=%s sessions=%j as %s", (connected, sessions, expected) => {
    expect(resolveCodexPetMode(connected, sessions)).toBe(expected);
  });
  it.each<[Parameters<typeof resolveCodexRunOutcome>[0], string]>([
    [null, "ok"],
    [[activity("done", 10), activity("failed", 20)], "error"],
    [[activity("failed", 10), activity("done", 20)], "ok"],
    [[{ status: "running", lastActivityAt: 99 }], "ok"],
    [[{ status: "timeout", updatedAt: 5 }], "error"],
    [[{ status: "killed", endedAt: 50 }], "aborted"],
    // endedAt outranks activity stamps touched by unrelated events.
    [[activity("failed", 10, 30), activity("done", 40, 20)], "error"],
  ])("resolves terminal sessions %j as %s", (sessions, expected) => {
    expect(resolveCodexRunOutcome(sessions)).toBe(expected);
  });
});

describe("codex pet element", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(summer);
  });
  it("starts hidden and arrives on its seeded visit schedule", async () => {
    const element = createPet(42);
    await element.updateComplete;
    expect(spritePresent(element)).toBe(false);
    await tick(element, 1_000);
    expect(spritePresent(element)).toBe(false);
    await arrive(element);
    expect(element.querySelector(".codex-pet__svg")).not.toBeNull();
    expect(spriteClasses(element)).toContain("codex-pet--idle");
    expect(["top", "floor"]).toContain(element.getAttribute("data-spot"));
    const palette = createCodexPetLook(42, summer).palette.id;
    expect(getCodex().has(palette)).toBe(true);
    expect(getCodexEntries().get(palette)?.name).toBeTruthy();
  });

  it("departs after its stay and returns for a later visit", async () => {
    const element = await visitingPet(42);
    expect(await advanceUntilAct(element, 20_000)).not.toBeNull();
    await expectPresenceAfter(element, false, 400_000);
    expect(await advanceUntil(element, () => spritePresent(element), 1_200_000)).toBe(false);
    await expectPresenceAfter(element, true, 2_500_000);
  });

  it("reacts to busy, idle, and offline mode changes", async () => {
    const element = await visitingPet(42);
    await updatePet(element, { mode: "busy" });
    expect(spriteClasses(element)).toContain("codex-pet--act-startle");
    expect(spriteClasses(element)).toContain("codex-pet--busy");
    await updatePet(element, { runOutcome: "ok", mode: "idle" });
    expect(spriteClasses(element)).toContain("codex-pet--act-cheer");
    const offline = createPet(7, "offline");
    await offline.updateComplete;
    vi.advanceTimersToNextFrame();
    await offline.updateComplete;
    expect(spritePresent(offline)).toBe(true);
    expect(spriteClasses(offline)).toContain("codex-pet--offline");
  });

  it("renders deterministic molt and twin load variants", async () => {
    const molting = await visitingPet(2);
    expect(await advanceUntilAct(molting, 30_000)).toBe("molt");
    await expectPresenceAfter(molting, true, 30_000, ".codex-pet--shell");
    const twins = await visitingPet(21);
    expect(twins.querySelectorAll(".codex-pet:not(.codex-pet--shell)")).toHaveLength(2);
    expect(twins.querySelector(".codex-pet--twin")?.getAttribute("title")).toMatch(/ Jr\.$/);
  });

  it("anchors the dismiss menu at the raw pointer position and preserves outside focus", async () => {
    const element = await visitingPet(42);
    const composer = element.parentElement!.querySelector<HTMLTextAreaElement>("textarea")!;
    composer.focus();

    // Exceed the old 264×80 pre-clamp to catch trigger-coordinate drift.
    const clientX = 1200;
    const clientY = 850;
    await openDismissMenu(element, { clientX, clientY });
    const menu = element.querySelector(".codex-pet-dismiss-menu__panel");
    expect(menu?.getAttribute("data-placement")).toBe("top-start");
    const trigger = element.querySelector<HTMLElement>(
      ".codex-pet-dismiss-menu .zc-menu-trigger",
    );
    const position = trigger?.closest<HTMLElement>(".codex-pet-dismiss-menu__position");
    expect(position?.style.getPropertyValue("--codex-pet-menu-x")).toBe(`${clientX}px`);
    expect(position?.style.getPropertyValue("--codex-pet-menu-y")).toBe(`${clientY}px`);
    expect(trigger?.tabIndex).toBe(-1);
    expect(trigger?.getAttribute("aria-hidden")).toBe("true");
    composer.focus();
    await Promise.resolve();
    expect(menu?.matches(":popover-open")).toBe(false);
    expect(document.activeElement).toBe(composer);
  });

  it("offers a temporary dismissal from the right-click menu", async () => {
    const element = await visitingPet(42);
    const composer = element.parentElement!.querySelector<HTMLTextAreaElement>("textarea")!;
    composer.focus();

    const sprite = element.querySelector(".codex-pet");
    sprite?.dispatchEvent(new MouseEvent("pointerdown", { button: 2 }));
    const shoo = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    sprite?.dispatchEvent(shoo);
    sprite?.dispatchEvent(new MouseEvent("pointerup", { button: 2 }));
    await element.updateComplete;
    expect(shoo.defaultPrevented).toBe(true);
    expect(spritePresent(element)).toBe(true);
    expect(spriteClasses(element)).not.toContain("codex-pet--act-startle");
    await settleDismissMenu(element);
    expect(
      [...element.querySelectorAll('.codex-pet-dismiss-menu [role="menuitem"]')].map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(["Dismiss", "Dismiss and don't show again"]);

    const veto = (event: Event) => event.preventDefault();
    document.addEventListener("overlay-hide", veto);
    try {
      selectDismissal(element, "dismiss");
      await element.updateComplete;
      expect(spriteClasses(element)).not.toContain("codex-pet--away");
      expect(element.querySelector('[role="menu"]')?.matches(":popover-open")).toBe(true);
      expect(document.activeElement).toBe(
        element.querySelector('.codex-pet-dismiss-menu [role="menuitem"]'),
      );
    } finally {
      document.removeEventListener("overlay-hide", veto);
    }
    selectDismissal(element, "dismiss");
    await element.updateComplete;
    expect(document.activeElement).toBe(composer);
    expect(
      JSON.parse(localStorage.getItem("zavorth.control.codexpet.familiarity.v1") ?? "{}").shoos,
    ).toBe(1);

    await expectPresenceAfter(element, false, 5_000);

    // Dismissal outlasts later scheduled visits and even offline summons.
    expect(await advanceUntil(element, () => spritePresent(element), 3_700_000)).toBe(false);
    await updatePet(element, { mode: "offline" });
    expect(spritePresent(element)).toBe(false);
  });

  it("persists permanent dismissal in browser storage", async () => {
    const element = await visitingPet(42);
    await openDismissMenu(element);
    selectDismissal(element, "dismiss-permanently");
    await element.updateComplete;
    const key = settingsKeyForGateway(loadSettings().gatewayUrl);
    expect(JSON.parse(localStorage.getItem(key) ?? "null")).toMatchObject({
      codexPetVisits: false,
    });
    await expectPresenceAfter(element, false, 5_000);
  });

  it("stops timers on disconnect", async () => {
    const element = await visitingPet(42);
    element.remove();
    await element.updateComplete;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never shows when visits are disabled, offline included", async () => {
    const element = createPet(42, "offline");
    await updatePet(element, { visitsEnabled: false });
    expect(spritePresent(element)).toBe(false);
    expect(await advanceUntil(element, () => spritePresent(element), 1_200_000)).toBe(false);
  });

  it.each([1, 3, 10])("reacts to %s fast pokes and recovers", async (count) => {
    const element = await visitingPet(42);
    for (let i = 0; i < count; i++) {
      poke(element);
      await element.updateComplete;
    }
    if (count === 1) {
      expect(spriteClasses(element)).toContain("codex-pet--act-startle");
    } else if (count === 3) {
      expect(spriteClasses(element)).toContain("codex-pet--grumpy");
      await tick(element, 61_000);
      expect(spriteClasses(element)).not.toContain("codex-pet--grumpy");
    } else {
      await expectPresenceAfter(element, false, 5_000);
      await expectPresenceAfter(element, true, 3_700_000);
    }
  });

  it("old friends wave hello on their first arrival of the load", async () => {
    localStorage.setItem(
      "zavorth.control.codexpet.familiarity.v1",
      JSON.stringify({ visits: 30, shoos: 0 }),
    );
    const element = await visitingPet(42);
    await tick(element, 600);
    expect(spriteClasses(element)).toContain("codex-pet--act-wave");
  });

  it("cancels a pending pet when the pointer interaction is cancelled", async () => {
    const element = await visitingPet(42, "offline");
    const sprite = expectDefined(element.querySelector(".codex-pet"), "visible pet");
    const pointer = {
      button: 0,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      bubbles: true,
    };
    const idleTimers = vi.getTimerCount();
    sprite.dispatchEvent(new PointerEvent("pointerdown", pointer));
    expect(vi.getTimerCount()).toBe(idleTimers + 1);
    await vi.advanceTimersByTimeAsync(300);
    const pendingTimers = vi.getTimerCount();
    sprite.dispatchEvent(new PointerEvent("pointercancel", pointer));
    expect(vi.getTimerCount()).toBe(pendingTimers - 1);
    await tick(element, 400);
    expect(spriteClasses(element)).not.toContain("codex-pet--act-pet");
  });

  it.each([
    ["ok", "cheer"],
    ["error", "droop"],
    ["aborted", "startle"],
  ] as const)(
    "finishes a vigil-only %s run with a visible %s before leaving",
    async (outcome, act) => {
      const element = await startVigilOnlyRun();
      expect(await advanceUntilAct(element, 30_000)).toBeNull();
      await updatePet(element, { mode: "idle", runOutcome: outcome });
      expect(spriteClasses(element)).toContain(`codex-pet--act-${act}`);
      expect(spriteClasses(element)).not.toContain("codex-pet--away");
      expect(spriteClasses(element)).not.toContain("codex-pet--vigil");
      if (outcome === "error") {
        expect(spriteClasses(element)).not.toContain("codex-pet--act-cheer");
      }

      await advanceUntil(
        element,
        () =>
          spriteClasses(element).includes("codex-pet--away") ||
          spriteClasses(element).includes("codex-pet--act-sweep"),
        10_000,
        100,
      );
      if (outcome === "error") {
        expect(spriteClasses(element)).toContain("codex-pet--act-sweep");
        expect(spriteClasses(element)).not.toContain("codex-pet--away");
        await expectClassAfter(element, "away");
      }
      expect(spriteClasses(element)).toContain("codex-pet--away");

      await tick(element, 400);
      expect(spritePresent(element)).toBe(false);
    },
  );

  it.each(["seed reset", "page hide"] as const)(
    "releases vigil outcome presence on %s",
    async (cleanup) => {
      const element = await startVigilOnlyRun();
      await updatePet(element, { mode: "idle" });

      if (cleanup === "seed reset") {
        element.seed = 7;
      } else {
        const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        document.dispatchEvent(new Event("visibilitychange"));
        hidden.mockRestore();
      }
      await element.updateComplete;
      expect(spriteClasses(element)).not.toContain("codex-pet--act-cheer");

      await tick(element, 400);
      expect(spritePresent(element)).toBe(false);
    },
  );

  it("watches the pointer between acts", async () => {
    const element = await visitingPet(42);
    // jsdom rects are zero: positive/negative X is right/left of the sprite.
    for (const [clientX, facing] of [
      [400, "1"],
      [-400, "-1"],
    ] as const) {
      await vi.advanceTimersByTimeAsync(200);
      document.dispatchEvent(new MouseEvent("pointermove", { clientX }));
      await element.updateComplete;
      expect(
        element.querySelector<HTMLElement>(".codex-pet")?.style.getPropertyValue("--zc-pet-face"),
      ).toBe(facing);
    }
  });

  it("travels light on first sighting and on same-version reloads", async () => {
    const first = createPet(42);
    first.gatewayVersion = "2026.7.1";
    await arrive(first);
    expect(first.querySelector(".zc-pet-bindle")).toBeNull();
    expect(localStorage.getItem("zavorth.control.codexpet.gatewayVersion.v1")).toBe("2026.7.1");
    first.remove();
    const second = createPet(42);
    second.gatewayVersion = "2026.7.1";
    await arrive(second);
    expect(second.querySelector(".zc-pet-bindle")).toBeNull();
  });

  it.each(["running", "suspended"] as const)(
    "keeps opt-in sounds and pet interaction usable with %s audio",
    async (audioState) => {
      let resumeCalls = 0;
      const audioContextCtor = vi.fn(function MockAudioContext() {
        const param = () => ({ setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
        return {
          state: audioState,
          currentTime: 0,
          destination: {},
          // Vitest spies consume rejected promises while recording settled results.
          resume: () => {
            resumeCalls += 1;
            return Promise.reject(new Error("Audio resume rejected"));
          },
          close: vi.fn(() => Promise.resolve()),
          createOscillator: vi.fn(() => ({
            type: "sine",
            frequency: param(),
            connect: (node: unknown) => node,
            start: vi.fn(),
            stop: vi.fn(),
          })),
          createGain: vi.fn(() => ({ gain: param(), connect: vi.fn() })),
        };
      });
      vi.stubGlobal("AudioContext", audioContextCtor);
      const element = await visitingPet(42);
      poke(element);
      expect(audioContextCtor).not.toHaveBeenCalled();

      await updatePet(element, { soundsEnabled: true });
      poke(element);
      expect(audioContextCtor).toHaveBeenCalledTimes(1);
      await element.updateComplete;
      expect(resumeCalls).toBe(audioState === "suspended" ? 1 : 0);
      expect(spriteClasses(element)).toContain("codex-pet--act-startle");
    },
  );

  it("wears the party hat on its first-visit anniversary", async () => {
    const look = createCodexPetLook(42, summer);
    rememberDex({
      [look.palette.id]: {
        firstSeenAt: new Date("2025-07-09T12:00:00").getTime(),
        name: "Original",
      },
    });
    const element = await visitingPet(42);
    expect(spriteClasses(element)).toContain("codex-pet--party");
    expect(getCodexEntries().get(look.palette.id)?.name).toBe("Original");
  });

  it("wears the sailor cap on codex days, deferring to rolled headwear", async () => {
    // This codex day rolls a face-worn eyepatch, leaving room for the cap.
    vi.setSystemTime(new Date("2026-01-05T12:00:00"));
    const element = await visitingPet(42);
    expect(element.querySelector(".zc-pet-cap")).not.toBeNull();
    element.remove();
    vi.setSystemTime(summer);
    const plain = await visitingPet(42);
    expect(plain.querySelector(".zc-pet-cap")).toBeNull();
  });

  it("ships a hidden peek eye only in sleeping renders", () => {
    expect(paletteSvg("crimson", { sleeping: true }).querySelector(".zc-pet-eye-peek")).not.toBeNull();
    expect(paletteSvg("crimson").querySelector(".zc-pet-eye-peek")).toBeNull();
  });

  it.each(["crimson", "flatpack", "actual", "balloon", "portal"])(
    "closes %s's eyes for sleep and opens them for reading",
    (id) => {
      const sleeping = paletteSvg(id, { sleeping: true });
      const closed = sleeping.querySelector<SVGElement>(".zc-pet-eye-closed");
      expect(closed?.style.opacity).toBe("1");
      expect(closed?.querySelectorAll(":scope > path")).toHaveLength(2);
      const container = paletteSvg(id, { reading: true });
      expect(container.querySelector(".zc-pet-reading-book")).not.toBeNull();
      expect(container.querySelectorAll(".zc-pet-eye-open circle")).toHaveLength(4);
      expect(container.querySelector<SVGElement>(".zc-pet-eye-closed")?.style.display).toBe("none");
    },
  );

  it("renders full replacement geometry without the standard dome", () => {
    const flatpackContainer = paletteSvg("flatpack", {}, "crown");
    expect(flatpackContainer.querySelector('[fill="#f6c945"]')).toBeNull();
    const loadingContainer = paletteSvg("loading");
    expect(loadingContainer.querySelector(".zc-pet-skeleton")).not.toBeNull();
    expect(loadingContainer.querySelectorAll(".zc-pet-eye-open circle")).toHaveLength(2);
  });

  it("never stacks the sailor cap on the tinfoil hat", () => {
    const container = paletteSvg("tinfoil", { sailorCap: true });
    expect(container.querySelector(".zc-pet-tinfoil-hat")).not.toBeNull();
    expect(container.querySelector(".zc-pet-cap")).toBeNull();
  });

  it("stays static when reduced motion is preferred, including visibility resumes", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true }) as MediaQueryList),
    );
    const element = await visitingPet(42);
    expect(element.querySelector(".codex-pet__svg")).not.toBeNull();
    // Visibility resumes and mode flips must also honor reduced motion.
    document.dispatchEvent(new Event("visibilitychange"));
    await updatePet(element, { mode: "busy" });
    const act = await advanceUntilAct(element, 30_000);
    expect(act).toBeNull();
  });
});

describe("codex plans", () => {
  it("maps entrance rolls to their rarity bands", () => {
    expect(pickCodexEntrance(0.01)).toBe("balloon");
    expect(pickCodexEntrance(0.06)).toBe("bubble");
    expect(pickCodexEntrance(0.13)).toBe("walk");
  });

  it("ignores stale removed palettes in dex counts and old-friend planning", () => {
    const stale = { firstSeenAt: 1, name: "poddia", shinySeenAt: 2 };
    rememberDex({ poddia: stale });
    const identity = identityOf(191);
    expect(identity.oldFriend).toBe(false);
    expect(identity.look.palette.id).not.toBe("poddia");
    expect(CODEX_PET_PALETTES.filter((palette) => getCodex().has(palette.id))).toHaveLength(
      0,
    );
    expect(getCodexEntries().get("poddia")).toEqual(stale);
  });
});

describe("rare codex loads", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(summer);
  });
  it("hosts the Elder: barnacled, renamed, and never molting", async () => {
    expect(identityOf(644)).toMatchObject({
      elder: true,
      look: { scale: 3, accessory: "barnacle" },
    });
    const element = await visitingPet(644);
    expect(spriteClasses(element)).toContain("codex-pet--elder");
    expect(element.querySelector(".zc-pet-barnacles")).not.toBeNull();
    expect(element.querySelector(".codex-pet")?.getAttribute("title")).toBe(
      "Methuselah · old as the tides",
    );
  });

  it("brings back an old friend from the EpistemicCodex, balloon and all", async () => {
    rememberDex(friends);
    const grail = resolveCodexLoadIdentity(191, {
      ...createCodexPetLook(191, neutralDate),
      palette: paletteById("goldenretro"),
    });
    expect(grail).toMatchObject({ oldFriend: false, look: { palette: { id: "goldenretro" } } });
    const element = await visitingPet(636);
    expect(spriteClasses(element)).toContain("codex-pet--palette-gold");
    expect(element.querySelector(".codex-pet")?.getAttribute("title")).toBe(
      "Goldenrod · an old friend",
    );
    expect(spriteClasses(element)).toContain("codex-pet--enter-balloon");
    expect(element.querySelector(".codex-pet__balloon")).not.toBeNull();
    await expectClassAfter(element, "act-wave", 5_000);
  });

  it("hatches shiny codexs that sparkle and log in the EpistemicCodex", async () => {
    const seed = 4_689;
    const shinyLook = createCodexPetLook(seed, summer);
    const element = await visitingPet(seed);
    expect(spriteClasses(element)).toContain("codex-pet--shiny");
    expect(spriteClasses(element)).toContain(`codex-pet--palette-${shinyLook.palette.id}`);
    expect(element.querySelectorAll(".codex-pet__sparkle").length).toBeGreaterThan(0);
    expect(element.querySelector(".codex-pet")?.getAttribute("title")).toContain("✦");
    expect(getCodexEntries().get(shinyLook.palette.id)?.shinySeenAt).not.toBeNull();
  });

  it("beaches a message in a bottle on its own clock, pet or no pet", async () => {
    const element = createPet(104);
    await element.updateComplete;

    // Seed 104 is a shy load: no pet ever, but the tide does not care.
    await expectPresenceAfter(element, true, 300_000, ".codex-bottle");
    expect(spritePresent(element)).toBe(false);
    expect(element.querySelector(".codex-bottle")?.getAttribute("title")).toBe(
      "a message in a bottle",
    );

    element
      .querySelector(".codex-bottle")
      ?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await element.updateComplete;
    const opened = element.querySelector(".codex-bottle");
    expect(opened?.className).toContain("codex-bottle--open");
    expect(opened?.getAttribute("title")).toBe("a shell is just armor you outgrew");

    await expectPresenceAfter(element, false, 150_000, ".codex-bottle");
  });

  it("lets the snail take its sweet time crossing the ledge", async () => {
    const element = createPet(37);
    await element.updateComplete;
    await expectPresenceAfter(element, true, 500_000, ".codex-pet--snail");
    // A regular passer's 11s crossing would be long over; the snail abides.
    await tick(element, 60_000);
    expect(element.querySelector(".codex-pet--snail")).not.toBeNull();
    await expectPresenceAfter(element, false, 40_000, ".codex-pet--snail");
  });
});
