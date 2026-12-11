'use client';

/**
 * useCanvasPanelShortcuts — keyboard and window-message interaction effects
 * of the Zavorth Studio canvas panel, extracted verbatim from
 * ZavorthControlCanvasPanel (FASE 3). The panel remains the composer and
 * passes every piece of state through the argument objects.
 * Client-pure: zero node/service imports; external effects arrive via the
 * argument callbacks.
 */
import { useEffect, useRef } from 'react';
import type * as React from 'react';
import type { RefObject } from 'react';
import type { CanvasInspectedElement } from './canvasPanelTypes.js';
import type { CanvasInteractionMode } from './canvasPanelTypes.js';
import { clientLogger } from '@/shared/utils/clientLogger';

/**
 * Tool shortcut keyboard effect: Space hold toggles the pan tool, V/F/H
 * switch select/frame/pan. Owns the previous-tool ref.
 */
export function useCanvasToolShortcuts({
  canvasTool,
  setCanvasTool,
  isSpacePressedRef,
}: {
  canvasTool: CanvasInteractionMode;
  setCanvasTool: (tool: CanvasInteractionMode) => void;
  isSpacePressedRef: RefObject<boolean>;
}) {
  const previousToolRef = useRef<CanvasInteractionMode>('select');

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
  }, [canvasTool, setCanvasTool, isSpacePressedRef]);
}

/**
 * Contextual keyboard effect: C toggles comment mode, Enter / Cmd+K opens
 * the micro-input, Cmd+Enter applies the selected pin, Escape unwinds
 * overlays and selection state.
 */
export function useCanvasContextShortcuts({
  effectiveInspectorDrawerOpen,
  effectiveCritiqueDrawerOpen,
  setLocalInspectorDrawerOpen,
  setLocalCritiqueDrawerOpen,
  onToggleInspectorDrawer,
  onToggleCritiqueDrawer,
  isCommentModeActive,
  toggleCommentMode,
  pendingPin,
  setPendingPin,
  selectedPinId,
  setSelectedPinId,
  handleApplyPin,
  effectiveInspectedElement,
  setInspectedSelection,
  isMicroInputOpen,
  setIsMicroInputOpen,
  setMicroInputText,
  onClearSelection,
}: {
  effectiveInspectorDrawerOpen: boolean;
  effectiveCritiqueDrawerOpen: boolean;
  setLocalInspectorDrawerOpen: (open: boolean) => void;
  setLocalCritiqueDrawerOpen: (open: boolean) => void;
  onToggleInspectorDrawer?: (open: boolean) => void;
  onToggleCritiqueDrawer?: (open: boolean) => void;
  isCommentModeActive: boolean;
  toggleCommentMode: () => void;
  pendingPin: { xPercent: number; yPercent: number; number: number } | null;
  setPendingPin: (pin: { xPercent: number; yPercent: number; number: number } | null) => void;
  selectedPinId: string | null;
  setSelectedPinId: (pinId: string | null) => void;
  handleApplyPin: (pinId: string) => void | Promise<void>;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  setInspectedSelection: (selection: CanvasInspectedElement | null) => void;
  isMicroInputOpen: boolean;
  setIsMicroInputOpen: (open: boolean) => void;
  setMicroInputText: (text: string) => void;
  onClearSelection?: () => void;
}) {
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
}

/**
 * Window message effect: consumes zavorth:design:selection events from the
 * preview iframe (element inspection) and persists zavorth:design:direct-edit
 * / zavorth:design:text-edit payloads through the workspace API.
 */
export function useCanvasDesignMessages({
  setInspectedSelection,
  setLocalInspectorDrawerOpen,
  onToggleInspectorDrawer,
  activeSessionId,
}: {
  setInspectedSelection: (selection: CanvasInspectedElement) => void;
  setLocalInspectorDrawerOpen: (open: boolean) => void;
  onToggleInspectorDrawer?: (open: boolean) => void;
  activeSessionId: string | null | undefined;
}) {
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
            clientLogger.error('[ZavorthStudio] Failed to persist direct edit:', err);
          });
        }
      }
    };
    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, [onToggleInspectorDrawer]);
}
