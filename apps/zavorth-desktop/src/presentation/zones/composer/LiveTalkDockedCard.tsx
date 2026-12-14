import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconAdjustmentsHorizontal,
  IconChevronDown,
  IconChevronUp,
  IconGauge,
  IconMicrophone,
  IconMicrophoneOff,
  IconVideo,
  IconVideoOff,
  IconVolume,
  IconVolumeOff,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { activeSessionIdStore, sessionsStore } from '@/core/session/SessionBus';
import { useVoiceDictation } from '@/core/voice/useVoiceDictation';
import {
  enumerateLiveTalkDevices,
  startLiveTalkSession,
  type LiveTalkHandle,
  type MediaDeviceOption,
} from '@/core/voice/LiveTalkController';
import {
  $isSpeakingNarration,
  speakAssistantNarration,
  stopVoiceNarration,
} from '@/core/voice/VoiceNarrationService';
import { createBargeInDetector } from '@/core/voice/bargeInDetector';
import {
  isVoiceStopCommand,
  isWakeWordEnabled,
  matchWakeWord,
} from '@/core/voice/voiceCommands';

export type LiveTalkTurnPhase = 'listening' | 'thinking' | 'speaking';

export interface LiveTalkDockedCardProps {
  readonly active: boolean;
  readonly isAgentBusy: boolean;
  readonly onSubmitTranscript: (transcript: string) => void;
  readonly onPhaseChange?: (phase: LiveTalkTurnPhase) => void;
  readonly onEnd: () => void;
  /** Sustained speech rode over playback; cancel the turn behind it. */
  readonly onBargeIn?: () => void;
}

const SPEED_STEPS: readonly number[] = [0.85, 1.0, 1.25, 1.5];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Elevated 3D frosted-glass voice & optional camera chamber fused into the composer.
 * Connects to Zavorth's agnostic STT -> Agent LLM/Fallback -> TTS pipeline.
 */
