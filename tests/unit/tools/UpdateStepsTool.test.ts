import { describe, expect, it, vi } from 'vitest';
import {
  UpdateStepsTool,
  type UpdateStepsReceipt,
} from '../../../src/domain/ecosystem/tools/UpdateStepsTool.js';

describe('UpdateStepsTool', () => {
  it('creates and updates steps preserving the user natural language', async () => {
    const updates: UpdateStepsReceipt[] = [];
    const tool = new UpdateStepsTool((receipt) => updates.push(receipt));

    const raw = await tool.execute(
      {
        steps: [
          { title: 'Inspecionar pipeline do agente', status: 'completed' },
          {
            title: 'Implementar barra de etapas em tempo real',
            status: 'in_progress',
            detail: 'Conectando eventos do gateway',
          },
          { title: 'Validar testes e capturas visuais', status: 'pending' },
        ],
        summary: 'Conectando eventos em tempo real no topo do chat',
      },
      { sessionId: 'sess-pt-1' },
    );

    const parsed = JSON.parse(raw) as UpdateStepsReceipt;
    expect(parsed.ok).toBe(true);
    expect(parsed.sessionId).toBe('sess-pt-1');
    expect(parsed.completedCount).toBe(1);
    expect(parsed.totalCount).toBe(3);
    expect(parsed.allTerminal).toBe(false);
    expect(parsed.steps[1]?.title).toBe('Implementar barra de etapas em tempo real');
    expect(parsed.steps[1]?.detail).toBe('Conectando eventos do gateway');
    expect(updates).toHaveLength(1);
  });

  it('marks allTerminal true when all steps reach terminal status', async () => {
    const tool = new UpdateStepsTool();
    const raw = await tool.execute({
      sessionId: 'sess-done',
      steps: [
        { id: 's1', title: 'Build bundle', status: 'completed' },
        { id: 's2', title: 'Run optional check', status: 'skipped' },
      ],
    });

    const parsed = JSON.parse(raw) as UpdateStepsReceipt;
    expect(parsed.ok).toBe(true);
    expect(parsed.completedCount).toBe(1);
    expect(parsed.allTerminal).toBe(true);
  });

  it('rejects invalid payloads via Zod boundary validation', async () => {
    const tool = new UpdateStepsTool();
    const raw = await tool.execute({
      steps: [],
    });

    const parsed = JSON.parse(raw) as { ok: boolean; error?: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toContain('Invalid update_steps payload');
  });
});
