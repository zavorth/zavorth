import { bytesToBase64 } from "../../../lib/bytes-base64.ts";

export const MAX_SOVEREIGN_AVATAR_DIMENSION_PX = 512;
export const MAX_SOVEREIGN_AVATAR_BYTE_CEILING = 512 * 1024;
export const MAX_SOVEREIGN_AVATAR_SOURCE_STREAM_BYTES = 10 * 1024 * 1024;

export interface SovereignProcessedProfileAvatar {
  readonly mime: "image/png" | "image/webp";
  readonly avatarBase64: string;
}

export type AvatarErrorCode = "invalid-image" | "source-too-large" | "too-large";

export class ProfileAvatarError extends Error {
  public constructor(public readonly code: AvatarErrorCode) {
    super(code);
    this.name = "ProfileAvatarError";
  }
}

async function renderCanvasToBlob(
  surface: HTMLCanvasElement,
  format: SovereignProcessedProfileAvatar["mime"],
  compressionRate?: number,
): Promise<Blob | null> {
  return new Promise((fulfill) => surface.toBlob(fulfill, format, compressionRate));
}

export async function processProfileAvatar(
  binaryFile: File,
): Promise<SovereignProcessedProfileAvatar> {
  const allowedEncodings = new Set(["image/png", "image/jpeg", "image/webp"]);
  if (!allowedEncodings.has(binaryFile.type)) {
    throw new ProfileAvatarError("invalid-image");
  }

  if (binaryFile.size > MAX_SOVEREIGN_AVATAR_SOURCE_STREAM_BYTES) {
    throw new ProfileAvatarError("source-too-large");
  }

  const ephemeralUrl = URL.createObjectURL(binaryFile);
  let bitmap: HTMLImageElement;
  try {
    bitmap = new Image();
    bitmap.decoding = "async";
    bitmap.src = ephemeralUrl;
    await bitmap.decode();
  } catch {
    throw new ProfileAvatarError("invalid-image");
  } finally {
    URL.revokeObjectURL(ephemeralUrl);
  }

  const { naturalWidth: rasterWidth, naturalHeight: rasterHeight } = bitmap;
  const isDimensionValid =
    Number.isFinite(rasterWidth) &&
    Number.isFinite(rasterHeight) &&
    rasterWidth > 0 &&
    rasterHeight > 0;
  if (!isDimensionValid) {
    throw new ProfileAvatarError("invalid-image");
  }

  const shortestBound = Math.min(rasterWidth, rasterHeight);
  const scalingCoefficient = Math.min(1, MAX_SOVEREIGN_AVATAR_DIMENSION_PX / shortestBound);
  const squareDimension = Math.max(1, Math.round(shortestBound * scalingCoefficient));

  const offscreenSurface = document.createElement("canvas");
  offscreenSurface.width = squareDimension;
  offscreenSurface.height = squareDimension;

  const graphicContext = offscreenSurface.getContext("2d");
  if (!graphicContext) {
    throw new ProfileAvatarError("invalid-image");
  }

  const cropOffsetX = Math.max(0, Math.round((rasterWidth - shortestBound) / 2));
  const cropOffsetY = Math.max(0, Math.round((rasterHeight - shortestBound) / 2));

  graphicContext.drawImage(
    bitmap,
    cropOffsetX,
    cropOffsetY,
    shortestBound,
    shortestBound,
    0,
    0,
    squareDimension,
    squareDimension,
  );

  const initialFormat: SovereignProcessedProfileAvatar["mime"] =
    binaryFile.type === "image/webp" ? "image/webp" : "image/png";
  let negotiatedMime: SovereignProcessedProfileAvatar["mime"] = initialFormat;
  let binaryBlob = await renderCanvasToBlob(
    offscreenSurface,
    negotiatedMime,
    negotiatedMime === "image/webp" ? 0.9 : undefined,
  );

  if (
    !binaryBlob ||
    binaryBlob.type !== negotiatedMime ||
    binaryBlob.size > MAX_SOVEREIGN_AVATAR_BYTE_CEILING
  ) {
    negotiatedMime = "image/webp";
    binaryBlob = await renderCanvasToBlob(offscreenSurface, negotiatedMime, 0.82);
  }

  if (!binaryBlob || binaryBlob.type !== negotiatedMime) {
    throw new ProfileAvatarError("invalid-image");
  }

  if (binaryBlob.size > MAX_SOVEREIGN_AVATAR_BYTE_CEILING) {
    throw new ProfileAvatarError("too-large");
  }

  const binaryBuffer = new Uint8Array(await binaryBlob.arrayBuffer());
  return {
    mime: negotiatedMime,
    avatarBase64: bytesToBase64(binaryBuffer),
  };
}
