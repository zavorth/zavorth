import * as Y from 'yjs';
import {
  isAgentOrigin,
  isHumanOrigin,
  AGENT_ORIGIN_PREFIX,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtContract.js';

describe('Frente 2 (Passo 3) — CrdtUndoIsolation & Anti-Echo Suite', () => {
  it('isolates human UndoManager so Ctrl+Z undoes only human typing and preserves agent insertions intact', () => {
    const doc = new Y.Doc();
    const humanClientId = 'client_human_88';
    const agentOrigin = `${AGENT_ORIGIN_PREFIX}refine_task_1`;

    const text = doc.getText('document_body');
    const nodes = doc.getArray<string>('node_ids');

    // 1. Initialize Y.UndoManager configured strictly to track only the human client origin
    const humanUndoManager = new Y.UndoManager([text, nodes], {
      trackedOrigins: new Set([humanClientId]),
      captureTimeout: 0,
    });

    // 2. Human types initial paragraph
    doc.transact(() => {
      text.insert(0, 'First human sentence. ');
      nodes.push(['node_human_1']);
    }, humanClientId);

    expect(text.toString()).toBe('First human sentence. ');
    expect(nodes.toArray()).toEqual(['node_human_1']);
    expect(humanUndoManager.undoStack.length).toBe(1);

    // 3. Human types a second sentence
    doc.transact(() => {
      text.insert(text.length, 'Second human sentence.');
    }, humanClientId);

    expect(text.toString()).toBe('First human sentence. Second human sentence.');

    // 4. Agent intervenes concurrently: inserts a design element and autonomous text
    doc.transact(() => {
      // Agent inserts its own node ID
      nodes.push(['node_agent_ai_block_1']);
      // Agent prepends an AI banner
      text.insert(0, '[AI Banner: Minimalist Design] ');
    }, agentOrigin);

    expect(text.toString()).toBe('[AI Banner: Minimalist Design] First human sentence. Second human sentence.');
    expect(nodes.toArray()).toEqual(['node_human_1', 'node_agent_ai_block_1']);

    // The human UndoManager must NOT have tracked the agent transaction
    // The undo stack length must only reflect human steps
    expect(isAgentOrigin(agentOrigin)).toBe(true);

    // 5. Human operator presses Ctrl+Z (Undo)
    humanUndoManager.undo();

    // Verify: The second human sentence was undone, but the AI banner and AI node remain completely intact!
    expect(text.toString()).toBe('[AI Banner: Minimalist Design] First human sentence. ');
    expect(nodes.toArray()).toEqual(['node_human_1', 'node_agent_ai_block_1']);

    // 6. Human presses Ctrl+Z again
    humanUndoManager.undo();

    // Verify: The first human sentence is undone, but the AI banner and AI node STILL remain intact!
    expect(text.toString()).toBe('[AI Banner: Minimalist Design] ');
    expect(nodes.toArray()).toEqual(['node_agent_ai_block_1']);

    // 7. Human presses Ctrl+Y (Redo)
    humanUndoManager.redo();
    expect(text.toString()).toBe('[AI Banner: Minimalist Design] First human sentence. ');
    expect(nodes.toArray()).toEqual(['node_human_1', 'node_agent_ai_block_1']);

    humanUndoManager.destroy();
    doc.destroy();
  });

  it('anti-echo safeguard: reactive listeners immediately ignore agent-originated transactions', () => {
    const doc = new Y.Doc();
    const agentOrigin = `${AGENT_ORIGIN_PREFIX}swarm_worker_7`;
    const humanOrigin = 'user:operator_jane';

    const text = doc.getText('anti_echo_stream');
    let humanTriggerCount = 0;
    let agentEchoTriggerCount = 0;

    // Reactive listener simulating an agent service observing document updates
    doc.on('update', (_update: Uint8Array, origin: unknown) => {
      // Anti-Echo Guard: immediately stop if transaction originated from an agent
      if (isAgentOrigin(origin)) {
        return;
      }

      if (isHumanOrigin(origin)) {
        humanTriggerCount++;
      } else {
        agentEchoTriggerCount++;
      }
    });

    // 1. Human makes an edit -> listener reacts
    doc.transact(() => {
      text.insert(0, 'User edits text');
    }, humanOrigin);

    expect(humanTriggerCount).toBe(1);
    expect(agentEchoTriggerCount).toBe(0);

    // 2. Agent makes 10 rapid mutations -> listener ignores all of them, preventing infinite cascading loops
    for (let i = 0; i < 10; i++) {
      doc.transact(() => {
        text.insert(text.length, ` [AI Step ${i}]`);
      }, agentOrigin);
    }

    // Still exactly 1 human trigger, 0 agent echo triggers
    expect(humanTriggerCount).toBe(1);
    expect(agentEchoTriggerCount).toBe(0);

    doc.destroy();
  });
});
