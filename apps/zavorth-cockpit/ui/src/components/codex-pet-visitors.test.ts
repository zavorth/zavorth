/* @vitest-environment jsdom */

import { beforeEach, afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createDeferred } from "../../../test/helpers/promise.ts";
import * as artworkLoader from "../pages/plugins/icon-loader.ts";
import { flush, waitForSolid } from "../test-helpers/solid-settle.ts";
import { getCodex } from "./codex-dex.ts";
import { CODEX_PET_PALETTES } from "./codex-pet-palettes.ts";
import { planCodexPasser, resolveCodexPasserCrossMs } from "./codex-pet-plans.ts";
import { arrive, createPet, spritePresent } from "./codex-pet.test-support.ts";
type Pet = ReturnType<typeof createPet>;

const visitorPool = () => ["penguin", "fedora"] as const;
const versionKey = "zavorth.control.codexpet.gatewayVersion.v1";
const residentSelector = ".codex-pet:not(.codex-pet--passer)";
const passerSelector = ".codex-pet--passer";
beforeEach(() => vi.useFakeTimers());
async function crossingPet(seed = 21, props: Partial<Pet> = {}, mode: Pet["mode"] = "idle") {
  const element = createPet(seed, mode);
  await updatePet(element, { residentEnabled: false, critters: visitorPool(), ...props }, 9000);
  return element;
}
async function tick(element: Pet, ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await element.updateComplete;
}
async function updatePet(element: Pet, props: Partial<Pet>, elapsed = 0) {
  Object.assign(element, props);
  await element.updateComplete;
  if (elapsed) {
    await tick(element, elapsed);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  localStorage.clear();
});

it("defers the upgrade bindle until the resident arrives", async () => {
  vi.setSystemTime(new Date("2026-07-09T12:00:00"));
  localStorage.setItem(versionKey, "2026.6.1");
  const element = createPet(42);
  element.residentEnabled = false;
  element.gatewayVersion = "2026.7.1";
  await element.updateComplete;
  expect(localStorage.getItem(versionKey)).toBe("2026.6.1");
  expect(element.querySelector(".zc-pet-bindle")).toBeNull();
  element.residentEnabled = true;
  await arrive(element);

  expect(element.querySelector(".zc-pet-bindle")).not.toBeNull();
  expect(element.querySelector(".codex-pet")?.getAttribute("title")).toContain("just moved in");
  expect(localStorage.getItem(versionKey)).toBe("2026.7.1");
});

