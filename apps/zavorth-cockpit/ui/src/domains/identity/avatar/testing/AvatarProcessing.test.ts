/* @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  processProfileAvatar,
  ProfileAvatarError,
} from "../AvatarProcessingService.ts";

function createMockAvatarImageFixture(
  rasterWidth: number,
  rasterHeight: number,
  outputBytes: Uint8Array<ArrayBuffer>,
) {
  class MockImageRaster {
    public decoding = "auto";
    public src = "";
    public naturalWidth = rasterWidth;
    public naturalHeight = rasterHeight;
    public decode = vi.fn(async () => undefined);
  }

  const disposeObjectUrl = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      public static override createObjectURL = vi.fn(() => "blob:sovereign-avatar");
      public static override revokeObjectURL = disposeObjectUrl;
    },
  );
  vi.stubGlobal("Image", MockImageRaster);

  const drawCanvasImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: drawCanvasImage,
  } as unknown as CanvasRenderingContext2D);

  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((receiver, mimeType) => {
    receiver(new Blob([outputBytes], { type: mimeType ?? "image/png" }));
  });

  return { MockImageRaster, drawCanvasImage, disposeObjectUrl };
}

describe("Sovereign Avatar Processing Domain Service", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("rejects unreasonable source files before browser image decoding", async () => {
    const oversizedFile = new File(
      [new Uint8Array(10 * 1024 * 1024 + 1)],
      "operator-avatar.png",
      { type: "image/png" },
    );

    await expect(processProfileAvatar(oversizedFile)).rejects.toMatchObject({
      code: "source-too-large",
    } satisfies Partial<ProfileAvatarError>);
  });

  it("enforces the encoded avatar hard cap through the upload surface", async () => {
    createMockAvatarImageFixture(256, 256, new Uint8Array(512 * 1024 + 1));

    const testFile = new File(["raw-binary-data"], "operator-avatar.png", { type: "image/png" });

    await expect(processProfileAvatar(testFile)).rejects.toMatchObject({
      code: "too-large",
    } satisfies Partial<ProfileAvatarError>);
  });

  it("center-crops without upscaling smaller uploads through the upload surface", async () => {
    const { MockImageRaster, drawCanvasImage } = createMockAvatarImageFixture(
      80,
      60,
      new Uint8Array([1]),
    );

    const testFile = new File(["raw-binary-data"], "operator-avatar.png", { type: "image/png" });
    await processProfileAvatar(testFile);

    expect(drawCanvasImage).toHaveBeenCalledWith(
      expect.any(MockImageRaster),
      10,
      0,
      60,
      60,
      0,
      0,
      60,
      60,
    );
  });

  it("decodes, downsizes, and encodes an uploaded image before the RPC payload", async () => {
    const { MockImageRaster, drawCanvasImage, disposeObjectUrl } = createMockAvatarImageFixture(
      1024,
      512,
      new Uint8Array([1, 2, 3]),
    );

    const testFile = new File(["raw-binary-data"], "operator-avatar.jpg", { type: "image/jpeg" });
    const processedResult = await processProfileAvatar(testFile);

    expect(drawCanvasImage).toHaveBeenCalledWith(
      expect.any(MockImageRaster),
      256,
      0,
      512,
      512,
      0,
      0,
      512,
      512,
    );
    expect(processedResult).toEqual({ mime: "image/png", avatarBase64: "AQID" });
    expect(disposeObjectUrl).toHaveBeenCalledWith("blob:sovereign-avatar");
  });
});
