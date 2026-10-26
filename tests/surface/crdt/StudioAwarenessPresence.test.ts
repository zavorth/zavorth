import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import {
  CanvasCollabClient,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/collab/CanvasCollabClient.js';
import {
  DesignSelectionBridge,
} from '../../../src/domain/surface/design/DesignSelectionBridge.js';
import {
  deriveOperatorColor,
  DEFAULT_OPERATOR_COLORS,
} from '../../../src/application/actors/SessionPresenceService.js';
import {
  mapAgentStatusToGhostAction,
  isAgentOrigin,
  isHumanOrigin,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtContract.js';

describe('Frente 2 (Passo 4) — Studio Real-Time Awareness and Multi-Cursor Presence', () => {
  let bridge: DesignSelectionBridge;

  beforeEach(() => {
    bridge = new DesignSelectionBridge();
  });

  describe('1. Agent Awareness Presence & Status Transitions', () => {
    it('accurately maps semantic status strings to canonical ghost cursor actions', () => {
      expect(mapAgentStatusToGhostAction('Lendo canvas...')).toBe('resolving-node');
      expect(mapAgentStatusToGhostAction('Resolvendo nó AST')).toBe('resolving-node');
      expect(mapAgentStatusToGhostAction('Aplicando refinamento...')).toBe('calculating-mutation');
      expect(mapAgentStatusToGhostAction('Calculando mutação')).toBe('calculating-mutation');
      expect(mapAgentStatusToGhostAction('Sincronizando árvore')).toBe('synchronizing-tree');
      expect(mapAgentStatusToGhostAction('Sintetizando layout')).toBe('generating');
      expect(mapAgentStatusToGhostAction('Concluído')).toBe('idle');
      expect(mapAgentStatusToGhostAction('Ready')).toBe('idle');
      expect(mapAgentStatusToGhostAction('Desconhecido')).toBe('pointing');
    });

    it('correctly discriminates agent origin from human origin', () => {
      expect(isAgentOrigin('agent:zavorth_run1')).toBe(true);
      expect(isAgentOrigin('agent:autonomous_peer')).toBe(true);
      expect(isAgentOrigin('user_operator_42')).toBe(false);
      expect(isAgentOrigin(null)).toBe(false);

      expect(isHumanOrigin('user_operator_42')).toBe(true);
      expect(isHumanOrigin('agent:zavorth_run1')).toBe(false);
      expect(isHumanOrigin(null)).toBe(false);
    });

    it('derives ZavorthGhostCursorState with action morphing and diffHash from awareness', () => {
      const client = new CanvasCollabClient({
        sessionId: 'session_awareness_agent',
        actorId: 'human_operator_1',
        displayName: 'Operator Alice',
      });

      // No agent initially
      expect(client.computeAgentGhostCursor()).toBeNull();

      // Agent joins the awareness room
      const agentDoc = new Y.Doc({ clientID: 2002 });
      const agentAwareness = new Awareness(agentDoc);
      agentAwareness.setLocalStateField('user', {
        actorId: 'agent:zavorth_peer',
        displayName: 'ZAVORTH',
        role: 'agent',
        color: '#f4f4f5',
        cursor: { x: 320, y: 240 },
        selection: { nodeId: 'n_target_banner' },
        bounds: { x: 300, y: 220, width: 200, height: 80 },
        statusText: 'Lendo canvas...',
        diffHash: 'a1b2c3d',
        isTyping: false,
        clientTimestamp: Date.now(),
      });

      const disconnect = client.connectInMemory(agentAwareness);

      // Verify client detects the agent peer
      const ghost = client.computeAgentGhostCursor();
      expect(ghost).not.toBeNull();
      expect(ghost?.visible).toBe(true);
      expect(ghost?.operatorLabel).toBe('ZAVORTH');
      expect(ghost?.action).toBe('resolving-node');
      expect(ghost?.targetElementId).toBe('n_target_banner');
      expect(ghost?.diffHash).toBe('a1b2c3d');
      expect(ghost?.activeNodeBounds).toEqual({ x: 300, y: 220, width: 200, height: 80 });

      // Agent transitions status to "Aplicando refinamento..."
      agentAwareness.setLocalStateField('user', {
        actorId: 'agent:zavorth_peer',
        displayName: 'ZAVORTH',
        role: 'agent',
        color: '#f4f4f5',
        cursor: { x: 320, y: 240 },
        selection: { nodeId: 'n_target_banner' },
        statusText: 'Aplicando refinamento...',
        diffHash: 'a1b2c3d',
        isTyping: false,
        clientTimestamp: Date.now(),
      });

      const mutatedGhost = client.computeAgentGhostCursor();
      expect(mutatedGhost?.action).toBe('calculating-mutation');

      disconnect();
      client.destroy();
      agentAwareness.destroy();
    });
  });

  describe('2. Multi-Operator Selection & Cursor Bridge', () => {
    it('tracks concurrent operator selections and cursors without mutual contamination', () => {
      const op1 = bridge.updateOperatorSelection('op_alice', {
        displayName: 'Alice Cooper',
        cursor: { x: 120, y: 250 },
        activeNodeId: 'node_hero_title',
        bounds: { x: 100, y: 240, width: 350, height: 60 },
      });

      const op2 = bridge.updateOperatorSelection('op_bob', {
        displayName: 'Bob Dylan',
        cursor: { x: 500, y: 400 },
        activeNodeId: 'node_pricing_table',
        bounds: { x: 480, y: 390, width: 280, height: 180 },
      });

      expect(op1.actorId).toBe('op_alice');
      expect(op1.displayName).toBe('Alice Cooper');
      expect(op1.cursor).toEqual({ x: 120, y: 250 });
      expect(op1.activeNodeId).toBe('node_hero_title');

      expect(op2.actorId).toBe('op_bob');
      expect(op2.displayName).toBe('Bob Dylan');
      expect(op2.cursor).toEqual({ x: 500, y: 400 });
      expect(op2.activeNodeId).toBe('node_pricing_table');

      // Assert retrieval
      expect(bridge.getOperatorSelection('op_alice')).toEqual(op1);
      expect(bridge.getOperatorSelection('op_bob')).toEqual(op2);
      expect(bridge.getOperatorSelection('nonexistent')).toBeNull();

      // Assert list
      const list = bridge.listOperatorSelections();
      expect(list).toHaveLength(2);
      expect(list.map((s) => s.actorId)).toEqual(['op_alice', 'op_bob']);
    });

    it('evicts stale operator selections past TTL', () => {
      bridge.updateOperatorSelection('stale_user', {
        displayName: 'Stale User',
        cursor: { x: 10, y: 10 },
      });

      expect(bridge.listOperatorSelections(60_000)).toHaveLength(1);
      // Under a 0ms TTL, stale entries are purged
      expect(bridge.listOperatorSelections(-1)).toHaveLength(0);
      expect(bridge.getOperatorSelection('stale_user')).toBeNull();
    });

    it('allows atomic removal and clearing of operator selections', () => {
      bridge.updateOperatorSelection('user_1', { displayName: 'User 1' });
      bridge.updateOperatorSelection('user_2', { displayName: 'User 2' });

      expect(bridge.removeOperatorSelection('user_1')).toBe(true);
      expect(bridge.removeOperatorSelection('user_1')).toBe(false);
      expect(bridge.listOperatorSelections()).toHaveLength(1);

      bridge.clearOperatorSelections();
      expect(bridge.listOperatorSelections()).toHaveLength(0);
    });
  });

  describe('3. Canonical Operator Color Palette Derivation', () => {
    it('deterministically maps operator IDs into canonical palette colors', () => {
      const colorAlice1 = deriveOperatorColor('op_alice');
      const colorAlice2 = deriveOperatorColor('op_alice');
      expect(colorAlice1).toBe(colorAlice2);
      expect(DEFAULT_OPERATOR_COLORS).toContain(colorAlice1);

      const colorBob = deriveOperatorColor('op_bob');
      expect(DEFAULT_OPERATOR_COLORS).toContain(colorBob);
    });

    it('assigns canonical colors automatically when updating operator selections', () => {
      const state = bridge.updateOperatorSelection('actor_charlie', {
        displayName: 'Charlie Parker',
      });
      expect(state.color).toBe(deriveOperatorColor('actor_charlie'));
      expect(DEFAULT_OPERATOR_COLORS).toContain(state.color);
    });
  });

  describe('4. End-to-End Multi-Operator Awareness Synchronization', () => {
    it('syncs 2 human operators and 1 agent peer via in-memory awareness channels', () => {
      const client1 = new CanvasCollabClient({
        sessionId: 'session_trio',
        actorId: 'human_alice',
        displayName: 'Alice',
      });

      const client2 = new CanvasCollabClient({
        sessionId: 'session_trio',
        actorId: 'human_bob',
        displayName: 'Bob',
      });

      const clientAgent = new CanvasCollabClient({
        sessionId: 'session_trio',
        actorId: 'agent:zavorth',
        displayName: 'Zavorth AI',
        role: 'operator',
      });

      // Update positions
      client1.updateCursor(150, 200);
      client2.updateCursor(450, 600);
      clientAgent.updateCursor(300, 300);
      clientAgent.setLocalState({
        agentAction: 'resolving-node',
        bounds: { x: 280, y: 280, width: 140, height: 40 },
        diffHash: 'f4e3d2c',
      });

      // Cross-connect clients
      const d1 = client1.connectInMemory(client2.getAwareness());
      const d2 = client1.connectInMemory(clientAgent.getAwareness());

      // Client 1 perspective:
      // Should have 1 remote human (Bob) and 1 agent ghost cursor
      const remotes1 = client1.computeRemoteHumanCursors();
      expect(remotes1).toHaveLength(1);
      expect(remotes1[0]?.actorId).toBe('human_bob');
      expect(remotes1[0]?.displayName).toBe('Bob');
      expect(remotes1[0]?.x).toBe(450);
      expect(remotes1[0]?.y).toBe(600);

      const ghost1 = client1.computeAgentGhostCursor();
      expect(ghost1).not.toBeNull();
      expect(ghost1?.operatorLabel).toBe('Zavorth AI');
      expect(ghost1?.action).toBe('resolving-node');
      expect(ghost1?.diffHash).toBe('f4e3d2c');

      // Cleanup
      d1();
      d2();
      client1.destroy();
      client2.destroy();
      clientAgent.destroy();
    });
  });
});
