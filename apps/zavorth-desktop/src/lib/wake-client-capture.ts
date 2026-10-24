const TARGET_SAMPLE_RATE = 16_000
const DEFAULT_FRAME_SIZE = 1280

export type WakeFeedRequester = (method: string, params?: Record<string, unknown>) => Promise<unknown>

export interface ClientWakeCaptureOptions {
  frameLength?: number
  request: WakeFeedRequester
  onError?: (error: Error) => void
}

export interface ClientWakeCaptureHandle {
  stop: () => void
  readonly active: boolean
}

function resampleBufferTo16k(inputSignal: Float32Array, originalRate: number): Float32Array {
  if (originalRate === TARGET_SAMPLE_RATE) {
    return inputSignal
  }

  if (originalRate <= 0) {
    return new Float32Array(0)
  }

  const compressionRatio = originalRate / TARGET_SAMPLE_RATE
  const calculatedOutputLength = Math.max(1, Math.floor(inputSignal.length / compressionRatio))
  const resampledSignal = new Float32Array(calculatedOutputLength)

  for (let idx = 0; idx < calculatedOutputLength; idx += 1) {
    const startOffset = Math.floor(idx * compressionRatio)
    const endOffset = Math.min(inputSignal.length, Math.floor((idx + 1) * compressionRatio))
    let accumulator = 0
    let sampleTally = 0

    for (let j = startOffset; j < endOffset; j += 1) {
      accumulator += inputSignal[j] ?? 0
      sampleTally += 1
    }

    resampledSignal[idx] = sampleTally > 0 ? accumulator / sampleTally : 0
  }

  return resampledSignal
}

function convertFloatPcmToInt16LittleEndian(floatPcm: Float32Array): ArrayBuffer {
  const outputBuffer = new ArrayBuffer(floatPcm.length * 2)
  const dataView = new DataView(outputBuffer)

  for (let i = 0; i < floatPcm.length; i += 1) {
    const clampedSample = Math.max(-1, Math.min(1, floatPcm[i] ?? 0))
    dataView.setInt16(i * 2, clampedSample < 0 ? clampedSample * 0x8000 : clampedSample * 0x7fff, true)
  }

  return outputBuffer
}

function encodeArrayBufferToBase64(buffer: ArrayBuffer): string {
  const byteView = new Uint8Array(buffer)
  let binaryString = ''
  const sliceSize = 0x8000

  for (let offset = 0; offset < byteView.length; offset += sliceSize) {
    binaryString += String.fromCharCode(...byteView.subarray(offset, offset + sliceSize))
  }

  return btoa(binaryString)
}

export async function startClientWakeCapture(options: ClientWakeCaptureOptions): Promise<ClientWakeCaptureHandle> {
  const effectiveFrameLength = Math.max(160, Math.trunc(options.frameLength || DEFAULT_FRAME_SIZE))
  const globalWindow = window as Window & { webkitAudioContext?: typeof AudioContext }
  const AudioContextConstructor = window.AudioContext || globalWindow.webkitAudioContext

  if (!AudioContextConstructor) {
    throw new Error('AudioContext unavailable for client wake capture')
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('getUserMedia unavailable for client wake capture')
  }

  const mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      autoGainControl: true,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true
    },
    video: false
  })

  const audioCtx = new AudioContextConstructor()
  const audioSourceNode = audioCtx.createMediaStreamSource(mediaStream)
  const audioProcessorNode = audioCtx.createScriptProcessor(4096, 1, 1)
  const silenceGainNode = audioCtx.createGain()
  silenceGainNode.gain.value = 0

  let residualPcm = new Float32Array(0)
  let isCaptureHalted = false

  const MAXIMUM_BUFFERED_FRAMES = 24
  const BATCH_DISPATCH_SIZE = 4
  const frameQueue: Float32Array[] = []
  let isFlushingQueue = false

  const flushPcmQueue = async (): Promise<void> => {
    if (isFlushingQueue) {
      return
    }

    isFlushingQueue = true

    try {
      while (!isCaptureHalted && frameQueue.length > 0) {
        const frameChunk = frameQueue.splice(0, BATCH_DISPATCH_SIZE)

        if (frameChunk.length === 0) {
          break
        }

        try {
          const concatenatedChunk = new Float32Array(frameChunk.length * effectiveFrameLength)
          frameChunk.forEach((subframe, idx) => concatenatedChunk.set(subframe, idx * effectiveFrameLength))
          const int16Buffer = convertFloatPcmToInt16LittleEndian(concatenatedChunk)

          await options.request('wake.feed', {
            pcm: encodeArrayBufferToBase64(int16Buffer),
            sample_rate: TARGET_SAMPLE_RATE
          })
        } catch (dispatchError) {
          options.onError?.(dispatchError instanceof Error ? dispatchError : new Error(String(dispatchError)))
        }
      }
    } finally {
      isFlushingQueue = false

      if (!isCaptureHalted && frameQueue.length > 0) {
        void flushPcmQueue()
      }
    }
  }

  const pushFrameToQueue = (pcmFrame: Float32Array): void => {
    if (isCaptureHalted) {
      return
    }

    frameQueue.push(pcmFrame)

    while (frameQueue.length > MAXIMUM_BUFFERED_FRAMES) {
      frameQueue.shift()
    }

    void flushPcmQueue()
  }

  audioProcessorNode.onaudioprocess = audioEvent => {
    if (isCaptureHalted) {
      return
    }

    const channelData = audioEvent.inputBuffer.getChannelData(0)
    const downsampledSignal = resampleBufferTo16k(channelData, audioCtx.sampleRate)

    const mergedBuffer = new Float32Array(residualPcm.length + downsampledSignal.length)
    mergedBuffer.set(residualPcm, 0)
    mergedBuffer.set(downsampledSignal, residualPcm.length)

    let cursor = 0
    while (cursor + effectiveFrameLength <= mergedBuffer.length) {
      const slice = mergedBuffer.subarray(cursor, cursor + effectiveFrameLength)
      cursor += effectiveFrameLength
      pushFrameToQueue(new Float32Array(slice))
    }

    residualPcm = mergedBuffer.subarray(cursor)
  }

  audioSourceNode.connect(audioProcessorNode)
  audioProcessorNode.connect(silenceGainNode)
  silenceGainNode.connect(audioCtx.destination)

  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => undefined)
  }

  return {
    get active() {
      return !isCaptureHalted
    },
    stop() {
      if (isCaptureHalted) {
        return
      }

      isCaptureHalted = true
      frameQueue.length = 0

      try {
        audioProcessorNode.disconnect()
        audioSourceNode.disconnect()
        silenceGainNode.disconnect()
      } catch {
        // Disconnection fallback
      }

      void audioCtx.close().catch(() => undefined)
      mediaStream.getTracks().forEach(track => track.stop())
    }
  }
}
