/* @vitest-environment jsdom */
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveThemeBranding } from "../../../../packages/gateway-protocol/src/theme.ts";
import type { ApplicationContext, ApplicationTheme } from "../../app/context.ts";
import { getCodexEntries, recordCodexVisit } from "../../components/codex-dex.ts";
import { i18n } from "../../i18n/index.ts";
import { ApplicationProvider } from "../../lib/reactive/context.ts";
import { mountSolid } from "../../test-helpers/mount-solid.ts";
import { flush } from "../../test-helpers/solid-settle.ts";
import { CodexPage } from "./codex-page.tsx";

beforeEach(() => i18n.setLocale("en"));

function theme(codex: boolean) {
  let branding = { ...resolveThemeBranding(undefined), codex };
  const listeners = new Set<() => void>();
  return {
    // SAFETY: EpistemicCodex consumes only branding and its subscription from the theme owner.
    source: {
      get branding() {
        return branding;
      },
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    } as unknown as ApplicationTheme,
    publish(visible: boolean) {
      branding = { ...branding, codex: visible };
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

function mountCodex(
  source: Pick<ApplicationContext, "theme"> = { theme: theme(true).source },
) {
  // SAFETY: This page reads only theme, base path, and navigation from the application.
  const context = {
    get theme() {
      return source.theme;
    },
    basePath: "",
    navigate: () => {},
  } as unknown as ApplicationContext;
  return mountSolid(() => (
    <ApplicationProvider value={context}>
      <CodexPage />
    </ApplicationProvider>
  ));
}

it("follows the replacement theme's EpistemicCodex availability", () => {
  const first = theme(true);
  const second = theme(false);
  const [current, setCurrent] = createSignal(first.source);
  const view = mountCodex({
    get theme() {
      return current();
    },
  });
  flush();
  expect(
    view.container.querySelector("zavorth-codex-page .codex-page__grid"),
  ).not.toBeNull();
  setCurrent(second.source);
  flush();
  expect(view.container.querySelector(".codex-page__grid")).toBeNull();
  first.publish(true);
  flush();
  expect(view.container.querySelector(".codex-page__grid")).toBeNull();
  second.publish(true);
  flush();
  expect(view.container.querySelector(".codex-page__grid")).not.toBeNull();
});

it.each(["shown", "hidden", "disposed"] as const)(
  "follows the initial card hash only once (%s)",
  async (mode) => {
    const previousUrl = location.href;
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    history.replaceState(null, "", "#codex-blue");
    const current = theme(mode !== "hidden");
    const view = mountCodex({ theme: current.source });
    try {
      await Promise.resolve();
      flush();
      if (mode === "hidden") {
        current.publish(true);
        flush();
      }
      const card = view.container.querySelector<HTMLElement>("#codex-blue")!;
      const scroll = vi.fn();
      card.scrollIntoView = scroll;
      expect(card.classList.contains("codex-page__card--highlight")).toBe(mode !== "hidden");
      vi.advanceTimersByTime(16);
      expect(scroll).not.toHaveBeenCalled();
      if (mode === "disposed") {
        view.unmount();
      }
      vi.advanceTimersByTime(16);
      expect(scroll).toHaveBeenCalledTimes(mode === "shown" ? 1 : 0);
      if (mode !== "shown") {
        return;
      }
      expect(scroll).toHaveBeenLastCalledWith({ block: "center" });
      card.dispatchEvent(Object.assign(new Event("animationend"), { animationName: "other" }));
      expect(card.classList.contains("codex-page__card--highlight")).toBe(true);
      card.dispatchEvent(
        Object.assign(new Event("animationend"), { animationName: "codex-card-highlight" }),
      );
      expect(card.classList.contains("codex-page__card--highlight")).toBe(false);

      history.replaceState(null, "", "#codex-crimson");
      current.publish(false);
      flush();
      current.publish(true);
      flush();
      const nextCard = view.container.querySelector<HTMLElement>("#codex-crimson")!;
      nextCard.scrollIntoView = scroll;
      vi.advanceTimersByTime(32);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(nextCard.classList.contains("codex-page__card--highlight")).toBe(false);
    } finally {
      view.unmount();
      history.replaceState(null, "", previousUrl);
      vi.useRealTimers();
    }
  },
);

describe("CodexPage discovery", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.stubGlobal("localStorage", window.localStorage);
    localStorage.clear();
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-07-10T12:00:00.000Z").getTime());
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders discovered lore, first visit, hidden hints, and the count", () => {
    const firstSeenAt = new Date("2026-07-10T12:00:00.000Z").getTime();
    recordCodexVisit("crimson", { name: "Ruby", shiny: true });
    const { container } = mountCodex();
    flush();

    expect(container.querySelector(".codex-page__count")?.textContent).toBe("1/49 visited");

    const seen = container.querySelector(".codex-pet--palette-crimson")?.closest("article");
    const text = (part: string) => seen?.querySelector(`.codex-page__${part}`)?.textContent;
    const date = new Date(firstSeenAt).toLocaleDateString("en");
    expect(seen?.id).toBe("codex-crimson");
    expect(seen?.querySelector("h3")?.textContent).toBe("Ruby");
    expect(text("lore")).toBe("The classic red, first in every tide pool.");
    expect(text("date")).toContain(date);
    expect(seen?.querySelectorAll(".codex-page__date")).toHaveLength(2);
    expect(text("dates")).toContain(`✦ Shiny spotted ${date}`);
    expect(seen?.querySelector(".codex-page__star")).not.toBeNull();
    expect(seen?.querySelector('button[aria-label="Copy link"]')).not.toBeNull();

    const unseen = container.querySelector(".codex-pet--palette-watermelon")?.closest("article");
    expect(unseen?.querySelector("h3")?.textContent).toBe("?");
    expect(unseen?.querySelector(".codex-page__lore")?.textContent).toBe("Ripe when thumped.");
    expect(unseen?.querySelector(".codex-page__date")).toBeNull();
  });

  it.each`
    id                        | name                        | hint                                         | flavor
    ${"zavorthnstantine"}        | ${"Zavorthnstantine"}          | ${"All tides lead here."}                    | ${"Built an empire. Still rules from the ledge."}
    ${"zavorthiestardust"}       | ${"Zavorthie Stardust"}        | ${"Something electric washed ashore."}       | ${"Changes shells. Never changes style."}
    ${"taylorpinch"}          | ${"Taylor Pinch"}           | ${"Someone is shaking off the sand."}        | ${"Turns every tide into an era."}
    ${"zavorthtoodeetoo"}        | ${"Zavorthtoo Deetoo"}         | ${"A resourceful little droid."}             | ${"Speaks fluent beep. Fixes things anyway."}
    ${"leonardodepinchy"}     | ${"Leonardo DaPinchy"}      | ${"A little Renaissance is washing ashore."} | ${"Every shell is a canvas."}
    ${"shellvis"}             | ${"Shellvis"}               | ${"Someone brought blue suede zavorths."}       | ${"The king of rock and zavorth."}
    ${"alexandergrahamshell"} | ${"Alexander Graham Shell"} | ${"A familiar ringing from the shore."}      | ${"Good ideas ring a bell."}
  `(
    "discovers $id by palette, preserving first visitor and shiny sightings",
    ({ id, name, hint, flavor }: Record<"id" | "name" | "hint" | "flavor", string>) => {
      // Names are not palette identity. Remembered visitors must neither
      // reveal the new palette nor be renamed by it.
      recordCodexVisit("crimson", { name });
      const { container } = mountCodex();
      flush();
      const card = () => container.querySelector(`#codex-${id}`);
      expect(card()?.querySelector("h3")?.textContent).toBe("?");
      expect(card()?.textContent).toContain(hint);

      recordCodexVisit(id, { name, shiny: true });
      recordCodexVisit(id, { name: "Impostor" });
      flush();
      expect(card()?.querySelector("h3")?.textContent).toBe(name);
      expect(getCodexEntries().get("crimson")?.name).toBe(name);
      expect(card()?.textContent).toContain(flavor);
      expect(card()?.querySelector(`.lob-${id}`)).not.toBeNull();
      expect(card()?.querySelector(".codex-page__star")).not.toBeNull();
      expect(card()?.querySelectorAll("time")).toHaveLength(2);
      expect(card()?.classList.contains("codex-page__card--unseen")).toBe(false);
    },
  );
});
