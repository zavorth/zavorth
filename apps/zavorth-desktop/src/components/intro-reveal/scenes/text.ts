const SCRAMBLE_ALPHABET = '/\\|-_=+<>~:*'

export const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

export const scrambleGlyph = (index: number, tickCounter: number): string => {
  const hash = (index * 2654435761 + tickCounter * 40503) >>> 0
  return SCRAMBLE_ALPHABET[hash % SCRAMBLE_ALPHABET.length]
}

export function decoded(text: string, bornAt: number, tickCounter: number, spanDurationMs = 520): string {
  const currentAge = tickCounter * 45 - bornAt
  const resolvedCharCount = Math.max(0, Math.min(text.length, Math.ceil((currentAge / spanDurationMs) * text.length)))

  return Array.from(text, (char, i) => (char === ' ' || i < resolvedCharCount ? char : scrambleGlyph(i, tickCounter))).join('')
}
