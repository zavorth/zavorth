import {
  computeSettingsFingerprint,
  SettingsDraftStore,
} from '../../src/ai-gateway/shared/services/settingsDraftStore.js';

const FIXED_NOW = () => new Date('2026-09-29T12:00:00.000Z');

describe('SettingsDraftStore', () => {
  it('saves a draft with the fingerprint of the saved config', () => {
    const store = new SettingsDraftStore({ now: FIXED_NOW });
    const entry = store.saveDraft('thinking-budget', { mode: 'auto' }, { thinkingBudget: null });

    expect(entry.routeKey).toBe('thinking-budget');
    expect(entry.savedFingerprint).toBe(computeSettingsFingerprint({ thinkingBudget: null }));
    expect(entry.savedAt).toBe('2026-09-29T12:00:00.000Z');
    expect(store.getDraft('thinking-budget')).toBe(entry);
  });

  it('reviews a commit as clean while the saved config is unchanged', () => {
    const store = new SettingsDraftStore({ now: FIXED_NOW });
    const savedConfig = { thinkingBudget: { mode: 'none' } };
    store.saveDraft('thinking-budget', { mode: 'auto' }, savedConfig);

    const review = store.reviewCommit('thinking-budget', { thinkingBudget: { mode: 'none' } });

    expect(review.status).toBe('clean');
  });

  it('returns a conflict when the saved config changed and preserves the draft', () => {
    const store = new SettingsDraftStore({ now: FIXED_NOW });
    const entry = store.saveDraft('thinking-budget', { mode: 'auto' }, { thinkingBudget: null });

    const review = store.reviewCommit('thinking-budget', { thinkingBudget: { mode: 'custom' } });

    expect(review.status).toBe('conflict');
    if (review.status === 'conflict') {
      expect(review.entry).toBe(entry);
      expect(review.currentFingerprint).toBe(computeSettingsFingerprint({ thinkingBudget: { mode: 'custom' } }));
    }
    // The operator keeps the draft: conflicts never drop it.
    expect(store.getDraft('thinking-budget')).toBe(entry);
  });

  it('reports missing when there is no draft to review', () => {
    const store = new SettingsDraftStore({ now: FIXED_NOW });
    expect(store.reviewCommit('unknown-route', null)).toEqual({ status: 'missing' });
  });

  it('discard clears the draft and reports whether one existed', () => {
    const store = new SettingsDraftStore({ now: FIXED_NOW });
    expect(store.discard('thinking-budget')).toBe(false);

    store.saveDraft('thinking-budget', { mode: 'auto' }, null);
    expect(store.discard('thinking-budget')).toBe(true);
    expect(store.getDraft('thinking-budget')).toBeNull();
  });

  it('fingerprints are stable under key reordering and sensitive to value changes', () => {
    expect(computeSettingsFingerprint({ a: 1, b: 2 })).toBe(computeSettingsFingerprint({ b: 2, a: 1 }));
    expect(computeSettingsFingerprint({ a: 1, b: 2 })).not.toBe(computeSettingsFingerprint({ a: 1, b: 3 }));
    expect(computeSettingsFingerprint(null)).toBe(computeSettingsFingerprint(undefined));
  });
});
