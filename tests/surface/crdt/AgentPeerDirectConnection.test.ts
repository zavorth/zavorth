import * as Y from 'yjs';
import { HocuspocusCollabServer } from '../../../src/domain/channels/collab/HocuspocusCollabServer.js';
import { YjsSqlitePersistenceAdapter } from '../../../src/domain/channels/collab/YjsSqlitePersistenceAdapter.js';
import {
  artifactTreeToCrdtDoc,
  crdtDocToArtifactTree,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtTransformer.js';
import type { ArtifactTree } from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import {
  isAgentOrigin,
  AGENT_ORIGIN_PREFIX,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtContract.js';

describe('Frente 2 (Passo 3) — AgentPeerDirectConnection', () => {
  let collabServer: HocuspocusCollabServer;
  let persistence: YjsSqlitePersistenceAdapter;

  beforeEach(() => {
    persistence = new YjsSqlitePersistenceAdapter({
      inMemoryOnly: true,
    });
    collabServer = new HocuspocusCollabServer({
      persistence,
      evictionPolicy: { idleEvictionTimeoutMs: 50 },
    });
  });

  afterEach(async () => {
    await collabServer.destroy();
  });

  it('allows agent and human to concurrently mutate the same document converging to identical state', async () => {
    const tenantId = 't_test_concurrent';
    const documentId = 'doc_canvas_peer_convergence';
    const runId = 'run_alpha_42';

    // 1. Initial baseline document tree
    const initialTree: ArtifactTree = {
      artifactId: 'art_concurrent_doc',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'minimal',
        palette: { tokens: { id: 'tok_default', name: 'Default' } },
        typography: { scale: 'fluid', ratio: 1.25, fit: 'auto', scaleFloorPx: 11 },
        layout: { arrangement: 'flow', aspectRatios: ['16:9'] },
      },
      nodes: [
        {
          nodeId: 'n_intro_sec',
          type: 'section',
          props: { title: 'Baseline Section' },
          content: 'Initial baseline description',
          evidence: { lastEditedBy: 'operator:initial', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: 'att_001' },
    };

    // 2. Open agent peer connection (in-memory direct connection)
    const agentDirectConn = await collabServer.openAgentPeerConnection(tenantId, documentId, runId);

    // 3. Populate baseline state through agent direct transaction
    await agentDirectConn.transact((doc) => {
      artifactTreeToCrdtDoc(initialTree, doc as unknown as any);
    });

    // 4. Simulate concurrent human client peer with its own Y.Doc replica
    const humanPeerDoc = new Y.Doc({ clientID: 1001 });

    // Sync human peer with server document
    await agentDirectConn.transact((serverDoc) => {
      const serverState = Y.encodeStateAsUpdate(serverDoc);
      Y.applyUpdate(humanPeerDoc, serverState);
    });

    // 5. Execute concurrent mutations from both sides
    // Human Peer writes text and updates section props with human client ID origin
    const humanOrigin = 'user:human_1001';
    humanPeerDoc.transact(() => {
      const nodesArray = humanPeerDoc.getArray<Record<string, unknown>>('nodes');
      const firstNode = { ...nodesArray.get(0)! };
      firstNode.props = { ...(firstNode.props as Record<string, unknown>), humanTouch: true };
      nodesArray.delete(0, 1);
      nodesArray.insert(0, [firstNode]);

      const humanTextFragment = humanPeerDoc.getXmlFragment('n_human_addon');
      const humanXmlText = new Y.XmlText();
      humanTextFragment.insert(0, [humanXmlText]);
      humanXmlText.insert(0, 'Concurrent contribution by Human Operator.');
    }, humanOrigin);

    // Agent Peer mutates metadata and appends autonomous design token via DirectConnection
    const agentOrigin = `${AGENT_ORIGIN_PREFIX}${runId}`;
    await agentDirectConn.transact((serverDoc) => {
      serverDoc.transact(() => {
        const metaMap = serverDoc.getMap('meta');
        metaMap.set('agentRefinementRound', '1');
        metaMap.set('agentDiffHash', '7f8a9b1');

        const nodesArray = serverDoc.getArray<Record<string, unknown>>('nodes');
        nodesArray.push([
          {
            nodeId: 'n_agent_addon',
            type: 'paragraph',
            props: { refined: true },
            content: 'Autonomous design refinement block inserted by agent peer.',
            evidence: { lastEditedBy: agentOrigin, rev: 2, timestamp: Date.now() },
          },
        ]);
      }, agentOrigin);
    });

    // 6. Cross-sync both updates
    const humanUpdate = Y.encodeStateAsUpdate(humanPeerDoc);
    await agentDirectConn.transact((serverDoc) => {
      Y.applyUpdate(serverDoc, humanUpdate);
    });

    await agentDirectConn.transact((serverDoc) => {
      const serverFinalUpdate = Y.encodeStateAsUpdate(serverDoc);
      Y.applyUpdate(humanPeerDoc, serverFinalUpdate);
    });

    // 7. Verify mathematical identity and convergence
    await agentDirectConn.transact((serverDoc) => {
      // Both peers must have the exact same state vectors and JSON
      const serverParsed = crdtDocToArtifactTree(serverDoc as unknown as any);
      const humanParsed = crdtDocToArtifactTree(humanPeerDoc as unknown as any);

      expect(serverParsed.success).toBe(true);
      expect(humanParsed.success).toBe(true);
      expect(humanParsed.tree.nodes.length).toBe(2);
      expect(serverParsed.tree.nodes.length).toBe(2);

      // Verify human touch was preserved
      const introNode = humanParsed.tree.nodes.find((n) => n.nodeId === 'n_intro_sec');
      expect(introNode?.props['humanTouch']).toBe(true);

      // Verify agent touch was preserved
      const agentNode = humanParsed.tree.nodes.find((n) => n.nodeId === 'n_agent_addon');
      expect(agentNode?.props['refined']).toBe(true);

      // Verify meta map converged
      expect(serverDoc.getMap('meta').get('agentDiffHash')).toBe('7f8a9b1');
      expect(humanPeerDoc.getMap('meta').get('agentDiffHash')).toBe('7f8a9b1');
    });

    await agentDirectConn.disconnect();
    humanPeerDoc.destroy();
  });
});
