'use client';

/**
 * useCanvasStudioInteractions — the design-pins lifecycle, micro-input and
 * inspector-editing interaction state of the Zavorth Studio canvas,
 * extracted verbatim from ZavorthControlCanvasPanel (FASE 3). Called BY the
 * panel, so every piece of state below lives in the panel component's
 * render (orchestrator ownership is preserved); only the code moves.
 * Client-pure: zero node/service imports; inputs arrive via the argument.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type * as React from 'react';
import type { CanvasDesignPin, CanvasInspectedElement } from './canvasPanelTypes.js';

export interface UseCanvasStudioInteractionsInputs {
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  effectivePins: CanvasDesignPin[];
  controlledPins: CanvasDesignPin[] | undefined;
  controlledCommentMode: boolean | undefined;
  controlledMicroInputOpen: boolean | undefined;
  currentUser: string;
  diffFilename: string | undefined;
  onAddPin?: (pin: CanvasDesignPin) => void | Promise<void>;
  onCommitMicroInput?: (pin: CanvasDesignPin) => void | Promise<void>;
  onDeletePin?: (pinId: string) => void | Promise<void>;
  onApplyPin?: (pinId: string) => void | Promise<void>;
  onRevertPin?: (pinId: string) => void | Promise<void>;
  onToggleCommentMode?: (active: boolean) => void;
  onToggleMicroInput?: (open: boolean) => void;
  setInternalPins: React.Dispatch<React.SetStateAction<CanvasDesignPin[]>>;
  setInspectedText: React.Dispatch<React.SetStateAction<string>>;
}

export function useCanvasStudioInteractions({
  effectiveInspectedElement,
  effectivePins,
  controlledPins,
  controlledCommentMode,
  controlledMicroInputOpen,
  currentUser,
  diffFilename,
  onAddPin,
  onCommitMicroInput,
  onDeletePin,
  onApplyPin,
  onRevertPin,
  onToggleCommentMode,
  onToggleMicroInput,
  setInternalPins,
  setInspectedText,
}: UseCanvasStudioInteractionsInputs) {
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
  return {
    effectivePins,
    inspectedText,
    copiedCss,
    handleUpdateInspectedText,
    handleCopyElementCss,
    isMicroInputOpen,
    setIsMicroInputOpen,
    microInputText,
    setMicroInputText,
    isCommentModeActive,
    toggleCommentMode,
    pendingPin,
    setPendingPin,
    pendingCommentText,
    setPendingCommentText,
    selectedPinId,
    setSelectedPinId,
    handleMockupClick,
    handleCreatePin,
    handleCommitMicroInput,
    handleDeletePin,
    applyingPinId,
    handleApplyPin,
    handleRevertPin,
  };
}
