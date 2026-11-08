export interface VoiceAudioChunk {
  readonly pcmBuffer: Buffer;
  readonly sampleRate: number;
}

export interface ICompanionVoiceDuplexPort {
  startAudioCapture(onSpeechChunk?: (chunk: VoiceAudioChunk) => void): Promise<void>;
  stopAudioCapture(): Promise<void>;
  playSpeechResponse(text: string, onEnd?: () => void): Promise<void>;
  stopSpeechPlayback(): Promise<void>;
}
