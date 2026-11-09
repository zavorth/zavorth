/* @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fileToAvatarDataUrl } from "../AgentAvatarImageService.ts";

const generateSyntheticPngFile = () =>
  new File([new Uint8Array([1, 2, 3])], "avatar.png", { type: "image/png" });

function configureMockCanvasPipeline(options: {
  opaque: boolean;
  pngCharsPerEdgePixel: number;
  webp?: boolean;
}) {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn().mockResolvedValue({ width: 512, height: 512, close: vi.fn() }),
  );
  const contextStub = {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(options.opaque ? 255 : 0),
    })),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    contextStub as unknown as CanvasRenderingContext2D,
  );
  const recordedEncodings: Array<{ mime: string; width: number }> = [];
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (
    this: HTMLCanvasElement,
    requestedType?: string,
  ) {
    if (options.webp && requestedType === "image/webp") {
      return `data:image/webp;base64,${"A".repeat(4_000)}`;
    }
    const resolvedMime = requestedType === "image/jpeg" ? "image/jpeg" : "image/png";
    recordedEncodings.push({ mime: resolvedMime, width: this.width });
    const payloadSize = resolvedMime === "image/jpeg" ? 4_000 : this.width * options.pngCharsPerEdgePixel;
    return `data:${resolvedMime};base64,${"A".repeat(payloadSize)}`;
  });
  return recordedEncodings;
}

describe("Sovereign Agent Avatar Image Processing Suite", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([3, 20_000])("bounds a %i-byte unscaled fallback payload cleanly", async (byteCount) => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("unsupported format")));
    const extractionResult = await fileToAvatarDataUrl(
      new File([new Uint8Array(byteCount)], "avatar.png", { type: "image/png" }),
    );
    if (byteCount === 3) {
      expect(extractionResult.ok && extractionResult.dataUrl).toMatch(/^data:image\/png;base64,/u);
    } else {
      expect(extractionResult).toEqual({ ok: false, reason: "too-detailed" });
    }
  });

  it("rejects non-image arbitrary documents as unusable", async () => {
    const textDocument = new File(["not an image"], "notes.txt", { type: "text/plain" });
    await expect(fileToAvatarDataUrl(textDocument)).resolves.toEqual({
      ok: false,
      reason: "unusable",
    });
  });

  it.each([
    ["WebP", false, 1_000, true, "webp"],
    ["opaque JPEG fallback", true, 1_000, false, "jpeg"],
    ["transparent PNG downscaling", false, 300, false, "png"],
    ["oversized PNG fallback", false, 1_000, false, null],
  ] as const)(
    "bounds %s preserving transparency and adhering to character limits",
    async (_, isOpaque, densityFactor, supportsWebp, expectedMime) => {
      const capturedEncodings = configureMockCanvasPipeline({
        opaque: isOpaque,
        pngCharsPerEdgePixel: densityFactor,
        webp: supportsWebp,
      });
      const conversionResult = await fileToAvatarDataUrl(generateSyntheticPngFile());
      if (expectedMime === null) {
        expect(conversionResult).toEqual({ ok: false, reason: "too-detailed" });
      } else {
        expect(conversionResult.ok && conversionResult.dataUrl).toMatch(
          new RegExp(`^data:image/${expectedMime};base64,`, "u"),
        );
      }
      if (expectedMime === "png") {
        expect(capturedEncodings.some((item) => item.mime === "image/jpeg")).toBe(false);
        expect(capturedEncodings.at(-1)).toEqual({ mime: "image/png", width: 48 });
      }
    },
  );
});
