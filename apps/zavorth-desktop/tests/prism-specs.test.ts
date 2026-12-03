import { describe, expect, it } from 'vitest';
import {
  hasAnswerKey,
  hasBlockTree,
  mapMarkerCandidates,
  parseChartData,
  parseChoiceOptions,
  parseFormFields,
  parseMapMarkers,
  parseQuizQuestions,
  parseTableColumns,
  parseTableRows,
  parseTimelineItems,
} from '@/core/prism/specs';
import { evaluatePrismFormula } from '@/core/prism/prismBlockSchema';
import { generateStandaloneWidgetBundle } from '@/core/prism/export';

describe('Prism report parsers', () => {
  it('returns no chart points when the report carries no series', () => {
    expect(parseChartData({})).toEqual([]);
    expect(parseChartData({ data: [] })).toEqual([]);
    expect(parseChartData({ data: ['not-a-number'] })).toEqual([]);
  });

  it('keeps only finite chart values', () => {
    expect(
      parseChartData({
        labels: ['Jan', 'Feb'],
        data: [{ value: 12 }, { value: null }, { value: Number.NaN }, 4],
      }),
    ).toEqual([
      { label: 'Jan', value: 12 },
      { label: '4', value: 4 },
    ]);
  });

  it('drops choice options that cannot be read by the operator', () => {
    expect(
      parseChoiceOptions(['First', '', { title: 'Second', sub: 'Detail' }, { id: 'x' }]),
    ).toEqual([
      { id: '1', title: 'First' },
      { id: '3', title: 'Second', sub: 'Detail' },
    ]);
  });

  it('derives table columns from the first row only when the model omitted columns', () => {
    expect(parseTableColumns(undefined, [{ component: 'A', cost: 2 }])).toEqual([
      { key: 'component', label: 'component', align: 'left' },
      { key: 'cost', label: 'cost', align: 'left' },
    ]);
    expect(
      parseTableColumns([{ key: 'component', label: 'Component', format: 'badge', align: 'right' }], [
        { component: 'A' },
      ]),
    ).toEqual([{ key: 'component', label: 'Component', format: 'badge', align: 'right' }]);
  });

  it('drops table rows that are not objects', () => {
    expect(parseTableRows([{ id: 1 }, null, 'row', 3, []])).toEqual([{ id: 1 }]);
  });

  it('drops timeline entries without a title', () => {
    expect(
      parseTimelineItems([
        { title: 'Kickoff', status: 'done' },
        { status: 'pending' },
        'not-an-entry',
      ]),
    ).toEqual([{ id: 'step-1', title: 'Kickoff', status: 'done' }]);
  });

  it('drops form fields without a name', () => {
    expect(
      parseFormFields([
        { name: 'email', label: 'E-mail', type: 'email' },
        { label: 'No name' },
        { name: '   ' },
      ]),
    ).toEqual([{ name: 'email', label: 'E-mail', type: 'email' }]);
  });

  it('never places a map marker without finite, in-range coordinates', () => {
    const report = {
      markers: [
        { label: 'Valid', lat: -23.55, lng: -46.63 },
        { label: 'Missing coordinates' },
        { label: 'Out of range', lat: 91, lng: 0 },
        { label: 'Not a number', lat: 'x', lng: 10 },
      ],
    };
    expect(parseMapMarkers(mapMarkerCandidates(report))).toEqual([
      { id: 'marker-1', label: 'Valid', lat: -23.55, lng: -46.63 },
    ]);
  });

  it('keeps a quiz question without an answer key and refuses to score it', () => {
    const questions = parseQuizQuestions(
      {
        questions: [
          {
            question: 'Which one?',
            options: [{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Beta' }],
          },
        ],
      },
      'Quiz',
    );
    expect(questions).toHaveLength(1);
    expect(questions[0]?.correctId).toBeUndefined();
    expect(hasAnswerKey(questions)).toBe(false);
  });

  it('resolves an answer key by option id or by option title', () => {
    const questions = parseQuizQuestions(
      {
        questions: [
          {
            question: 'By id',
            options: [{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Beta' }],
            correctId: 'b',
          },
          {
            question: 'By title',
            options: [{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Beta' }],
            answer: 'Alpha',
          },
        ],
      },
      'Quiz',
    );
    expect(questions.map((question) => question.correctId)).toEqual(['b', 'a']);
    expect(hasAnswerKey(questions)).toBe(true);
  });

  it('detects a simulator report only when it carries a non-empty block tree', () => {
    expect(hasBlockTree({})).toBe(false);
    expect(hasBlockTree({ blocks: [] })).toBe(false);
    expect(hasBlockTree({ blocks: [{ type: 'text', content: 'Model output' }] })).toBe(true);
  });
});

describe('Prism block formulas', () => {
  it('evaluates arithmetic over bound state', () => {
    expect(evaluatePrismFormula('price * quantity + 2', { price: 10, quantity: 3 })).toBe(32);
  });

  it('refuses to compute with a missing or empty identifier', () => {
    expect(evaluatePrismFormula('price * quantity', { price: 10 })).toBeNull();
    expect(evaluatePrismFormula('price * quantity', { price: 10, quantity: '' })).toBeNull();
  });
});

describe('standalone Prism export', () => {
  it('carries the caller locale and no fixed English banner', () => {
    const html = generateStandaloneWidgetBundle(
      {
        id: 'widget-export',
        title: 'Relatório',
        createdAt: 0,
        updatedAt: 0,
        state: {},
      },
      '<p>Conteúdo</p>',
      false,
      'pt',
    );

    expect(html).toContain('<html lang="pt"');
    expect(html).not.toContain('Zavorth PrismUI Standalone Export');
    expect(html).not.toContain('Generated:');
    expect(html).not.toContain('Action dispatched');
  });
});
