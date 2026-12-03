
/**
 * EN-first internal fallback dictionary for the studio surface. Keys are
 * gateway-Locales keys: runtime translations for 37+ languages are
 * supplied by the Locales pipeline (the `t` prop / window.ZavorthLocale) —
 * this map is only the English baseline used when the pipeline is
 * unavailable. No non-English fallback values live in code.
 */
const STUDIO_TRANSLATIONS_EN: Record<string, string> = {
  'studio.title': 'Zavorth Studio Workbench',
  'studio.tabs.editor': 'Code Editor',
  'studio.tabs.markdown': 'Live Markdown',
  'studio.tabs.diff': 'Diff Viewer',
  'studio.tabs.variants': 'Variants (3-Up)',
  'studio.tabs.tokens': 'Design Tokens',
  'studio.tabs.inspector': 'Inspector',
  'studio.tabs.critique': 'UI Critique',
  'studio.drawers.inspectorBtn': 'Inspect',
  'studio.drawers.critiqueBtn': 'Review',
  'studio.drawers.studioTools': 'Studio Tools',
  'studio.drawers.close': 'Close Drawer',
  'studio.drawers.toggleInspector': 'Toggle Element Inspector Drawer',
  'studio.drawers.toggleCritique': 'Toggle Accessibility Critique Drawer',
  'studio.artboard.layout1up': 'Focus 1-Up',
  'studio.artboard.layout3up': 'Comparative 3-Up',
  'studio.artboard.layoutGrid': 'Gallery Grid',
  'studio.artboard.zoomIn': 'Zoom In',
  'studio.artboard.zoomOut': 'Zoom Out',
  'studio.artboard.zoomReset': 'Reset Zoom (100%)',
  'studio.verifier.ready': 'Ready',
  'studio.composer.placeholder': 'Ask Zavorth to generate variants, adjust styles or critique the UI...',
  'studio.composer.send': 'Send Command',
  'studio.inspector.title': 'DOM Rail Element Inspector',
  'studio.inspector.activeSelector': 'Active Target Selector',
  'studio.inspector.activeProperties': 'Active Custom CSS Properties',
  'studio.inspector.contentTitle': 'Element Content',
  'studio.inspector.liveSync': 'Live Sync',
  'studio.inspector.textPlaceholder': 'Edit the text of the selected element...',
  'studio.inspector.typographyTitle': 'Typography',
  'studio.inspector.appearanceTitle': 'Colors & Border',
  'studio.inspector.spacingTitle': 'Spacing & Layout',
  'studio.critique.title': 'UI Critique & Quality Governance',
  'studio.critique.autoFix': 'Auto-Fix A11y (0 tokens)',
  'studio.critique.wcagStandard': 'WCAG 2.1 Level AA',
  'studio.critique.remediateAction': 'Auto-Fix Contrast & Targets',
  'studio.sidebar.critiqueTitle': 'Review & Quality',
  'studio.sidebar.autoFix': 'Auto-Fix',
  'studio.sidebar.inspectorTitle': 'Element Inspector',
  'studio.sidebar.activeSelector': 'Active Selector',
  'studio.assembly.creatingLayout': 'Creating layout...',
  'studio.assembly.applyingTokens': 'Applying tokens...',
  'studio.assembly.a11y': 'Validating accessibility...',
  'studio.assembly.ready': 'Done',
  'studio.element.heading': 'Heading',
  'studio.element.paragraph': 'Paragraph',
  'studio.element.button': 'Button',
  'studio.element.image': 'Image',
  'studio.element.text': 'Text',
  'studio.element.container': 'Container',
  'studio.element.generic': 'Element',
  'studio.malleable.title': 'Edit element',
  'studio.malleable.applying': 'Applying...',
  'studio.malleable.dragHint': 'Drag to reposition',
  'studio.malleable.resizeHint': 'Resize panel',
  'studio.malleable.escDiscard': 'Esc',
  'studio.microInput.title': 'Edit element',
  'studio.microInput.editElement': 'Edit element',
  'studio.microInput.edit': 'Edit',
  'studio.microInput.placeholder': 'What would you like to change?',
  'studio.microInput.apply': 'Apply',
  'studio.microInput.cancel': 'Cancel',
  'studio.microInput.escToClose': 'Esc to close',
  'studio.microInput.hint': 'Enter to apply · Esc to cancel',
  'studio.ghost.resolvingAst': 'Resolving AST node',
  'studio.ghost.calculatingMutation': 'Calculating mutation',
  'studio.ghost.syncingCrdt': 'Syncing CRDT tree',
  'studio.ghost.inspecting': 'Inspecting',
  'studio.ghost.inspectingElement': 'Inspecting element',
  'studio.ghost.applyingPatch': 'Applying patch',
  'studio.ghost.optimizingContrast': 'Optimizing WCAG contrast',
  'studio.ghost.reviewingStructure': 'Reviewing structure',
  'studio.ghost.rollback': 'Revert change',
  'studio.ghost.rollbackTitle': 'Revert intervention',
  'studio.viewMode.code': 'Code',
  'studio.viewMode.preview': 'Preview',
  'studio.viewMode.split': 'Split View',
  'studio.editor.syncSaved': 'Saved',
  'studio.editor.syncing': 'Syncing...',
};

/**
 * Portuguese studio copy. Only translated keys are listed here; the English
 * baseline fills the rest, so a partial locale never renders a raw key.
 */
const STUDIO_TRANSLATIONS_PT: Readonly<Record<string, string>> = {
  'studio.element.heading': 'Título',
  'studio.element.paragraph': 'Parágrafo',
  'studio.element.button': 'Botão',
  'studio.element.image': 'Imagem',
  'studio.element.text': 'Texto',
  'studio.element.container': 'Contêiner',
  'studio.element.generic': 'Elemento',
  'studio.malleable.title': 'Editar elemento',
  'studio.malleable.applying': 'Aplicando...',
  'studio.malleable.dragHint': 'Arraste para reposicionar',
  'studio.malleable.resizeHint': 'Redimensionar painel',
  'studio.microInput.title': 'Editar elemento',
  'studio.microInput.editElement': 'Editar elemento',
  'studio.microInput.edit': 'Editar',
  'studio.microInput.placeholder': 'O que você deseja alterar?',
  'studio.microInput.apply': 'Aplicar',
  'studio.microInput.cancel': 'Cancelar',
  'studio.microInput.escToClose': 'Esc para fechar',
  'studio.microInput.hint': 'Enter para confirmar · Esc para cancelar',
};

const STUDIO_TRANSLATIONS_BY_LANGUAGE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: STUDIO_TRANSLATIONS_EN,
  pt: STUDIO_TRANSLATIONS_PT,
};

/**
 * Resolves the studio copy for a BCP-47-ish tag. A regional tag resolves onto
 * its base language; unsupported languages fall back to the English baseline.
 */
export function resolveStudioTranslations(
  locale?: string | null,
): Readonly<Record<string, string>> {
  const tag = String(locale ?? '').trim().toLowerCase();
  const language = tag.split(/[-_]/)[0] ?? '';
  return STUDIO_TRANSLATIONS_BY_LANGUAGE[language] ?? STUDIO_TRANSLATIONS_EN;
}

export { STUDIO_TRANSLATIONS_EN };
