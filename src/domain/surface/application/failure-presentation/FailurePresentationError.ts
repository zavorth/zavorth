/**
 * Typed failure carrying the unified failure-presentation descriptor
 * (hardening phase U5).
 *
 * Layers that already know the situation (the multimodal selector, the
 * setup studio) raise this instead of a raw `Error` with hand-written
 * English text. The message is the composed, localized copy, and the
 * descriptor travels with the error so any consumer can render the
 * failure through the same presentation contract — no surface re-derives
 * the situation from the message text.
 */

import { FAILURE_PRESENTATION_CONTRACT_VERSION } from '../../../../contracts/surface/FailurePresentationContract.js';
import type { FailurePresentation } from '../../../../contracts/surface/FailurePresentationContract.js';
import {
  composeFailurePresentation,
  composeResetsAtLine,
  failurePresentationLabel,
} from './FailurePresentationService.js';

export class FailurePresentationError extends Error {
  public readonly presentation: FailurePresentation;

  constructor(presentation: FailurePresentation) {
    const composed = composeFailurePresentation(presentation);
    const summary = [
      composed.whatHappened,
      composed.likelyCause,
      composed.nextStep,
    ].join(' ');
    super(summary);
    this.name = 'FailurePresentationError';
    this.presentation = presentation;
  }

  /** Contract version carried by the descriptor, for wire assertions. */
  public get contractVersion(): typeof FAILURE_PRESENTATION_CONTRACT_VERSION {
    return FAILURE_PRESENTATION_CONTRACT_VERSION;
  }

  /**
   * Localized, user-facing lines for this failure: what happened, likely
   * cause, next step, recovery commands, humanized reset time and the
   * correlation reference.
   */
  public toUserFacingLines(): string[] {
    const composed = composeFailurePresentation(this.presentation);
    const lines = [
      `${failurePresentationLabel('whatHappened')}: ${composed.whatHappened}`,
      `${failurePresentationLabel('likelyCause')}: ${composed.likelyCause}`,
      `${failurePresentationLabel('nextStep')}: ${composed.nextStep}`,
    ];
    if (composed.tryCommands.length > 0) {
      lines.push(`${failurePresentationLabel('try')}: ${composed.tryCommands.join(' | ')}`);
    }
    const resetsAtLine = composeResetsAtLine(this.presentation);
    if (resetsAtLine) {
      lines.push(resetsAtLine);
    }
    if (this.presentation.reference) {
      lines.push(`Reference: ${this.presentation.reference}`);
    }
    return lines;
  }
}
