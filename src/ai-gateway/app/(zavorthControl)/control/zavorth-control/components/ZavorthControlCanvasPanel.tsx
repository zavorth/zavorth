import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ZavorthControlDiffViewer } from './ZavorthControlDiffViewer.js';
import { ZavorthControlCodeBlock } from './ZavorthControlCodeBlock.js';
import {
  ZavorthControlArtifactsDrawer,
  type SessionArtifactItem,
} from './ZavorthControlArtifactsDrawer.js';
import {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
} from './ZavorthGhostCursor.js';
import { ZavorthStitchMeshBackground } from './ZavorthStitchMeshBackground.js';
import {
  RemoteOperatorCursors,
  type RemoteOperatorCursorState,
} from './RemoteOperatorCursor.js';
import { ZavorthControlTerminal } from './ZavorthControlTerminal.js';
import {
  ZavorthMalleableElementEditor,
  type CanvasTransformMatrix,
  type SelectedNodeTarget,
} from '../../../../../../domain/surface/presentation/components/ZavorthMalleableElementEditor.js';
import {
  CodeSyncGate,
  CanvasPreviewRegistry,
  createCanvasRuntimeBridgeScript,
  type CanvasConsoleEntry,
  type CanvasPreviewArtifact,
  type CanvasPreviewRenderResult,
  type CanvasRuntimeTelemetryBridge,
} from '../../../../../../domain/surface/canvas/index.js';
import { getCanvasPreviewRegistry } from '../../../../../../services/canvas/CanvasPreviewRegistryService.js';
import {
  useCanvasRuntimeController,
} from '../../../../../../domain/surface/canvas/presentation/hooks/useCanvasRuntimeController.js';
import { HttpCanvasCodeRepairAdapter } from './CanvasCodeHealHttpAdapter.js';
import {
  requestEditorCodeHeal,
  type CanvasEditorCodeHealInput,
  type CanvasEditorCodeHealResult,
} from '../../../../../../domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';
import {
  resolveCanvasLocaleFromCatalog,
} from '../../../../../../domain/surface/canvas/presentation/canvasLocaleCatalog.js';
import {
  CanvasRuntimeUxOverlay,
} from '../../../../../../domain/surface/canvas/presentation/components/CanvasRuntimeUxOverlay.js';
import { FileIcon } from './widgets/canvasStudioIcons.js';
import { STUDIO_TRANSLATIONS_EN } from './widgets/canvasStudioI18n.js';
import {
  WidgetInspectorDrawer,
  WidgetInspectorSheet,
  WidgetInspectorTab,
} from './widgets/WidgetInspector.js';
import { WidgetCritiqueDrawer, WidgetCritiqueTab } from './widgets/WidgetCritique.js';
import { WidgetCodeEditorTab } from './widgets/WidgetCodeEditorTab.js';
import { normalizeTabKind, normalizeSplitRatio } from './widgets/canvasPanelShared.js';
import { injectCanvasTelemetryAgent } from './widgets/canvasTelemetryAgent.js';
import { WidgetLogsTab } from './widgets/WidgetLogsTab.js';
import { WidgetMarkdownTab } from './widgets/WidgetMarkdownTab.js';
import { WidgetNodeMapTab } from './widgets/WidgetNodeMapTab.js';
import { WidgetTokensTab } from './widgets/WidgetTokensTab.js';
import { WidgetDesignPins, getFriendlyElementLabel } from './widgets/WidgetDesignPins.js';
import { WidgetStudioSidebar } from './widgets/WidgetStudioSidebar.js';
import { WidgetVariantsTab } from './widgets/WidgetVariantsTab.js';
import { WidgetBottomDock, WidgetToolDock, WidgetZoomToolbar } from './widgets/WidgetCanvasChrome.js';
import { WidgetDocBar, WidgetStudioHeader } from './widgets/WidgetStudioHeader.js';
import { WidgetArtifactsTab, WidgetDiffTab } from './widgets/WidgetStaticTabs.js';
import type {
  CanvasActiveDocument,
  CanvasCritiqueReport,
  CanvasDesignPin,
  CanvasEntity,
  CanvasEntityPosition,
  CanvasFontKey,
  CanvasInspectedElement,
  CanvasInteractionMode,
  CanvasLogItem,
  CanvasPreviewStatus,
  CanvasTabId,
  CanvasTabKind,
  CanvasThemeKey,
  CanvasVariantItem,
  CanvasViewMode,
  CanvasWorkspaceSnapshot,
  ZavorthControlCanvasPanelProps,
} from './widgets/canvasPanelTypes.js';

export {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
  ZavorthControlTerminal,
  RemoteOperatorCursors,
  type RemoteOperatorCursorState,
  ZavorthMalleableElementEditor,
  type CanvasTransformMatrix,
  type SelectedNodeTarget,
};

export type {
  CanvasDesignPinStatus,
  CanvasDesignPin,
  CanvasTabKind,
  CanvasTabId,
  CanvasViewMode,
  CanvasInteractionMode,
  CanvasPreviewStatus,
  CanvasThemeKey,
  CanvasFontKey,
  CanvasVariantItem,
  CanvasCritiqueIssue,
  CanvasCritiqueReport,
  CanvasInspectedElement,
  CanvasActiveDocument,
  CanvasLogItem,
  CanvasEntityPosition,
  CanvasSourceRef,
  CanvasAttachment,
  CanvasEntity,
  CanvasLock,
  CanvasWorkspaceDiagram,
  CanvasWorkspaceSnapshot,
  CanvasPanelProps,
  ZavorthControlCanvasPanelProps,
} from './widgets/canvasPanelTypes.js';





export { injectCanvasTelemetryAgent } from './widgets/canvasTelemetryAgent.js';



/**
 * ZavorthControlCanvasPanel Component
 * Interactive split-screen canvas workspace with 6 tab modes.
 */


