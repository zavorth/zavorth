/**
 * useCanvasDocument — Marco G7 reactive hook: the canonical integration
 * point for the Zavorth Studio to hold, generate and inspect a canvas
 * document.
 *
 * State machine: idle → generating → ready | error.
 * Health metrics: diagnostic cards planted by the G4 partial salvage are
 * detected across the whole tree (title prefix match) so the Studio can
 * surface an amber integrity indicator.
 *
 * D4 streaming: `generateStreaming` consumes the governed
 * 'generate-stream' SSE route through the pure
 * `consumeCanvasGenerationStream` helper and assembles partial documents
 * progressively with `CanvasProgressiveDocumentAssembler` — the document
 * mode renders while chunks arrive, and the workspace overlays react via
 * the 'generating' status. SSR (no window) and body-less responses fall
 * back to the single-shot `generate` path, which stays untouched.
 *
 * Zero external dependencies: React hooks + the canvas domain types only.
 */

import { useCallback, useMemo, useState } from 'react';
import type { CanvasDocument, CanvasNode } from '../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from '../nodes/diagnostic.js';
import { CanvasPromptGenerationService } from '../../../../domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import type {
  CanvasPromptGenerationServiceOptions,
  CanvasGenerationOutcome,
} from '../../../../domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import { CanvasProgressiveDocumentAssembler } from '../../../../domain/surface/canvas/application/services/CanvasStreamingGenerationService.js';
import { consumeCanvasGenerationStream } from './CanvasGenerationStreamConsumer.js';

export type CanvasDocumentStatus = 'idle' | 'generating' | 'ready' | 'error';

export interface CanvasDocumentHealth {
  /** True when the document contains at least one G4 diagnostic card. */
  isPartiallySalvaged: boolean;
  /** Number of diagnostic cards found across the whole node tree. */
  diagnosticCount: number;
  /** Total number of nodes in the tree (all families, all depths). */
  totalNodes: number;
}

export interface CanvasDocumentState {
  document: CanvasDocument | null;
  status: CanvasDocumentStatus;
  error: Error | null;
  health: CanvasDocumentHealth;
}

export interface CanvasGenerateOptions {
  context?: Record<string, unknown>;
}

export interface UseCanvasDocumentResult extends CanvasDocumentState {
  setDocument: (doc: CanvasDocument | null) => void;
  generate: (prompt: string, options?: CanvasGenerateOptions) => Promise<void>;
  /** D4: SSE-streaming generation over the governed generate-stream route. */
  generateStreaming: (prompt: string, options?: CanvasGenerateOptions) => Promise<void>;
  reset: () => void;
}

