import { describe, expect, it } from 'vitest';
import type { ModelOption } from '../src/modelCatalog';
import {
  EFFORT_ORDER,
  effortIndexFor,
  effortValueAt,
  filterModelOptions,
  groupModelOptionsByFamily,
} from '../src/composer/modelPickerLogic';

const options: ModelOption[] = [
  { id: 'openai:gpt-5', family: 'OpenAI', label: 'GPT-5', tone: 'deep', connected: true },
  { id: 'openai:gpt-4.1', family: 'OpenAI', label: 'GPT-4.1', tone: 'general', connected: false },
  { id: 'anthropic:claude-sonnet', family: 'Anthropic', label: 'Claude Sonnet', tone: 'balanced', connected: true },
];

describe('filterModelOptions', () => {
  it('returns everything without a query', () => {
    expect(filterModelOptions(options, '')).toHaveLength(3);
  });

  it('matches label, family, and id case-insensitively', () => {
    expect(filterModelOptions(options, 'claude').map((item) => item.id)).toEqual(['anthropic:claude-sonnet']);
    expect(filterModelOptions(options, 'OPENAI')).toHaveLength(2);
    expect(filterModelOptions(options, 'gpt-4.1').map((item) => item.id)).toEqual(['openai:gpt-4.1']);
  });
});

describe('groupModelOptionsByFamily', () => {
  it('groups preserving first-seen order', () => {
    expect(groupModelOptionsByFamily(options).map(([family]) => family)).toEqual(['OpenAI', 'Anthropic']);
  });
});

describe('effort stops', () => {
  it('maps values to slider positions and back', () => {
    expect(EFFORT_ORDER).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(effortIndexFor('high')).toBe(2);
    expect(effortValueAt(2)).toBe('high');
  });

  it('falls back to medium for unknown values and clamps indexes', () => {
    expect(effortIndexFor('unknown')).toBe(1);
    expect(effortValueAt(99)).toBe('ultra');
    expect(effortValueAt(-4)).toBe('low');
  });
});
