import {
  createTranslationUnit,
  hasTranslatableProse,
  isAmbiguousLabel,
  isInvariantUnit,
} from '../../../src/services/localization/translation-unit.js';

describe('translation unit classification', () => {
  it('classifies a product string with a placeholder as mixed prose', () => {
    const unit = createTranslationUnit('OpenAI Codex uses {count} requests', {
      key: 'usage.requests',
      protectedTerms: ['OpenAI Codex'],
    });

    expect(unit.kind).toBe('mixed');
    expect(hasTranslatableProse(unit)).toBe(true);
    expect(unit.segments).toEqual([
      { kind: 'protected', value: 'OpenAI Codex', reason: 'glossary' },
      { kind: 'text', value: ' uses ' },
      { kind: 'protected', value: '{count}', reason: 'placeholder' },
      { kind: 'text', value: ' requests' },
    ]);
  });

  it('classifies commands and placeholders as invariant', () => {
    const unit = createTranslationUnit('opencode config set baseUrl {{baseUrl}}');

    expect(unit.kind).toBe('invariant');
    expect(isInvariantUnit(unit)).toBe(true);
    expect(hasTranslatableProse(unit)).toBe(false);
  });

  it('classifies plain UI prose as translatable', () => {
    const unit = createTranslationUnit('Cache unavailable', { key: 'cache.unavailable' });

    expect(unit.kind).toBe('prose');
    expect(hasTranslatableProse(unit)).toBe(true);
  });

  it('protects sacred glossary terms without hiding surrounding prose', () => {
    const unit = createTranslationUnit('MCP is ready', { key: 'status.ready' });

    expect(unit.segments).toEqual([
      { kind: 'protected', value: 'MCP', reason: 'glossary' },
      { kind: 'text', value: ' is ready' },
    ]);
  });

  it('uses a stable fingerprint for the same source and key', () => {
    const first = createTranslationUnit('Cache unavailable', { key: 'cache.unavailable' });
    const second = createTranslationUnit('  Cache   unavailable  ', { key: 'cache.unavailable' });

    expect(second.fingerprint).toBe(first.fingerprint);
  });
});

describe('structural invariant detection', () => {
  it.each([
    ['zavorth instance list --json'],
    ['  zavorth instance create dev'],
    ['ZAVORTH_INSTANCE=work zavorth start'],
    ['ZAVORTH_INSTANCE={name} zavorth start'],
  ])('treats the CLI invocation %j as invariant', (source) => {
    expect(createTranslationUnit(source).kind).toBe('invariant');
  });

  it('keeps a CLI line with a trailing description translatable', () => {
    const unit = createTranslationUnit('zavorth setup --apply    apply defaults');

    expect(unit.kind).toBe('mixed');
  });

  it('treats bare host and email placeholders as invariant', () => {
    expect(createTranslationUnit('example.com').kind).toBe('invariant');
    expect(createTranslationUnit('localhost:3000').kind).toBe('invariant');
    expect(createTranslationUnit('user@example.com').kind).toBe('invariant');
  });

  it('keeps ICU branch prose translatable while protecting the skeleton', () => {
    const unit = createTranslationUnit('{count, plural, one {# model} other {# models}}', {
      key: 'usage.modelsCount',
    });

    expect(unit.kind).toBe('mixed');
    expect(
      unit.segments
        .filter((segment) => segment.kind === 'text')
        .map((segment) => segment.value)
        .join(''),
    ).toContain('model');
  });

  it('protects provider-qualified model identifiers', () => {
    const unit = createTranslationUnit('anthropic/claude-3-opus-20240229', {
      key: 'providers.modelPlaceholder',
    });

    expect(unit.kind).toBe('invariant');
  });

  it('treats language-detection fixtures as invariant', () => {
    const unit = createTranslationUnit('Si, puedo escucharte correctamente.', {
      key: 'telegram.media.audio_connectivity_es',
    });

    expect(unit.kind).toBe('invariant');
  });
});

describe('isAmbiguousLabel', () => {
  it.each([
    ['Status'],
    ['Proxy ({source}): {host}'],
    ['Cursor AI Code Editor'],
    ['Generating...'],
    ['Auto: {priority}'],
  ])('defers the cognate-prone label %j to adjudication', (source) => {
    expect(isAmbiguousLabel(createTranslationUnit(source))).toBe(true);
  });

  it.each([
    'Cache unavailable',
    'Runtime is not started. Run zavorth start first.',
    'Tools: `tool`.',
  ])('treats real prose %j as bleed', (source) => {
    expect(isAmbiguousLabel(createTranslationUnit(source))).toBe(false);
  });

  it('never defers an invariant unit', () => {
    expect(isAmbiguousLabel(createTranslationUnit('zavorth instance list --json'))).toBe(false);
  });
});