/** Counts diagnostic cards and total nodes across the whole tree. */
function inspectHealth(nodes: readonly CanvasNode[]): CanvasDocumentHealth {
  let diagnosticCount = 0;
  let totalNodes = 0;
  const walk = (list: readonly CanvasNode[]): void => {
    for (const node of list) {
      totalNodes += 1;
      if (node.type === 'card' && node.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)) {
        diagnosticCount += 1;
      }
      if (node.type === 'container') {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return { isPartiallySalvaged: diagnosticCount > 0, diagnosticCount, totalNodes };
}

const EMPTY_HEALTH: CanvasDocumentHealth = {
  isPartiallySalvaged: false,
  diagnosticCount: 0,
  totalNodes: 0,
};

/** G7 pure health computation: exported for direct unit testing. */
export function inspectCanvasHealth(nodes: readonly CanvasNode[]): CanvasDocumentHealth {
  let diagnosticCount = 0;
  let totalNodes = 0;
  const walk = (list: readonly CanvasNode[]): void => {
    for (const node of list) {
      totalNodes += 1;
      if (node.type === 'card' && node.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)) {
        diagnosticCount += 1;
      }
      if (node.type === 'container') {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return { isPartiallySalvaged: diagnosticCount > 0, diagnosticCount, totalNodes };
}

export function useCanvasDocument(
  serviceOptions: CanvasPromptGenerationServiceOptions,
): UseCanvasDocumentResult {
  const service = useMemo(
    () => new CanvasPromptGenerationService(serviceOptions),
    // The caller owns the options identity; rebuilding per render would
    // recreate the provider chain unnecessarily.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [document, setDocumentState] = useState<CanvasDocument | null>(null);
  const [status, setStatus] = useState<CanvasDocumentStatus>('idle');
  const [error, setError] = useState<Error | null>(null);
  const [health, setHealth] = useState<CanvasDocumentHealth>(EMPTY_HEALTH);

  const setDocument = useCallback((doc: CanvasDocument | null) => {
    setDocumentState(doc);
    setHealth(doc ? inspectCanvasHealth(doc.nodes) : EMPTY_HEALTH);
    setStatus(doc ? 'ready' : 'idle');
    setError(null);
  }, []);

  const generate = useCallback(
    async (prompt: string, options?: CanvasGenerateOptions): Promise<void> => {
      setStatus('generating');
      setError(null);
      try {
        const outcome: CanvasGenerationOutcome = await service.generate(prompt, options?.context);
        setDocumentState(outcome.document);
        setHealth(inspectCanvasHealth(outcome.document.nodes));
        setStatus('ready');
      } catch (err: unknown) {
        setError(err instanceof Error ? err : new Error(String(err)));
        setStatus('error');
      }
    },
    [service],
  );

  const reset = useCallback(() => {
    setDocumentState(null);
    setHealth(EMPTY_HEALTH);
    setStatus('idle');
    setError(null);
  }, []);

  const generateStreaming = useCallback(
    async (prompt: string, options?: CanvasGenerateOptions): Promise<void> => {
      // Streaming requires a browser fetch exposing response.body; SSR and
      // body-less transports fall back to the single-shot generate path.
      if (typeof window === 'undefined') {
        await generate(prompt, options);
        return;
      }
      setStatus('generating');
      setError(null);
      let response: Response | null = null;
      try {
        response = await fetch('/api/web/canvas/workspace', {
          method: 'POST',
          headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'generate-stream', prompt, context: options?.context }),
        });
      } catch {
        await generate(prompt, options);
        return;
      }
      if (!response.ok || !response.body) {
        await generate(prompt, options);
        return;
      }
      const assembler = new CanvasProgressiveDocumentAssembler();
      let settled: 'done' | 'error' | null = null;
      try {
        await consumeCanvasGenerationStream(response, {
          onChunk: (text) => {
            const partial = assembler.push(text);
            if (partial) {
              // Progressive render: every assembled partial becomes the
              // live document while the stream keeps flowing (status
              // stays 'generating', so streaming overlays stay active).
              setDocumentState(partial);
              setHealth(inspectCanvasHealth(partial.nodes));
            }
          },
          onDone: (document) => {
            settled = 'done';
            const finalDocument = document ?? assembler.finish();
            setDocumentState(finalDocument);
            setHealth(finalDocument ? inspectCanvasHealth(finalDocument.nodes) : EMPTY_HEALTH);
            setStatus('ready');
          },
          onError: (message) => {
            settled = 'error';
            setError(new Error(message));
            setStatus('error');
          },
        });
      } catch (err: unknown) {
        setError(err instanceof Error ? err : new Error(String(err)));
        setStatus('error');
        return;
      }
      if (settled === null) {
        // Truncated stream (connection cut before a terminal event):
        // keep deterministic fail-closed semantics — assembled partials
        // survive as a ready document, otherwise surface an error.
        const assembled = assembler.rawLength > 0 ? assembler.finish() : null;
        if (assembled) {
          setDocumentState(assembled);
          setHealth(inspectCanvasHealth(assembled.nodes));
          setStatus('ready');
        } else {
          setError(new Error('Canvas generation stream ended without a completion event.'));
          setStatus('error');
        }
      }
    },
    [generate],
  );

  return { document, status, error, health, setDocument, generate, generateStreaming, reset };
}
