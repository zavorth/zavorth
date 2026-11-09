import { AVATAR_MAX_BYTES } from "../../../../../src/shared/avatar-limits.js";
import type { ApplicationConfigCapability } from "../../../app/config.ts";
import { readBlobAsDataUrl } from "../../../lib/blob-data-url.ts";
import { assertUploadsEnabled } from "../../../lib/uploads.ts";
import type { AvatarDataUrlResult } from "./AgentIdentityContracts.ts";

const TARGET_DIMENSION_PIXELS = 96;
const MAXIMUM_ENCODED_CHARACTER_BUDGET = 16_000;
const FALLBACK_PNG_DIMENSION_STEPS = [TARGET_DIMENSION_PIXELS, 64, 48] as const;

const REJECTION_RESULT_UNUSABLE: AvatarDataUrlResult = { ok: false, reason: "unusable" };
const REJECTION_RESULT_OVERSIZED: AvatarDataUrlResult = { ok: false, reason: "too-detailed" };

function verifyPayloadBudget(serializedDataUrl: string | null): AvatarDataUrlResult {
  if (!serializedDataUrl) {
    return REJECTION_RESULT_UNUSABLE;
  }
  return serializedDataUrl.length <= MAXIMUM_ENCODED_CHARACTER_BUDGET
    ? { ok: true, dataUrl: serializedDataUrl }
    : REJECTION_RESULT_OVERSIZED;
}

function convertBlobDirectly(
  targetFile: File,
  configCapability?: ApplicationConfigCapability,
): Promise<AvatarDataUrlResult> {
  assertUploadsEnabled(configCapability);
  return readBlobAsDataUrl(targetFile).then(
    (encoded) => verifyPayloadBudget(encoded),
    () => REJECTION_RESULT_UNUSABLE,
  );
}

function satisfiesFormatBudget(dataUrlPayload: string, mimeSubtype: "image/jpeg" | "image/png"): boolean {
  return dataUrlPayload.startsWith(`data:${mimeSubtype}`) &&
    dataUrlPayload.length <= MAXIMUM_ENCODED_CHARACTER_BUDGET;
}

function inspectCanvasAlphaCoverage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  const pixelBuffer = ctx.getImageData(0, 0, width, height).data;
  const pixelTotal = pixelBuffer.length;
  for (let channelIndex = 3; channelIndex < pixelTotal; channelIndex += 4) {
    if (pixelBuffer[channelIndex] !== 255) {
      return false;
    }
  }
  return true;
}

export async function fileToAvatarDataUrl(
  imageSourceFile: File,
  configCapability?: ApplicationConfigCapability,
): Promise<AvatarDataUrlResult> {
  assertUploadsEnabled(configCapability);
  if (!imageSourceFile.type.startsWith("image/") || imageSourceFile.size > AVATAR_MAX_BYTES) {
    return REJECTION_RESULT_UNUSABLE;
  }
  try {
    const rasterBitmap = await createImageBitmap(imageSourceFile);
    try {
      const scaledResult = imageToAvatarDataUrl(rasterBitmap, rasterBitmap.width, rasterBitmap.height);
      if (scaledResult.ok || scaledResult.reason === "too-detailed") {
        return scaledResult;
      }
      return await convertBlobDirectly(imageSourceFile, configCapability);
    } finally {
      rasterBitmap.close();
    }
  } catch {
    return convertBlobDirectly(imageSourceFile, configCapability);
  }
}

export function imageToAvatarDataUrl(
  graphicSource: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
): AvatarDataUrlResult {
  const memoryCanvas = document.createElement("canvas");
  const renderContext = memoryCanvas.getContext("2d");
  if (!renderContext) {
    return REJECTION_RESULT_UNUSABLE;
  }

  const applyRasterScale = (boundaryLimit: number) => {
    const scaleFactor = Math.min(1, boundaryLimit / Math.max(sourceWidth, sourceHeight));
    memoryCanvas.width = Math.max(1, Math.round(sourceWidth * scaleFactor));
    memoryCanvas.height = Math.max(1, Math.round(sourceHeight * scaleFactor));
    renderContext.clearRect(0, 0, memoryCanvas.width, memoryCanvas.height);
    renderContext.drawImage(graphicSource, 0, 0, memoryCanvas.width, memoryCanvas.height);
  };

  applyRasterScale(TARGET_DIMENSION_PIXELS);
  const webpEncoded = memoryCanvas.toDataURL("image/webp", 0.8);
  if (webpEncoded.startsWith("data:image/webp")) {
    return verifyPayloadBudget(webpEncoded);
  }

  if (inspectCanvasAlphaCoverage(renderContext, memoryCanvas.width, memoryCanvas.height)) {
    const jpegEncoded = memoryCanvas.toDataURL("image/jpeg", 0.85);
    if (satisfiesFormatBudget(jpegEncoded, "image/jpeg")) {
      return { ok: true, dataUrl: jpegEncoded };
    }
  }

  for (const stepSize of FALLBACK_PNG_DIMENSION_STEPS) {
    applyRasterScale(stepSize);
    const pngEncoded = memoryCanvas.toDataURL("image/png");
    if (satisfiesFormatBudget(pngEncoded, "image/png")) {
      return { ok: true, dataUrl: pngEncoded };
    }
  }

  return REJECTION_RESULT_OVERSIZED;
}

export async function svgToAvatarDataUrl(vectorSvgMarkup: string): Promise<AvatarDataUrlResult> {
  const domImage = new Image();
  domImage.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(vectorSvgMarkup)}`;
  await domImage.decode();
  return imageToAvatarDataUrl(domImage, domImage.naturalWidth, domImage.naturalHeight);
}

export const convertSvgToPngDataUrl = svgToAvatarDataUrl;
