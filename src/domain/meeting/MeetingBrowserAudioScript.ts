import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';
import { createMeetingOwnershipPrelude } from './MeetingPageOwnership.js';

export const MEETING_AUDIO_GLOBAL = '__zavorthMeetingAudio';
export const MEETING_AUDIO_INPUT_SINK = '__zavorthMeetingAudioInputSink';
export const MEETING_AUDIO_SAMPLE_RATE = 24_000;

export interface MeetingBrowserAudioHealth {
  readonly contextState: string;
  readonly captureSources: number;
  readonly inputFrames: number;
  readonly inputBytes: number;
  readonly outputTrackRequests: number;
  readonly outputTrackLive: boolean;
  readonly outputFrames: number;
  readonly droppedOutputFrames: number;
  readonly lastError?: string;
}

export function createMeetingBrowserAudioInitScript(
  sessionId: string,
  profile: MeetingProviderProfile,
  meetingUrl: string,
): string {
  return `() => {
    const sessionId = ${JSON.stringify(sessionId)};
    ${createMeetingOwnershipPrelude(profile, sessionId, meetingUrl)}
    const globalName = ${JSON.stringify(MEETING_AUDIO_GLOBAL)};
    const sinkName = ${JSON.stringify(MEETING_AUDIO_INPUT_SINK)};
    const targetSampleRate = ${MEETING_AUDIO_SAMPLE_RATE};
    if (window[globalName]?.sessionId === sessionId) return;
    const mediaDevices = navigator.mediaDevices;
    const originalGetUserMedia = mediaDevices?.getUserMedia?.bind(mediaDevices);
    const state = {
      sessionId,
      context: undefined,
      destination: undefined,
      outputProcessor: undefined,
      outputQueue: [],
      outputOffset: 0,
      outputQueuedSamples: 0,
      outputTrackRequests: 0,
      outputFrames: 0,
      droppedOutputFrames: 0,
      captureSources: 0,
      inputFrames: 0,
      inputBytes: 0,
      inputSequence: 0,
      observer: undefined,
      enabled: false,
      stopped: false,
      attachedElements: new WeakSet(),
      attachedTracks: new WeakSet(),
      syntheticTracks: new WeakSet(),
      outputTracks: new Set(),
      cleanups: [],
      errors: [],
      wrappedGetUserMedia: undefined,
    };
    window[globalName] = state;
    const rememberError = (error) => {
      const message = String(error?.message || error || 'Unknown browser audio error').slice(0, 1000);
      state.errors.push(message);
      if (state.errors.length > 20) state.errors.shift();
    };
    const health = () => ({
      contextState: state.context?.state || 'unavailable',
      captureSources: meetingPageOwned() ? state.captureSources : 0,
      inputFrames: state.inputFrames,
      inputBytes: state.inputBytes,
      outputTrackRequests: state.outputTrackRequests,
      outputTrackLive: [...state.outputTracks].some((track) => track.readyState === 'live'),
      outputFrames: state.outputFrames,
      droppedOutputFrames: state.droppedOutputFrames,
      ...(state.errors.length ? { lastError: state.errors[state.errors.length - 1] } : {}),
    });
    const base64 = (bytes) => {
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 8192, bytes.length)));
      }
      return btoa(binary);
    };
    const decodeBase64 = (value) => {
      const binary = atob(value);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      return bytes;
    };
    const resample = (input, sourceRate, destinationRate) => {
      if (sourceRate === destinationRate) return input;
      const length = Math.max(0, Math.round(input.length * destinationRate / sourceRate));
      const output = new Float32Array(length);
      for (let index = 0; index < length; index += 1) {
        const position = index * sourceRate / destinationRate;
        const left = Math.floor(position);
        const right = Math.min(left + 1, input.length - 1);
        const fraction = position - left;
        output[index] = (input[left] || 0) * (1 - fraction) + (input[right] || 0) * fraction;
      }
      return output;
    };
    const floatToPcm16 = (samples) => {
      const bytes = new Uint8Array(samples.length * 2);
      const view = new DataView(bytes.buffer);
      for (let index = 0; index < samples.length; index += 1) {
        const sample = Math.max(-1, Math.min(1, samples[index] || 0));
        view.setInt16(index * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
      }
      return bytes;
    };
    const pcm16ToFloat = (bytes) => {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const samples = new Float32Array(bytes.byteLength / 2);
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = view.getInt16(index * 2, true) / 32768;
      }
      return samples;
    };
    const takeOutputSample = () => {
      const first = state.outputQueue[0];
      if (!first) return 0;
      const value = first[state.outputOffset] || 0;
      state.outputOffset += 1;
      state.outputQueuedSamples = Math.max(0, state.outputQueuedSamples - 1);
      if (state.outputOffset >= first.length) {
        state.outputQueue.shift();
        state.outputOffset = 0;
      }
      return value;
    };
    const ensureContext = async () => {
      if (state.stopped) throw new Error('The browser audio bridge is stopped.');
      if (!state.context) {
        const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextConstructor) throw new Error('Web Audio is unavailable in the meeting browser.');
        const context = new AudioContextConstructor({ latencyHint: 'interactive' });
        state.context = context;
        state.destination = context.createMediaStreamDestination();
        for (const track of state.destination.stream.getAudioTracks()) state.syntheticTracks.add(track);
        state.outputProcessor = context.createScriptProcessor(1024, 0, 1);
        state.outputProcessor.onaudioprocess = (event) => {
          const output = event.outputBuffer.getChannelData(0);
          let audible = false;
          for (let index = 0; index < output.length; index += 1) {
            const sample = takeOutputSample();
            output[index] = sample;
            if (Math.abs(sample) > 0.0001) audible = true;
          }
          if (audible) state.outputFrames += 1;
        };
        state.outputProcessor.connect(state.destination);
      }
      state.enabled = true;
      if (state.context.state !== 'running') await state.context.resume();
      if (state.context.state !== 'running') {
        throw new Error('The meeting browser AudioContext did not enter the running state.');
      }
      return state.context;
    };
    const captureSamples = (inputBuffer) => {
      if (state.stopped || !state.context || !meetingPageOwned()) return;
      const channels = Math.max(1, inputBuffer.numberOfChannels);
      const mono = new Float32Array(inputBuffer.length);
      for (let channel = 0; channel < channels; channel += 1) {
        const samples = inputBuffer.getChannelData(channel);
        for (let index = 0; index < samples.length; index += 1) mono[index] += (samples[index] || 0) / channels;
      }
      const pcm = floatToPcm16(resample(mono, inputBuffer.sampleRate, targetSampleRate));
      if (!pcm.length) return;
      state.inputFrames += 1;
      state.inputBytes += pcm.byteLength;
      state.inputSequence += 1;
      const sink = window[sinkName];
      if (typeof sink !== 'function') {
        rememberError('The canonical browser audio input sink is unavailable.');
        return;
      }
      Promise.resolve(sink({
        sessionId,
        sequence: state.inputSequence,
        audio: base64(pcm),
      })).catch(rememberError);
    };
    const attachSource = (source, observedTracks = []) => {
      if (state.captureSources >= 64) {
        rememberError('Meeting remote audio source limit exceeded.');
        return;
      }
      const context = state.context;
      const processor = context.createScriptProcessor(2048, Math.max(1, Math.min(2, source.channelCount || 1)), 1);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      processor.onaudioprocess = (event) => captureSamples(event.inputBuffer);
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(context.destination);
      source.connect(context.destination);
      state.captureSources += 1;
      let active = true;
      const cleanup = () => {
        if (!active) return;
        active = false;
        processor.onaudioprocess = null;
        try { source.disconnect(); } catch (error) { rememberError(error); }
        try { processor.disconnect(); } catch (error) { rememberError(error); }
        try { silentGain.disconnect(); } catch (error) { rememberError(error); }
        state.captureSources = Math.max(0, state.captureSources - 1);
      };
      state.cleanups.push(cleanup);
      for (const track of observedTracks) track.addEventListener('ended', cleanup, { once: true });
    };
    const attachStream = async (stream) => {
      if (!state.enabled || state.stopped || !stream || !meetingPageOwned()) return;
      try {
        await ensureContext();
        if (!state.enabled || state.stopped || !meetingPageOwned()) return;
        for (const track of stream.getAudioTracks?.() || []) {
          if (state.syntheticTracks.has(track) || state.attachedTracks.has(track)) continue;
          state.attachedTracks.add(track);
          attachSource(state.context.createMediaStreamSource(new MediaStream([track])), [track]);
        }
      } catch (error) {
        rememberError(error);
      }
    };
    const attachElement = async (element) => {
      if (!state.enabled || state.stopped || state.attachedElements.has(element) || !meetingPageOwned()) return;
      state.attachedElements.add(element);
      try {
        const stream = element.srcObject;
        if (stream?.getAudioTracks?.().length) {
          await attachStream(stream);
          if (meetingPageOwned()) return;
        } else {
          await ensureContext();
          if (state.enabled && !state.stopped && meetingPageOwned()) {
            attachSource(state.context.createMediaElementSource(element));
            return;
          }
        }
        state.attachedElements.delete(element);
      } catch (error) {
        state.attachedElements.delete(element);
        rememberError(error);
      }
    };
    const scan = () => {
      if (!state.enabled || state.stopped || !meetingPageOwned()) return;
      for (const element of document.querySelectorAll('audio, video')) void attachElement(element);
    };
    const writeOutput = async (encoded, sourceSampleRate = targetSampleRate) => {
      const context = await ensureContext();
      if (!meetingPageOwned()) throw new Error('The owned meeting page no longer authorizes audio output.');
      const bytes = decodeBase64(encoded);
      if (!bytes.length || bytes.length % 2 !== 0) throw new Error('Invalid PCM16 output audio.');
      if (!Number.isSafeInteger(sourceSampleRate) || sourceSampleRate < 8000 || sourceSampleRate > 96000) {
        throw new Error('Invalid PCM16 output sample rate.');
      }
      const samples = resample(pcm16ToFloat(bytes), sourceSampleRate, context.sampleRate);
      const maximumSamples = context.sampleRate * 120;
      while (state.outputQueuedSamples + samples.length > maximumSamples && state.outputQueue.length) {
        const dropped = state.outputQueue.shift();
        state.outputQueuedSamples = Math.max(0, state.outputQueuedSamples - dropped.length + state.outputOffset);
        state.droppedOutputFrames += 1;
        state.outputOffset = 0;
      }
      if (samples.length > maximumSamples) {
        state.droppedOutputFrames += 1;
        return;
      }
      state.outputQueue.push(samples);
      state.outputQueuedSamples += samples.length;
    };
    state.start = async () => {
      await ensureContext();
      if (!meetingPageOwned()) throw new Error('The owned meeting page no longer authorizes audio capture.');
      if (!state.observer) {
        state.observer = new MutationObserver(scan);
        state.observer.observe(document.documentElement, { childList: true, subtree: true });
      }
      scan();
      return health();
    };
    state.health = health;
    state.writeOutput = writeOutput;
    state.clearOutput = () => {
      state.outputQueue = [];
      state.outputOffset = 0;
      state.outputQueuedSamples = 0;
    };
    state.stop = async () => {
      if (state.stopped) return;
      state.stopped = true;
      state.enabled = false;
      state.observer?.disconnect();
      state.observer = undefined;
      state.clearOutput();
      if (state.outputProcessor) {
        state.outputProcessor.onaudioprocess = null;
        try { state.outputProcessor.disconnect(); } catch (err) { window.__zvLastCleanupError = String(err); }
      }
      for (const cleanup of state.cleanups.splice(0)) cleanup();
      for (const track of state.outputTracks) track.stop();
      state.outputTracks.clear();
      for (const track of state.destination?.stream?.getTracks?.() || []) track.stop();
      if (mediaDevices && state.wrappedGetUserMedia && mediaDevices.getUserMedia === state.wrappedGetUserMedia) {
        mediaDevices.getUserMedia = originalGetUserMedia;
      }
      if (state.context && state.context.state !== 'closed') await state.context.close();
    };
    if (mediaDevices && originalGetUserMedia) {
      const wrapped = async (constraints) => {
        if (!constraints?.audio) return await originalGetUserMedia(constraints);
        await ensureContext();
        if (state.outputTrackRequests >= 32) throw new Error('Meeting synthetic microphone request limit exceeded.');
        state.outputTrackRequests += 1;
        const sourceTrack = state.destination.stream.getAudioTracks()[0];
        if (!sourceTrack) throw new Error('The isolated Meeting output track is unavailable.');
        const outputTrack = sourceTrack.clone();
        state.syntheticTracks.add(outputTrack);
        state.outputTracks.add(outputTrack);
        if (!constraints.video) return new MediaStream([outputTrack]);
        try {
          const cameraStream = await originalGetUserMedia({ ...constraints, audio: false });
          return new MediaStream([...cameraStream.getVideoTracks(), outputTrack]);
        } catch (error) {
          outputTrack.stop();
          state.outputTracks.delete(outputTrack);
          throw error;
        }
      };
      state.wrappedGetUserMedia = wrapped;
      mediaDevices.getUserMedia = wrapped;
    }
    const NativePeerConnection = window.RTCPeerConnection;
    if (NativePeerConnection) {
      window.RTCPeerConnection = new Proxy(NativePeerConnection, {
        construct(target, args) {
          const connection = Reflect.construct(target, args);
          connection.addEventListener('track', (event) => {
            if (event.track?.kind !== 'audio') return;
            if (event.streams?.length) {
              for (const stream of event.streams) void attachStream(stream);
            } else {
              void attachStream(new MediaStream([event.track]));
            }
          });
          return connection;
        },
      });
    }
    window.addEventListener('pagehide', () => { void state.stop(); }, { once: true });
  }`;
}

