import { InnerLoopGate } from '../../src/domain/execution/loop/innerLoopGate.js';

const gate = new InnerLoopGate();

describe('InnerLoopGate', () => {
  it('rejects TypeScript with syntax errors before execution', () => {
    const verdict = gate.fastReject('create_file', {
      filepath: 'output/broken.ts',
      content: 'const x = ;\nexport default x;\n',
    });
    expect(verdict?.rejected).toBe(true);
    expect(verdict?.rule).toBe('inner-loop/syntax-reject');
    expect(verdict?.reasons.length).toBeGreaterThan(0);
    expect(typeof verdict?.suggestion).toBe('string');
  });

  it('rejects invalid JSON payloads', () => {
    const verdict = gate.fastReject('workspace.write', {
      filepath: 'output/config.json',
      content: '{"key": }',
    });
    expect(verdict?.rejected).toBe(true);
    expect(verdict?.reasons[0]).toContain('Invalid JSON');
  });

  it('passes valid TypeScript and JSON', () => {
    expect(gate.fastReject('create_file', {
      filepath: 'output/ok.ts',
      content: 'export const value: number = 42;\n',
    })).toBeNull();
    expect(gate.fastReject('workspace.write', {
      filepath: 'output/ok.json',
      content: '{"key": "value"}',
    })).toBeNull();
  });

  it('ignores unknown tools, fragments, and non-code files', () => {
    expect(gate.fastReject('read_file', { path: 'x.ts' })).toBeNull();
    expect(gate.fastReject('workspace.edit', { filepath: 'x.ts', search: 'const x = ;', replace: 'y' })).toBeNull();
    expect(gate.fastReject('create_file', { filepath: 'output/note.md', content: 'const x = ;' })).toBeNull();
    expect(gate.fastReject('create_file', { filepath: 'output/a.ts' })).toBeNull();
  });

  it('fails open on oversized payloads', () => {
    const tiny = new InnerLoopGate({ maxContentBytes: 10 });
    expect(tiny.fastReject('create_file', {
      filepath: 'output/a.ts',
      content: 'const x = ;',
    })).toBeNull();
  });
});
