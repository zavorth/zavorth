import { expectDefined } from "@zavorth/normalization-core";
import { afterEach, expect, it } from "vitest";
import { canonicalCodexLook, codexLookStyle } from "./codex-pet-identity.ts";
import { renderCodexSvg } from "./codex-pet-look.tsx";
import { CODEX_PET_PALETTES } from "./codex-pet-palettes.ts";

const container = document.createElement("div");
afterEach(() => {
  container.remove();
  container.removeAttribute("class");
  container.removeAttribute("style");
});

function sampleOutline(path: SVGPathElement, steps: number): DOMPoint[] {
  const length = path.getTotalLength();
  return Array.from({ length: steps + 1 }, (_, step) =>
    path.getPointAtLength((step / steps) * length),
  );
}

it("wraps podnstantine's sash to the shell edge with the highlight inset", () => {
  const palette = expectDefined(
    CODEX_PET_PALETTES.find((entry) => entry.id === "podnstantine"),
    "podnstantine palette",
  );
  document.body.append(container);
  container.replaceChildren(renderCodexSvg(canonicalCodexLook(palette), { standalone: true }));
  const dome = expectDefined(
    container.querySelector<SVGPathElement>(".zc-pet-standard-dome"),
    "shell path",
  );
  const sash = expectDefined(
    container.querySelector<SVGPathElement>('.zc-pet-podnstantine > path[fill="#e5bc62"]'),
    "sash path",
  );
  const highlight = expectDefined(
    container.querySelector<SVGPathElement>('.zc-pet-podnstantine > path[stroke="#fff0bc"]'),
    "highlight path",
  );
  const shellOutline = sampleOutline(dome, 512);
  const distanceToShell = (point: DOMPoint) =>
    Math.min(...shellOutline.map((edge) => Math.hypot(point.x - edge.x, point.y - edge.y)));
  const sashOutline = sampleOutline(sash, 128);
  // Allow subpixel error from sampling the curved boundary, not a floating tip.
  for (const point of sashOutline) {
    expect(dome.isPointInFill(point) || distanceToShell(point) < 0.65).toBe(true);
  }
  expect(
    sashOutline.filter((point) => point.x < 44 && point.y > 80 && distanceToShell(point) < 0.65)
      .length,
  ).toBeGreaterThanOrEqual(3);

  const radius = Number(highlight.getAttribute("stroke-width")) / 2;
  for (const point of sampleOutline(highlight, 64)) {
    for (const [dx, dy] of [
      [radius, 0],
      [-radius, 0],
      [0, radius],
      [0, -radius],
    ] as const) {
      expect(sash.isPointInFill(new DOMPoint(point.x + dx, point.y + dy))).toBe(true);
    }
  }
});

it.each([
  ["taylorpinch", ".zc-pet-microphone"],
  ["shellvis", ".zc-pet-microphone"],
  ["leonardodepinchy", ".zc-pet-leonardodepinchy__brush"],
  ["alexandergrahamshell", ".zc-pet-telephone-receiver"],
] as const)("keeps %s’s prop attached through pod sizes and wave poses", (id, propSelector) => {
  const palette = expectDefined(
    CODEX_PET_PALETTES.find((entry) => entry.id === id),
    "prop palette",
  );
  document.body.append(container);
  container.className = `codex-pet codex-pet--palette-${id} codex-pet--act-wave`;
  for (const podsize of ["dainty", "regular", "mighty"] as const) {
    const look = { ...canonicalCodexLook(palette), podsize };
    container.style.cssText = codexLookStyle(look);
    container.replaceChildren(renderCodexSvg(look));
    const pod = expectDefined(container.querySelector<SVGGElement>(".zc-pet-pod--r"), "right pod");
    const hand = expectDefined(
      pod.querySelector<SVGPathElement>(`path:not(${propSelector})`),
      "hand",
    );
    const prop = container.querySelectorAll<SVGPathElement>(propSelector);
    expect(prop.length).toBeGreaterThan(0);
    const wave = expectDefined(
      pod
        .getAnimations()
        .find((animation) => (animation as CSSAnimation).animationName === "codex-pet-wave"),
      "wave animation",
    );
    wave.pause();
    const poses = new Set<string>();
    for (const time of [0, 280, 560, 840]) {
      wave.currentTime = time;
      const matrix = expectDefined(hand.getCTM(), "hand transform");
      const transform = [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f];
      poses.add(transform.join(","));
      for (const part of prop) {
        expect(part.parentElement).toBe(pod);
        const attached = expectDefined(part.getCTM(), "prop transform");
        expect([attached.a, attached.b, attached.c, attached.d, attached.e, attached.f]).toEqual(
          transform,
        );
      }
    }
    expect(poses.size).toBeGreaterThan(1);
  }
  container.replaceChildren(renderCodexSvg(canonicalCodexLook(palette), { bindle: true }));
  expect(container.querySelector(propSelector)).not.toBeNull();
  expect(container.querySelector(".zc-pet-bindle")).toBeNull();
  container.replaceChildren(renderCodexSvg(canonicalCodexLook(palette), { shell: true }));
  expect(container.querySelector(propSelector)).toBeNull();
});

it("keeps the moving-in bag for unoccupied pods", () => {
  for (const id of ["crimson", "blue"]) {
    const palette = expectDefined(
      CODEX_PET_PALETTES.find((entry) => entry.id === id),
      "unoccupied palette",
    );
    container.replaceChildren(renderCodexSvg(canonicalCodexLook(palette), { bindle: true }));
    expect(container.querySelector(".zc-pet-bindle")).not.toBeNull();
  }
});
