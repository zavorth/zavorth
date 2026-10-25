import { describe, expect, it } from 'vitest'

import {
  calculateAdaptiveDelay,
  detectTextLanguage,
  predictCompletion,
  recordLearnedSuggestion,
} from './predictive-suggestions'

describe('Universal Agnostic Predictive Suggestion Engine', () => {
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

  describe('predictCompletion with Slang and Colloquial Expressions', () => {
    it('completes Portuguese slang and colloquialisms', () => {
      const reviewSlang = predictCompletion('dá uma olhada nesse código')
      expect(reviewSlang).not.toBeNull()
      expect(reviewSlang?.language).toBe('pt')
      expect(reviewSlang?.intent).toBe('review')

      const fixSlang = predictCompletion('conserta esse bug')
      expect(fixSlang).not.toBeNull()
      expect(fixSlang?.language).toBe('pt')
      expect(fixSlang?.intent).toBe('fix')

      const testSlang = predictCompletion('bora testar')
      expect(testSlang).not.toBeNull()
      expect(testSlang?.language).toBe('pt')
      expect(testSlang?.intent).toBe('test')
    })

    it('completes German colloquialisms and action verbs', () => {
      const review = predictCompletion('prüf mal bitte')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('de')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('mach heil')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('de')
      expect(fix?.intent).toBe('fix')
    })

    it('completes English phrasal verbs and idioms', () => {
      const review = predictCompletion('check out this PR')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('en')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('patch up the broken test')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('en')
      expect(fix?.intent).toBe('fix')
    })

    it('completes Japanese, Russian, Chinese, Spanish, French correctly', () => {
      const ja = predictCompletion('コードを確認')
      expect(ja?.language).toBe('ja')
      expect(ja?.intent).toBe('review')

      const ru = predictCompletion('почини пожалуйста')
      expect(ru?.language).toBe('ru')
      expect(ru?.intent).toBe('fix')

      const zh = predictCompletion('审查代码')
      expect(zh?.language).toBe('zh')
      expect(zh?.intent).toBe('review')

      const es = predictCompletion('arregla el error')
      expect(es?.language).toBe('es')
      expect(es?.intent).toBe('fix')

      const fr = predictCompletion('vérifie ce fichier')
      expect(fr?.language).toBe('fr')
      expect(fr?.intent).toBe('review')
    })
  })

  describe('Learned Suggestion Memory (Self-Adapting to User Slang)', () => {
    it('learns and recalls user-specific custom slang and phrases', () => {
      recordLearnedSuggestion('minha giria customizada', 'minha giria customizada e continuacao personalizada')
      const learned = predictCompletion('minha giria customizada')
      expect(learned).not.toBeNull()
      expect(learned?.intent).toBe('learned')
      expect(learned?.suggestion).toBe(' e continuacao personalizada')
    })
  })

  describe('calculateAdaptiveDelay', () => {
    it('returns 0ms for slash commands immediately', () => {
      expect(calculateAdaptiveDelay('/model')).toBe(0)
    })

    it('returns 120ms boundary delay when finishing a word or punctuation', () => {
      expect(calculateAdaptiveDelay('review ')).toBe(120)
      expect(calculateAdaptiveDelay('fix.')).toBe(120)
    })

    it('backs off to 400ms during high-speed typing bursts', () => {
      expect(calculateAdaptiveDelay('typing fast', { keystrokesPerSecond: 4.8 })).toBe(400)
    })

    it('defaults to 200ms during steady typing cadence', () => {
      expect(calculateAdaptiveDelay('normal text', { keystrokesPerSecond: 1.2 })).toBe(200)
    })
  })
})
