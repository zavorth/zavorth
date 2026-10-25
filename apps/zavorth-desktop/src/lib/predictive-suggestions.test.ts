import { describe, expect, it } from 'vitest'

import {
  calculateAdaptiveDelay,
  predictCompletion,
} from './predictive-suggestions'

describe('Predictive Suggestion Engine (Multilingual & Agentic)', () => {
  describe('predictCompletion', () => {
    it('returns null for empty or whitespace prompts', () => {
      expect(predictCompletion('')).toBeNull()
      expect(predictCompletion('   ')).toBeNull()
    })

    it('suggests completions in German when typing German intent verbs', () => {
      const review = predictCompletion('überprüfe')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('de')
      expect(review?.intent).toBe('review')
      expect(review?.suggestion).toContain('die neuesten Code-Änderungen')

      const test = predictCompletion('teste')
      expect(test).not.toBeNull()
      expect(test?.language).toBe('de')
      expect(test?.intent).toBe('test')
      expect(test?.suggestion).toContain('alle Test-Suites')

      const fix = predictCompletion('repariere')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('de')
      expect(fix?.intent).toBe('fix')
      expect(fix?.suggestion).toContain('UI-Layoutprobleme')

      const explain = predictCompletion('erkläre')
      expect(explain).not.toBeNull()
      expect(explain?.language).toBe('de')
      expect(explain?.intent).toBe('explain')
      expect(explain?.suggestion).toContain('Architekturverträge')
    })

    it('suggests completions in Portuguese when typing Portuguese intent verbs', () => {
      const review = predictCompletion('revisar')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('pt')
      expect(review?.intent).toBe('review')
      expect(review?.suggestion).toContain('as alterações recentes de código')

      const test = predictCompletion('testar')
      expect(test).not.toBeNull()
      expect(test?.language).toBe('pt')
      expect(test?.intent).toBe('test')

      const fix = predictCompletion('corrigir')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('pt')
      expect(fix?.intent).toBe('fix')
      expect(fix?.suggestion).toContain('problemas de layout')
    })

    it('suggests completions in Spanish when typing Spanish intent verbs', () => {
      const test = predictCompletion('probar')
      expect(test).not.toBeNull()
      expect(test?.language).toBe('es')
      expect(test?.intent).toBe('test')

      const fix = predictCompletion('arreglar')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('es')
      expect(fix?.intent).toBe('fix')
    })

    it('suggests completions in French when typing French intent verbs', () => {
      const review = predictCompletion('vérifier')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('fr')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('réparer')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('fr')
      expect(fix?.intent).toBe('fix')
    })

    it('suggests completions in Japanese when typing Japanese keywords', () => {
      const review = predictCompletion('レビュー')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('ja')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('修正')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('ja')
      expect(fix?.intent).toBe('fix')
    })

    it('suggests completions in Russian when typing Russian keywords', () => {
      const review = predictCompletion('проверить')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('ru')
      expect(review?.intent).toBe('review')

      const fix = predictCompletion('исправить')
      expect(fix).not.toBeNull()
      expect(fix?.language).toBe('ru')
      expect(fix?.intent).toBe('fix')
    })

    it('suggests completions in Chinese when typing Chinese keywords', () => {
      const review = predictCompletion('审查')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('zh')
      expect(review?.intent).toBe('review')

      const test = predictCompletion('测试')
      expect(test).not.toBeNull()
      expect(test?.language).toBe('zh')
      expect(test?.intent).toBe('test')
    })

    it('suggests completions in English for English keywords', () => {
      const review = predictCompletion('review')
      expect(review).not.toBeNull()
      expect(review?.language).toBe('en')
      expect(review?.intent).toBe('review')
      expect(review?.suggestion).toContain('latest code changes')

      const exp = predictCompletion('export')
      expect(exp).not.toBeNull()
      expect(exp?.language).toBe('en')
      expect(exp?.intent).toBe('export')
      expect(exp?.suggestion).toContain('.zavorth-bot.json')
    })
  })

  describe('calculateAdaptiveDelay', () => {
    it('returns 0ms for slash commands immediately', () => {
      expect(calculateAdaptiveDelay('/model')).toBe(0)
      expect(calculateAdaptiveDelay('/goal something')).toBe(0)
    })

    it('returns 120ms boundary delay when finishing a word or punctuation', () => {
      expect(calculateAdaptiveDelay('review ')).toBe(120)
      expect(calculateAdaptiveDelay('fix.')).toBe(120)
      expect(calculateAdaptiveDelay('test?')).toBe(120)
      expect(calculateAdaptiveDelay('check! ')).toBe(120)
    })

    it('backs off to 400ms during high-speed typing bursts to avoid flicker', () => {
      expect(calculateAdaptiveDelay('typing fast', { keystrokesPerSecond: 5.2 })).toBe(400)
    })

    it('defaults to agile 200ms during normal typing flow', () => {
      expect(calculateAdaptiveDelay('normal text', { keystrokesPerSecond: 1.5 })).toBe(200)
    })

    it('respects explicit user setting overrides', () => {
      expect(calculateAdaptiveDelay('any text', undefined, '100')).toBe(100)
      expect(calculateAdaptiveDelay('any text', undefined, '500')).toBe(500)
      expect(calculateAdaptiveDelay('any text', undefined, '1000')).toBe(1000)
    })
  })
})
