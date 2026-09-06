# Voice Pipeline

The Voice Pipeline provides local speech-to-text transcription using Whisper, with built-in privacy consent and device provisioning.

## Architecture

```
VoiceConsentService  -->  VoiceProvisioningService  -->  VoiceStatusService
                                                       |
                                                       v
                                              LocalVoiceDictation (Whisper)
```

## Components

### VoiceConsentService

Manages user privacy consent for voice capture. Consent must be accepted before using any voice features.

```typescript
import { VoiceConsentService } from './src/voice/VoiceConsentService';

const consent = new VoiceConsentService();
consent.accept({ userId: 'user-1' });
consent.ensureConsented('user-1'); // throws if not consented
```

### VoiceProvisioningService

Manages voice device provisioning. At least one device must be provisioned before voice features are available.

```typescript
import { VoiceProvisioningService } from './src/voice/VoiceProvisioningService';

const provisioning = new VoiceProvisioningService();
const device = provisioning.provision({
  deviceName: 'my-microphone',
  platform: 'local',
  modelPath: '/path/to/ggml-tiny.bin',
  binaryPath: '/path/to/whisper-cli',
});
provisioning.ensureProvisioned(); // throws if no device
```

### VoiceStatusService

Tracks the current state of the voice pipeline and notifies listeners of changes.

```typescript
import { VoiceStatusService } from './src/voice/VoiceStatusService';

const status = new VoiceStatusService();
status.subscribe((s) => console.log('Phase:', s.phase));

status.setConsented(true);
status.setHasDevice(true);
status.setRecording(true);
```

### LocalVoiceDictation

Handles actual audio transcription via Whisper CLI. Supports both single-file and continuous microphone recording.

```typescript
import { LocalVoiceDictation } from './src/voice/LocalVoiceDictation';

const dictation = new LocalVoiceDictation({
  modelPath: '/path/to/ggml-tiny.bin',
  binaryPath: '/path/to/whisper-cli',
});

const transcript = await dictation.transcribeBuffer(audioBuffer);
```

## Environment Variables

| Variable | Description |
|---|---|
| `ZAVORTH_WHISPER_MODEL_PATH` | Path to Whisper model file (default: `./models/whisper/ggml-tiny.bin`) |
| `ZAVORTH_WHISPER_LANGUAGE` | Transcription language (default: `pt`) |
| `ZAVORTH_WHISPER_BINARY` | Path to whisper-cli binary |
| `ZAVORTH_WHISPER_TEMP_DIR` | Temporary directory for audio files |
| `ZAVORTH_VOICE_MIC_COMMAND` | External microphone worker command for continuous recording |
| `ZAVORTH_VOICE_MIC_ARGS` | Arguments for the microphone worker |

## Voice Activity Detection (VAD)

Zavorth resolves VAD through `VoiceVadDecisionService`: the neural **Silero VAD**
engine when provisioned, falling back to the lightweight energy proxy that has
always worked. The doctor surfaces (`Settings → Test` probe and
`policy`-style probes) report which engine actually decided.

### Enabling neural VAD (optional, local-first)

1. Install the ONNX runtime next to the app (optional dependency, never forced):

```bash
npm install onnxruntime-node
```

2. Provision the Silero model (MIT licensed, ~2 MB) at:

```
models/vad/silero_vad.onnx
```

The model ships from the official Silero VAD release
(`https://github.com/snakers4/silero-vad`, file `silero_vad.onnx`). Zavorth
never downloads it on its own — you stay in control of what lands on disk.

3. Verify through the voice probe:

```typescript
const probe = getVoiceProbeService().probeVad();
// { engine: 'silero', code: 'vad_neural_ready', ... } when both pieces exist
// { engine: 'energy-proxy', ... } with an honest reason otherwise
```

### How it decides

- **Native WebRTC path (`VoiceNativeRtpBridge`):** PCM frames run through
  Silero (512-sample frames at 16 kHz). Classification is pipelined — the
  previous frame's verdict decides the current tick (~32 ms of latency), and
  barge-in triggers on real speech instead of raw loudness.
- **HTTP media-chunk path (`VoiceMediaStreamDuplex`):** chunks arrive as
  opaque WebM/Opus bytes the server does not decode; they stay on the energy
  proxy. Hand the bridge PCM (WAV) to use the neural engine here.
- **Missing model or runtime:** every path degrades to the energy proxy with
  an explicit reason — voice keeps working, never blocks, never invents.

## Optional Speech-to-Speech

The classic path remains the default:

```text
audio -> STT -> agent -> text -> TTS -> audio
```

When the operator explicitly enables S2S and configures an endpoint, the
native PCM path can use:

```text
audio -> configured S2S provider -> audio
```

The adapter is provider-agnostic. Any local or operator-managed HTTP endpoint
that accepts an audio upload and returns audio can be used through
`LocalSpeechToSpeechAdapter`. Configure it with the voice preference service or
`ZAVORTH_S2S_ENDPOINT`; no endpoint, model, cloud vendor or voice is selected
automatically. If the provider is unavailable or fails, the normal STT/agent/TTS
path is restored for that turn.

S2S is available through `VoiceProbeService.probeS2s()` and is reported in the
combined voice probe. Direct S2S audio is still recorded as the normal duplex
audio artifact and remains interruptible through barge-in.

## Pipeline Flow

1. User grants consent via `VoiceConsentService`
2. A device is provisioned via `VoiceProvisioningService`
3. Status is tracked via `VoiceStatusService`
4. Audio is transcribed via `LocalVoiceDictation`
5. Consent can be revoked at any time, disabling voice features

## Privacy

- All processing is local (no cloud transcription)
- Consent is required before any voice capture
- Consent can be revoked, immediately disabling voice features
- Device provisioning is explicit and tracked
