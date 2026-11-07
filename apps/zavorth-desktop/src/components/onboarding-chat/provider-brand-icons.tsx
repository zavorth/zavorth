import {
  SiAnthropic,
  SiGooglegemini,
  SiMistralai,
  SiOllama,
  SiOpenrouter,
  SiPerplexity,
  SiX
} from '@icons-pack/react-simple-icons'
import type { ComponentType, SVGProps } from 'react'

import { Cpu, Database, Server, SlidersHorizontal, Sparkles, Zap } from '@/lib/icons'

// Precise, authentic SVG Brand Icons for AI providers where official SVGs give maximum fidelity
export function OpenAIBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 8.913a4.485 4.485 0 0 1 2.366-1.973V12.6a.766.766 0 0 0 .388.677l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 8.913zm16.598 3.86-5.843-3.371 2.02-1.168a.076.076 0 0 1 .071 0l4.83 2.79a4.494 4.494 0 0 1-.692 8.096v-5.67a.786.786 0 0 0-.386-.677zm2.06-4.002-.142-.085-4.779-2.782a.776.776 0 0 0-.785 0L9.409 9.27V6.942a.08.08 0 0 1 .033-.062l4.84-2.796a4.5 4.5 0 0 1 6.677 4.827zm-9.757 5.16 2.614-1.508 2.614 1.508v3.017l-2.614 1.508-2.614-1.508z" />
    </svg>
  )
}

export function DeepSeekBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 14.5c0 .28-.22.5-.5.5s-.5-.22-.5-.5v-4c0-.28.22-.5.5-.5s.5.22.5.5v4zm-3-2c0 .28-.22.5-.5.5s-.5-.22-.5-.5v-2c0-.28.22-.5.5-.5s.5.22.5.5v2zm6 0c0 .28-.22.5-.5.5s-.5-.22-.5-.5v-2c0-.28.22-.5.5-.5s.5.22.5.5v2zm-2.5-5.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z" />
      <path d="M7 11.5c1.5-2 4-3.5 6.5-2.5 1.5.6 2.5 1.8 3.5 3 1.2 1.5 2 2.5 3 2.5.8 0 1.5-.5 2-1.2-1.5 4-5.5 6.2-9.5 5.2-3.2-.8-5.5-3.5-5.5-7z" opacity=".7" />
    </svg>
  )
}

export function GroqBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M3 6h7.5c1.93 0 3.5 1.57 3.5 3.5S12.43 13 10.5 13H6.5v5H3V6zm3.5 4.5h4c.55 0 1-.45 1-1s-.45-1-1-1h-4v2z" />
      <path d="M14 13h2.5l3.5 5h-3.2l-2.8-4.5z" />
      <circle cx="18.5" cy="8.5" r="2.5" />
    </svg>
  )
}

export function CerebrasBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <rect height="3.5" rx="1" width="3.5" x="3" y="3" />
      <rect height="3.5" rx="1" width="3.5" x="8.5" y="3" />
      <rect height="3.5" rx="1" width="3.5" x="14" y="3" />
      <rect height="3.5" rx="1" width="3.5" x="19.5" y="3" />
      <rect height="3.5" rx="1" width="3.5" x="3" y="8.5" />
      <rect height="3.5" rx="1" width="7" x="8.5" y="8.5" />
      <rect height="3.5" rx="1" width="3.5" x="19.5" y="8.5" />
      <rect height="3.5" rx="1" width="3.5" x="3" y="14" />
      <rect height="3.5" rx="1" width="7" x="8.5" y="14" />
      <rect height="3.5" rx="1" width="3.5" x="19.5" y="14" />
      <rect height="3.5" rx="1" width="3.5" x="3" y="19.5" />
      <rect height="3.5" rx="1" width="3.5" x="8.5" y="19.5" />
      <rect height="3.5" rx="1" width="3.5" x="14" y="19.5" />
      <rect height="3.5" rx="1" width="3.5" x="19.5" y="19.5" />
    </svg>
  )
}

export function TogetherBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <circle cx="8" cy="8" r="4" />
      <circle cx="16" cy="8" r="4" opacity=".6" />
      <circle cx="12" cy="16" r="4" opacity=".8" />
      <path d="M8 8l4 8 4-8" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

export function FireworksBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M12 2l1.8 5.5L19 9l-4.5 3.5 1.5 5.5-4-3-4 3 1.5-5.5L5 9l5.2-1.5z" />
      <circle cx="5" cy="5" r="1.5" opacity=".6" />
      <circle cx="19" cy="5" r="1.5" opacity=".6" />
      <circle cx="5" cy="19" r="1.5" opacity=".6" />
      <circle cx="19" cy="19" r="1.5" opacity=".6" />
    </svg>
  )
}

export function CohereBigIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M12 3a9 9 0 0 0-9 9c0 3.87 2.45 7.17 5.88 8.43.45.08.62-.2.62-.44v-1.54c-2.5.54-3.03-1.2-3.03-1.2-.41-1.04-1-1.32-1-1.32-.82-.56.06-.55.06-.55.9.06 1.38.93 1.38.93.8 1.38 2.1 1 2.62.76.08-.58.31-1 .57-1.23-2-.23-4.1-1-4.1-4.46 0-.98.35-1.78.93-2.42-.1-.23-.4-1.15.1-2.4 0 0 .76-.24 2.5.93.72-.2 1.5-.3 2.27-.3.77 0 1.55.1 2.27.3 1.74-1.17 2.5-.93 2.5-.93.5 1.25.2 2.17.1 2.4.58.64.93 1.44.93 2.42 0 3.47-2.1 4.23-4.12 4.45.32.28.6 1.83.6 1.83v2.72c0 .24.16.53.63.44A9.006 9.006 0 0 0 21 12a9 9 0 0 0-9-9z" />
    </svg>
  )
}

export function CustomEndpointIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" {...props}>
      <rect height="8" rx="2" width="20" x="2" y="2" />
      <rect height="8" rx="2" width="20" x="2" y="14" />
      <line x1="6" x2="6.01" y1="6" y2="6" />
      <line x1="6" x2="6.01" y1="18" y2="18" />
    </svg>
  )
}

export function getProviderBrandIcon(id: string): ComponentType<SVGProps<SVGSVGElement>> {
  switch (id) {
    case 'ollama':
      return SiOllama
    case 'anthropic':
      return SiAnthropic
    case 'openai':
      return OpenAIBigIcon
    case 'gemini':
      return SiGooglegemini
    case 'deepseek':
      return DeepSeekBigIcon
    case 'groq':
      return GroqBigIcon
    case 'xai':
      return SiX
    case 'mistral':
      return SiMistralai
    case 'perplexity':
      return SiPerplexity
    case 'openrouter':
      return SiOpenrouter
    case 'cerebras':
      return CerebrasBigIcon
    case 'together':
      return TogetherBigIcon
    case 'fireworks':
      return FireworksBigIcon
    case 'cohere':
      return CohereBigIcon
    case 'custom-endpoint':
      return CustomEndpointIcon
    case 'lm-studio':
    case 'vllm':
    case 'jan':
      return Database
    default:
      return Cpu
  }
}
