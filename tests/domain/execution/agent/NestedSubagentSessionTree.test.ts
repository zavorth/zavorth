import {
  NestedSubagentSessionTreeService,
  type NestedSubagentNode,
} from '../../../../src/domain/execution/agents/subagent-runtime/NestedSubagentSessionTreeService.js';

describe('NestedSubagentSessionTreeService - Claude Code 2.0 Parity & Tree Hierarchy', () => {
  let treeService: NestedSubagentSessionTreeService;
  const ROOT_SESSION = 'session_master_main_chat';

  beforeEach(() => {
    treeService = new NestedSubagentSessionTreeService(3); // maxDepth = 3
  });

  it('spawns a root subagent and establishes node identity and boundary', () => {
    const node = treeService.spawnRootSubagent(ROOT_SESSION, {
      roleId: 'researcher',
      goal: 'Explore external documentation and summarize API contracts',
      allowedTools: ['web_search', 'fetch_page'],
    });

    expect(node.id).toBeTruthy();
    expect(node.parentId).toBeNull();
    expect(node.depth).toBe(0);
    expect(node.roleId).toBe('researcher');
    expect(node.status).toBe('running');
    expect(node.boundary.requiresApproval).toBe(true);
    expect(node.children).toHaveLength(0);

    const retrieved = treeService.getNode(node.id);
    expect(retrieved).toBe(node);
  });

  it('spawns nested child subagents forming a parallel execution tree', () => {
    const parent = treeService.spawnRootSubagent(ROOT_SESSION, {
      roleId: 'architect',
      goal: 'Deconstruct requirements into modules',
    });

    const childA = treeService.spawnChildSubagent(parent.id, {
      roleId: 'backend-engineer',
      goal: 'Implement database models and API routes',
      allowedTools: ['edit_file', 'bash_run'],
    });

    const childB = treeService.spawnChildSubagent(parent.id, {
      roleId: 'frontend-engineer',
      goal: 'Create React components and Tailwind styling',
      allowedTools: ['edit_file'],
    });

    expect(parent.children).toHaveLength(2);
    expect(childA.depth).toBe(1);
    expect(childB.depth).toBe(1);
    expect(childA.parentId).toBe(parent.id);
    expect(childB.parentId).toBe(parent.id);

    // Spawn a grandchild under childA (depth = 2)
    const grandchild = treeService.spawnChildSubagent(childA.id, {
      roleId: 'test-writer',
      goal: 'Write Jest integration tests for routes',
    });

    expect(grandchild.depth).toBe(2);
    expect(childA.children).toHaveLength(1);
    expect(childA.children[0].id).toBe(grandchild.id);
  });

  it('enforces depth gate limit and rejects spawning beyond max depth', () => {
    const d0 = treeService.spawnRootSubagent(ROOT_SESSION, { roleId: 'd0', goal: 'Depth 0' });
    const d1 = treeService.spawnChildSubagent(d0.id, { roleId: 'd1', goal: 'Depth 1' });
    const d2 = treeService.spawnChildSubagent(d1.id, { roleId: 'd2', goal: 'Depth 2' });

    // d2 is depth 2. Spawning child under d2 would be depth 3 (which reaches maxDepth = 3 limit).
    // Let's spawn depth 3:
    const d3 = treeService.spawnChildSubagent(d2.id, { roleId: 'd3', goal: 'Depth 3' });
    expect(d3.depth).toBe(3);

    // Attempting depth 4 should be blocked:
    expect(() => {
      treeService.spawnChildSubagent(d3.id, { roleId: 'd4', goal: 'Depth 4' });
    }).toThrow(/exceeds maximum allowed depth/);
  });

  it('pauses and resumes subagents cleanly with event notification', () => {
    const events: string[] = [];
    treeService.subscribe((event, node) => {
      events.push(`${event}:${node.roleId}:${node.status}`);
    });

    const node = treeService.spawnRootSubagent(ROOT_SESSION, {
      roleId: 'worker',
      goal: 'Long task',
    });

    expect(treeService.pauseSubagent(node.id, 'User requested review')).toBe(true);
    expect(node.status).toBe('paused');
    expect(node.pauseReason).toBe('User requested review');

    expect(treeService.resumeSubagent(node.id)).toBe(true);
    expect(node.status).toBe('running');
    expect(node.pauseReason).toBeUndefined();

    expect(events).toContain(`status_changed:${node.roleId}:paused`);
    expect(events).toContain(`status_changed:${node.roleId}:running`);
  });

  it('cancels subagents and cascades cancellation recursively to all children', () => {
    const parent = treeService.spawnRootSubagent(ROOT_SESSION, { roleId: 'parent', goal: 'Parent task' });
    const child1 = treeService.spawnChildSubagent(parent.id, { roleId: 'child1', goal: 'Child 1' });
    const child2 = treeService.spawnChildSubagent(parent.id, { roleId: 'child2', goal: 'Child 2' });
    const grandchild = treeService.spawnChildSubagent(child1.id, { roleId: 'grandchild', goal: 'Grandchild' });

    expect(treeService.cancelSubagent(parent.id, 'User cancelled root')).toBe(true);

    expect(parent.status).toBe('cancelled');
    expect(child1.status).toBe('cancelled');
    expect(child2.status).toBe('cancelled');
    expect(grandchild.status).toBe('cancelled');
    expect(parent.cancelReason).toBe('User cancelled root');
  });

  it('merges completed subagent outputs and issues signed result receipt', () => {
    const worker = treeService.spawnRootSubagent(ROOT_SESSION, {
      roleId: 'code-analyzer',
      goal: 'Find security vulnerabilities',
    });

    const receipt = treeService.mergeSubagent(
      worker.id,
      { vulnerabilitiesFound: 0, scanDurationMs: 1200 },
      ['security-report.md'],
    );

    expect(worker.status).toBe('completed');
    expect(worker.output).toEqual({ vulnerabilitiesFound: 0, scanDurationMs: 1200 });
    expect(receipt.id).toBe(`receipt_${worker.id}`);
    expect(receipt.status).toBe('completed');
    expect(receipt.artifacts).toContain('security-report.md');
    expect(receipt.roleId).toBe('code-analyzer');
  });

  it('renders ASCII tree hierarchy for CLI and Desktop views', () => {
    const root = treeService.spawnRootSubagent(ROOT_SESSION, { roleId: 'lead', goal: 'Coordinate feature' });
    const sub1 = treeService.spawnChildSubagent(root.id, { roleId: 'coder', goal: 'Write logic' });
    const sub2 = treeService.spawnChildSubagent(root.id, { roleId: 'tester', goal: 'Run tests' });

    treeService.mergeSubagent(sub1.id, { done: true });

    const ascii = treeService.renderAsciiTree(ROOT_SESSION);

    expect(ascii).toContain(`Session: ${ROOT_SESSION}`);
    expect(ascii).toContain('lead');
    expect(ascii).toContain('coder');
    expect(ascii).toContain('tester');
    expect(ascii).toContain('[✓] coder');
    expect(ascii).toContain('[●] tester');
  });
});
