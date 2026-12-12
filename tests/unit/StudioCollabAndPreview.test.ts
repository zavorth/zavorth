import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsSqlitePersistenceAdapter } from '../../src/domain/channels/collab/YjsSqlitePersistenceAdapter.js';
import { HocuspocusCollabServer } from '../../src/domain/channels/collab/HocuspocusCollabServer.js';

describe('Onda F4: Studio Hocuspocus CRDT Collab & Yjs Persistence', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists and reloads Yjs document updates via YjsSqlitePersistenceAdapter', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f4-yjs-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'collab.sqlite');

    const adapter1 = new YjsSqlitePersistenceAdapter({ dbPath });
    const doc1 = new Y.Doc();
    doc1.getText('content').insert(0, 'Hello Studio CRDT');
    const update = Y.encodeStateAsUpdate(doc1);
    adapter1.storeUpdate('tenant1:doc1', update);
    adapter1.close();

    const adapter2 = new YjsSqlitePersistenceAdapter({ dbPath });
    try {
      const doc2 = new Y.Doc();
      await adapter2.loadDocument('tenant1:doc1', doc2);
      expect(doc2.getText('content').toString()).toBe('Hello Studio CRDT');
    } finally {
      adapter2.close();
    }
  });

  it('delegates non-collab HTTP upgrade paths without touching the socket', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f4-ws-'));
    tempDirs.push(tmpDir);
    const persistence = new YjsSqlitePersistenceAdapter({
      dbPath: path.join(tmpDir, 'collab.sqlite'),
    });
    const server = new HocuspocusCollabServer({ persistence });

    const handled = server.handleUpgrade(
      { url: '/api/display/ws' } as http.IncomingMessage,
      {} as Duplex,
      Buffer.alloc(0),
    );
    expect(handled).toBe(false);
    await server.destroy();
  });
});
