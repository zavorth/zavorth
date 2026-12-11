import { useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface StudioCollabDocState {
  readonly doc: Y.Doc;
  readonly text: string;
  readonly connected: boolean;
  readonly updateText: (nextText: string) => void;
}

export function useStudioCollabDoc(
  tenantId: string,
  documentId: string,
  initialText: string,
): StudioCollabDocState {
  const docRef = useRef<Y.Doc | null>(null);
  if (!docRef.current) {
    docRef.current = new Y.Doc();
  }
  const doc = docRef.current;

  const [text, setText] = useState<string>(initialText);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const yText = doc.getText('content');
    if (yText.length === 0 && initialText.length > 0) {
      doc.transact(() => {
        yText.insert(0, initialText);
      }, 'local-init');
    }

    const observer = () => {
      setText(yText.toString());
    };
    yText.observe(observer);

    let ws: WebSocket | null = null;
    try {
      if (typeof window !== 'undefined' && typeof WebSocket !== 'undefined') {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = `${proto}//${window.location.host}/collab/${encodeURIComponent(tenantId)}/${encodeURIComponent(documentId)}`;
        ws = new WebSocket(url);
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => setConnected(true);
        ws.onclose = () => setConnected(false);
        ws.onerror = () => setConnected(false);
        ws.onmessage = (event) => {
          if (event.data instanceof ArrayBuffer) {
            const update = new Uint8Array(event.data);
            if (update.byteLength > 0) {
              Y.applyUpdate(doc, update, 'remote-ws');
            }
          }
        };
      }
    } catch {
      setConnected(false);
    }

    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin !== 'remote-ws' && ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(update);
        } catch (error) { rendererLogger.debug('Ignore transient socket send failures.', error); }
      }
    };
    doc.on('update', onUpdate);

    return () => {
      yText.unobserve(observer);
      doc.off('update', onUpdate);
      if (ws) {
        try {
          ws.close();
        } catch (error) { rendererLogger.debug('Ignore close failures.', error); }
      }
    };
  }, [doc, tenantId, documentId, initialText]);

  const updateText = (nextText: string) => {
    const yText = doc.getText('content');
    doc.transact(() => {
      yText.delete(0, yText.length);
      yText.insert(0, nextText);
    }, 'local-edit');
  };

  return { doc, text, connected, updateText };
}
