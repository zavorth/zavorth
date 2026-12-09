import { describe, expect, it } from 'vitest';
import { detectSessionContextDrift } from '../src/core/tokens/contextDrift';
import { reorderIdsByDrag } from '../src/core/session/SessionBus';
import { parseAskDirectivePayload } from '@zavorth/ui/features/chat';

describe('Wave 5C — Context Drift Detection & Ask Directive', () => {
  it('detects model drift when active model differs from prior session turns', () => {
    const drift = detectSessionContextDrift({
      activeModel: 'model-b',
      priorTurnModels: ['model-a', 'model-a'],
    });

    expect(drift.hasModelDrift).toBe(true);
    expect(drift.previousModel).toBe('model-a');
    expect(drift.currentModel).toBe('model-b');
  });

  it('does not report drift when active model matches prior turns or is auto/default', () => {
    expect(
      detectSessionContextDrift({
        activeModel: 'model-a',
        priorTurnModels: ['model-a'],
      }).hasModelDrift,
    ).toBe(false);

    expect(
      detectSessionContextDrift({
        activeModel: 'auto',
        priorTurnModels: ['model-a'],
      }).hasModelDrift,
    ).toBe(false);
  });

  it('parses structured zv-ask directive payloads safely and rejects malformed input', () => {
    const spec = parseAskDirectivePayload(
      JSON.stringify({
        question: 'Which deployment mode should we configure?',
        hint: 'You can change this later in Settings.',
        options: [
          { id: 'local', label: 'Local only', description: 'Zero cloud egress' },
          'Hybrid cloud',
        ],
      }),
    );

    expect(spec).not.toBeNull();
    expect(spec?.question).toBe('Which deployment mode should we configure?');
    expect(spec?.options).toHaveLength(2);
    expect(spec?.options[0]?.id).toBe('local');
    expect(spec?.options[1]?.label).toBe('Hybrid cloud');

    expect(parseAskDirectivePayload('not-json')).toBeNull();
    expect(parseAskDirectivePayload('{"question":"Empty","options":[]}')).toBeNull();
  });

  it('reorders sidebar session/project IDs cleanly via drag-and-drop', () => {
    const visible = ['a', 'b', 'c', 'd'];
    expect(reorderIdsByDrag([], visible, 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(reorderIdsByDrag(['a', 'b', 'c', 'd'], visible, 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderIdsByDrag(['a', 'b'], visible, 'a', 'a')).toEqual(['a', 'b']);
  });
});
