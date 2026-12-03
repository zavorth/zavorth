import './intro-reveal.css'

import { cn } from '@/lib/utils'

import { IconArrowUp, IconCheck, IconMicrophone, IconPlus } from '@tabler/icons-react'

import { BrandClose } from './scenes/brand'
import { SideAgents } from './scenes/side-agents'
import { BLUE, BLUE_DIM, EASE, ZAVORTH_SHADOW } from './scenes/style'
import { decoded, SPINNER } from './scenes/text'
import { INTRO_BEATS, INTRO_PROMPT, INTRO_REPLY_WORDS, INTRO_TOOL_ROWS } from './timeline'
import { useIntroClock } from './use-intro-clock'

const INTRO_BEAT_INDEX: Record<string, number> = Object.fromEntries(INTRO_BEATS.map((b, i) => [b.id, i]))
const SKIP = 'Skip'
const SURFACES = 'Desktop · Messages · Phone · Anywhere'

export function IntroRevealSurface() {
  const { frame, leaving, faded, skip, glowRef, stageRef, brandRef } = useIntroClock()
  const everywhere = frame.beat >= INTRO_BEAT_INDEX.everywhere
  const brand = frame.beat >= INTRO_BEAT_INDEX.brand

  return (
    <div
      aria-label={SKIP}
      aria-modal="true"
      className={cn(
        'fixed inset-0 flex items-center justify-center overflow-hidden',
        'transition-opacity ease-out',
        leaving ? 'pointer-events-none opacity-0 duration-[900ms]' : faded ? 'opacity-100 duration-700' : 'opacity-0'
      )}
      onClick={skip}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          skip()
        }
      }}
      role="dialog"
      tabIndex={-1}
    >
      {/* The film stays dark regardless of the desktop beneath it. */}
      <div
        className="absolute inset-0 bg-black/82"
        style={{ opacity: faded && !leaving ? 1 : 0, transition: `opacity 900ms ${EASE}` }}
      />

      {/* One frame clock keeps the spotlight and brand group together. */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[130vmin] w-[150vmin] opacity-0"
        ref={glowRef}
        style={{
          background:
            'radial-gradient(ellipse 46% 44% at 50% 22%, rgba(255,255,255,0.16), rgba(255,255,255,0.045) 48%, transparent 72%)',
          transform: 'translate(-50%, -30%) scale(0.9)'
        }}
      />

      {/* One transform keeps the constellation drifting as a group. */}
      <div
        className="relative flex items-center justify-center gap-[2vw]"
        ref={stageRef}
        style={{ perspective: '1400px', transformStyle: 'preserve-3d', willChange: 'transform, opacity' }}
      >
        <SideAgents active={everywhere && !brand} side="left" tick={frame.tick} />

        <HeroChat frame={frame} />

        <SideAgents active={everywhere && !brand} side="right" tick={frame.tick} />
      </div>

      <div
        className="pointer-events-none absolute inset-x-0 bottom-[13vh] text-center text-[1.02rem] tracking-[0.34em] text-white/60 uppercase"
        style={{
          fontFamily: "'Collapse', sans-serif",
          opacity: everywhere && !brand ? 1 : 0,
          transform: everywhere && !brand ? 'translateY(0)' : 'translateY(12px)',
          transition: `opacity 620ms ${EASE} 180ms, transform 620ms ${EASE} 180ms`
        }}
      >
        {SURFACES}
      </div>

      <BrandClose ref={brandRef} />

      <button
        className="absolute bottom-6 right-7 text-[0.72rem] uppercase tracking-[0.24em] text-white/40 transition-colors hover:text-white/80"
        onClick={skip}
        style={{ fontFamily: "'Collapse', sans-serif" }}
        type="button"
      >
        {SKIP}
      </button>
    </div>
  )
}

interface HeroChatProps {
  frame: ReturnType<typeof useIntroClock>['frame']
}

