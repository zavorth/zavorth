import { describe, expect, it } from 'vitest'

import {
  calculateAdaptiveDelay,
  detectTextLanguage,
  isPredictiveSuggestionsEnabled,
  predictCompletion,
  recordLearnedSuggestion,
  setPredictiveSuggestionsEnabled
} from './predictive-suggestions'

describe('Universal Agnostic Predictive Suggestion Engine', () => {
  describe('Default State and Token Preservation Policy', () => {
    it('is disabled by default to protect user tokens', () => {
      // In clean state without explicit opt-in, suggestions are disabled
      setPredictiveSuggestionsEnabled(false)
      expect(isPredictiveSuggestionsEnabled()).toBe(false)
      expect(predictCompletion('dá uma olhada nesse código')).toBeNull()
    })

    it('can be enabled via settings configuration', () => {
      setPredictiveSuggestionsEnabled(true)
      expect(isPredictiveSuggestionsEnabled()).toBe(true)
      const res = predictCompletion('dá uma olhada nesse código', 'pt')
      expect(res).not.toBeNull()
      expect(res?.language).toBe('pt')
      setPredictiveSuggestionsEnabled(false)
    })
  })

  describe('detectTextLanguage (Agnostic Unicode & Script Detection)', () => {
    it('detects language from Unicode scripts without rigid dictionaries', () => {
      expect(detectTextLanguage('こんにちは')).toBe('ja')
      expect(detectTextLanguage('안녕하세요')).toBe('ko')
      expect(detectTextLanguage('你好世界')).toBe('zh')
      expect(detectTextLanguage('Привет мир')).toBe('ru')
      expect(detectTextLanguage('Привіт світ')).toBe('uk')
      expect(detectTextLanguage('مرحبا')).toBe('ar')
      expect(detectTextLanguage('שלום')).toBe('he')
      expect(detectTextLanguage('नमस्ते')).toBe('hi')
      expect(detectTextLanguage('สวัสดี')).toBe('th')
      expect(detectTextLanguage('Γειά σου')).toBe('el')
      expect(detectTextLanguage('Cześć')).toBe('pl')
      expect(detectTextLanguage('Xin chào')).toBe('vi')
    })
  })

  describe('predictCompletion with Flexible Semantic Intent (Zero Rigid Slang Dictionaries)', () => {
    it('completes Portuguese intents flexibly', () => {
      const review = predictCompletion('dá uma olhada nesse código', 'pt', { forceEnabled: true })
      expect(review).not.toBeNull()
      expect(review?.language).toBe('pt')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('conserta esse bug', 'pt', { forceEnabled: true })
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('pt')
      expect(fix?.intent).toBe('fix')

      const test = predictCompletion('vamos testar isso', 'pt', { forceEnabled: true })
      expect(test).not.toBeNull()
      expect(test?.language).toBe('pt')
      expect(test?.intent).toBe('test')
    })

    it('completes German intents flexibly', () => {
      const review = predictCompletion('prüf mal bitte', 'de', { forceEnabled: true })
      expect(review).not.toBeNull()
      expect(review?.language).toBe('de')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('mach heil', 'de', { forceEnabled: true })
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('de')
      expect(fix?.intent).toBe('fix')
    })

    it('completes English phrasal intents flexibly', () => {
      const review = predictCompletion('check out this PR', 'en', { forceEnabled: true })
      expect(review).not.toBeNull()
      expect(review?.language).toBe('en')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('patch up the broken test', 'en', { forceEnabled: true })
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('en')
      expect(fix?.intent).toBe('fix')
    })

    it('completes Japanese, Russian, Chinese, Spanish, French correctly', () => {
      const ja = predictCompletion('コードを確認', 'ja', { forceEnabled: true })
      expect(ja?.language).toBe('ja')
      expect(ja?.intent).toBe('review')

      const ru = predictCompletion('почини пожалуйста', 'ru', { forceEnabled: true })
      expect(ru?.language).toBe('ru')
      expect(ru?.intent).toBe('fix')

      const zh = predictCompletion('审查代码', 'zh', { forceEnabled: true })
      expect(zh?.language).toBe('zh')
      expect(zh?.intent).toBe('review')

      const es = predictCompletion('arregla el error', 'es', { forceEnabled: true })
      expect(es?.language).toBe('es')
      expect(es?.intent).toBe('fix')

      const fr = predictCompletion('vérifie ce fichier', 'fr', { forceEnabled: true })
      expect(fr?.language).toBe('fr')
      expect(fr?.intent).toBe('review')
    })
  })

  describe('Learned Suggestion Memory (Self-Adapting to User Slang)', () => {
    it('learns and recalls user-specific custom slang and phrases', () => {
      recordLearnedSuggestion('minha giria customizada', 'minha giria customizada e continuacao personalizada')
      const learned = predictCompletion('minha giria customizada', 'pt', { forceEnabled: true })
      expect(learned).not.toBeNull()
      expect(learned?.intent).toBe('learned')
      expect(learned?.suggestion).toBe(' e continuacao personalizada')
      expect(learned?.source).toBe('cache')
    })
  })

  describe('IDE and Code Autocompletion Patterns', () => {
    it('predicts function completion for calculateTotal', () => {
      const code = predictCompletion('function calculateTotal(', 'en', { forceEnabled: true })
      expect(code).not.toBeNull()
      expect(code?.language).toBe('code')
      expect(code?.suggestion).toContain('items: any[]')
    })

    it('predicts React useState hook completion on const declaration', () => {
      const code = predictCompletion('const [', 'en', { forceEnabled: true })
      expect(code).not.toBeNull()
      expect(code?.language).toBe('code')
      expect(code?.suggestion).toContain('useState')
    })

    it('predicts interface contracts for TypeScript development', () => {
      const code = predictCompletion('interface', 'en', { forceEnabled: true })
      expect(code).not.toBeNull()
      expect(code?.language).toBe('code')
      expect(code?.suggestion).toContain('ComponentProps')
    })

    it('predicts python def function signature', () => {
      const code = predictCompletion('def', 'en', { forceEnabled: true })
      expect(code).not.toBeNull()
      expect(code?.language).toBe('code')
      expect(code?.suggestion).toContain('process_records')
    })
  })

  describe('calculateAdaptiveDelay', () => {
    it('returns boundary delay when finishing a word or punctuation', () => {
      expect(calculateAdaptiveDelay('review ')).toBe(150)
      expect(calculateAdaptiveDelay('fix.')).toBe(150)
    })

    it('backs off during high-speed typing bursts', () => {
      expect(calculateAdaptiveDelay('typing fast', { keystrokesPerSecond: 7 })).toBe(550)
    })

    it('defaults to 300ms during normal typing cadence', () => {
      expect(calculateAdaptiveDelay('normal text', { keystrokesPerSecond: 2 })).toBe(300)
    })

    it('respects explicit delay mode setting', () => {
      expect(calculateAdaptiveDelay('any text', undefined, '500')).toBe(500)
      expect(calculateAdaptiveDelay('any text', undefined, '1000')).toBe(1000)
    })
  })
})
