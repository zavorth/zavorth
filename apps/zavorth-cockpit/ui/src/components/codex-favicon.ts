import { getCodex } from "./codex-dex.ts";
import { loadCodexImage } from "./codex-image.ts";

/** Favicons use collected looks; the identity picker can use the full catalog. */
export async function loadUnlockedCodexFavicon(
  paletteId: string,
): Promise<HTMLImageElement | null> {
  if (!getCodex().has(paletteId)) {
    return null;
  }
  const image = await loadCodexImage(paletteId);
  // Clearing the collection during decode must not revive an unavailable pick.
  return getCodex().has(paletteId) ? image : null;
}
