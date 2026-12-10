/**
 * Voice dictation service — the sovereign core of the "Flow" dictation.
 *
 * Speak, and the text lands in the field you were typing in. The core knows
 * none of the machinery that makes that possible: it asks ports for audio,
 * for a transcription, for a surface and for a target, and it decides only
 * what belongs to the domain — which consent a step needs, when silence ends
 * the capture, which project vocabulary the recognizer gets, and what the
 * receipt proves.
 *
 * The receipt is the only artifact that survives: it carries the consent that
 * was checked, the provider that listened, the detected language, the project
 * the vocabulary came from and where the text landed. Raw audio never
 * reaches it.
 */

import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';

import {
  VOICE_DICTATION_CONTRACT_VERSION,
  type VoiceDictationAudioPort,
  type VoiceDictationConsentPort,
  type VoiceDictationConsentScope,
  type VoiceDictationContextPort,
  type VoiceDictationReceipt,
  type VoiceDictationReceiptPort,
  type VoiceDictationSurfacePort,
  type VoiceDictationTargetPort,
  type VoiceDictationTranscriberPort,
} from '../../../../contracts/voice/VoiceDictationContract.js';
import { decideVoiceDictationConsent } from './VoiceDictationConsentPolicy.js';
import {
  VoiceDictationSilencePolicy,
  type VoiceDictationSilencePolicyOptions,
} from './VoiceDictationSilencePolicy.js';
import { buildVoiceDictationPrompt } from './VoiceDictationVocabularyPolicy.js';
import { logger } from '../../../../logger.js';

const CAPTURE_SCOPE: VoiceDictationConsentScope = 'voice-capture-local';const PASTE_SCOPE: VoiceDictationConsentScope = 'voice-paste-external';

export type VoiceDictationStatus =
  | 'completed'
  | 'copied'
  | 'empty-transcript'
  | 'consent-denied'
  | 'provider-unavailable'
  | 'failed';

export type VoiceDictationResult = {
  status: VoiceDictationStatus;
  transcript: string | null;
  receipt: VoiceDictationReceipt;
  error: string | null;
};

/**
 * Raised when no provider can listen: the model is missing, the binary is
 * not installed, the pack is not configured. The dictation fails loudly
 * instead of reaching for another provider on its own.
 */
export class VoiceDictationProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceDictationProviderUnavailableError';
  }
}

export type VoiceDictationServiceOptions = {
  audio: VoiceDictationAudioPort;
  transcriber: VoiceDictationTranscriberPort;
  target: VoiceDictationTargetPort;
  surface: VoiceDictationSurfacePort;
  consent: VoiceDictationConsentPort;
  receipts: VoiceDictationReceiptPort;
  context?: VoiceDictationContextPort;
  silence?: VoiceDictationSilencePolicyOptions;
  /** Language the operator asked for; null leaves the detection to the provider. */
  languageHint?: string | null;
  now?: () => Date;
  newId?: () => string;
};

export class VoiceDictationService {
  private readonly options: VoiceDictationServiceOptions;
  private readonly now: () => Date;

  constructor(options: VoiceDictationServiceOptions) {
    this.options = options;
    this.now = options.now ?? (() => new Date());
  }

