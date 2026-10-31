import { useState } from 'react'

import { prefersReducedMotion } from '@/hooks/use-media-query'
import { capitalize, normalize } from '@/lib/text'
import { cn } from '@/lib/utils'

import introCopyJsonl from './intro-copy.jsonl?raw'
import { Wordmark } from './wordmark'

type IntroCopy = {
  headline: string
  body: string
}

type IntroCopyRecord = IntroCopy & {
  personality: string
}

export type IntroProps = {
  personality?: string
  seed?: number
}

const NEUTRAL_PERSONALITIES = new Set(['', 'default', 'none', 'neutral'])

const FALLBACK_COPY: IntroCopy[] = [
  {
    headline: 'What are we moving today?',
    body: "Send a bug, branch, plan, or rough idea. I'll inspect the repo and turn it into the next concrete step."
  },
  {
    headline: "What's on your mind?",
    body: "Bring the code, question, or stuck part. I'll read the room before making changes."
  },
  {
    headline: 'What should Zavorth look at?',
    body: "Send the task, failing path, or half-formed plan. I'll help turn it into action."
  },
  {
    headline: 'Where should we start?',
    body: "Bring the problem, goal, or file. I'll inspect first and keep the next step concrete."
  },
  {
    headline: 'What needs attention?',
    body: "Send the context you have. I'll help sort it into a plan or a fix."
  }
]

function normalizeKey(value?: string): string {
  return normalize(value)
}

function titleize(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(capitalize)
    .join(' ')
}

function isIntroCopyRecord(value: unknown): value is IntroCopyRecord {
  if (!value || typeof value !== 'object') {
    return false
  }

  const record = value as Record<string, unknown>

  return (
    typeof record.personality === 'string' &&
    typeof record.headline === 'string' &&
    typeof record.body === 'string' &&
    Boolean(record.personality.trim()) &&
    Boolean(record.headline.trim()) &&
    Boolean(record.body.trim())
  )
}

function parseIntroCopy(raw: string): Record<string, IntroCopy[]> {
  const byPersonality: Record<string, IntroCopy[]> = {}

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()

    if (!trimmed) {
      continue
    }

    try {
      const parsed: unknown = JSON.parse(trimmed)

      if (!isIntroCopyRecord(parsed)) {
        continue
      }

      const key = normalizeKey(parsed.personality)
      byPersonality[key] ??= []
      byPersonality[key].push({
        headline: parsed.headline.trim(),
        body: parsed.body.trim()
      })
    } catch {
      // Bad generated copy should not break the whole desktop app.
    }
  }

  return byPersonality
}

const INTRO_COPY_BY_PERSONALITY = parseIntroCopy(introCopyJsonl)

function neutralCopy(): IntroCopy[] {
  return INTRO_COPY_BY_PERSONALITY.none || INTRO_COPY_BY_PERSONALITY.default || FALLBACK_COPY
}

function fallbackCopyForPersonality(personalityKey: string): IntroCopy[] {
  if (NEUTRAL_PERSONALITIES.has(personalityKey)) {
    return neutralCopy()
  }

  const label = titleize(personalityKey)

  return [
    {
      headline: `${label} mode is on. What should we work on?`,
      body: "Send the task, file, or rough idea. I'll use your configured voice and keep the work grounded in this repo."
    },
    {
      headline: `What does ${label} Zavorth need to see?`,
      body: "Bring the context or the stuck part. I'll adapt to your configured personality."
    },
    {
      headline: `${label} mode is ready.`,
      body: "Send the problem, file, or idea. I'll follow the personality you've configured."
    },
    {
      headline: `What should ${label} Zavorth tackle?`,
      body: "Drop the task here. I'll keep the work grounded in the repo."
    },
    {
      headline: 'Where should we begin?',
      body: `Give me the context and I'll answer in ${label} mode.`
    }
  ]
}

function pickCopy(copies: IntroCopy[], seed = 0): IntroCopy {
  return copies[Math.abs(seed) % copies.length] || FALLBACK_COPY[0]
}

const WORDMARK = 'ZAVORTH'

function resolveCopy(personality?: string, seed?: number): IntroCopy {
  const personalityKey = normalizeKey(personality)

  const copies = NEUTRAL_PERSONALITIES.has(personalityKey)
    ? INTRO_COPY_BY_PERSONALITY[personalityKey] || neutralCopy()
    : INTRO_COPY_BY_PERSONALITY[personalityKey] || fallbackCopyForPersonality(personalityKey)

  return pickCopy(copies, seed)
}

export function Intro({ personality, seed }: IntroProps) {
  const [mountSeed] = useState(() => Math.floor(Math.random() * 100000))
  const copy = resolveCopy(personality, mountSeed + (seed ?? 0))
  const reduce = prefersReducedMotion()

  return (
    <div
      className="pointer-events-none relative flex w-full min-w-0 flex-col items-center justify-center px-4 py-8 text-center text-muted-foreground select-none sm:px-6 lg:px-8"
      data-slot="aui_intro"
    >
      <style>{`
        @keyframes zavorth-intro-halo {
          0%, 100% {
            transform: scale(0.94);
            opacity: 0.18;
          }
          50% {
            transform: scale(1.06);
            opacity: 0.42;
          }
        }
        @keyframes zavorth-intro-shimmer {
          0% {
            background-position: -200% 0;
          }
          100% {
            background-position: 200% 0;
          }
        }
      `}</style>

      {/* Atmospheric Ambient Glow behind Wordmark */}
      <div
        className="pointer-events-none absolute -top-12 h-64 w-96 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,232,143,0.12)_0%,transparent_70%)] blur-2xl"
        style={{ animation: reduce ? 'none' : 'zavorth-intro-halo 4s ease-in-out infinite' }}
      />

      <div className="relative z-10 w-full max-w-4xl min-w-0">
        {/* Subtle Cybernetic Pill Accent */}
        <div className="mb-4 inline-flex items-center space-x-2 rounded-full border border-(--theme-primary)/25 bg-(--theme-primary)/5 px-3 py-1 shadow-sm backdrop-blur-md">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--theme-primary) opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-(--theme-primary)" />
          </span>
          <span className="font-mono text-[0.68rem] font-medium tracking-[0.25em] text-(--theme-primary) uppercase">
            Autonomous Sovereign Core
          </span>
        </div>

        {/* Wordmark with refined luminescence and letter fit */}
        <Wordmark
          className={cn(
            'mb-3 drop-shadow-[0_2px_24px_rgba(0,232,143,0.15)] transition duration-300'
          )}
          text={WORDMARK}
        />

        {/* Narrative / Context Subtitle */}
        <p className="mx-auto max-w-xl text-center text-sm leading-relaxed tracking-tight text-muted-foreground/90">
          {copy.body}
        </p>

        {/* Micro Telemetry Rail */}
        <div className="mt-6 flex items-center justify-center space-x-6 font-mono text-[0.62rem] tracking-wider text-muted-foreground/60 uppercase">
          <span className="flex items-center space-x-1.5">
            <span className="size-1 rounded-full bg-(--theme-primary)" />
            <span>Circuits 1 · 2 · 3 Active</span>
          </span>
          <span className="hidden sm:inline">|</span>
          <span className="hidden sm:flex items-center space-x-1.5">
            <span>Zero-Downtime Telemetry</span>
          </span>
          <span className="hidden sm:inline">|</span>
          <span className="hidden sm:flex items-center space-x-1.5">
            <span>Local Mesh Ready</span>
          </span>
        </div>
      </div>
    </div>
  )
}