export function ZavorthControlCanvasPanel({
  initialViewportDevice = 'desktop',
  initialSidebarTab,
  initialTab = initialSidebarTab ? 'variants' : 'editor',
  activeTab: controlledTab,
  activeSessionId,
  codeContent: controlledCodeContent,
  codeLanguage = 'typescript',
  markdownContent: controlledMarkdownContent,
  diffOriginal,
  diffModified,
  diffFilename,
  diffText,
  patchText,
  splitRatio: controlledSplitRatio = 0.5,
  isFullScreen = false,
  viewMode: controlledViewMode = 'split',
  documents = [],
  activeDocument: controlledActiveDoc,
  activeDocumentId: controlledActiveDocId,
  snapshot,
  artifacts = [],
  logs = [],
  currentUser = 'operator',
  readOnly = false,
  isOpen = true,
  onCodeChange,
  onMarkdownChange,
  onApplyDiff,
  onClose,
  onTabChange,
  onSplitRatioChange,
  onViewModeChange,
  onSelectDocument,
  onCloseDocument,
  onDocumentContentChange,
  onExecuteCode,
  onAcceptHunk,
  onRejectHunk,
  onAcceptAllHunks,
  onRejectAllHunks,
  onSaveLayout,
  onAcquireLock,
  onReleaseLock,
  onApprovePlan,
  onDownloadArtifact,
  onExport,
  previewUrl,
  designMode = 'draft',
  variants = [],
  activeVariantId,
  artboardLayout: controlledArtboardLayout,
  onArtboardLayoutChange,
  zoom: controlledZoom,
  onZoomChange,
  tokens = {},
  critique,
  inspectedElement,
  onSelectVariant,
  onAutoFixA11y,
  onDesignModeChange,
  onPromptSubmit,
  verifierStatus,
  verifierLabel,
  activeRound,
  isGenerating = false,
  ghostCursor,
  remoteCursors = [],
  isInspectorDrawerOpen: controlledInspectorDrawerOpen,
  onToggleInspectorDrawer,
  isCritiqueDrawerOpen: controlledCritiqueDrawerOpen,
  onToggleCritiqueDrawer,
  t: customT,
  pins: controlledPins,
  onAddPin,
  onCommitMicroInput,
  onDeletePin,
  onApplyPin,
  onRevertPin,
  isCommentMode: controlledCommentMode,
  onToggleCommentMode,
  isMicroInputOpen: controlledMicroInputOpen,
  onToggleMicroInput,
  onClearSelection,
  codeSyncDelayMs,
  renderPreviewStatus,
  onPreviewStatusChange,
  locale,
  // Accepted for composition-root wiring only; the controller attachment is
  // owned by the runtime bridge lane.
  runtimeBridge,
}: ZavorthControlCanvasPanelProps) {
  const t = useCallback(
    (key: string, fallback: string): string => {
      if (typeof customT === 'function') {
        return customT(key, fallback);
      }
      const internal = STUDIO_TRANSLATIONS_EN[key];
      if (internal) return internal;
      if (typeof window !== 'undefined') {
        const windowI18n = (window as unknown as { ZavorthLocale?: { t?: (k: string) => string } }).ZavorthLocale;
        if (typeof windowI18n?.t === 'function') {
          const translated = windowI18n.t(key);
          if (translated && translated !== key) return translated;
        }
      }
      return fallback;
    },
    [customT],
  );

  // Tabs State
  const [internalTab, setInternalTab] = useState<CanvasTabKind>(normalizeTabKind(controlledTab || initialTab));
  const currentTab = normalizeTabKind(controlledTab || internalTab);

  const resolvedVariants: CanvasVariantItem[] = useMemo(() => {
    if (variants && variants.length > 0) return variants.slice(0, 3);
    return [
      {
        id: 'var-alpha',
        label: 'Variant A — Core Layout',
        previewUrl: previewUrl || null,
        round: 1,
        promptTokens: 420,
        completionTokens: 890,
        estimatedCostUsd: 0.012,
        status: 'ready',
        summary: 'Standard layout matching brief tokens',
      },
      {
        id: 'var-beta',
        label: 'Variant B — Bold Modern',
        previewUrl: previewUrl ? `${previewUrl}${previewUrl.includes('?') ? '&' : '?'}v=b` : null,
        round: 1,
        promptTokens: 450,
        completionTokens: 910,
        estimatedCostUsd: 0.013,
        status: 'ready',
        summary: 'Elevated contrast with energetic accents',
      },
      {
        id: 'var-gamma',
        label: 'Variant C — Minimalist Editorial',
        previewUrl: previewUrl ? `${previewUrl}${previewUrl.includes('?') ? '&' : '?'}v=c` : null,
        round: 1,
        promptTokens: 410,
        completionTokens: 860,
        estimatedCostUsd: 0.011,
        status: 'ready',
        summary: 'Sparse typography-focused presentation',
      },
    ];
  }, [variants, previewUrl]);

  // Dynamic local fallbacks for bidirectional studio actions
  const [localActiveVariantId, setLocalActiveVariantId] = useState<string | null>(null);
  const effectiveActiveVariantId = activeVariantId ?? localActiveVariantId ?? resolvedVariants[0]?.id;

  const [internalArtboardLayout, setInternalArtboardLayout] = useState<'1-up' | '3-up' | 'grid'>(
    initialViewportDevice === 'mobile' ? '1-up' : '3-up'
  );
  const effectiveArtboardLayout = controlledArtboardLayout || internalArtboardLayout;

  const [internalZoom, setInternalZoom] = useState<number>(1.0);
  const effectiveZoom = controlledZoom !== undefined ? controlledZoom : internalZoom;
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleZoomIn = useCallback(() => {
    const next = Math.min(2.0, Math.round((effectiveZoom + 0.1) * 10) / 10);
    setInternalZoom(next);
    onZoomChange?.(next);
  }, [effectiveZoom, onZoomChange]);

  const handleZoomOut = useCallback(() => {
    const next = Math.max(0.5, Math.round((effectiveZoom - 0.1) * 10) / 10);
    setInternalZoom(next);
    onZoomChange?.(next);
  }, [effectiveZoom, onZoomChange]);

  const handleZoomReset = useCallback(() => {
    setInternalZoom(1.0);
    onZoomChange?.(1.0);
  }, [onZoomChange]);

  const handleArtboardLayoutChange = useCallback((layout: '1-up' | '3-up' | 'grid') => {
    setInternalArtboardLayout(layout);
    onArtboardLayoutChange?.(layout);
  }, [onArtboardLayoutChange]);

  const [canvasTool, setCanvasTool] = useState<CanvasInteractionMode>('select');
  const previousToolRef = useRef<CanvasInteractionMode>('select');
  const isSpacePressedRef = useRef(false);

  // Global CAD / Figma / Stitch shortcuts: V (Pointer), F (Frame), H (Hand), Spacebar hold to Pan
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isTyping =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable);
      if (isTyping) return;

      if (e.code === 'Space' && !e.repeat && !isSpacePressedRef.current) {
        isSpacePressedRef.current = true;
        previousToolRef.current = canvasTool;
        setCanvasTool('pan');
        e.preventDefault();
        return;
      }

      if (e.key === 'v' || e.key === 'V') {
        setCanvasTool('select');
      } else if (e.key === 'f' || e.key === 'F') {
        setCanvasTool('frame');
      } else if (e.key === 'h' || e.key === 'H') {
        setCanvasTool('pan');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && isSpacePressedRef.current) {
        isSpacePressedRef.current = false;
        setCanvasTool(previousToolRef.current);
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [canvasTool]);
  const [isSubmittingPrompt, setIsSubmittingPrompt] = useState(false);

  const [localInspectorDrawerOpen, setLocalInspectorDrawerOpen] = useState(false);
  const effectiveInspectorDrawerOpen = controlledInspectorDrawerOpen ?? localInspectorDrawerOpen;

  const [localCritiqueDrawerOpen, setLocalCritiqueDrawerOpen] = useState(false);
  const effectiveCritiqueDrawerOpen = controlledCritiqueDrawerOpen ?? localCritiqueDrawerOpen;

  const toggleInspectorDrawer = useCallback(() => {
    const next = !effectiveInspectorDrawerOpen;
    setLocalInspectorDrawerOpen(next);
    onToggleInspectorDrawer?.(next);
  }, [effectiveInspectorDrawerOpen, onToggleInspectorDrawer]);

  const toggleCritiqueDrawer = useCallback(() => {
    const next = !effectiveCritiqueDrawerOpen;
    setLocalCritiqueDrawerOpen(next);
    onToggleCritiqueDrawer?.(next);
  }, [effectiveCritiqueDrawerOpen, onToggleCritiqueDrawer]);

  const [internalPins, setInternalPins] = useState<CanvasDesignPin[]>([]);
  const effectivePins = controlledPins ?? internalPins;

  const [inspectedSelection, setInspectedSelection] = useState<CanvasInspectedElement | null>(null);
  const effectiveInspectedElement = inspectedElement ?? inspectedSelection;
  const [inspectedText, setInspectedText] = useState<string>('Living Architecture Preview');
  const [copiedCss, setCopiedCss] = useState<boolean>(false);

  useEffect(() => {
    if (effectiveInspectedElement?.text) {
      setInspectedText(effectiveInspectedElement.text);
    }
  }, [effectiveInspectedElement?.text]);

  const handleUpdateInspectedText = useCallback((newText: string) => {
    setInspectedText(newText);
    if (typeof window !== 'undefined') {
      const payload = {
        type: 'zavorth:design:direct-edit',
        selector: effectiveInspectedElement?.selector,
        stableId: effectiveInspectedElement?.stableId,
        newText,
      };
      window.postMessage(payload, '*');
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach((ifr) => {
        try {
          ifr.contentWindow?.postMessage(payload, '*');
        } catch {
          // cross-origin safe
        }
      });
    }
  }, [effectiveInspectedElement?.selector, effectiveInspectedElement?.stableId]);

  const handleCopyElementCss = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      const selector = effectiveInspectedElement?.selector || 'main > header > h1';
      const styles = effectiveInspectedElement?.styles || {
        color: 'var(--zv-color-primary, #00e88f)',
        'font-size': '2.25rem',
        'font-weight': '700',
        'line-height': '1.25',
        'margin-bottom': '1rem',
      };
      const cssString = `${selector} {\n` +
        Object.entries(styles)
          .map(([k, v]) => `  ${k}: ${v};`)
          .join('\n') +
        '\n}';
      void navigator.clipboard.writeText(cssString);
      setCopiedCss(true);
      setTimeout(() => setCopiedCss(false), 2000);
    }
  }, [effectiveInspectedElement]);

  const [internalMicroInputOpen, setInternalMicroInputOpen] = useState<boolean>(false);
  const isMicroInputOpen = controlledMicroInputOpen !== undefined ? controlledMicroInputOpen : internalMicroInputOpen;
  const [microInputText, setMicroInputText] = useState<string>('');

  const setIsMicroInputOpen = useCallback(
    (open: boolean) => {
      if (onToggleMicroInput) {
        onToggleMicroInput(open);
      } else {
        setInternalMicroInputOpen(open);
      }
    },
    [onToggleMicroInput],
  );

  const prevSelectedNodeRef = useRef<string | null>(null);
  const currentNodeKey = effectiveInspectedElement
    ? (effectiveInspectedElement.stableId || effectiveInspectedElement.selector || effectiveInspectedElement.tag || 'selected')
    : null;

  useEffect(() => {
    if (prevSelectedNodeRef.current !== currentNodeKey) {
      setIsMicroInputOpen(false);
      setMicroInputText('');
      prevSelectedNodeRef.current = currentNodeKey;
    }
  }, [currentNodeKey, setIsMicroInputOpen]);

  const [internalCommentMode, setInternalCommentMode] = useState<boolean>(false);
  const isCommentModeActive = controlledCommentMode !== undefined ? controlledCommentMode : internalCommentMode;

  const [pendingPin, setPendingPin] = useState<{ xPercent: number; yPercent: number; number: number } | null>(null);
  const [pendingCommentText, setPendingCommentText] = useState('');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const toggleCommentMode = useCallback(() => {
    const next = !isCommentModeActive;
    if (onToggleCommentMode) {
      onToggleCommentMode(next);
    } else {
      setInternalCommentMode(next);
    }
    if (!next) {
      setPendingPin(null);
      setSelectedPinId(null);
    }
  }, [isCommentModeActive, onToggleCommentMode]);

  const handleMockupClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isCommentModeActive) return;
      const target = e.target as HTMLElement;
      if (target.closest('.zv-design-pin-marker') || target.closest('.zv-linear-comment-popover')) {
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const rawX = ((e.clientX - rect.left) / rect.width) * 100;
      const rawY = ((e.clientY - rect.top) / rect.height) * 100;
      const xPercent = Math.max(2, Math.min(98, Math.round(rawX * 10) / 10));
      const yPercent = Math.max(2, Math.min(98, Math.round(rawY * 10) / 10));
      setPendingPin({
        xPercent,
        yPercent,
        number: effectivePins.length + 1,
      });
      setPendingCommentText('');
      setSelectedPinId(null);
    },
    [isCommentModeActive, effectivePins.length]
  );

  const handleCreatePin = useCallback(async () => {
    if (!pendingPin || !pendingCommentText.trim()) return;
    const targetComp = effectiveInspectedElement?.tag
      ? `<${effectiveInspectedElement.tag.toLowerCase()}>`
      : (effectiveInspectedElement?.stableId || null);
    const targetSel = effectiveInspectedElement?.selector || null;
    const targetFl = diffFilename || 'src/components/CanvasPreview.tsx';

    const newPin: CanvasDesignPin = {
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      number: pendingPin.number,
      xPercent: pendingPin.xPercent,
      yPercent: pendingPin.yPercent,
      body: pendingCommentText.trim(),
      author: currentUser || 'Operator',
      createdAt: new Date().toISOString(),
      status: 'open',
      targetComponent: targetComp,
      targetSelector: targetSel,
      targetFile: targetFl,
    };
    if (onAddPin) {
      await onAddPin(newPin);
    } else {
      setInternalPins((prev) => [...prev, newPin]);
    }
    setPendingPin(null);
    setPendingCommentText('');
  }, [pendingPin, pendingCommentText, currentUser, onAddPin, effectiveInspectedElement, diffFilename]);

  const handleCommitMicroInput = useCallback(
    async (text: string) => {
      if (!text.trim() || !effectiveInspectedElement) return;

      const targetComp = effectiveInspectedElement?.tag
        ? `<${effectiveInspectedElement.tag.toLowerCase()}>`
        : (effectiveInspectedElement?.stableId || null);
      const targetSel = effectiveInspectedElement?.selector || null;
      const targetFl = diffFilename || 'src/components/CanvasPreview.tsx';

      // Anchor pin cleanly at the top-left corner of the target node (Linear / Figma standard)
      const xPercent = effectiveInspectedElement.dimensions?.x !== undefined
        ? Math.max(2, Math.min(98, Math.round((effectiveInspectedElement.dimensions.x / 800) * 100)))
        : 6;
      const yPercent = effectiveInspectedElement.dimensions?.y !== undefined
        ? Math.max(2, Math.min(98, Math.round((effectiveInspectedElement.dimensions.y / 600) * 100)))
        : 16;

      const newPin: CanvasDesignPin = {
        id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        number: effectivePins.length + 1,
        xPercent,
        yPercent,
        body: text.trim(),
        author: currentUser || 'Operator',
        createdAt: new Date().toISOString(),
        status: 'open',
        targetComponent: targetComp,
        targetSelector: targetSel,
        targetFile: targetFl,
      };

      if (onCommitMicroInput) {
        await onCommitMicroInput(newPin);
      } else if (onAddPin) {
        await onAddPin(newPin);
      } else {
        setInternalPins((prev) => [...prev, newPin]);
      }

      setIsMicroInputOpen(false);
      setMicroInputText('');
    },
    [effectiveInspectedElement, diffFilename, effectivePins.length, currentUser, onCommitMicroInput, onAddPin, setIsMicroInputOpen],
  );

  const handleDeletePin = useCallback(
    async (pinId: string) => {
      if (onDeletePin) {
        await onDeletePin(pinId);
      } else {
        setInternalPins((prev) => prev.filter((p) => p.id !== pinId));
      }
      if (selectedPinId === pinId) {
        setSelectedPinId(null);
      }
    },
    [onDeletePin, selectedPinId]
  );

  const [applyingPinId, setApplyingPinId] = useState<string | null>(null);

  const handleApplyPin = useCallback(
    async (pinId: string) => {
      if (applyingPinId) return;
      setApplyingPinId(pinId);
      try {
        if (onApplyPin) {
          await onApplyPin(pinId);
        } else {
          setInternalPins((prev) =>
            prev.map((p) =>
              p.id === pinId
                ? {
                    ...p,
                    status: 'applied',
                    diffHash: 'a1b2c3d',
                    diffSummary: 'Adjusted visual styling and typography tokens',
                  }
                : p,
            ),
          );
        }
      } catch (err) {
        console.error('[ZavorthControlCanvasPanel] Failed to apply pin mutation:', err);
      } finally {
        setApplyingPinId(null);
      }
    },
    [applyingPinId, onApplyPin],
  );

  const handleRevertPin = useCallback(
    async (pinId: string) => {
      if (applyingPinId) return;
      setApplyingPinId(pinId);
      try {
        if (onRevertPin) {
          await onRevertPin(pinId);
        } else {
          setInternalPins((prev) =>
            prev.map((p) => (p.id === pinId ? { ...p, status: 'reverted' } : p)),
          );
        }
      } catch (err) {
        console.error('[ZavorthControlCanvasPanel] Failed to revert pin mutation:', err);
      } finally {
        setApplyingPinId(null);
      }
    },
    [applyingPinId, onRevertPin],
  );

  const transformMatrix: CanvasTransformMatrix = useMemo(
    () => ({
      panX: panOffset.x,
      panY: panOffset.y,
      zoom: effectiveZoom,
    }),
    [panOffset.x, panOffset.y, effectiveZoom],
  );

  const selectedTarget: SelectedNodeTarget | null = useMemo(() => {
    if (!effectiveInspectedElement) return null;
    const label = getFriendlyElementLabel(effectiveInspectedElement.tag, effectiveInspectedElement.stableId ?? undefined, t);
    const width = effectiveInspectedElement.dimensions?.width ?? 280;
    const height = effectiveInspectedElement.dimensions?.height ?? 44;
    const x = effectiveInspectedElement.dimensions?.x ?? 24;
    const y = effectiveInspectedElement.dimensions?.y ?? 48;
    return {
      id: effectiveInspectedElement.stableId ?? effectiveInspectedElement.selector,
      label,
      dimensions: `${width} × ${height}`,
      initialValue: microInputText || effectiveInspectedElement.text || '',
      rect: { x, y, width, height },
    };
  }, [effectiveInspectedElement, microInputText, t]);

  /**
   * Pins layer render factory. The presentation lives in WidgetDesignPins;
   * the panel keeps every pin/selection state and handler. Reused as a
   * single ReactNode (pinsLayer prop) by the variants workbench — only one
   * artboard branch renders at a time.
   */
  const renderPinsLayer = () => (
    <WidgetDesignPins
      t={t}
      effectivePins={effectivePins}
      pendingPin={pendingPin}
      pendingCommentText={pendingCommentText}
      selectedPinId={selectedPinId}
      applyingPinId={applyingPinId}
      effectiveInspectedElement={effectiveInspectedElement}
      isMicroInputOpen={isMicroInputOpen}
      selectedTarget={selectedTarget}
      transformMatrix={transformMatrix}
      ghostCursor={ghostCursor}
      handleCreatePin={handleCreatePin}
      handleApplyPin={handleApplyPin}
      handleRevertPin={handleRevertPin}
      handleDeletePin={handleDeletePin}
      handleCommitMicroInput={handleCommitMicroInput}
      setSelectedPinId={setSelectedPinId}
      setPendingPin={setPendingPin}
      setPendingCommentText={setPendingCommentText}
      setIsMicroInputOpen={setIsMicroInputOpen}
      setMicroInputText={setMicroInputText}
    />
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 'c' || e.key === 'C') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        const isEditing = tagName === 'input' || tagName === 'textarea' || target?.isContentEditable;
        if (!isEditing) {
          e.preventDefault();
          toggleCommentMode();
          return;
        }
      }
      // Intentional triggers for contextual micro-input: Enter or Cmd+K / Ctrl+K with node selected
      if (effectiveInspectedElement && !isMicroInputOpen) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        const isEditing = tagName === 'input' || tagName === 'textarea' || target?.isContentEditable;
        if (!isEditing) {
          if (e.key === 'Enter' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
            e.preventDefault();
            setIsMicroInputOpen(true);
            return;
          }
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (selectedPinId) {
          const target = e.target as HTMLElement | null;
          const tagName = target?.tagName?.toLowerCase();
          const isEditing = tagName === 'input' || tagName === 'textarea' || target?.isContentEditable;
          if (!isEditing) {
            e.preventDefault();
            void handleApplyPin(selectedPinId);
            return;
          }
        }
      }
      if (e.key === 'Escape') {
        if (isMicroInputOpen) {
          setIsMicroInputOpen(false);
          setMicroInputText('');
          return;
        }
        if (effectiveInspectedElement) {
          setInspectedSelection(null);
          onClearSelection?.();
          return;
        }
        if (pendingPin) {
          setPendingPin(null);
          return;
        }
        if (selectedPinId) {
          setSelectedPinId(null);
          return;
        }
        if (isCommentModeActive) {
          toggleCommentMode();
          return;
        }
        if (effectiveInspectorDrawerOpen) {
          setLocalInspectorDrawerOpen(false);
          onToggleInspectorDrawer?.(false);
        }
        if (effectiveCritiqueDrawerOpen) {
          setLocalCritiqueDrawerOpen(false);
          onToggleCritiqueDrawer?.(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    effectiveInspectorDrawerOpen,
    effectiveCritiqueDrawerOpen,
    onToggleInspectorDrawer,
    onToggleCritiqueDrawer,
    isCommentModeActive,
    toggleCommentMode,
    pendingPin,
    selectedPinId,
    handleApplyPin,
    effectiveInspectedElement,
    isMicroInputOpen,
    setIsMicroInputOpen,
    onClearSelection,
  ]);

  const [localDesignMode, setLocalDesignMode] = useState<'draft' | 'review' | 'publish' | null>(null);
  const effectiveDesignMode = localDesignMode ?? designMode ?? 'draft';

  const [localAutoFixApplied, setLocalAutoFixApplied] = useState(false);
  const effectiveAutoFixApplied = Boolean(localAutoFixApplied || critique?.autoFixApplied);

  const [tokenOverrides, setTokenOverrides] = useState<Record<string, string>>({});
  const [isTweaksOpen, setIsTweaksOpen] = useState(true);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'tweaks' | 'inspector'>(
    initialSidebarTab ?? 'tweaks'
  );
  const [isCommentCardOpen, setIsCommentCardOpen] = useState(false);
  const [commentCardText, setCommentCardText] = useState('Add a dark mode toggle');
  const [activeThemeKey, setActiveThemeKey] = useState<CanvasThemeKey>('stone');
  const [isDarkMode, setIsDarkMode] = useState(true);

  // Agnostic host environment theme synchronizer (Desktop, Web Dashboard, OS preference)
  useEffect(() => {
    const resolveAgnosticTheme = (): boolean => {
      if (typeof document === 'undefined') return true;
      const doc = document.documentElement;
      const body = document.body;
      const dataTheme = doc.getAttribute('data-theme') || body?.getAttribute('data-theme');
      if (dataTheme === 'dark') return true;
      if (dataTheme === 'light') return false;
      if (doc.classList.contains('dark') || body?.classList.contains('dark')) return true;
      if (doc.classList.contains('light') || body?.classList.contains('light')) return false;
      if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
      return true;
    };

    setIsDarkMode(resolveAgnosticTheme());

    const mediaQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const handleMediaChange = (e: MediaQueryListEvent) => {
      setIsDarkMode(e.matches);
    };
    mediaQuery?.addEventListener?.('change', handleMediaChange);

    const observer = typeof MutationObserver !== 'undefined' && document.documentElement
      ? new MutationObserver(() => {
          setIsDarkMode(resolveAgnosticTheme());
        })
      : null;

    if (observer && document.documentElement) {
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    }

    return () => {
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
      observer?.disconnect();
    };
  }, []);
  const [headingSizePercent, setHeadingSizePercent] = useState(100);
  const [bodySizePercent, setBodySizePercent] = useState(100);
  const [activeFontKey, setActiveFontKey] = useState<CanvasFontKey>('inter');
  const [shareLinkToast, setShareLinkToast] = useState<string | null>(null);
  const [hoveredVariantId, setHoveredVariantId] = useState<string | null>(null);

  const effectiveAssemblyStatus: 'assembling' | 'tokens' | 'ready' = useMemo(() => {
    if (isGenerating || isSubmittingPrompt) {
      return (activeRound ?? 1) % 2 === 0 ? 'tokens' : 'assembling';
    }
    return 'ready';
  }, [isGenerating, isSubmittingPrompt, activeRound]);

  const handleShareLink = useCallback(() => {
    const token = 'zvsh_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const url = 'http://127.0.0.1:4040/session/' + (activeSessionId || 'sess-active') + '/share/' + token;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setShareLinkToast(url);
    setTimeout(() => setShareLinkToast(null), 4000);
  }, [activeSessionId]);

  const handleCommentSend = useCallback(async () => {
    const text = commentCardText.trim();
    if (!text) return;
    try {
      if (typeof window !== 'undefined') {
        window.postMessage({ type: 'zavorth:design:comment', comment: text }, '*');
      }
      await onPromptSubmit?.(`/comment ${text}`);
      setCommentCardText('');
      setIsCommentCardOpen(false);
    } catch (err) {
      console.error('[ZavorthStudio] Failed to send comment:', err);
    }
  }, [commentCardText, onPromptSubmit]);


  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleWindowMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'zavorth:design:selection' && event.data.selection) {
        const s = event.data.selection as {
          selector?: string;
          stableId?: string;
          tagName?: string;
          boundingBox?: { width: number; height: number; x?: number; y?: number };
          computedStyles?: Record<string, string>;
        };
        setInspectedSelection({
          selector: s.selector || '',
          stableId: s.stableId,
          tag: s.tagName,
          dimensions: s.boundingBox,
          styles: s.computedStyles || {},
        });
        setLocalInspectorDrawerOpen(true);
        onToggleInspectorDrawer?.(true);
      }
      if (event.data.type === 'zavorth:design:direct-edit' || event.data.type === 'zavorth:design:text-edit') {
        const payload = event.data as {
          elementId?: string;
          selector?: string;
          newText?: string;
          sessionId?: string;
          attemptId?: string;
        };
        if (typeof payload.newText === 'string') {
          void fetch('/api/web/canvas/workspace', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'direct-edit',
              sessionId: payload.sessionId || activeSessionId,
              attemptId: payload.attemptId,
              elementId: payload.elementId,
              selector: payload.selector,
              newText: payload.newText,
            }),
          }).catch((err: unknown) => {
            console.error('[ZavorthStudio] Failed to persist direct edit:', err);
          });
        }
      }
    };
    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, [onToggleInspectorDrawer]);

  const [viewportDevice, setViewportDevice] = useState<'desktop' | 'tablet' | 'mobile'>(initialViewportDevice);
  type MobileDeviceModel = 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro';
  const [mobileDeviceModel, setMobileDeviceModel] = useState<MobileDeviceModel>('iphone-17-pro');
  const [customColorHex, setCustomColorHex] = useState<string>('#5b7553');
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.closest('.zv-device-frame') ||
      target.closest('button') ||
      target.closest('input') ||
      target.closest('.zv-studio-unified-dock') ||
      target.closest('.zv-canvas-variant-nav-pills') ||
      target.closest('.zv-canvas-floating-nav-tools') ||
      target.closest('.zv-stitch-tool-dock') ||
      target.closest('.zv-canvas-viewport-device-bar') ||
      target.closest('.zv-canvas-flagship-selector')
    ) {
      return;
    }
    if (canvasTool === 'pan' || isSpacePressedRef.current) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
    }
  }, [canvasTool, panOffset]);

  const [stitchPointer, setStitchPointer] = useState<{
    x: number;
    y: number;
    isActive: boolean;
  }>({ x: -1000, y: -1000, isActive: false });

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const isOverProjectOrTool = target?.closest(
      '.zv-canvas-variant-card, .zv-device-frame, .zv-malleable-editor-card, .zv-floating-element-editor, .zv-studio-assembly-container, .zv-canvas-pin-anchored, .zv-canvas-device-switcher, .zv-canvas-toolbar, [role="dialog"], [role="toolbar"]'
    ) != null;

    if (isOverProjectOrTool) {
      // Invariant: Background mesh must NOT react or continue tracking when pointer is inside the project
      setStitchPointer((prev) => (prev.isActive ? { ...prev, isActive: false } : prev));
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      setStitchPointer({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        isActive: true,
      });
    }

    if (isPanning) {
      setPanOffset({
        x: (e.clientX - panStartRef.current.x) * 0.85,
        y: (e.clientY - panStartRef.current.y) * 0.85,
      });
    }
  }, [isPanning]);

  const handleCanvasMouseUp = useCallback(() => {
    if (isPanning) {
      setIsPanning(false);
      // Elastic snap-back to center!
      setPanOffset({ x: 0, y: 0 });
    }
  }, [isPanning]);

  const handleCanvasMouseLeave = useCallback(() => {
    setStitchPointer((prev) => (prev.isActive ? { ...prev, isActive: false } : prev));
    if (isPanning) {
      setIsPanning(false);
      // Elastic snap-back to center!
      setPanOffset({ x: 0, y: 0 });
    }
  }, [isPanning]);

  const handleTweakToken = (tokenName: string, value: string) => {
    setTokenOverrides((prev) => {
      const next = { ...prev, [tokenName]: value };
      if (typeof window !== 'undefined') {
        window.postMessage({ type: 'zavorth:design:tweak-tokens', tokens: { [tokenName]: value } }, '*');
        const iframes = document.querySelectorAll('iframe');
        iframes.forEach((ifr) => {
          try {
            ifr.contentWindow?.postMessage({ type: 'zavorth:design:tweak-tokens', tokens: { [tokenName]: value } }, '*');
          } catch {
            // cross-origin safe
          }
        });
      }
      return next;
    });
  };

  const activeVariant = useMemo(() => {
    if (effectiveActiveVariantId) {
      return resolvedVariants.find((v) => v.id === effectiveActiveVariantId) || resolvedVariants[0];
    }
    return resolvedVariants[0];
  }, [resolvedVariants, effectiveActiveVariantId]);

  const resolvedTokens: Record<string, string> = useMemo(() => {
    const base = tokens && Object.keys(tokens).length > 0 ? tokens : {
      '--zv-color-bg': '#0b0c10',
      '--zv-color-surface': '#14161f',
      '--zv-color-primary': '#6366f1',
      '--zv-color-secondary': '#38bdf8',
      '--zv-color-accent': '#a855f7',
      '--zv-color-text': '#f8fafc',
      '--zv-color-muted': '#94a3b8',
      '--zv-color-border': '#252936',
      '--zv-font-sans': 'Inter, system-ui, sans-serif',
      '--zv-font-mono': 'JetBrains Mono, monospace',
      '--zv-spacing-xs': '4px',
      '--zv-spacing-sm': '8px',
      '--zv-spacing-md': '16px',
      '--zv-spacing-lg': '24px',
      '--zv-spacing-xl': '32px',
      '--zv-radius-sm': '4px',
      '--zv-radius-md': '8px',
      '--zv-radius-lg': '16px',
      '--zv-radius-full': '9999px',
    };
    return { ...base, ...tokenOverrides };
  }, [tokens, tokenOverrides]);

  const colorTokens = useMemo(() => {
    return Object.entries(resolvedTokens).filter(([k, v]) =>
      k.includes('color') || v.startsWith('#') || v.startsWith('rgb') || v.startsWith('hsl'),
    );
  }, [resolvedTokens]);

  const metricTokens = useMemo(() => {
    return Object.entries(resolvedTokens).filter(([k, v]) =>
      !k.includes('color') && !v.startsWith('#') && !v.startsWith('rgb') && !v.startsWith('hsl'),
    );
  }, [resolvedTokens]);

  const effectiveScore = useMemo(() => {
    const rawScore = critique?.score ?? 96;
    return effectiveAutoFixApplied ? Math.min(100, Math.max(rawScore, 98)) : rawScore;
  }, [critique?.score, effectiveAutoFixApplied]);

  const hasContrastIssue = useMemo(
    () =>
      !effectiveAutoFixApplied &&
      (Boolean(critique?.a11yAudit?.contrastIssues && critique.a11yAudit.contrastIssues.length > 0) ||
        (critique?.issues?.some((i) => i.category === 'contrast' || /contrast/i.test(i.label)) ?? false)),
    [critique?.a11yAudit?.contrastIssues, critique?.issues, effectiveAutoFixApplied],
  );

  const hasTapTargetIssue = useMemo(
    () =>
      !effectiveAutoFixApplied &&
      (Boolean(critique?.a11yAudit?.tapTargetIssues && critique.a11yAudit.tapTargetIssues.length > 0) ||
        (critique?.issues?.some((i) => i.category === 'touch' || i.category === 'tap-target' || /touch|tap\s*target/i.test(i.label)) ?? false)),
    [critique?.a11yAudit?.tapTargetIssues, critique?.issues, effectiveAutoFixApplied],
  );

  const hasSemanticIssue = useMemo(
    () =>
      Boolean(critique?.a11yAudit?.semanticIssues && critique.a11yAudit.semanticIssues.length > 0) ||
      (critique?.issues?.some((i) => i.category === 'semantic' || /heading|monotonic|semantic/i.test(i.label)) ?? false),
    [critique?.a11yAudit?.semanticIssues, critique?.issues],
  );

  const hasSecurityIssue = useMemo(
    () =>
      critique?.complianceLevel === 'FAIL' ||
      (critique?.issues?.some((i) => i.severity === 'high' && /egress|csp|security/i.test(i.label)) ?? false),
    [critique?.complianceLevel, critique?.issues],
  );

  const effectiveVerifierStatus =
    verifierStatus ||
    (isGenerating || isSubmittingPrompt
      ? 'mutating'
      : critique
      ? (hasSecurityIssue || critique.complianceLevel === 'FAIL'
        ? 'attention'
        : 'verified')
      : 'idle');

  const effectiveVerifierLabel = useMemo(() => {
    if (verifierLabel) return verifierLabel;
    if (isGenerating || isSubmittingPrompt) {
      return t('studio.verifier.mutating', `Mutating (Round ${activeRound ?? 1})`);
    }
    if (effectiveVerifierStatus === 'verified') {
      return t('studio.verifier.verified', `Verified (${critique?.complianceLevel ?? 'AA'})`);
    }
    if (effectiveVerifierStatus === 'attention') {
      return t('studio.verifier.attention', 'Needs Review');
    }
    if (effectiveVerifierStatus === 'evaluating') {
      return t('studio.verifier.evaluating', 'Evaluating...');
    }
    return t('studio.verifier.ready', 'Ready');
  }, [verifierLabel, isGenerating, isSubmittingPrompt, activeRound, effectiveVerifierStatus, critique?.complianceLevel, t]);

  // View Mode & Split State
  const [internalViewMode, setInternalViewMode] = useState<CanvasViewMode>(isFullScreen ? 'full' : controlledViewMode);
  const currentViewMode = isFullScreen ? 'full' : controlledViewMode !== 'split' ? controlledViewMode : internalViewMode;

  const [splitRatio, setSplitRatio] = useState<number>(normalizeSplitRatio(controlledSplitRatio));
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Active Document State
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    controlledActiveDocId || controlledActiveDoc?.id || (documents.length > 0 ? documents[0].id : null)
  );

  const activeDoc = useMemo(() => {
    if (controlledActiveDoc) return controlledActiveDoc;
    if (selectedDocId) {
      return documents.find((d) => d.id === selectedDocId) || null;
    }
    return documents.length > 0 ? documents[0] : null;
  }, [controlledActiveDoc, selectedDocId, documents]);

  // Code & Markdown content states
  const initialCodeValue =
    controlledCodeContent !== undefined
      ? controlledCodeContent
      : activeDoc?.content || '// Welcome to Zavorth Canvas Code Workspace\nexport function executeTask() {\n  return "Canvas Active";\n}\n';
  const [localCode, setLocalCode] = useState<string>(initialCodeValue);
  // Debounced mirror of localCode feeding the preview and the persistence
  // callbacks: typing stays instant while the preview re-renders once per
  // edit burst instead of once per keystroke.
  const [debouncedCode, setDebouncedCode] = useState<string>(initialCodeValue);

  /**
   * Debounce sync status label (approved 300ms CodeSyncGate status rule):
   * 'syncing' while an edit burst is pending, 'saved' once the sink fires.
   * Rendered as canvas-code-sync-status near the editor pane header.
   */
  const [codeSyncState, setCodeSyncState] = useState<'saved' | 'syncing'>('saved');

  /**
   * Latest sink targets for the debounce gate. The gate instance lives for
   * the whole delay configuration, so the sink reads the CURRENT callbacks
   * and active document id through this ref on every flush — no stale
   * closures, no lost edits on document switches.
   */
  const codeSyncSinkRef = useRef<{
    onCodeChange?: (newCode: string) => void;
    onDocumentContentChange?: (docId: string, newContent: string) => void;
    activeDocId: string | null;
  }>({
    onCodeChange,
    onDocumentContentChange,
    activeDocId: activeDoc?.id ?? null,
  });
  codeSyncSinkRef.current = {
    onCodeChange,
    onDocumentContentChange,
    activeDocId: activeDoc?.id ?? null,
  };

  const codeSyncGate = useMemo(
    () =>
      new CodeSyncGate(
        (next: string) => {
          setDebouncedCode(next);
          setCodeSyncState('saved');
          const { onCodeChange: propagateCodeChange, onDocumentContentChange: propagateDocContent, activeDocId } =
            codeSyncSinkRef.current;
          propagateCodeChange?.(next);
          if (activeDocId) {
            propagateDocContent?.(activeDocId, next);
          }
        },
        { delayMs: codeSyncDelayMs },
      ),
    // A new gate is built only when the debounce window itself changes; the
    // sink always targets the latest callbacks/doc through the ref above.
    [codeSyncDelayMs],
  );

  // Flush pending edits on unmount (and if the gate is ever replaced) so the
  // last edit burst is never silently dropped.
  useEffect(() => {
    return () => {
      codeSyncGate.flush();
    };
  }, [codeSyncGate]);

  /**
   * Panel-local headless runtime controller (L-series): mirrors the shared
   * telemetry bridge and powers the CanvasRuntimeUxOverlay on the preview
   * pane. `provider` stays null — document-mode generation heal is owned by
   * CanvasStudioWorkspace — while the CODE heal path runs through the
   * memoized HttpCanvasCodeRepairAdapter against the governed
   * 'heal-code' workspace action. triggerAutoHeal picks the code path
   * because codeHealer + getSourceCode are present.
   */
  const canvasUxLocaleStrings = useMemo(
    () => resolveCanvasLocaleFromCatalog(locale || 'pt-BR'),
    [locale],
  );

  const codeHealAdapter = useMemo(
    () => new HttpCanvasCodeRepairAdapter(currentUser),
    [currentUser],
  );

  /**
   * Healed-code sink: flush any queued keystroke burst BEFORE scheduling so
   * a stale pending edit can never overwrite the heal. The gate sink then
   * propagates setDebouncedCode + onCodeChange + onDocumentContentChange
   * after the debounce window, and debouncedCode drives the preview
   * re-render.
   */
  const applyHealedCode = useCallback(
    (code: string): void => {
      if (codeSyncGate.isPending()) codeSyncGate.flush();
      setLocalCode(code);
      codeSyncGate.schedule(code);
    },
    [codeSyncGate],
  );

  const runtimeController = useCanvasRuntimeController({
    bridge: runtimeBridge ?? null,
    provider: null,
    outputLanguage: locale ?? 'en',
    getSourceCode: () => debouncedCode,
    getSourceLanguage: () => activeDoc?.language || codeLanguage,
    codeHealer: (input: CanvasEditorCodeHealInput): Promise<CanvasEditorCodeHealResult> =>
      requestEditorCodeHeal(codeHealAdapter, input),
    applyHealedCode,
    localeStrings: canvasUxLocaleStrings,
  });

  /**
   * D4 headless telemetry sink: when the controller state mirrors NEW
   * error-family console entries from the preview runtime bridge (diff
   * by list length), a 2000ms debounce batches them and fire-and-forget
   * POSTs the governed 'ingest-telemetry' workspace action. Transport
   * failures are ignored — the sink must never surface in the panel UX.
   */
  const mirroredErrorEntries = useMemo(
    () => runtimeController.consoleEntries.filter((entry) => entry.level === 'error'),
    [runtimeController.consoleEntries],
  );
  const telemetrySinkCursorRef = useRef(0);
  const telemetrySinkPendingRef = useRef<CanvasConsoleEntry[]>([]);
  useEffect(() => {
    const previousLength = telemetrySinkCursorRef.current;
    if (mirroredErrorEntries.length <= previousLength) {
      // List shrank (console cleared / buffer rotated): re-baseline without
      // re-ingesting entries the server already accepted.
      telemetrySinkCursorRef.current = mirroredErrorEntries.length;
      return;
    }
    const fresh = mirroredErrorEntries.slice(previousLength);
    telemetrySinkCursorRef.current = mirroredErrorEntries.length;
    telemetrySinkPendingRef.current = [...telemetrySinkPendingRef.current, ...fresh];
    const timer = setTimeout(() => {
      const entries = telemetrySinkPendingRef.current;
      telemetrySinkPendingRef.current = [];
      if (entries.length === 0) return;
      void (async () => {
        try {
          await fetch('/api/web/canvas/workspace', {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'ingest-telemetry', entries }),
          });
        } catch {
          // Fire-and-forget: telemetry transport failures are ignored.
        }
      })();
    }, 2000);
    return () => clearTimeout(timer);
  }, [mirroredErrorEntries]);

  // Live dirty state: the debounced buffer vs the active document's
  // persisted baseline (doc.content). The callbacks behind that baseline
  // fire only after the gate flushes, so the dot tracks what persistence
  // has actually seen.
  const isActiveDocDirty = activeDoc ? debouncedCode !== activeDoc.content : false;

  /**
   * Preview adapter registry: the shared CanvasPreviewRegistryService
   * singleton — static markup renders as iframe srcDoc, markdown resolves
   * to the host-owned renderer, everything else falls through to the
   * governed sandbox-runner against the preview-code route. One registry
   * instance serves every canvas surface (composition root owns the
   * registrations; `registerPreviewAdapterCapability` extends it).
   */
  const previewRegistry = getCanvasPreviewRegistry();

  // Preview compile status surface: transitions are forwarded to the host
  // through onPreviewStatusChange; the state itself is the headless flag a
  // later status surface (renderPreviewStatus consumers) observes.
  const [previewCompileStatus, setPreviewCompileStatus] = useState<CanvasPreviewStatus>('idle');
  const previewStatusRef = useRef<CanvasPreviewStatus>('idle');
  const handlePreviewStatusChange = useCallback(
    (next: CanvasPreviewStatus) => {
      if (previewStatusRef.current === next) return;
      previewStatusRef.current = next;
      setPreviewCompileStatus(next);
      onPreviewStatusChange?.(next);
    },
    [onPreviewStatusChange],
  );

  const [localMarkdown, setLocalMarkdown] = useState<string>(
    controlledMarkdownContent !== undefined
      ? controlledMarkdownContent
      : `# Zavorth Canvas Live Workspace\n\nInteractive split-screen workspace with multi-tab preview.\n\n### Task Checklist\n- [x] R6 Canvas Workspace Component\n- [x] Resizable Split Pane\n- [ ] Multi-tab switching\n\n| Feature | Status | Protocol |\n| --- | --- | --- |\n| Code Editor | Active | R6 |\n| Markdown | Live | R6 |\n| Diff Viewer | Ready | R6 |\n`
  );

  // Markdown Sub-view mode (preview / split / source)
  const [markdownViewStyle, setMarkdownViewStyle] = useState<'preview' | 'split' | 'source'>('split');

  // Logs state & filters
  const [logFilterLevel, setLogFilterLevel] = useState<'all' | 'info' | 'warn' | 'error' | 'debug'>('all');
  const [logSearchQuery, setLogSearchQuery] = useState('');

  // Terminal Tray Execution State
  const [executionStatus, setExecutionStatus] = useState<'idle' | 'running' | 'success' | 'failed'>('idle');
  const [executionOutput, setExecutionOutput] = useState<string | null>(null);
  const [mutationState, setMutationState] = useState<Record<string, 'running' | 'success' | 'failed'>>({});
  const [nodePositions, setNodePositions] = useState<Record<string, CanvasEntityPosition>>({});
  const draggingNodeRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    if (controlledTab) setInternalTab(normalizeTabKind(controlledTab));
  }, [controlledTab]);

  useEffect(() => {
    if (controlledSplitRatio !== undefined) setSplitRatio(normalizeSplitRatio(controlledSplitRatio));
  }, [controlledSplitRatio]);

  useEffect(() => {
    if (controlledActiveDocId) setSelectedDocId(controlledActiveDocId);
  }, [controlledActiveDocId]);

  useEffect(() => {
    if (controlledViewMode) setInternalViewMode(controlledViewMode);
  }, [controlledViewMode]);

  useEffect(() => {
    const next: Record<string, CanvasEntityPosition> = {};
    for (const entity of snapshot?.entities || []) next[entity.id] = entity.position;
    setNodePositions(next);
  }, [snapshot]);

  // Keep local code synced with controlled/doc changes
  useEffect(() => {
    if (controlledCodeContent !== undefined) {
      setLocalCode(controlledCodeContent);
      setDebouncedCode(controlledCodeContent);
    } else if (activeDoc?.content !== undefined) {
      setLocalCode(activeDoc.content);
      setDebouncedCode(activeDoc.content);
    }
  }, [controlledCodeContent, activeDoc]);

  useEffect(() => {
    if (controlledMarkdownContent !== undefined) {
      setLocalMarkdown(controlledMarkdownContent);
    }
  }, [controlledMarkdownContent]);

  // Handle Tab Switch
  const handleTabSelect = (tab: CanvasTabKind) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  // Handle Split Resizing
  const handleMouseDown = useCallback(() => {
    isDraggingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const newRatio = (e.clientX - rect.left) / rect.width;
    const clamped = normalizeSplitRatio(newRatio);
    setSplitRatio(clamped);
    onSplitRatioChange?.(clamped);
  }, [onSplitRatioChange]);

  const handleMouseUp = useCallback(() => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  // Reset split ratio to 50/50 on double click
  const handleResizerDoubleClick = () => {
    setSplitRatio(0.5);
    onSplitRatioChange?.(0.5);
  };

  // View Mode Switcher — view changes must resize panes immediately: a
  // window resize event is dispatched (parity with ratio changes) so
  // canvases/preview iframes recompute their dimensions on the next frame.
  const handleToggleViewMode = (mode: CanvasViewMode) => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new Event('resize'));
      } catch {
        /* jsdom / kiosk environments without Event constructors */
      }
    }
  };

  // Ratio changes (drag / keyboard / double-click reset) reach canvases via
  // the same resize parity: re-dispatch after the ratio state settles.
  const splitRatioRef = useRef(splitRatio);
  useEffect(() => {
    if (splitRatioRef.current === splitRatio) return;
    splitRatioRef.current = splitRatio;
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new Event('resize'));
      } catch {
        /* jsdom / kiosk environments without Event constructors */
      }
    }
  }, [splitRatio]);

  // Document selection
  const handleSelectDocument = (docId: string) => {
    // Flush BEFORE the active document changes so pending edits land on the
    // document they were typed into — the sink reports through the ref,
    // which still points at the outgoing document id.
    codeSyncGate.flush();
    setSelectedDocId(docId);
    onSelectDocument?.(docId);
    const targetDoc = documents.find((d) => d.id === docId);
    if (targetDoc) {
      setLocalCode(targetDoc.content);
      setDebouncedCode(targetDoc.content);
    }
  };

  const handleCloseDoc = (docId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onCloseDocument?.(docId);
  };

  // Code change: typing updates the editor instantly; the preview and the
  // persistence callbacks (onCodeChange / onDocumentContentChange) fire
  // once per edit burst through the debounce gate.
  const handleCodeChange = (newCode: string) => {
    setLocalCode(newCode);
    codeSyncGate.schedule(newCode);
    // Mirror the 300ms debounce status: pending burst → 'syncing'; the gate
    // sink flips it back to 'saved' once the burst flushes.
    if (codeSyncGate.isPending()) setCodeSyncState('syncing');
  };

  // Markdown change
  const handleMarkdownChange = (newMd: string) => {
    setLocalMarkdown(newMd);
    onMarkdownChange?.(newMd);
  };

  // Terminal Run Trigger
  const handleExecute = async () => {
    if (executionStatus === 'running') return;
    setExecutionStatus('running');
    setExecutionOutput(null);

    try {
      if (onExecuteCode) {
        const result = await onExecuteCode(localCode, activeDoc?.language || codeLanguage);
        if (result && typeof result === 'object') {
          const isErr = typeof result.exitCode === 'number' && result.exitCode !== 0;
          setExecutionStatus(isErr ? 'failed' : 'success');
          const out = [result.stdout, result.stderr].filter(Boolean).join('\n');
          setExecutionOutput(out || `Process completed with exit code ${result.exitCode ?? 0}`);
        } else {
          setExecutionStatus('failed');
          setExecutionOutput('Execution unavailable: no governed sandbox executor is connected.');
        }
      } else {
        setExecutionStatus('failed');
        setExecutionOutput('Execution unavailable: no governed sandbox executor is connected.');
      }
    } catch (err) {
      setExecutionStatus('failed');
      const msg = err instanceof Error ? err.message : String(err);
      setExecutionOutput(`Execution error: ${msg}`);
    }
  };

  const runMutation = async (key: string, operation: () => Promise<void> | void) => {
    if (mutationState[key] === 'running') return;
    setMutationState((current) => ({ ...current, [key]: 'running' }));
    try {
      await operation();
      setMutationState((current) => ({ ...current, [key]: 'success' }));
    } catch (error) {
      setMutationState((current) => ({ ...current, [key]: 'failed' }));
      setExecutionOutput(error instanceof Error ? error.message : String(error));
    }
  };

  const startNodeDrag = (event: React.PointerEvent<HTMLElement>, entity: CanvasEntity) => {
    const position = nodePositions[entity.id] || entity.position;
    draggingNodeRef.current = { id: entity.id, offsetX: event.clientX - position.x, offsetY: event.clientY - position.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveNodeDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = draggingNodeRef.current;
    if (!drag) return;
    const position = { ...(nodePositions[drag.id] || { x: 0, y: 0 }), x: Math.max(0, event.clientX - drag.offsetX), y: Math.max(0, event.clientY - drag.offsetY) };
    setNodePositions((current) => ({ ...current, [drag.id]: position }));
  };

  const stopNodeDrag = () => {
    const drag = draggingNodeRef.current;
    draggingNodeRef.current = null;
    if (!drag) return;
    const position = nodePositions[drag.id];
    if (position) void runMutation(`layout:${drag.id}`, () => onSaveLayout?.(drag.id, position));
  };

  // Filtered Logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const matchLevel = logFilterLevel === 'all' || log.level === logFilterLevel;
      const matchSearch =
        !logSearchQuery ||
        log.message.toLowerCase().includes(logSearchQuery.toLowerCase()) ||
        (log.source && log.source.toLowerCase().includes(logSearchQuery.toLowerCase()));
      return matchLevel && matchSearch;
    });
  }, [logs, logFilterLevel, logSearchQuery]);

  // Spatial Entities Projection
  const spatialEntities: CanvasEntity[] = useMemo(() => {
    if (snapshot?.entities && snapshot.entities.length > 0) {
      return snapshot.entities;
    }
    // Default projected entities when snapshot is empty
    return [
      {
        id: 'node-control-plane',
        kind: 'node',
        title: 'Control Plane Node',
        summary: 'Active supervisor and orchestration gateway',
        status: 'healthy',
        position: { x: 40, y: 50, width: 220, height: 120 },
        mutable: true,
      },
      {
        id: 'file-workspace-source',
        kind: 'file',
        title: activeDoc?.filename || diffFilename || 'ZavorthControlCanvasPanel.tsx',
        summary: 'Primary editable canvas target file',
        status: 'idle',
        position: { x: 300, y: 50, width: 240, height: 120 },
        mutable: true,
      },
      {
        id: 'eval-governance-guard',
        kind: 'eval',
        title: 'Tool Loop Guard & Governance',
        summary: 'Circuit breaker & lifecycle supervisor monitoring',
        status: 'healthy',
        position: { x: 40, y: 200, width: 220, height: 120 },
      },
      {
        id: 'diff-pending-patch',
        kind: 'diff',
        title: 'Pending Mutation Diff',
        summary: 'Hunk inspection before workspace application',
        status: 'waiting_approval',
        position: { x: 300, y: 200, width: 240, height: 120 },
      },
    ];
  }, [snapshot, activeDoc, diffFilename]);

  if (!isOpen) {
    return null;
  }

  // Calculate percentage widths for split pane
  const leftPaneWidthPct = `${splitRatio * 100}%`;
  const rightPaneWidthPct = `${(1 - splitRatio) * 100}%`;

  return (
    <section
      className={`zv-canvas-panel zv-canvas-panel--${currentViewMode} ${isCommentModeActive ? 'zv-canvas-panel--comment-mode' : ''}`}
      data-testid="zv-canvas-panel"
      data-session-id={activeSessionId}
      data-active-tab={currentTab}
      data-view-mode={currentViewMode}
      data-canvas-root="true"
      data-canvas-preview-status={previewCompileStatus}
      ref={containerRef}
    >
      {/* Canvas Top Bar (Unified Single Bar - 48px Height) */}
      <WidgetStudioHeader
        t={t}
        currentTab={currentTab}
        currentViewMode={currentViewMode}
        viewportDevice={viewportDevice}
        setViewportDevice={setViewportDevice}
        effectiveDesignMode={effectiveDesignMode}
        setLocalDesignMode={setLocalDesignMode}
        onDesignModeChange={onDesignModeChange}
        effectiveArtboardLayout={effectiveArtboardLayout}
        setInternalArtboardLayout={setInternalArtboardLayout}
        onArtboardLayoutChange={onArtboardLayoutChange}
        handleArtboardLayoutChange={handleArtboardLayoutChange}
        isCommentModeActive={isCommentModeActive}
        toggleCommentMode={toggleCommentMode}
        isRightSidebarOpen={isRightSidebarOpen}
        setIsRightSidebarOpen={setIsRightSidebarOpen}
        setIsTweaksOpen={setIsTweaksOpen}
        activeSessionId={activeSessionId}
        handleShareLink={handleShareLink}
        handleTabSelect={handleTabSelect}
        handleToggleViewMode={handleToggleViewMode}
        snapshot={snapshot}
        artifacts={artifacts}
        logs={logs}
        localCode={localCode}
        localMarkdown={localMarkdown}
        diffText={diffText}
        patchText={patchText}
        onExport={onExport}
        onClose={onClose}
        activeDoc={activeDoc}
        activeVariant={activeVariant}
        activeVariantId={activeVariantId}
        effectivePins={effectivePins}
      />
      {/* Multi-Document File Bar (when multiple documents are open) */}
      {documents.length > 0 ? (
        <WidgetDocBar
          documents={documents}
          activeDoc={activeDoc}
          isActiveDocDirty={isActiveDocDirty}
          handleSelectDocument={handleSelectDocument}
          handleCloseDoc={handleCloseDoc}
          onCloseDocument={onCloseDocument}
        />
      ) : null}
      {/* Canvas Main Body */}
      <div className="zv-canvas-body" data-testid="zv-canvas-body">
        {/* TAB 1: CODE EDITOR & RUNNER */}
        {currentTab === 'editor' && (
          <WidgetCodeEditorTab
            currentViewMode={currentViewMode}
            t={t}
            leftPaneWidthPct={leftPaneWidthPct}
            rightPaneWidthPct={rightPaneWidthPct}
            activeDoc={activeDoc}
            codeLanguage={codeLanguage}
            codeSyncState={codeSyncState}
            readOnly={readOnly}
            localCode={localCode}
            debouncedCode={debouncedCode}
            diffFilename={diffFilename}
            previewUrl={previewUrl}
            executionStatus={executionStatus}
            executionOutput={executionOutput}
            setExecutionOutput={setExecutionOutput}
            handleExecute={handleExecute}
            handleCodeChange={handleCodeChange}
            handleMouseDown={handleMouseDown}
            handleResizerDoubleClick={handleResizerDoubleClick}
            splitRatio={splitRatio}
            setSplitRatio={setSplitRatio}
            onSplitRatioChange={onSplitRatioChange}
            previewRegistry={previewRegistry}
            renderPreviewStatus={renderPreviewStatus}
            handlePreviewStatusChange={handlePreviewStatusChange}
            runtimeController={runtimeController}
            canvasUxLocaleStrings={canvasUxLocaleStrings}
          />
        )}

        {/* TAB 2: MARKDOWN LIVE PREVIEW */}
        {currentTab === 'markdown' && (
          <WidgetMarkdownTab
            markdownViewStyle={markdownViewStyle}
            setMarkdownViewStyle={setMarkdownViewStyle}
            localMarkdown={localMarkdown}
            leftPaneWidthPct={leftPaneWidthPct}
            rightPaneWidthPct={rightPaneWidthPct}
            handleMarkdownChange={handleMarkdownChange}
            handleMouseDown={handleMouseDown}
            handleResizerDoubleClick={handleResizerDoubleClick}
          />
        )}

        {/* TAB 3: UNIFIED & SPLIT DIFF VIEWER */}
        {currentTab === 'diff' && (
          <WidgetDiffTab
            diffOriginal={diffOriginal}
            diffModified={diffModified}
            diffFilename={diffFilename}
            diffText={diffText}
            patchText={patchText}
            activeDoc={activeDoc}
            localCode={localCode}
            handleTabSelect={handleTabSelect}
            onAcceptHunk={onAcceptHunk}
            onRejectHunk={onRejectHunk}
            onAcceptAllHunks={onAcceptAllHunks}
            onRejectAllHunks={onRejectAllHunks}
            onApplyDiff={onApplyDiff}
          />
        )}

        {/* TAB 4: 2D SPATIAL NODE MAP */}
        {currentTab === 'nodemap' && (
          <WidgetNodeMapTab
            spatialEntities={spatialEntities}
            snapshot={snapshot}
            nodePositions={nodePositions}
            startNodeDrag={startNodeDrag}
            moveNodeDrag={moveNodeDrag}
            stopNodeDrag={stopNodeDrag}
            mutationState={mutationState}
            runMutation={runMutation}
            onApprovePlan={onApprovePlan}
            onReleaseLock={onReleaseLock}
            onAcquireLock={onAcquireLock}
            onSaveLayout={onSaveLayout}
          />
        )}

        {/* TAB 5: SESSION ARTIFACTS DRAWER / VIEW */}
        {currentTab === 'artifacts' && (
          <WidgetArtifactsTab
            artifacts={artifacts}
            onDownloadArtifact={onDownloadArtifact}
            handleTabSelect={handleTabSelect}
          />
        )}

        {/* TAB 6: EXECUTION LOGS */}
        {currentTab === 'logs' && (
          <WidgetLogsTab
            logFilterLevel={logFilterLevel}
            setLogFilterLevel={setLogFilterLevel}
            logSearchQuery={logSearchQuery}
            setLogSearchQuery={setLogSearchQuery}
            filteredLogs={filteredLogs}
            logs={logs}
          />
        )}

        {/* TAB 7: 3-UP VARIANTS COMPARATIVE VIEW */}
        {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
          <WidgetVariantsTab
            t={t}
            pinsLayer={renderPinsLayer()}
            resolvedVariants={resolvedVariants}
            effectiveActiveVariantId={effectiveActiveVariantId}
            setLocalActiveVariantId={setLocalActiveVariantId}
            onSelectVariant={onSelectVariant}
            hoveredVariantId={hoveredVariantId}
            setHoveredVariantId={setHoveredVariantId}
            effectiveArtboardLayout={effectiveArtboardLayout}
            effectiveZoom={effectiveZoom}
            effectiveAssemblyStatus={effectiveAssemblyStatus}
            isGenerating={isGenerating}
            isDarkMode={isDarkMode}
            isRightSidebarOpen={isRightSidebarOpen}
            setIsRightSidebarOpen={setIsRightSidebarOpen}
            isCommentModeActive={isCommentModeActive}
            isCommentCardOpen={isCommentCardOpen}
            setIsCommentCardOpen={setIsCommentCardOpen}
            isMicroInputOpen={isMicroInputOpen}
            commentCardText={commentCardText}
            setCommentCardText={setCommentCardText}
            handleCommentSend={handleCommentSend}
            shareLinkToast={shareLinkToast}
            ghostCursor={ghostCursor}
            remoteCursors={remoteCursors}
            controlledCodeContent={controlledCodeContent}
            previewUrl={previewUrl}
            viewportDevice={viewportDevice}
            mobileDeviceModel={mobileDeviceModel}
            canvasTool={canvasTool}
            isPanning={isPanning}
            panOffset={panOffset}
            stitchPointer={stitchPointer}
            handleCanvasMouseDown={handleCanvasMouseDown}
            handleCanvasMouseMove={handleCanvasMouseMove}
            handleCanvasMouseUp={handleCanvasMouseUp}
            handleCanvasMouseLeave={handleCanvasMouseLeave}
            handleMockupClick={handleMockupClick}
            sidebarTab={sidebarTab}
            setSidebarTab={setSidebarTab}
            setIsTweaksOpen={setIsTweaksOpen}
            setLocalInspectorDrawerOpen={setLocalInspectorDrawerOpen}
            setLocalCritiqueDrawerOpen={setLocalCritiqueDrawerOpen}
            activeThemeKey={activeThemeKey}
            setActiveThemeKey={setActiveThemeKey}
            customColorHex={customColorHex}
            setCustomColorHex={setCustomColorHex}
            activeFontKey={activeFontKey}
            setActiveFontKey={setActiveFontKey}
            headingSizePercent={headingSizePercent}
            setHeadingSizePercent={setHeadingSizePercent}
            bodySizePercent={bodySizePercent}
            setBodySizePercent={setBodySizePercent}
            handleTweakToken={handleTweakToken}
            effectiveInspectedElement={effectiveInspectedElement}
            inspectedText={inspectedText}
            handleUpdateInspectedText={handleUpdateInspectedText}
            handleCopyElementCss={handleCopyElementCss}
            copiedCss={copiedCss}
          />
        )}

        {/* TAB 8: DESIGN SYSTEM TOKENS */}
        {currentTab === 'tokens' && (
          <WidgetTokensTab
            t={t}
            resolvedTokens={resolvedTokens}
            colorTokens={colorTokens}
            metricTokens={metricTokens}
          />
        )}
        {/* TAB 9: DOM ELEMENT INSPECTOR RAIL */}
        {currentTab === 'inspector' && (
          <WidgetInspectorTab
            t={t}
            handleTweakToken={handleTweakToken}
            effectiveInspectedElement={effectiveInspectedElement}
          />
        )}

        {/* TAB 10: UI CRITIQUE & ACCESSIBILITY GOVERNANCE */}
        {currentTab === 'critique' && (
          <WidgetCritiqueTab
            t={t}
            critique={critique}
            effectiveScore={effectiveScore}
            effectiveAutoFixApplied={effectiveAutoFixApplied}
            effectiveVerifierStatus={effectiveVerifierStatus}
            effectiveVerifierLabel={effectiveVerifierLabel}
            setLocalAutoFixApplied={setLocalAutoFixApplied}
            onAutoFixA11y={onAutoFixA11y}
            hasContrastIssue={hasContrastIssue}
            hasTapTargetIssue={hasTapTargetIssue}
            hasSemanticIssue={hasSemanticIssue}
            hasSecurityIssue={hasSecurityIssue}
          />
        )}
      </div>

      {/* Unified Studio Bottom Dock (Variant Switcher when in 1-up mode) */}
      {effectiveArtboardLayout === '1-up' && resolvedVariants.length > 1 && (
        <WidgetBottomDock
          t={t}
          resolvedVariants={resolvedVariants}
          effectiveActiveVariantId={effectiveActiveVariantId}
          setLocalActiveVariantId={setLocalActiveVariantId}
          onSelectVariant={onSelectVariant}
          isRightSidebarOpen={isRightSidebarOpen}
        />
      )}

      {/* Google Stitch & Beds Inspired Floating Tool Dock (Pointer, Frame, Hand Pan) */}
      {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
        <WidgetToolDock
          canvasTool={canvasTool}
          setCanvasTool={setCanvasTool}
          t={t}
          isRightSidebarOpen={isRightSidebarOpen}
        />
      )}

      {/* Floating Canvas Zoom Controls - anchored to canvas panel root bottom-right */}
      {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
        <WidgetZoomToolbar
          t={t}
          effectiveZoom={effectiveZoom}
          handleZoomIn={handleZoomIn}
          handleZoomOut={handleZoomOut}
          handleZoomReset={handleZoomReset}
          isRightSidebarOpen={isRightSidebarOpen}
        />
      )}
      {/* Floating Inspector Drawer */}
      {effectiveInspectorDrawerOpen && currentTab !== 'variants' && currentViewMode !== 'variants-3up' && (
        <WidgetInspectorDrawer
          t={t}
          handleTweakToken={handleTweakToken}
          effectiveInspectedElement={effectiveInspectedElement}
          toggleInspectorDrawer={toggleInspectorDrawer}
        />
      )}

      {/* Floating Critique & WCAG Review Drawer */}
      {effectiveCritiqueDrawerOpen && currentTab !== 'variants' && currentViewMode !== 'variants-3up' && (
        <WidgetCritiqueDrawer
          t={t}
          critique={critique}
          effectiveScore={effectiveScore}
          effectiveAutoFixApplied={effectiveAutoFixApplied}
          effectiveVerifierStatus={effectiveVerifierStatus}
          effectiveVerifierLabel={effectiveVerifierLabel}
          setLocalAutoFixApplied={setLocalAutoFixApplied}
          onAutoFixA11y={onAutoFixA11y}
          hasContrastIssue={hasContrastIssue}
          hasTapTargetIssue={hasTapTargetIssue}
          hasSemanticIssue={hasSemanticIssue}
          hasSecurityIssue={hasSecurityIssue}
          toggleCritiqueDrawer={toggleCritiqueDrawer}
        />
      )}
    </section>
  );
}

export default ZavorthControlCanvasPanel;
