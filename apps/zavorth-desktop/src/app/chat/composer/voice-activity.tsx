import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { iconSize, Loader2, Mic, Volume2, VolumeX } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { stopVoicePlayback } from '@/lib/voice-playback'
import { $voicePlayback } from '@/store/voice-playback'

import type { VoiceActivityState } from './types'

type BrowserAudioContext = typeof AudioContext

interface ElementAnalyser {
  analyser: AnalyserNode
}

const elementAnalysers = new WeakMap<HTMLAudioElement, ElementAnalyser>()
let playbackAudioContext: AudioContext | null = null

function getPlaybackAudioContext(): AudioContext | null {
  if (playbackAudioContext && playbackAudioContext.state !== 'closed') {
    return playbackAudioContext
  }

  const audioWindow = window as Window & { webkitAudioContext?: BrowserAudioContext }
  const AudioContextCtor = window.AudioContext || audioWindow.webkitAudioContext

  if (!AudioContextCtor) {
    return null
  }

  playbackAudioContext = new AudioContextCtor()
  return playbackAudioContext
}

function formatElapsed(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(safeSeconds / 60)
  const remainingSeconds = safeSeconds % 60

  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}

function VoiceLevelBars({ active, level }: { active: boolean; level: number }) {
  const normalizedLevel = Math.max(0, Math.min(level, 1))
  const barWeights = [0.5, 0.78, 1, 0.78, 0.5]

  return (
    <div aria-hidden="true" className="flex h-4 items-center gap-0.5">
      {barWeights.map((weight, idx) => {
        const computedHeight = active ? 0.25 + Math.min(0.68, normalizedLevel * weight) : 0.25

        return (
          <span
            className={cn(
              'w-0.5 rounded-full bg-current transition-[height,opacity] duration-100 ease-out',
              active ? 'opacity-80' : 'animate-pulse opacity-45'
            )}
            key={idx}
            style={{ height: `${computedHeight * 100}%` }}
          />
        )
      })}
    </div>
  )
}

function getElementAnalyser(audioElement: HTMLAudioElement): ElementAnalyser | null {
  let analyserInstance = elementAnalysers.get(audioElement)

  if (!analyserInstance) {
    const audioContext = getPlaybackAudioContext()
    if (!audioContext) {
      return null
    }

    const mediaSource = audioContext.createMediaElementSource(audioElement)
    const analyserNode = audioContext.createAnalyser()

    analyserNode.fftSize = 512
    analyserNode.smoothingTimeConstant = 0.65
    mediaSource.connect(analyserNode)
    analyserNode.connect(audioContext.destination)
    analyserInstance = { analyser: analyserNode }
    elementAnalysers.set(audioElement, analyserInstance)
  }

  void playbackAudioContext?.resume()
  return analyserInstance
}

const WAVEFORM_WIDTH = 88
const WAVEFORM_HEIGHT = 16
const BAR_WIDTH = 2
const BAR_GAP_PX = 5
const BAR_STEP = BAR_WIDTH + BAR_GAP_PX
const TOTAL_BARS = Math.floor((WAVEFORM_WIDTH + BAR_GAP_PX) / BAR_STEP)
const HORIZONTAL_OFFSET = Math.round((WAVEFORM_WIDTH - (TOTAL_BARS * BAR_STEP - BAR_GAP_PX)) / 2)

