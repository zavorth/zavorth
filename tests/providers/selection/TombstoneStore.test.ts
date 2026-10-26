import { TombstoneStore } from '../../../src/domain/providers/infrastructure/selection/TombstoneStore.js';

describe('TombstoneStore', () => {
  it('marks, detects, and unmarks dead models', () => {
    const store = new TombstoneStore();
    expect(store.isDead('openai', 'gpt-4o')).toBe(false);
    store.mark('openai', 'gpt-4o');
    expect(store.isDead('openai', 'gpt-4o')).toBe(true);
    store.unmark('openai', 'gpt-4o');
    expect(store.isDead('openai', 'gpt-4o')).toBe(false);
  });

  it('keeps provider and model identity separate', () => {
    const store = new TombstoneStore();
    store.mark('gemini', 'flash');
    expect(store.isDead('openai', 'flash')).toBe(false);
    expect(store.isDead('gemini', 'flash')).toBe(true);
  });

  it('lists entries with provider and model split on first separator', () => {
    const store = new TombstoneStore();
    store.mark('openai', 'gpt-4o');
    store.mark('my::provider', 'model');
    const entries = store.list();
    expect(entries).toContainEqual({ providerId: 'openai', modelId: 'gpt-4o' });
    expect(entries).toContainEqual({ providerId: 'my', modelId: 'provider::model' });
  });

  it('clears all entries', () => {
    const store = new TombstoneStore();
    store.mark('openai', 'gpt-4o');
    store.clear();
    expect(store.list()).toHaveLength(0);
  });
});