export const LiveTalkDockedCard: React.FC<LiveTalkDockedCardProps> = ({
  active,
  isAgentBusy,
  onSubmitTranscript,
  onPhaseChange,
  onEnd,
  onBargeIn,
}) => {
  const t = useTranslator();
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const isSpeaking = useStore($isSpeakingNarration);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [mics, setMics] = useState<readonly MediaDeviceOption[]>([]);
  const [cameras, setCameras] = useState<readonly MediaDeviceOption[]>([]);
  const [selectedMic, setSelectedMic] = useState('');
  const [selectedCam, setSelectedCam] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [speedIndex, setSpeedIndex] = useState(1);
  const [minimized, setMinimized] = useState(false);
  const [closing, setClosing] = useState(false);
  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [turnPulseNonce, setTurnPulseNonce] = useState(0);

  const lastSpokenMessageIdRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<LiveTalkTurnPhase>('listening');
  const cameraHandleRef = useRef<LiveTalkHandle | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bargeDetectorRef = useRef(createBargeInDetector());
  const conversationStartedRef = useRef(false);
  const wakeEnabledRef = useRef(false);
  wakeEnabledRef.current = isWakeWordEnabled();

  const playbackRate = SPEED_STEPS[speedIndex] ?? 1.0;

  const dictation = useVoiceDictation({
    onTranscript: (text) => {
      const clean = text.trim();
      if (!clean) return;

      let payload = clean;
      if (wakeEnabledRef.current && !conversationStartedRef.current) {
        const wake = matchWakeWord(clean);
        if (!wake.matched) {
          // Hands-free is armed but this was not addressed to Zavorth.
          return;
        }
        conversationStartedRef.current = true;
        if (!wake.command) {
          // The phrase alone opens the floor; the next utterance carries the
          // actual request.
          setLastTranscript(clean);
          return;
        }
        payload = wake.command;
      }

      if (isVoiceStopCommand(payload)) {
        setLastTranscript(payload);
        handleEnd();
        return;
      }

      setLastTranscript(payload);
      onSubmitTranscript(payload);
    },
  });

  useEffect(() => {
    if (!active) {
      setElapsedSeconds(0);
      setLastTranscript('');
      setCameraOn(false);
      setDevicesOpen(false);
      setClosing(false);
      setCameraError(null);
      conversationStartedRef.current = false;
      cameraHandleRef.current?.stop();
      cameraHandleRef.current = null;
      dictation.stop();
      stopVoiceNarration();
      return;
    }
    void enumerateLiveTalkDevices().then(({ microphones, cameras: cams }) => {
      setMics(microphones);
      setCameras(cams);
      if (!selectedMic && microphones[0]) setSelectedMic(microphones[0].deviceId);
      if (!selectedCam && cams[0]) setSelectedCam(cams[0].deviceId);
    });
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => {
      window.clearInterval(timer);
      cameraHandleRef.current?.stop();
      cameraHandleRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    if (!active || isAgentBusy || speakerMuted) return;
    const session = sessions.find((s) => s.id === activeSessionId);
    const messages = session?.messages ?? [];
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (!lastAssistant || !lastAssistant.content.trim()) return;
    if (lastSpokenMessageIdRef.current === lastAssistant.id) return;

    lastSpokenMessageIdRef.current = lastAssistant.id;
    speakAssistantNarration(lastAssistant.content, undefined, playbackRate);
  }, [active, isAgentBusy, speakerMuted, sessions, activeSessionId, playbackRate]);

  const phase: LiveTalkTurnPhase = isSpeaking || isAgentBusy ? 'speaking' : 'listening';

  useEffect(() => {
    if (!active) return;
    if (prevPhaseRef.current !== phase) {
      prevPhaseRef.current = phase;
      setTurnPulseNonce((n) => n + 1);
    }
    onPhaseChange?.(phase);
  }, [active, phase, onPhaseChange]);

  if (!active) return null;

  useEffect(() => {
    if (!active || !isSpeaking || !dictation.isRecording || micMuted) return;
    const detector = bargeDetectorRef.current;
    detector.reset();
    let frame = 0;

    const tick = (): void => {
      const reading = detector.push(dictation.readLevel(), true, performance.now());
      if (reading.speech) {
        stopVoiceNarration();
        onBargeIn?.();
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      detector.reset();
    };
  }, [active, dictation.isRecording, dictation.readLevel, isSpeaking, micMuted, onBargeIn]);

  const handleToggleMic = (): void => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    if (nextMuted) {
      dictation.stop();
    } else if (!dictation.isRecording) {
      void dictation.toggle();
    }
  };

  const handleToggleCamera = async (): Promise<void> => {
    setCameraError(null);
    if (cameraOn) {
      cameraHandleRef.current?.stop();
      cameraHandleRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraOn(false);
      return;
    }
    try {
      const handle = await startLiveTalkSession({
        audioDeviceId: selectedMic || undefined,
        videoDeviceId: selectedCam || undefined,
        videoEnabled: true,
      });
      cameraHandleRef.current = handle;
      setCameraOn(true);
      window.requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = handle.stream;
        }
      });
    } catch (err) {
      setCameraOn(false);
      setCameraError(err instanceof Error ? err.message : t('liveTalk.cameraUnavailable'));
    }
  };

  const handleToggleSpeaker = (): void => {
    const nextMuted = !speakerMuted;
    setSpeakerMuted(nextMuted);
    if (nextMuted) {
      stopVoiceNarration();
    }
  };

  const handleCycleSpeed = (): void => {
    setSpeedIndex((prev) => (prev + 1) % SPEED_STEPS.length);
  };

  const handleEnd = (): void => {
    if (closing) return;
    setClosing(true);
    conversationStartedRef.current = false;
    dictation.stop();
    stopVoiceNarration();
    cameraHandleRef.current?.stop();
    cameraHandleRef.current = null;
    window.setTimeout(() => {
      setClosing(false);
      onEnd();
    }, 240);
  };

  const statusText =
    phase === 'speaking'
      ? isSpeaking
        ? t('liveTalk.status.speaking')
        : t('liveTalk.status.thinking')
      : dictation.isTranscribing
        ? t('liveTalk.status.transcribing')
        : micMuted
          ? t('liveTalk.status.micMuted')
          : dictation.isRecording
            ? t('liveTalk.status.listeningActive')
            : t('liveTalk.status.listeningIdle');

  return (
    <div
      data-testid="live-talk-docked-card"
      data-phase={phase}
      data-closing={closing ? 'true' : 'false'}
      className={`zv-live-talk-card zv-live-talk-card--${phase} ${
        closing ? 'zv-live-talk-card--closing' : ''
      } relative mx-3 -mb-3 pb-4 rounded-t-2xl border border-b-0 backdrop-blur-xl transition-all duration-500 overflow-hidden`}
    >
      {/* Dual independent light layers: blue fades out smoothly while emerald rises in */}
      <div
        aria-hidden="true"
        className={`zv-live-talk-chamber-glow zv-live-talk-chamber-glow--blue ${
          phase === 'listening' ? 'zv-live-talk-chamber-glow--on' : 'zv-live-talk-chamber-glow--off'
        }`}
      />
      <div
        aria-hidden="true"
        className={`zv-live-talk-chamber-glow zv-live-talk-chamber-glow--emerald ${
          phase === 'speaking' ? 'zv-live-talk-chamber-glow--on' : 'zv-live-talk-chamber-glow--off'
        }`}
      />

      {/* Top Control Header */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`zv-live-talk-eq inline-flex items-end gap-[2.5px] h-3.5 shrink-0 ${
              phase === 'speaking' ? 'text-zv-success' : 'text-zv-accent'
            }`}
            aria-hidden="true"
          >
            <span className="zv-live-talk-eq-bar w-[2px] rounded-full bg-current" />
            <span className="zv-live-talk-eq-bar w-[2px] rounded-full bg-current" />
            <span className="zv-live-talk-eq-bar w-[2px] rounded-full bg-current" />
          </span>
          <span className="text-[13px] font-semibold tracking-tight text-zv-primary truncate">
            {t('chat.bubble.author')}
          </span>
          <span className="font-mono text-[12px] text-zv-muted tabular-nums shrink-0">
            {formatDuration(elapsedSeconds)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleMic}
            data-testid="live-talk-mic-btn"
            aria-label={micMuted ? t('liveTalk.micEnable') : t('liveTalk.micMute')}
            title={micMuted ? t('liveTalk.micEnable') : t('liveTalk.micMute')}
            className={`flex size-7 items-center justify-center rounded-full border transition-all cursor-pointer ${
              micMuted
                ? 'border-zv-line/60 bg-zv-sunken/80 text-zv-muted'
                : dictation.isRecording
                  ? 'border-zv-accent/70 bg-zv-accent-soft text-zv-accent shadow-xs'
                  : 'border-zv-line/60 bg-zv-raised/80 text-zv-primary hover:bg-zv-hover'
            }`}
          >
            {micMuted ? <IconMicrophoneOff size={13.5} /> : <IconMicrophone size={13.5} />}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleCamera()}
            data-testid="live-talk-camera-btn"
            aria-label={cameraOn ? t('liveTalk.cameraDisable') : t('liveTalk.cameraEnable')}
            title={cameraOn ? t('liveTalk.cameraDisable') : t('liveTalk.cameraEnable')}
            className={`flex size-7 items-center justify-center rounded-full border transition-all cursor-pointer ${
              cameraOn
                ? 'border-zv-accent/70 bg-zv-accent-soft text-zv-accent shadow-xs'
                : 'border-zv-line/60 bg-zv-raised/80 text-zv-primary hover:bg-zv-hover'
            }`}
          >
            {cameraOn ? <IconVideo size={13.5} /> : <IconVideoOff size={13.5} />}
          </button>

          <button
            type="button"
            onClick={handleToggleSpeaker}
            data-testid="live-talk-speaker-btn"
            aria-label={speakerMuted ? t('liveTalk.speakerUnmute') : t('liveTalk.speakerMute')}
            title={speakerMuted ? t('liveTalk.speakerUnmute') : t('liveTalk.speakerMute')}
            className={`flex size-7 items-center justify-center rounded-full border transition-all cursor-pointer ${
              speakerMuted
                ? 'border-zv-line/60 bg-zv-sunken/80 text-zv-muted'
                : 'border-zv-line/60 bg-zv-raised/80 text-zv-primary hover:bg-zv-hover'
            }`}
          >
            {speakerMuted ? <IconVolumeOff size={13.5} /> : <IconVolume size={13.5} />}
          </button>

          <button
            type="button"
            onClick={handleCycleSpeed}
            data-testid="live-talk-speed-btn"
            title={t('liveTalk.voiceSpeed')}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-zv-line/60 bg-zv-raised/80 px-2.5 text-[11px] font-mono font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            <IconGauge size={12} />
            <span>{t('liveTalk.speedValue', { rate: playbackRate })}</span>
          </button>

          <button
            type="button"
            onClick={() => setDevicesOpen((prev) => !prev)}
            data-testid="live-talk-devices-btn"
            aria-label={t('liveTalk.selectDevices')}
            title={t('liveTalk.selectDevices')}
            className={`flex size-7 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              devicesOpen
                ? 'border-zv-accent/60 bg-zv-accent-soft text-zv-accent'
                : 'border-transparent text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconAdjustmentsHorizontal size={14} />
          </button>

          <button
            type="button"
            onClick={() => setMinimized((prev) => !prev)}
            data-testid="live-talk-minimize-btn"
            aria-label={
              minimized ? t('liveTalk.expandConversation') : t('liveTalk.minimizeConversation')
            }
            className="flex size-7 items-center justify-center rounded-full text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {minimized ? <IconChevronUp size={15} /> : <IconChevronDown size={15} />}
          </button>

          <span className="h-4 w-px bg-zv-line/60 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={handleEnd}
            data-testid="live-talk-end-btn"
            className="inline-flex h-7 items-center gap-1 rounded-full bg-zv-danger-solid px-3 text-[11.5px] font-semibold text-white hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs"
          >
            <IconX size={12} stroke={2.4} />
            <span>{t('liveTalk.endCall')}</span>
          </button>
        </div>
      </div>

      {/* Sleek Glass Device Pill Selectors */}
      {!minimized && devicesOpen && (
        <div
          data-testid="live-talk-devices-bar"
          className="relative z-10 mx-4 mb-2 flex flex-wrap items-center gap-2"
        >
          <div className="relative flex items-center flex-1 min-w-[160px] rounded-full border border-zv-line/50 bg-zv-canvas/60 px-3 py-1 backdrop-blur-md">
            <IconMicrophone size={12.5} className="text-zv-muted shrink-0 mr-2" />
            <select
              value={selectedMic}
              onChange={(e) => setSelectedMic(e.target.value)}
              aria-label={t('liveTalk.micLabel')}
              className="w-full appearance-none bg-transparent pr-5 text-[11.5px] font-medium text-zv-primary outline-none cursor-pointer truncate"
            >
              {mics.length === 0 ? (
                <option value="" className="bg-zv-surface text-zv-primary">
                  {t('liveTalk.micDefault')}
                </option>
              ) : (
                mics.map((m, idx) => (
                  <option key={m.deviceId} value={m.deviceId} className="bg-zv-surface text-zv-primary">
                    {m.label.startsWith('Microphone ')
                      ? t('liveTalk.micNumbered', { index: idx + 1 })
                      : m.label}
                  </option>
                ))
              )}
            </select>
            <IconChevronDown
              size={12}
              className="pointer-events-none absolute right-2.5 text-zv-muted"
            />
          </div>

          <div className="relative flex items-center flex-1 min-w-[160px] rounded-full border border-zv-line/50 bg-zv-canvas/60 px-3 py-1 backdrop-blur-md">
            <IconVideo size={12.5} className="text-zv-muted shrink-0 mr-2" />
            <select
              value={selectedCam}
              onChange={(e) => setSelectedCam(e.target.value)}
              aria-label={t('liveTalk.cameraLabel')}
              className="w-full appearance-none bg-transparent pr-5 text-[11.5px] font-medium text-zv-primary outline-none cursor-pointer truncate"
            >
              {cameras.length === 0 ? (
                <option value="" className="bg-zv-surface text-zv-primary">
                  {t('liveTalk.cameraDefault')}
                </option>
              ) : (
                cameras.map((c, idx) => (
                  <option key={c.deviceId} value={c.deviceId} className="bg-zv-surface text-zv-primary">
                    {c.label.startsWith('Camera ')
                      ? t('liveTalk.cameraNumbered', { index: idx + 1 })
                      : c.label}
                  </option>
                ))
              )}
            </select>
            <IconChevronDown
              size={12}
              className="pointer-events-none absolute right-2.5 text-zv-muted"
            />
          </div>
        </div>
      )}

      {/* Spacious 3D Frosted Transcript & Camera Chamber */}
      {!minimized && (
        <div className="relative z-10 px-4 pt-2 pb-5 min-h-[112px] flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <p className="m-0 text-[13px] text-zv-secondary leading-relaxed">{statusText}</p>
            {lastTranscript && (
              <p className="m-0 text-[12px] text-zv-muted italic line-clamp-2">
                “{lastTranscript}”
              </p>
            )}
            {(dictation.error || cameraError) && (
              <p className="m-0 text-[11.5px] text-zv-danger">
                {cameraError || dictation.error}
              </p>
            )}
          </div>

          {cameraOn && (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              data-testid="live-talk-camera-preview"
              className="h-20 w-32 shrink-0 rounded-xl border border-zv-line/60 bg-black object-cover shadow-md"
            />
          )}
        </div>
      )}
    </div>
  );
};
