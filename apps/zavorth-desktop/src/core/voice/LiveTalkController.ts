export interface MediaDeviceOption {
  readonly deviceId: string;
  readonly label: string;
  readonly kind: 'audioinput' | 'videoinput';
}

export interface LiveTalkSessionOptions {
  readonly audioDeviceId?: string;
  readonly videoDeviceId?: string;
  readonly videoEnabled: boolean;
}

export interface LiveTalkHandle {
  readonly stream: MediaStream;
  setAudioMuted(muted: boolean): void;
  setVideoEnabled(enabled: boolean): void;
  readAudioLevel(): number;
  stop(): void;
}

/** Enumerates available microphone and camera inputs safely. */
export async function enumerateLiveTalkDevices(): Promise<{
  readonly microphones: readonly MediaDeviceOption[];
  readonly cameras: readonly MediaDeviceOption[];
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return { microphones: [], cameras: [] };
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const microphones: MediaDeviceOption[] = [];
    const cameras: MediaDeviceOption[] = [];
    for (const dev of devices) {
      if (dev.kind === 'audioinput') {
        microphones.push({
          deviceId: dev.deviceId,
          label: dev.label || `Microphone ${microphones.length + 1}`,
          kind: 'audioinput',
        });
      } else if (dev.kind === 'videoinput') {
        cameras.push({
          deviceId: dev.deviceId,
          label: dev.label || `Camera ${cameras.length + 1}`,
          kind: 'videoinput',
        });
      }
    }
    return { microphones, cameras };
  } catch {
    return { microphones: [], cameras: [] };
  }
}

/**
 * Starts a local WebRTC-compatible bidirectional media capture session
 * with real-time RMS audio metering and guaranteed hardware cleanup on stop.
 */
export async function startLiveTalkSession(
  options: LiveTalkSessionOptions,
): Promise<LiveTalkHandle> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('Media devices API unavailable in this environment.');
  }

  const audioConstraint: boolean | MediaTrackConstraints = options.audioDeviceId
    ? { deviceId: { exact: options.audioDeviceId }, echoCancellation: true, noiseSuppression: true }
    : { echoCancellation: true, noiseSuppression: true };

  const videoConstraint: boolean | MediaTrackConstraints = options.videoEnabled
    ? options.videoDeviceId
      ? { deviceId: { exact: options.videoDeviceId }, width: { ideal: 640 }, height: { ideal: 360 } }
      : { width: { ideal: 640 }, height: { ideal: 360 } }
    : false;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: audioConstraint,
    video: videoConstraint,
  });

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let sampleBuffer: Uint8Array<ArrayBuffer> | null = null;

  try {
    const AudioCtxCtor =
      typeof window !== 'undefined'
        ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (AudioCtxCtor && stream.getAudioTracks().length > 0) {
      audioCtx = new AudioCtxCtor();
      const source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      sampleBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
  } catch {
    audioCtx = null;
    analyser = null;
  }

  return {
    stream,
    setAudioMuted(muted: boolean) {
      for (const track of stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    },
    setVideoEnabled(enabled: boolean) {
      for (const track of stream.getVideoTracks()) {
        track.enabled = enabled;
      }
    },
    readAudioLevel(): number {
      if (!analyser || !sampleBuffer) return 0;
      analyser.getByteTimeDomainData(sampleBuffer);
      let sumSquares = 0;
      for (let i = 0; i < sampleBuffer.length; i += 1) {
        const centered = (sampleBuffer[i]! - 128) / 128;
        sumSquares += centered * centered;
      }
      const rms = Math.sqrt(sumSquares / sampleBuffer.length);
      return Math.min(1, rms * 3.2);
    },
    stop() {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
      }
    },
  };
}
