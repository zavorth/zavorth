/**
 * Voice dictation composition — the one place where the dictation meets the
 * machine.
 *
 * Six ports, six owners, and one place that knows how they fit together. The
 * composition does not decide anything: it hands the core the adapters that
 * translate, and the adapters delegate to the service that already owns the
 * capability.
 *
 * | Capability | Owner | Adapter |
 * | --- | --- | --- |
 * | speech recognition | `AudioTranscriptionService` | `VoiceDictationTranscriberAdapter` |
 * | consent | `VoiceConsentService` | `VoiceDictationConsentAdapter` |
 * | project scope | `MemoryScopeProvider` + `zavorth.yml` | `VoiceDictationContextAdapter` |
 * | microphone | the host | `VoiceDictationAudioPort` (injected) |
 * | drawing | the host | `VoiceDictationSurfacePort` (injected) |
 * | clipboard and paste | the host | `VoiceDictationTargetAdapter` |
 * | proof | the runtime data of the machine | `VoiceDictationReceiptFileStorage` |
 *
 * A host that wants the dictation brings the machine — frames, clipboard,
 * paste, surface — and gets a service. Everything else is already decided.
 */

import { AudioTranscriptionService } from '../../../../application/AudioTranscriptionService.js';
import type { VoiceConsentService } from '../../../../voice/VoiceConsentService.js';
import { VoiceConsentService as VoiceConsentServiceImpl } from '../../../../voice/VoiceConsentService.js';
import {
  VoiceDictationService,
} from '../../../../voice/dictation/VoiceDictationService.js';
import type { VoiceDictationSilencePolicyOptions } from '../../../../voice/dictation/VoiceDictationSilencePolicy.js';
import type {
  VoiceDictationAudioPort,
  VoiceDictationReceiptPort,
  VoiceDictationSurfacePort,
} from '../../../../../../contracts/voice/VoiceDictationContract.js';
import { createVoiceConsentFileStorage } from '../VoiceConsentFileStorage.js';
import { createVoiceDictationReceiptFileStorage } from '../VoiceDictationReceiptFileStorage.js';
import { VoiceDictationConsentAdapter } from './VoiceDictationConsentAdapter.js';
import { VoiceDictationContextAdapter, type VoiceDictationScopeReader } from './VoiceDictationContextAdapter.js';
import {
  VoiceDictationTargetAdapter,
  type VoiceClipboardPort,
  type VoicePastePort,
} from './VoiceDictationTargetAdapter.js';
import { VoiceDictationTranscriberAdapter } from './VoiceDictationTranscriberAdapter.js';

/** What the host brings: the parts of the dictation that touch the machine. */
export type VoiceDictationHostBinding = {
  /** The microphone frames. The host feeds the adapter it receives. */
  audio: VoiceDictationAudioPort;
  /** The clipboard of the machine. */
  clipboard: VoiceClipboardPort;
  /** The keystroke that pastes the clipboard into the focused field. */
  paste: VoicePastePort;
  /** Where the phases of the dictation go. */
  surface: VoiceDictationSurfacePort;
};

export type VoiceDictationCompositionOptions = {
  /** The machine. */
  host: VoiceDictationHostBinding;
  /** The operator the consent grants belong to. */
  userId: string;
  /** The owner of the speech capability; defaults to the canonical service. */
  transcription?: Pick<AudioTranscriptionService, 'transcribe'>;
  /** The owner of the consent capability; defaults to the file-backed service. */
  consent?: Pick<VoiceConsentService, 'getStatus'>;
  /** The owner of the scope capability; absent means no project vocabulary. */
  scopes?: VoiceDictationScopeReader;
  /** Where the receipts live; defaults to the runtime data of the machine. */
  receipts?: VoiceDictationReceiptPort;
  /** The project the dictation belongs to; defaults to the runtime root. */
  projectRoot?: string;
  /** The language the operator asked for; null leaves it to the recognizer. */
  languageHint?: string | null;
  /** When the capture ends. */
  silence?: VoiceDictationSilencePolicyOptions;
  /** The clock of the receipt and of the silence policy. */
  now?: () => Date;
};

export type VoiceDictationComposition = {
  /** The core, ready to run. */
  service: VoiceDictationService;
  /** Where the proof of every run lands. */
  receipts: VoiceDictationReceiptPort;
};

/**
 * Builds the dictation out of the owners and the machine.
 *
 * Every dependency has a default that is the **real** owner, so a host that
 * only knows how to capture and paste still gets the canonical speech,
 * consent and proof — and a test can replace any of them.
 */
export function composeVoiceDictation(
  options: VoiceDictationCompositionOptions,
): VoiceDictationComposition {
  const projectRoot = options.projectRoot;
  const transcription =
    options.transcription ?? new AudioTranscriptionService();
  const consent =
    options.consent ?? new VoiceConsentServiceImpl(createVoiceConsentFileStorage(projectRoot));
  const receipts = options.receipts ?? createVoiceDictationReceiptFileStorage(projectRoot);

  const service = new VoiceDictationService({
    audio: options.host.audio,
    transcriber: new VoiceDictationTranscriberAdapter({ transcription }),
    target: new VoiceDictationTargetAdapter({
      clipboard: options.host.clipboard,
      paste: options.host.paste,
    }),
    surface: options.host.surface,
    consent: new VoiceDictationConsentAdapter({ consent, userId: options.userId }),
    receipts,
    ...(options.scopes
      ? { context: new VoiceDictationContextAdapter({ scopes: options.scopes }) }
      : {}),
    ...(options.silence ? { silence: options.silence } : {}),
    ...(options.languageHint !== undefined ? { languageHint: options.languageHint } : {}),
    ...(options.now ? { now: options.now } : {}),
  });

  return { service, receipts };
}