function HeroChat({ frame }: HeroChatProps) {
  const beat = frame.beat
  const sent = beat >= INTRO_BEAT_INDEX.send
  const replying = beat >= INTRO_BEAT_INDEX.reply
  const everywhere = beat >= INTRO_BEAT_INDEX.everywhere
  const typedText = INTRO_PROMPT.slice(0, frame.typed)
  const replyText = INTRO_REPLY_WORDS.slice(0, frame.replyWords).join(' ')

  return (
    <div
      className="relative w-[46vw] min-w-[560px] max-w-[1350px] rounded-xl p-7"
      style={{
        background: 'rgba(10, 11, 14, 0.88)',
        border: '1px solid rgba(255,255,255,0.09)',
        boxShadow: ZAVORTH_SHADOW,
        animation: 'intro-hover-a 8.4s ease-in-out infinite alternate',
        transform: everywhere ? 'rotateX(4deg) translateZ(-60px) scale(0.86)' : 'rotateX(1.6deg) scale(1)',
        transition: `transform 1100ms ${EASE}`,
        transformOrigin: 'center 60%',
        willChange: 'transform'
      }}
    >
      <ReleaseGatesCard frame={frame} />

      <div className="flex min-h-[3.9rem] justify-end">
        <div
          className="max-w-[80%] px-1 py-3.5 text-right text-[1.02rem] leading-7 text-white/92"
          style={{
            opacity: sent ? 1 : 0,
            transform: sent ? 'translateY(0) scale(1)' : 'translateY(10px) scale(0.97)',
            transition: `opacity 480ms ${EASE}, transform 480ms ${EASE}`,
            willChange: 'transform, opacity'
          }}
        >
          {INTRO_PROMPT}
        </div>
      </div>

      <div className="mt-5 grid min-h-[10.5rem] content-start gap-2.5">
        {INTRO_TOOL_ROWS.map((row, i) => {
          const shown = Boolean(frame.toolShown & (1 << i)) && sent
          const done = Boolean(frame.toolDone & (1 << i))

          return (
            <div
              className="flex items-center gap-3 rounded-lg px-4 py-3"
              key={row.label}
              style={{
                background: 'rgba(255,255,255,0.045)',
                border: '1px solid rgba(255,255,255,0.06)',
                opacity: shown ? 1 : 0,
                transform: shown ? 'translateY(0)' : 'translateY(6px)',
                transition: `opacity 520ms ${EASE}, transform 520ms ${EASE}`,
                willChange: 'transform, opacity'
              }}
            >
              <span
                className={cn('w-4 text-center font-mono text-[0.95rem]', !done && 'text-white/55')}
                style={{ color: done ? BLUE : undefined, fontFamily: "'JetBrains Mono', monospace" }}
              >
                {done ? <IconCheck className="size-3" aria-hidden="true" /> : SPINNER[frame.tick % SPINNER.length]}
              </span>
              <span
                className="text-[0.66rem] font-bold uppercase tracking-[0.18em] text-white/55"
                style={{ fontFamily: "'Collapse', sans-serif" }}
              >
                {row.label}
              </span>
              <span
                className="ml-auto grid text-[0.8rem] text-white/50"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                {/* Stacking keeps the running/done crossfade in place. */}
                <span
                  className="col-start-1 row-start-1 text-right"
                  style={{ opacity: done ? 0 : 1, transition: `opacity 400ms ${EASE}` }}
                >
                  {shown && !done ? decoded(row.runningText, row.at, frame.tick) : row.runningText}
                </span>
                <span
                  className="col-start-1 row-start-1 text-right"
                  style={{ color: BLUE_DIM, opacity: done ? 1 : 0, transition: `opacity 400ms ${EASE}` }}
                >
                  {done ? decoded(row.doneText, row.doneAt, frame.tick, 380) : row.doneText}
                </span>
              </span>
            </div>
          )
        })}
      </div>

      <div className="mt-5 min-h-[6.5rem]">
        <div
          className="max-w-[88%] rounded-xl rounded-bl-md px-5 py-3.5 text-[1.02rem] leading-7 text-white/88"
          style={{
            background: 'rgba(255,255,255,0.055)',
            border: '1px solid rgba(255,255,255,0.07)',
            opacity: replying ? 1 : 0,
            transform: replying ? 'translateY(0)' : 'translateY(6px)',
            transition: `opacity 500ms ${EASE}, transform 500ms ${EASE}`,
            willChange: 'transform, opacity'
          }}
        >
          {replyText || '\u00a0'}
          {replying && frame.replyWords < INTRO_REPLY_WORDS.length ? (
            <span
              className="dither ml-1 inline-block h-[1.05em] w-[0.5em] translate-y-[3px]"
              style={{ animation: 'intro-caret 0.9s step-end infinite', color: BLUE }}
            />
          ) : null}
        </div>
      </div>

      <div className="mt-5">
        <div
          className="rounded-2xl px-3 py-2.5"
          style={{
            background: 'color-mix(in srgb, #16171b 78%, transparent)',
            backdropFilter: 'blur(12px) saturate(1.12)',
            border: '1px solid rgba(255,255,255,0.12)'
          }}
        >
          <div className="min-h-[2rem] px-1.5 pt-0.5 text-[1.02rem] leading-7 text-white/90">
            {sent || typedText.length === 0 ? (
              <span className="text-white/28">Ask anything. Build anything.</span>
            ) : (
              typedText
            )}
            {!sent ? (
              <span
                className="dither ml-0.5 inline-block h-[1.1em] w-[0.52em] translate-y-[3px]"
                style={{ animation: 'intro-caret 1.05s step-end infinite', color: BLUE }}
              />
            ) : null}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="grid size-6 place-items-center rounded-full text-white/45">
              <IconPlus size={13} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <span className="ml-auto grid size-6 place-items-center rounded-full text-white/45">
              <IconMicrophone size={13} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <span
              className="grid size-[1.65rem] shrink-0 place-items-center rounded-full"
              style={{
                background: sent ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.92)',
                color: 'var(--zv-alias-text-inverse)',
                transform: !sent && frame.typed >= INTRO_PROMPT.length ? 'scale(1.08)' : 'scale(1)',
                transition: `transform 300ms ${EASE}, background 400ms ${EASE}`
              }}
            >
              <IconArrowUp size={13} strokeWidth={2.4} aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function ReleaseGatesCard({ frame }: { frame: HeroChatProps['frame'] }) {
  const sent = frame.beat >= INTRO_BEAT_INDEX.send
  const everywhere = frame.beat >= INTRO_BEAT_INDEX.everywhere
  const verified = frame.beat >= INTRO_BEAT_INDEX.reply
  const gates = [
    {
      label: 'lint',
      doneAt: INTRO_BEAT_INDEX.send,
      value: 'clean',
    },
    {
      label: 'typecheck',
      doneAt: INTRO_BEAT_INDEX.working,
      value: 'clean',
    },
    {
      label: 'tests',
      doneAt: INTRO_BEAT_INDEX.reply,
      value: '108 passed',
    },
  ] as const

  return (
    <>
      <div
        className="absolute -left-64 top-16 w-52 rounded-xl"
        style={{
          background: 'rgba(10, 11, 14, 0.88)',
          border: '1px solid rgba(255,255,255,0.09)',
          boxShadow: ZAVORTH_SHADOW,
          animation: 'intro-hover-b 6.8s ease-in-out infinite alternate',
          opacity: sent && !everywhere ? 1 : 0,
          transform:
            sent && !everywhere
              ? 'translateZ(70px) rotateX(-2deg) rotateY(2.5deg) translateY(0) scale(1)'
              : everywhere
                ? 'translateZ(70px) rotateX(-2deg) rotateY(2.5deg) translateY(26px) scale(0.97)'
                : 'translateZ(70px) rotateX(-2deg) rotateY(2.5deg) translateY(12px) scale(0.95)',
          transition: `opacity 480ms ${EASE}, transform 560ms ${EASE}`,
          willChange: 'transform, opacity'
        }}
      >
        <div
          className="flex items-center justify-between px-3 pt-2.5 text-[0.5rem] uppercase tracking-[0.2em] text-white/30"
          style={{ fontFamily: "'Collapse', sans-serif" }}
        >
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block size-1 rounded-full"
              style={{ animation: 'intro-dot 1.6s ease-in-out infinite', background: BLUE }}
            />
            release gates
          </span>
          <span
            className="text-[0.6rem] normal-case tracking-normal"
            style={{
              color: verified ? BLUE_DIM : 'rgba(255,255,255,0.32)',
              fontFamily: "'JetBrains Mono', monospace"
            }}
          >
            {verified ? '3/3' : 'running'}
          </span>
        </div>
        <div className="grid gap-1.5 px-3 py-3">
          {gates.map((gate, index) => {
            const done = frame.beat >= gate.doneAt

            return (
              <div
                className="flex items-center gap-2 rounded-md px-2 py-1.5"
                key={gate.label}
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.05)' }}
              >
                <span
                  className="grid w-3 place-items-center text-[0.62rem]"
                  style={{
                    color: done ? BLUE : 'rgba(255,255,255,0.45)',
                    fontFamily: "'JetBrains Mono', monospace"
                  }}
                >
                  {done ? <IconCheck className="size-2.5" aria-hidden="true" /> : SPINNER[(frame.tick + index) % SPINNER.length]}
                </span>
                <span
                  className="text-[0.54rem] uppercase tracking-[0.16em] text-white/55"
                  style={{ fontFamily: "'Collapse', sans-serif" }}
                >
                  {gate.label}
                </span>
                <span
                  className="ml-auto text-right text-[0.6rem]"
                  style={{
                    color: done ? BLUE_DIM : 'rgba(255,255,255,0.32)',
                    fontFamily: "'JetBrains Mono', monospace"
                  }}
                >
                  {done ? gate.value : 'running…'}
                </span>
              </div>
            )
          })}
        </div>
        <div
          className="flex items-center justify-between border-t px-3 py-2 text-[0.5rem] uppercase tracking-[0.18em] text-white/30"
          style={{ borderColor: 'rgba(255,255,255,0.07)', fontFamily: "'Collapse', sans-serif" }}
        >
          <span>workspace · main</span>
          <span style={{ color: verified ? BLUE_DIM : 'rgba(255,255,255,0.32)' }}>
            {verified ? 'ready' : 'checking'}
          </span>
        </div>
      </div>
    </>
  )
}
