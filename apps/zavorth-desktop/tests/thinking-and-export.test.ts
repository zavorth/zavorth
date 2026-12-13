import { describe, expect, it } from 'vitest';
import {
  resolveDynamicThinkingLabel,
  summarizeActivitySteps,
} from '../src/presentation/zones/workspace/thinking/thinkingSummary';
import { buildResponseDensityPrompt } from '../src/core/session/responseEditorialExport';

describe('Wave E1 dynamic thinking and editorial export', () => {
  it('prefers the active in_progress live step title over static fallbacks', () => {
    const label = resolveDynamicThinkingLabel({
      isCompleted: false,
      liveSteps: {
        startedAt: Date.now(),
        steps: [
          { id: '1', title: 'Coletar dados oficiais', status: 'completed' },
          { id: '2', title: 'Comparando métricas de latência', status: 'in_progress' },
        ],
      },
      localizedActiveFallback: 'Processing...',
      localizedCompletedLabel: 'Thought',
      formatElapsed: (s) => `${s}s`,
    });
    expect(label).toBe('Comparando métricas de latência');
  });

  it('falls back to running tool step label when no liveSteps are active', () => {
    const label = resolveDynamicThinkingLabel({
      isCompleted: false,
      steps: [
        { id: 's1', type: 'search', label: 'Consultando documentação MDN', status: 'running' },
      ],
      localizedActiveFallback: 'Processing...',
      localizedCompletedLabel: 'Thought',
      formatElapsed: (s) => `${s}s`,
    });
    expect(label).toBe('Consultando documentação MDN');
  });

  it('uses localized completed label + elapsed time with zero hardcoded English', () => {
    const label = resolveDynamicThinkingLabel({
      isCompleted: true,
      elapsedSeconds: 4,
      localizedActiveFallback: 'Processando...',
      localizedCompletedLabel: 'Pensamento',
      formatElapsed: (s) => `${s}s`,
    });
    expect(label).toBe('Pensamento · 4s');
  });

  it('summarizes activity steps dynamically without hardcoded English verbs', () => {
    expect(
      summarizeActivitySteps(
        [{ id: '1', type: 'read', label: 'Analisando contrato.pdf', status: 'done' }],
        (c) => `${c} etapas`,
      ),
    ).toBe('Analisando contrato.pdf');
    expect(
      summarizeActivitySteps(
        [
          { id: '1', type: 'read', label: 'A', status: 'done' },
          { id: '2', type: 'search', label: 'B', status: 'done' },
        ],
        (c) => `${c} etapas`,
      ),
    ).toBe('2 etapas');
  });

  it('builds focused response density prompts for shorter, simpler, and step-by-step modes', () => {
    expect(buildResponseDensityPrompt('shorter', 'Long text')).toContain('concisely');
    expect(buildResponseDensityPrompt('simpler', 'Complex text')).toContain('simpler');
    expect(buildResponseDensityPrompt('steps', 'Paragraph')).toContain('step-by-step');
  });
});
