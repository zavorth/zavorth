import type { JSX as WebJSX } from "@solidjs/web";
import * as GlyphDomainModule from "../../../../../ui/src/domains/workboard/components/ZavorthWorkboardGlyph.tsx";

export type WorkboardBoardGlyphProps = GlyphDomainModule.SovereignBoardGlyphProps;

export const WorkboardBoardGlyph = (props: GlyphDomainModule.SovereignBoardGlyphProps): WebJSX.Element =>
  GlyphDomainModule.ZavorthWorkboardGlyph(props);
