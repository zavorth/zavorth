export const INTRO_PACE = 1.25

export interface IntroBeat {
  cue?: 'latch' | 'resolve' | 'swell' | 'tick'
  id: string
  t: number
}

export const INTRO_BEATS: IntroBeat[] = [
  { cue: 'tick', id: 'ask', t: 0 },
  { cue: 'tick', id: 'send', t: 3900 },
  { cue: 'swell', id: 'working', t: 4500 },
  { cue: 'latch', id: 'reply', t: 7600 },
  { id: 'everywhere', t: 10600 },
  { cue: 'resolve', id: 'brand', t: 13600 },
  { id: 'dissolve', t: 16400 }
]

export const INTRO_TOTAL_MS = 17600
export const INTRO_WALL_MS = Math.round(INTRO_TOTAL_MS * INTRO_PACE)
export const INTRO_EXIT_MS = 900
export const INTRO_DEADMAN_MS = INTRO_WALL_MS + 4000

export function sampleCurves(timelinePosition: number) {
  const calculateSmoothRamp = (fromBound: number, toBound: number) => {
    if (toBound <= fromBound) {
      return timelinePosition >= toBound ? 1 : 0
    }

    const factor = Math.min(1, Math.max(0, (timelinePosition - fromBound) / (toBound - fromBound)))
    return factor * factor * (3 - 2 * factor)
  }

  const brandTimestamp = INTRO_BEATS.find(beat => beat.id === 'brand')!.t
  const dissolveTimestamp = INTRO_BEATS.find(beat => beat.id === 'dissolve')!.t

  return {
    glow:
      calculateSmoothRamp(brandTimestamp - 300, brandTimestamp + 1400) *
      (1 - calculateSmoothRamp(dissolveTimestamp, dissolveTimestamp + 900)),
    scatter: calculateSmoothRamp(dissolveTimestamp, dissolveTimestamp + 1000)
  }
}

export const INTRO_PROMPT = 'Model a hero cube in Blender and cycle it through some materials'

export const INTRO_REPLY_WORDS =
  'Done — materials compiled and previewed on the cube. Want a turntable render exported?'.split(' ')

export interface IntroToolRow {
  at: number
  doneAt: number
  doneText: string
  icon: 'browser' | 'cron' | 'terminal'
  label: string
  runningText: string
}

export const INTRO_TOOL_ROWS: IntroToolRow[] = [
  {
    at: 4700,
    doneAt: 6100,
    doneText: 'scene linked',
    icon: 'browser',
    label: 'blender-mcp',
    runningText: 'connecting to Blender…'
  },
  {
    at: 5350,
    doneAt: 6800,
    doneText: 'metal · rough 0.2',
    icon: 'terminal',
    label: 'metal',
    runningText: 'compiling metal…'
  },
  {
    at: 6000,
    doneAt: 7300,
    doneText: 'glass · ior 1.45',
    icon: 'cron',
    label: 'glass',
    runningText: 'compiling glass…'
  }
]

export function typingSchedule(text: string, startMs: number, endMs: number): number[] {
  let rngSeed = 1337

  const generateRandom = () => {
    rngSeed = (rngSeed * 48271) % 2147483647
    return rngSeed / 2147483647
  }

  const characterWeights = Array.from(text, char => {
    const baseWeight = 1 + generateRandom() * 1.1

    if (char === ' ') {
      return baseWeight + 0.9
    }

    if (/[,.!?]/.test(char)) {
      return baseWeight + 1.4
    }

    return baseWeight
  })

  const aggregateWeight = characterWeights.reduce((acc, w) => acc + w, 0)
  const durationSpan = endMs - startMs
  const timelineSchedule: number[] = []
  let cumulative = 0

  for (let i = 0; i < characterWeights.length; i += 1) {
    cumulative += characterWeights[i]
    timelineSchedule.push(startMs + (cumulative / aggregateWeight) * durationSpan)
  }

  return timelineSchedule
}

export function streamingSchedule(wordCount: number, startMs: number, endMs: number): number[] {
  const wordTimelines: number[] = []
  const durationSpan = endMs - startMs

  for (let i = 0; i < wordCount; i += 1) {
    const progress = (i + 1) / wordCount
    wordTimelines.push(startMs + (1 - (1 - progress) * (1 - progress)) * durationSpan)
  }

  return wordTimelines
}

export function beatsBetween(prevTimestamp: number, currentTimestamp: number): IntroBeat[] {
  return INTRO_BEATS.filter(beat => beat.t > prevTimestamp && beat.t <= currentTimestamp)
}
