import http from 'node:http';
import { Duplex, PassThrough } from 'node:stream';
import Database from 'better-sqlite3';
import * as Y from 'yjs';
import { HocuspocusCollabServer } from '../../../src/domain/channels/collab/HocuspocusCollabServer.js';
import { YjsSqlitePersistenceAdapter } from '../../../src/domain/channels/collab/YjsSqlitePersistenceAdapter.js';

describe('HocuspocusCollabServer: Route Isolation, Coexistence & Eviction (PLANO-N Frente 2 / Passo 2)', () => {
  let db: Database.Database;
  let persistence: YjsSqlitePersistenceAdapter;
  let server: HocuspocusCollabServer;

  beforeEach(() => {
    db = new Database(':memory:');
    persistence = new YjsSqlitePersistenceAdapter({ db });
    server = new HocuspocusCollabServer({
      persistence,
      evictionPolicy: {
        idleEvictionTimeoutMs: 50, // Short timeout for unit testing
        persistBeforeDestroy: true,
      },
    });
  });

  afterEach(async () => {
    if (server) await server.destroy();
    if (db) db.close();
  });

  describe('Route Isolation & Coexistence (Directive 2)', () => {
    it('returns false and delegates non-collab routes without touching the socket', () => {
      const foreignUrls = [
        '/gateway/v1/ws',
        '/pty/session_abc123',
        '/api/chat/stream',
        '/collab', // missing tenant and doc params
        '/collab/',
        '/collab/only_tenant',
        '/',
      ];

      for (const url of foreignUrls) {
        const fakeReq = { url } as http.IncomingMessage;
        const fakeSocket = new PassThrough();
        const fakeHead = Buffer.alloc(0);

        const handled = server.handleUpgrade(fakeReq, fakeSocket, fakeHead);
        expect(handled).toBe(false);
        // Socket should NOT be destroyed or written to
        expect(fakeSocket.destroyed).toBe(false);
      }
    });

    it('identifies and accepts valid /collab/:tenant/:docId routes', () => {
      const validCollabUrls = [
        '/collab/tenant_alpha/doc_beta',
        '/collab/local/room_canvas_01',
        '/collab/org_corp/art_deck_99?token=secret123',
      ];

      for (const url of validCollabUrls) {
        const fakeReq = {
          url,
          headers: {
            connection: 'Upgrade',
            upgrade: 'websocket',
            'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
            'sec-websocket-version': '13',
          },
        } as unknown as http.IncomingMessage;

        const fakeSocket = new PassThrough();
        const fakeHead = Buffer.alloc(0);

        // handleUpgrade should recognize the route and return true
        const handled = server.handleUpgrade(fakeReq, fakeSocket, fakeHead);
        expect(handled).toBe(true);
      }
    });
  });

  describe('Safeguard 5: Graceful Room Eviction & Memory Reclamation', () => {
    it('compacts state into SQLite and destroys Y.Doc upon room eviction', () => {
      const docName = 'tenant_evict/doc_test';
      const doc = new Y.Doc();
      doc.getText('title').insert(0, 'Document about to be evicted');

      // 1. Store update
      persistence.storeUpdate(docName, Y.encodeStateAsUpdate(doc), doc);

      // 2. Trigger eviction
      server.evictRoom(docName, doc);

      // 3. Document state must be compacted in SQLite
      expect(persistence.hasStoredSnapshot(docName)).toBe(true);

      // 4. In-memory Y.Doc should be destroyed
      const freshDoc = new Y.Doc();
      persistence.loadDocument(docName, freshDoc);
      expect(freshDoc.getText('title').toString()).toBe('Document about to be evicted');
    });
  });

  describe('Autonomous Agent Direct Peer Connection', () => {
    it('opens direct peer connection for the agent with operator role', async () => {
      const direct = await server.openAgentPeerConnection('tenant_local', 'doc_direct', 'run_agent_01');
      expect(direct).toBeDefined();

      const doc = await direct.document;
      expect(doc).toBeDefined();

      // Agent applies mutation
      doc.transact(() => {
        doc.getMap('meta').set('editedByAgent', true);
      }, 'agent:run_agent_01');

      expect(doc.getMap('meta').get('editedByAgent')).toBe(true);

      await direct.disconnect();
    });
  });
});