export function meetingBrowserAudioStartScript(): string {
  return `async () => {
    const state = window[${JSON.stringify(MEETING_AUDIO_GLOBAL)}];
    if (!state) throw new Error('The canonical browser audio bridge was not initialized.');
    return await state.start();
  }`;
}

export function meetingBrowserAudioHealthScript(): string {
  return `() => window[${JSON.stringify(MEETING_AUDIO_GLOBAL)}]?.health?.() || {
    contextState: 'unavailable', captureSources: 0, inputFrames: 0, inputBytes: 0,
    outputTrackRequests: 0, outputTrackLive: false, outputFrames: 0, droppedOutputFrames: 0,
    lastError: 'The canonical browser audio bridge is unavailable.'
  }`;
}

export function meetingBrowserAudioWriteScript(audioBase64: string, sourceSampleRate = MEETING_AUDIO_SAMPLE_RATE): string {
  return `async () => {
    const state = window[${JSON.stringify(MEETING_AUDIO_GLOBAL)}];
    if (!state) throw new Error('The canonical browser audio bridge is unavailable.');
    await state.writeOutput(${JSON.stringify(audioBase64)}, ${sourceSampleRate});
    return state.health();
  }`;
}

export function meetingBrowserAudioClearScript(): string {
  return `() => {
    window[${JSON.stringify(MEETING_AUDIO_GLOBAL)}]?.clearOutput?.();
  }`;
}

export function meetingBrowserAudioStopScript(): string {
  return `async () => {
    await window[${JSON.stringify(MEETING_AUDIO_GLOBAL)}]?.stop?.();
  }`;
}