it.each([
  [9, ".codex-pet--duck"],
  [104, ".codex-bottle"],
] as const)("keeps visitor %s independent of the disabled resident", async (seed, selector) => {
  const element = await crossingPet(seed, {}, "offline");
  expect(element.querySelector(selector)).not.toBeNull();
  expect(element.querySelector(residentSelector)).toBeNull();
  expect(getCodex().size).toBe(0);
  await updatePet(element, { visitsEnabled: false });
  expect(element.querySelector(".codex-pet, .codex-bottle")).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it("retires an active resident immediately and never summons it for offline or long runs", async () => {
  const element = createPet(42, "offline");
  await element.updateComplete;
  vi.advanceTimersToNextFrame();
  await element.updateComplete;
  expect(spritePresent(element)).toBe(true);
  for (const [props, delay, present] of [
    [{ residentEnabled: false }, 0, false],
    [{ mode: "busy" }, 600_500, false],
    [{ mode: "offline" }, 0, false],
    [{ residentEnabled: true }, 0, true],
  ] as const) {
    await updatePet(element, props, delay);
    expect(spritePresent(element)).toBe(present);
  }
});

it.each(["penguin", "fedora"] as const)("refreshes a crossing's pool to %s", async (kind) => {
  const element = await crossingPet();
  const crossing = element.querySelector(".codex-pet--penguin");
  expect(crossing).not.toBeNull();

  await updatePet(element, { critters: visitorPool() });
  expect(element.querySelector(".codex-pet--penguin")).toBe(crossing);

  await updatePet(element, { critters: [kind] });
  expect(element.querySelector(passerSelector)).toBe(kind === "penguin" ? crossing : null);
  await tick(element, 13_000);
  expect(element.querySelector(passerSelector)).toBeNull();

  await updatePet(element, { critters: visitorPool() }, 20_000);
  expect(element.querySelector(passerSelector)).toBeNull();

  const parent = element.parentElement!;
  element.remove();
  await element.updateComplete;
  parent.append(element);
  await element.updateComplete;
  await tick(element, 10_000);
  expect(element.querySelector(passerSelector)).toBeNull();

  await updatePet(element, { seed: 55 }, 9000);
  expect(element.querySelector(".codex-pet--fedora")).not.toBeNull();
});

it("publishes the resident's greeting at a visitor's midpoint", async () => {
  vi.setSystemTime(new Date("2026-07-09T12:00:00"));
  localStorage.setItem(
    "zavorth.control.codexpet.familiarity.v1",
    JSON.stringify({ visits: 15, shoos: 0 }),
  );
  const element = createPet(21);
  await element.updateComplete;
  // This load's stranger arrives at 8,403ms and crosses for 11 seconds.
  await tick(element, 13_902);
  const resident = element.querySelector<HTMLElement>(residentSelector);
  expect(resident?.classList.contains("codex-pet--act-wave")).toBe(false);
  await tick(element, 1);
  expect(resident?.classList.contains("codex-pet--act-wave")).toBe(true);
});

it("earns the golden ledge trim once the EpistemicCodex is complete", async () => {
  vi.setSystemTime(new Date("2026-07-09T12:00:00"));
  const dex = Object.fromEntries(CODEX_PET_PALETTES.map(({ id }) => [id, {}]));
  localStorage.setItem("zavorth.control.codex.v1", JSON.stringify(dex));
  const element = createPet(42);
  await element.updateComplete;
  expect(element.hasAttribute("data-dex-complete")).toBe(true);
  for (const [props, complete] of [
    [{ residentEnabled: false }, false],
    [{ residentEnabled: true }, true],
    [{ visitsEnabled: false }, false],
  ] as const) {
    await updatePet(element, props);
    expect(element.hasAttribute("data-dex-complete")).toBe(complete);
  }
});
it("plans plugin ids without strangers and defaults unknown crossing durations", () => {
  expect(planCodexPasser(21, { critters: ["ferris"], strangers: false })?.kind).toBe("ferris");
  expect(resolveCodexPasserCrossMs("constructor")).toBe(12000);
});

it.each([
  ["stranger", "a plugin visitor", 11000],
  ["ferris", "a crab, allegedly", 5000],
] as const)(
  "preserves declared %s artwork and crossing across refreshes",
  async (kind, title, crossMs) => {
    const fetchArtwork = vi
      .spyOn(artworkLoader, "fetchPluginThemeArtworkBlobUrl")
      .mockImplementation(async ({ url }) => `blob:${url}`);
    onTestFinished(() => fetchArtwork.mockRestore());

    const element = await crossingPet(21, {
      critters: [kind],
      critterArtwork: { [kind]: { url: `/${kind}?v=1`, title, crossMs: 5000 } },
    });
    await vi.dynamicImportSettled();
    const passer = element.querySelector<HTMLElement>(`.codex-pet--${kind}`)!;
    expect(passer.title).toBe(title);
    expect(passer.style.getPropertyValue("--zc-pet-cross")).toBe(`${crossMs}ms`);
    expect(passer.querySelector(".codex-pet__body img")?.getAttribute("src")).toBe(
      `blob:/${kind}?v=1`,
    );
    expect(passer.querySelector("svg")).toBeNull();

    if (kind === "ferris") {
      await updatePet(element, {
        critterArtwork: { ferris: { url: "/ferris?v=2", crossMs: 90000 } },
      });
      await vi.dynamicImportSettled();
      expect(passer.title).toBe("ferris");
      expect(passer.querySelector("img")?.getAttribute("src")).toBe("blob:/ferris?v=2");
      expect(passer.style.getPropertyValue("--zc-pet-cross")).toBe("5000ms");
      await updatePet(element, { critters: [] });
      expect(element.querySelector(passerSelector)).toBeNull();
    }
  },
);

it("keeps a plugin visitor mounted while artwork loads or fails and retires pending artwork", async () => {
  const first = createDeferred<string | null>();
  const replacement = createDeferred<string | null>();
  const retired = createDeferred<string | null>();
  const fetchArtwork = vi
    .spyOn(artworkLoader, "fetchPluginThemeArtworkBlobUrl")
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(replacement.promise)
    .mockReturnValueOnce(retired.promise);
  onTestFinished(() => fetchArtwork.mockRestore());
  const element = await crossingPet(21, {
    critters: ["ferris"],
    critterArtwork: { ferris: { url: "/ferris?pending=first", crossMs: 5000 } },
  });
  await waitForSolid(() => expect(fetchArtwork).toHaveBeenCalledOnce());
  const passer = element.querySelector<HTMLElement>(".codex-pet--ferris")!;
  expect(passer).not.toBeNull();
  expect(passer.querySelector(".codex-pet__body img, svg")).toBeNull();
  first.resolve("blob:synthetic-first");
  await waitForSolid(() =>
    expect(passer.querySelector("img.codex-pet__svg")?.getAttribute("src")).toBe(
      "blob:synthetic-first",
    ),
  );
  expect(passer.querySelector("img")?.getAttribute("alt")).toBe("");

  await updatePet(element, {
    critterArtwork: { ferris: { url: "/ferris?pending=replacement", crossMs: 5000 } },
  });
  await waitForSolid(() => {
    expect(fetchArtwork).toHaveBeenCalledTimes(2);
    expect(passer.querySelector("img, svg")).toBeNull();
  });
  replacement.reject(new Error("Synthetic artwork unavailable"));
  await replacement.promise.catch(() => {});
  await vi.dynamicImportSettled();
  flush();
  expect(element.querySelector(passerSelector)).toBe(passer);
  expect(passer.querySelector("img, svg")).toBeNull();

  await updatePet(element, {
    critterArtwork: { ferris: { url: "/ferris?pending=retired", crossMs: 5000 } },
  });
  await waitForSolid(() => expect(fetchArtwork).toHaveBeenCalledTimes(3));
  await updatePet(element, { critters: [] });
  expect(element.querySelector(passerSelector)).toBeNull();
  retired.resolve("blob:synthetic-retired");
  await vi.dynamicImportSettled();
  flush();
  expect(element.querySelector(passerSelector)).toBeNull();
  expect(element.querySelector('img[src="blob:synthetic-retired"]')).toBeNull();
});