function PlaybackWaveform({ audioElement }: { audioElement: HTMLAudioElement | null }) {
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = waveformCanvasRef.current
    if (!canvas || !audioElement) {
      return
    }

    const analyserEntry = getElementAnalyser(audioElement)
    const renderContext = canvas.getContext('2d')
    if (!analyserEntry || !renderContext) {
      return
    }

    const deviceScale = Math.max(1, window.devicePixelRatio || 1)
    const { analyser } = analyserEntry
    const frequencyBuffer = new Uint8Array(analyser.frequencyBinCount)
    const upperFrequencyLimit = Math.floor(frequencyBuffer.length * 0.9)

    canvas.width = Math.round(WAVEFORM_WIDTH * deviceScale)
    canvas.height = Math.round(WAVEFORM_HEIGHT * deviceScale)
    canvas.style.width = `${WAVEFORM_WIDTH}px`
    canvas.style.height = `${WAVEFORM_HEIGHT}px`
    renderContext.setTransform(deviceScale, 0, 0, deviceScale, 0, 0)
    renderContext.imageSmoothingEnabled = false
    renderContext.fillStyle = getComputedStyle(canvas).color

    let frameId = 0

    const renderTick = () => {
      analyser.getByteFrequencyData(frequencyBuffer)
      renderContext.clearRect(0, 0, WAVEFORM_WIDTH, WAVEFORM_HEIGHT)

      for (let barIdx = 0; barIdx < TOTAL_BARS; barIdx++) {
        const startBin = Math.floor((barIdx / TOTAL_BARS) * upperFrequencyLimit)
        const endBin = Math.floor(((barIdx + 1) / TOTAL_BARS) * upperFrequencyLimit)
        let peakValue = 0

        for (let binIdx = startBin; binIdx < endBin; binIdx++) {
          peakValue = Math.max(peakValue, frequencyBuffer[binIdx] ?? 0)
        }

        const normalizedAmplitude = Math.sqrt(peakValue / 255)
        const barHeight = Math.max(3, Math.round((0.18 + normalizedAmplitude * 0.82) * WAVEFORM_HEIGHT))
        renderContext.fillRect(
          HORIZONTAL_OFFSET + barIdx * BAR_STEP,
          Math.round((WAVEFORM_HEIGHT - barHeight) / 2),
          BAR_WIDTH,
          barHeight
        )
      }

      frameId = requestAnimationFrame(renderTick)
    }

    renderTick()
    return () => cancelAnimationFrame(frameId)
  }, [audioElement])

  return <canvas aria-hidden="true" className="block h-4 w-[88px]" ref={waveformCanvasRef} />
}

export function VoiceActivity({ state }: { state: VoiceActivityState }) {
  const { t } = useI18n()

  if (state.status === 'idle') {
    return null
  }

  const isRecordingState = state.status === 'recording'
  const activityTitle = isRecordingState ? t.composer.dictating : t.composer.transcribing

  return (
    <div
      aria-live="polite"
      className={cn(
        'flex h-8 items-center gap-2 rounded-xl border border-border/55 bg-muted/55 px-2.5 text-xs text-muted-foreground',
        'shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-sm'
      )}
      role="status"
    >
      <div
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full',
          isRecordingState ? 'bg-primary/15 text-primary' : 'bg-primary/10 text-primary'
        )}
      >
        {isRecordingState ? <Mic className={iconSize.xs} /> : <Loader2 className={cn('animate-spin', iconSize.xs)} />}
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate font-medium text-foreground/85">{activityTitle}</span>
        <span className="font-mono text-[0.6875rem] text-muted-foreground/85">
          {formatElapsed(state.elapsedSeconds)}
        </span>
      </div>

      <VoiceLevelBars active={isRecordingState} level={state.level} />
    </div>
  )
}

export function VoicePlaybackActivity() {
  const { t } = useI18n()
  const activePlayback = useStore($voicePlayback)

  if (activePlayback.status === 'idle') {
    return null
  }

  const isPreparingPlayback = activePlayback.status === 'preparing'

  const statusLabel = isPreparingPlayback
    ? t.composer.preparingAudio
    : activePlayback.source === 'voice-conversation'
      ? t.composer.speakingResponse
      : t.composer.readingAloud

  return (
    <div
      aria-live="polite"
      className={cn(
        'flex h-8 items-center gap-2 rounded-xl border border-primary/20 bg-primary/10 px-2.5 text-xs text-primary',
        'shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-sm'
      )}
      role="status"
    >
      <div className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
        {isPreparingPlayback ? (
          <Loader2 className={cn('animate-spin', iconSize.xs)} />
        ) : (
          <Volume2 className={iconSize.xs} />
        )}
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate font-medium text-foreground/85">{statusLabel}</span>
        {!isPreparingPlayback && <PlaybackWaveform audioElement={activePlayback.audioElement} />}
      </div>

      <Button
        className="h-6 shrink-0 gap-1 rounded-full px-2 text-[0.6875rem]"
        onClick={stopVoicePlayback}
        size="sm"
        type="button"
        variant="ghost"
      >
        <VolumeX className={iconSize.xs} />
        Stop
      </Button>
    </div>
  )
}
