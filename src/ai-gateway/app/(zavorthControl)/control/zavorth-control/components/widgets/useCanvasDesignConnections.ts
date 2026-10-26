'use client';

/**
 * useCanvasDesignConnections — the studio panel's leg of the connection
 * cards' state. The connect FLOW lives in the chat's card; this hook only
 * answers which cloud hands are live, so the export menu can mark them.
 * A failed ask answers an empty list — the menu simply shows no marks it
 * cannot honestly deliver.
 */

import { useEffect, useState } from 'react';

export interface CanvasDesignConnectionState {
  service: string;
  connected: boolean;
}

export interface UseCanvasDesignConnectionsResult {
  connections: CanvasDesignConnectionState[];
}

export function useCanvasDesignConnections(): UseCanvasDesignConnectionsResult {
  const [connections, setConnections] = useState<CanvasDesignConnectionState[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/web/canvas/export/connections', { headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('The connection list is unavailable.');
        }
        return (await response.json()) as { connections?: CanvasDesignConnectionState[] };
      })
      .then((data) => {
        if (!cancelled) {
          setConnections(Array.isArray(data.connections) ? data.connections : []);
        }
      })
      .catch(() => {
        // No marks without the truth: an empty list renders plain labels.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { connections };
}
