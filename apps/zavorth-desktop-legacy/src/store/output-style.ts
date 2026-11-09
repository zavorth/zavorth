import { atom } from 'nanostores'

export type OutputStyle = 'default' | 'concise' | 'senior' | 'code_only' | 'formal' | 'explanatory'

export interface OutputStyleOption {
  id: OutputStyle
  label: string
  description: string
}

export const OUTPUT_STYLES: readonly OutputStyleOption[] = [
  {
    id: 'default',
    label: 'Default',
    description: 'Standard balanced assistant style with normal conversational reasoning'
  },
  {
    id: 'concise',
    label: 'Concise',
    description: 'Terse, direct answers without pleasantries, preambles, or conversational filler'
  },
  {
    id: 'senior',
    label: 'Senior Architect',
    description: 'High-level systems architect perspective focusing on trade-offs, edge cases, and best practices'
  },
  {
    id: 'code_only',
    label: 'Code Only',
    description: 'Strictly valid code blocks and commands with zero explanations or conversational chatter'
  },
  {
    id: 'formal',
    label: 'Formal',
    description: 'Executive-level analytical tone with structured sections, findings, and formal language'
  },
  {
    id: 'explanatory',
    label: 'Explanatory',
    description: 'Didactic step-by-step tutorial breakdown with intuitive analogies and conceptual depth'
  }
] as const

export const OUTPUT_STYLE_DIRECTIVES: Record<OutputStyle, string | null> = {
  default: null,
  concise:
    'STYLE DIRECTIVE: Provide direct, terse, and concise responses. Omit pleasantries, conversational preambles, greetings, and redundant repetitions. Get straight to the solution.',
  senior:
    'STYLE DIRECTIVE: Respond from the perspective of a Principal Software Architect. Focus on systems design, reliability, failure modes, scalability trade-offs, and battle-tested production invariants. Question assumptions constructively when justified.',
  code_only:
    'STYLE DIRECTIVE: Output only valid, production-ready code snippets or CLI commands. Do not write conversational text, markdown explanations, greetings, or conclusions outside comments within the code itself.',
  formal:
    'STYLE DIRECTIVE: Respond in a formal, executive-ready analytical format. Structure conclusions logically with clear headings, bulleted findings, explicit methodology, and risk assessments.',
  explanatory:
    'STYLE DIRECTIVE: Provide comprehensive, didactic step-by-step educational explanations. Break down complex systems simply, provide intuitive conceptual analogies, and explain the underlying reasons for each step.'
}

const STORAGE_KEY_PREFIX = 'zavorth_output_style_'

export const $sessionOutputStyles = atom<Record<string, OutputStyle>>({})
export const $defaultOutputStyle = atom<OutputStyle>('default')

export function isValidOutputStyle(value: string): value is OutputStyle {
  return OUTPUT_STYLES.some(s => s.id === value)
}

export function getEffectiveOutputStyle(sessionId?: string | null): OutputStyle {
  if (sessionId) {
    const current = $sessionOutputStyles.get()[sessionId]
    if (current) {
      return current
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${sessionId}`)
        if (stored && isValidOutputStyle(stored)) {
          $sessionOutputStyles.set({
            ...$sessionOutputStyles.get(),
            [sessionId]: stored
          })
          return stored
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  return $defaultOutputStyle.get()
}

export function setOutputStyle(sessionId: string | null, style: OutputStyle): void {
  if (sessionId) {
    $sessionOutputStyles.set({
      ...$sessionOutputStyles.get(),
      [sessionId]: style
    })

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        if (style === 'default') {
          window.localStorage.removeItem(`${STORAGE_KEY_PREFIX}${sessionId}`)
        } else {
          window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${sessionId}`, style)
        }
      }
    } catch {
      // Ignore storage write errors
    }
  } else {
    $defaultOutputStyle.set(style)
  }
}

export function getOutputStyleDirective(style: OutputStyle): string | null {
  return OUTPUT_STYLE_DIRECTIVES[style] ?? null
}

export function getOutputStylePromptAddendum(sessionId?: string | null): string | null {
  const effectiveStyle = getEffectiveOutputStyle(sessionId)
  return getOutputStyleDirective(effectiveStyle)
}
