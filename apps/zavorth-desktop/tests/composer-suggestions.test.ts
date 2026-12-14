import { afterEach, describe, expect, it } from 'vitest';
import {
  $composerSuggestionsBySession,
  clearAllComposerSuggestions,
  dismissComposerSuggestion,
  offerComposerSuggestions,
  suggestionsForSession,
} from '../src/core/composer/composerSuggestions.js';
import {
  completeFromHistory,
  completeFromMemory,
  learnCompletion,
  learnedCompletionCount,
  predictCompletion,
  predictiveDebounceMs,
  resetPredictiveLearning,
} from '../src/core/composer/predictiveSuggestions.js';
import {
  missingRequiredSlashArgument,
  resolveSlashStage,
  withSlashArgument,
} from '../src/core/composer/slashArgumentStages.js';

afterEach(() => {
  clearAllComposerSuggestions();
  resetPredictiveLearning();
});

describe('composer suggestion pills', () => {
  it('keeps suggestions scoped to their session and caps the list', () => {
    offerComposerSuggestions('s1', [
      { id: 'a', provider: 'history', text: 'Alpha' },
      { id: 'b', provider: 'history', text: 'Beta' },
      { id: 'c', provider: 'history', text: 'Gamma' },
    ]);

    expect(suggestionsForSession('s1').map((item) => item.text)).toEqual(['Alpha', 'Beta']);
    expect(suggestionsForSession('s2')).toEqual([]);
  });

  it('dedupes by provider and id and trims text', () => {
    offerComposerSuggestions('s1', [
      { id: 'a', provider: 'history', text: '  Alpha  ' },
      { id: 'a', provider: 'history', text: 'Other' },
      { id: 'b', provider: 'history', text: '   ' },
    ]);
    expect(suggestionsForSession('s1')).toEqual([
      { id: 'a', provider: 'history', text: 'Alpha' },
    ]);
  });

  it('dismisses one pill without touching its sibling', () => {
    offerComposerSuggestions('s1', [
      { id: 'a', provider: 'history', text: 'Alpha' },
      { id: 'b', provider: 'history', text: 'Beta' },
    ]);
    dismissComposerSuggestion('s1', 'history:a');
    expect(suggestionsForSession('s1').map((item) => item.id)).toEqual(['b']);
  });

  it('clears a session key instead of keeping an empty record', () => {
    offerComposerSuggestions('s1', [{ id: 'a', provider: 'history', text: 'Alpha' }]);
    dismissComposerSuggestion('s1', 'history:a');
    expect($composerSuggestionsBySession.get()).toEqual({});
  });
});

describe('predictive completion engine', () => {
  it('stays off unless explicitly enabled', () => {
    expect(
      predictCompletion({ prefix: 'deploy the', corpus: ['deploy the gateway'], enabled: false }),
    ).toBeNull();
  });

  it('completes from what the person already accepted', () => {
    learnCompletion('deploy the', 'deploy the gateway now');
    expect(completeFromMemory('deploy the')).toMatchObject({
      suggestion: 'deploy the gateway now',
      source: 'memory',
    });
  });

  it('falls back to the newest matching prompt from history', () => {
    expect(
      completeFromHistory('run the', ['run the tests', 'run the full suite']),
    ).toMatchObject({
      suggestion: 'run the full suite',
      source: 'history',
    });
  });

  it('never predicts inside a slash command or mention', () => {
    expect(predictCompletion({ prefix: '/dep', corpus: [], enabled: true })).toBeNull();
    expect(predictCompletion({ prefix: '@sess', corpus: [], enabled: true })).toBeNull();
    expect(predictCompletion({ prefix: 'hi', corpus: [], enabled: true })).toBeNull();
  });

  it('bounds memory and adapts the debounce to typing speed', () => {
    for (let index = 0; index < 250; index += 1) {
      learnCompletion(`prefix number ${index}`, `prefix number ${index} done`);
    }
    expect(learnedCompletionCount()).toBeLessThanOrEqual(200);
    expect(predictiveDebounceMs(10)).toBe(600);
    expect(predictiveDebounceMs(2)).toBe(300);
  });
});

describe('slash argument stages', () => {
  it('separates the command stage from the argument stage', () => {
    expect(resolveSlashStage('/title').stage).toBe('command');

    const waiting = resolveSlashStage('/title ');
    expect(waiting.stage).toBe('arguments');
    expect(waiting.hint).toBe('<required>');
    expect(missingRequiredSlashArgument(waiting)).toBe(true);

    const ready = resolveSlashStage('/title Ship parity');
    expect(ready.stage).toBe('ready');
    expect(ready.args).toBe('Ship parity');
    expect(missingRequiredSlashArgument(ready)).toBe(false);
  });

  it('offers and filters options', () => {
    const stage = resolveSlashStage('/export mar');
    expect(stage.stage).toBe('ready');
    expect(stage.options).toEqual(['markdown']);
    expect(resolveSlashStage('/export ').options).toEqual(['json', 'markdown']);
  });

  it('treats optional text commands as ready without a value', () => {
    const stage = resolveSlashStage('/compress ');
    expect(stage.stage).toBe('arguments');
    expect(missingRequiredSlashArgument(stage)).toBe(false);
  });

  it('ignores plain prose and unknown commands get an optional text stage', () => {
    expect(resolveSlashStage('ship it').stage).toBe('not-command');
    const skill = resolveSlashStage('/my-skill ');
    expect(skill.stage).toBe('arguments');
    expect(missingRequiredSlashArgument(skill)).toBe(false);
  });

  it('replaces only the argument segment', () => {
    expect(withSlashArgument('/export json', 'markdown')).toBe('/export markdown');
    expect(withSlashArgument('/title', 'Name')).toBe('/title Name');
  });
});
