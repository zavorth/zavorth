'use client';

/**
 * CanvasArtifactDrawerHost — the client composition that wires the
 * artifact drawer to the session artifact channel.
 *
 * Polls the governed latest-visual-artifact action (the channel the
 * emit_visual_artifact tool feeds server-side) and slides the drawer open
 * whenever a NEW artifact attempt appears. Polling is paused while the
 * drawer is open (the artifact is already on screen) and resumes on close,
 * so a subsequent emission re-opens it.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CanvasArtifactDrawer, type CanvasArtifact } from './CanvasArtifactDrawer.js';

export interface CanvasArtifactDrawerHostProps {
  /** Optional canvas session id; defaults to the shared default session. */
  readonly sessionId?: string;
  /** Poll interval in milliseconds. Default 3000. */
  readonly pollIntervalMs?: number;
  /** When true, renders embedded inside the unified sidebar rather than as a fixed viewport overlay (ADR-001). */
  readonly embedded?: boolean;
  /** Notification callback when a new artifact is received. */
  readonly onArtifactReceived?: (artifact: CanvasArtifact) => void;
}

export function CanvasArtifactDrawerHost({
  sessionId,
  pollIntervalMs = 3000,
  embedded = false,
  onArtifactReceived,
}: CanvasArtifactDrawerHostProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [artifact, setArtifact] = useState<CanvasArtifact | null>(null);
  const lastAttemptIdRef = useRef<string | null>(null);

  const poll = useCallback(async (): Promise<void> => {
    try {
      const params = new URLSearchParams({ action: 'latest-visual-artifact' });
      if (sessionId) params.set('sessionId', sessionId);
      const response = await fetch(`/api/web/canvas/workspace?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        result?: { artifact?: CanvasArtifact | null };
      };
      const artifact = payload.ok === true ? payload.result?.artifact ?? null : null;
      if (artifact && artifact.attemptId && artifact.attemptId !== lastAttemptIdRef.current) {
        lastAttemptIdRef.current = artifact.attemptId;
        setArtifact(artifact);
        setOpen(true);
        onArtifactReceived?.(artifact);
      }
    } catch {
      // The drawer never breaks the chat on transport errors.
    }
  }, [sessionId, onArtifactReceived]);

  useEffect(() => {
    if (open) return undefined;
    const timer = setInterval(() => {
      void poll();
    }, pollIntervalMs);
    void poll();
    return () => clearInterval(timer);
  }, [open, poll, pollIntervalMs]);

  const handleClose = useCallback(() => setOpen(false), []);

  return React.createElement(CanvasArtifactDrawer, {
    open,
    artifact,
    onClose: handleClose,
    embedded,
  });
}
