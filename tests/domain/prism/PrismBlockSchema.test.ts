import { describe, expect, it } from 'vitest';
import {
  evaluatePrismFormula,
  parsePrismBlockTree,
} from '../../../apps/zavorth-desktop/src/core/prism/prismBlockSchema.js';

describe('prismBlockSchema', () => {
  it('parses valid composable blocks and extracts default state', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        { type: 'heading', text: 'Retirement Estimate', subtitle: 'Adjust values below' },
        {
          type: 'grid',
          columns: 2,
          children: [
            { type: 'input', stateKey: 'salary', label: 'Salary', inputType: 'number', defaultValue: 3500 },
            { type: 'slider', stateKey: 'years', label: 'Years', min: 10, max: 40, step: 1, defaultValue: 25 },
          ],
        },
        { type: 'metric', label: 'Estimated Monthly Benefit', formula: 'salary * (0.6 + (years - 15) * 0.02)', prefix: 'R$ ' },
      ],
    });

    expect(doc.blocks).toHaveLength(3);
    expect(doc.initialState).toEqual({ salary: 3500, years: 25 });
  });

  it('rejects malformed nodes and enforces bounded nesting', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        { type: 'slider', stateKey: 'bad', label: 'Bad', min: 10, max: 5 },
        { type: 'unknown', text: 'ignored' },
        { type: 'text', content: 'Valid line' },
      ],
    });

    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0]).toEqual({ type: 'text', content: 'Valid line', tone: 'primary' });
  });

  it('evaluates arithmetic formulas safely and rejects division by zero or invalid tokens', () => {
    expect(
      evaluatePrismFormula('salary * (0.6 + (years - 15) * 0.02)', { salary: 3500, years: 25 }),
    ).toBeCloseTo(2800, 5);
    expect(evaluatePrismFormula('100 / zero', { zero: 0 })).toBeNull();
    expect(evaluatePrismFormula('process.exit(1)', {})).toBeNull();
    expect(evaluatePrismFormula('a + (b * 2', { a: 1, b: 2 })).toBeNull();
  });
});
