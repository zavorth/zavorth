import { parsePrismBlockTree, type PrismBlockTreeDocument } from './prismBlockSchema';
import { translateA2uiToPrismTree } from './a2uiAdapter';
import { translateOpenUiToPrismTree } from './openuiAdapter';
import { translateAgUiEventToPrismTree, translateAgUiStreamToPrismTree } from './aguiAdapter';

export type GenerativeUiSourceFormat = 'prism' | 'a2ui' | 'openui' | 'agui';

export interface UnifiedPrismTranslationResult {
  readonly format: GenerativeUiSourceFormat;
  readonly document: PrismBlockTreeDocument;
}

/**
 * Sovereign PrismUI Adapter Registry:
 * Accepts native PrismUI, A2UI, OpenUI (JSON or streaming DSL), or AG-UI
 * (single event or event array) and normalizes everything into a single
 * `PrismBlockTreeDocument` rendered natively by PrismUI.
 */
export function translateAnyGenerativeUiToPrismTree(
  raw: unknown,
): UnifiedPrismTranslationResult | null {
  if (Array.isArray(raw)) {
    const aguiDoc = translateAgUiStreamToPrismTree(raw);
    if (aguiDoc && aguiDoc.blocks.length > 0) return { format: 'agui', document: aguiDoc };
    return null;
  }

  const nativeDoc = parsePrismBlockTree(raw);
  if (nativeDoc.blocks.length > 0) {
    return { format: 'prism', document: nativeDoc };
  }

  const aguiSingle = translateAgUiEventToPrismTree(raw);
  if (aguiSingle && aguiSingle.blocks.length > 0) {
    return { format: 'agui', document: aguiSingle };
  }

  const a2uiDoc = translateA2uiToPrismTree(raw);
  if (a2uiDoc && a2uiDoc.blocks.length > 0) {
    return { format: 'a2ui', document: a2uiDoc };
  }

  const openUiDoc = translateOpenUiToPrismTree(raw);
  if (openUiDoc && openUiDoc.blocks.length > 0) {
    return { format: 'openui', document: openUiDoc };
  }

  return null;
}
