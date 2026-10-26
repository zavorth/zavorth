
import { extractFunctionToolCalls } from '../../src/domain/providers/infrastructure/adapters/openaiToolCalls';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('extractFunctionToolCalls', () => {
  it('keeps only function tool calls and parses their arguments', () => {
    const result = extractFunctionToolCalls([
      asPartial({
        id: 'call-1',
        type: 'function',
        function: {
          name: 'write_file',
          arguments: '{"path":"notes.md","overwrite":true}',
        },
      }),
      asPartial({
        id: 'call-2',
        type: 'custom',
        custom: {
          name: 'custom_tool',
          input: 'ignored',
        },
      }),
    ]);

    expect(result).toEqual([
      {
        id: 'call-1',
        name: 'write_file',
        arguments: {
          path: 'notes.md',
          overwrite: true,
        },
      },
    ]);
  });

  it('falls back gracefully when function arguments are not valid json', () => {
    const result = extractFunctionToolCalls([
      asPartial({
        id: 'call-3',
        type: 'function',
        function: {
          name: 'run_shell',
          arguments: 'not-json',
        },
      }),
    ]);

    expect(result).toEqual([
      {
        id: 'call-3',
        name: 'run_shell',
        arguments: {
          raw: 'not-json',
        },
      },
    ]);
  });
});