  public async run(): Promise<VoiceDictationResult> {
    const receipt = this.blankReceipt();
    const consentSnapshot = await this.options.consent.load();

    const captureDecision = decideVoiceDictationConsent(consentSnapshot, [CAPTURE_SCOPE]);
    receipt.consent = this.consentEvidence(captureDecision.required, captureDecision);
    if (!captureDecision.allowed) {
      receipt.error = captureDecision.reason;
      await this.writeReceipt(receipt);
      return this.result('consent-denied', null, receipt, captureDecision.reason);
    }

    await this.options.surface.showListening();

    const captured = await this.capture(receipt);
    if (!captured.ok) {
      receipt.error = captured.error;
      await this.writeReceipt(receipt);
      return this.result('failed', null, receipt, captured.error);
    }

    const audio = concatChunks(captured.chunks);
    if (audio.length === 0) {
      await this.writeReceipt(receipt);
      return this.result('empty-transcript', null, receipt, null);
    }

    const context = (await this.options.context?.load()) ?? null;
    receipt.projectScopeId = context?.scopeId ?? null;
    const prompt = buildVoiceDictationPrompt(context?.vocabulary ?? []);

    let transcription;
    try {
      transcription = await this.options.transcriber.transcribe({
        audio,
        contentType: this.options.audio.contentType,
        languageHint: this.options.languageHint ?? null,
        prompt,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      receipt.error = message;
      await this.writeReceipt(receipt);
      const status =
        error instanceof VoiceDictationProviderUnavailableError ? 'provider-unavailable' : 'failed';
      return this.result(status, null, receipt, message);
    }

    receipt.provider = {
      providerId: transcription.providerId,
      modelId: transcription.modelId,
    };
    receipt.detectedLanguage = transcription.language;

    const text = String(transcription.text ?? '').trim();
    receipt.transcriptLength = text.length;
    if (!text) {
      await this.options.surface.showResult('No speech was recognized.');
      await this.writeReceipt(receipt);
      return this.result('empty-transcript', null, receipt, null);
    }

    await this.options.surface.showTranscript(text);

    const pasteDecision = decideVoiceDictationConsent(consentSnapshot, [
      CAPTURE_SCOPE,
      PASTE_SCOPE,
    ]);
    receipt.consent = this.consentEvidence(pasteDecision.required, pasteDecision);
    if (!pasteDecision.allowed) {
      receipt.error = pasteDecision.reason;
      await this.options.surface.showResult('The operator did not allow writing outside Zavorth.');
      await this.writeReceipt(receipt);
      return this.result('consent-denied', text, receipt, pasteDecision.reason);
    }

    try {
      await this.options.target.write(text);
      receipt.writeOutcome = 'written';
      receipt.destination = 'external-app';
    } catch {
      try {
        await this.options.target.keep(text);
        receipt.writeOutcome = 'copied';
        receipt.destination = 'clipboard';
      } catch (error: unknown) {
        receipt.error = error instanceof Error ? error.message : String(error);
        await this.options.surface.showResult('The transcript could not be delivered.');
        await this.writeReceipt(receipt);
        return this.result('failed', text, receipt, receipt.error);
      }
    }

    await this.options.surface.showResult(
      receipt.writeOutcome === 'written'
        ? 'Transcript pasted into the focused field.'
        : 'The focused application refused the text; it was kept in the clipboard.',
    );
    await this.writeReceipt(receipt);

    return this.result(
      receipt.writeOutcome === 'written' ? 'completed' : 'copied',
      text,
      receipt,
      null,
    );
  }

  private async capture(
    receipt: VoiceDictationReceipt,
  ): Promise<{ ok: true; chunks: Uint8Array[] } | { ok: false; error: string }> {
    const chunks: Uint8Array[] = [];
    const silence = new VoiceDictationSilencePolicy({
      ...this.options.silence,
      now: () => this.now().getTime(),
    });

    try {
      await this.options.audio.start();
      for (;;) {
        const chunk = await this.options.audio.nextChunk();
        if (!chunk) {
          receipt.stopReason = 'source-exhausted';
          break;
        }
        chunks.push(chunk.bytes);
        await this.options.surface.showWaveform(chunk.energy);
        const decision = silence.observe(chunk);
        if (decision.shouldStop) {
          receipt.stopReason = decision.reason ?? 'source-exhausted';
          break;
        }
      }
    } catch (error: unknown) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    } finally {
      await this.stopAudioSafely();
    }

    return { ok: true, chunks };
  }

  private async stopAudioSafely(): Promise<void> {
    try {
      await this.options.audio.stop();
    } catch (error) { logger.debug('The capture is over; a failing stop must not mask the result.', error); }
  }

  private consentEvidence(
    required: readonly VoiceDictationConsentScope[],
    decision: {
      accepted: readonly VoiceDictationConsentScope[];
      revoked: readonly VoiceDictationConsentScope[];
      pending: readonly VoiceDictationConsentScope[];
    },
  ): VoiceDictationReceipt['consent'] {
    return {
      required: [...required],
      accepted: [...decision.accepted],
      revoked: [...decision.revoked],
      pending: [...decision.pending],
    };
  }

  private blankReceipt(): VoiceDictationReceipt {
    return {
      id: this.options.newId ? this.options.newId() : `voice-dictation-${randomUUID()}`,
      contractVersion: VOICE_DICTATION_CONTRACT_VERSION,
      createdAt: this.now().toISOString(),
      consent: { required: [], accepted: [], revoked: [], pending: [] },
      provider: { providerId: null, modelId: null },
      detectedLanguage: null,
      projectScopeId: null,
      stopReason: null,
      destination: null,
      writeOutcome: 'skipped',
      transcriptLength: 0,
      rawAudioPersisted: false,
      error: null,
    };
  }

  private async writeReceipt(receipt: VoiceDictationReceipt): Promise<void> {
    await this.options.receipts.write(receipt);
  }

  private result(
    status: VoiceDictationStatus,
    transcript: string | null,
    receipt: VoiceDictationReceipt,
    error: string | null,
  ): VoiceDictationResult {
    return { status, transcript, receipt, error };
  }
}

const concatChunks = (chunks: readonly Uint8Array[]): Buffer =>
  Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
