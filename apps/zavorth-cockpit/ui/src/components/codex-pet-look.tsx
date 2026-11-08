import { renderSolidSnapshot } from "../lib/reactive/detached-root.ts";
import { CodexSvg, type CodexSvgProps } from "./codex-pet-artwork.tsx";
import type { CodexPetLook } from "./codex-pet-contract.ts";

export function renderCodexSvg(
  look: CodexPetLook,
  options: Omit<CodexSvgProps, "look"> = {},
) {
  return renderSolidSnapshot(() => <CodexSvg look={look} {...options} />);
}
