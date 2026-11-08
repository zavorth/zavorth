import type { JSX } from "@solidjs/web";
import type { WorkboardBoardSummary } from "../../../../../extensions/workboard/browser/lib/workboard/types.ts";
import { AppearanceGlyph } from "../../../../../extensions/workboard/browser/components/host-components.tsx";

export interface SovereignBoardGlyphProps {
  board: Pick<WorkboardBoardSummary, "id" | "name" | "icon" | "color">;
  class?: string;
}

export function ZavorthWorkboardGlyph(props: SovereignBoardGlyphProps): JSX.Element {
  const hasVisualMarker = () => Boolean(props.board.icon?.trim() || props.board.color?.trim());

  return (
    <>
      {hasVisualMarker() ? (
        <AppearanceGlyph
          icon={props.board.icon ?? null}
          color={props.board.color ?? null}
          fallback=""
          class={["workboard-board-glyph", props.class]}
        />
      ) : null}
    </>
  );
}
