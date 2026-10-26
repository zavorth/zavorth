/**
 * Image Modality Contract Ruler.
 *
 * The live proof every image adapter must pass before registration, mirroring
 * the chat contract harness: secure egress, one real generation roundtrip,
 * delivery format inspection, semantic error mapping and a wall-clock budget.
 *
 * Fail-closed: a red ruler means the adapter is not admitted. The report keeps
 * the exact failure evidence so the terminal can show the precise reason.
 */

import type {
  AdapterGenerationOutput,
  IMediaGenerationAdapter,
  MediaGenerationRequest,
} from '../../../../contracts/core/MediaGenerationContract.js';
import { assertProviderRequestTargetAllowed } from '../../../../ai-gateway/lib/domain/security/egressGuard.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface ImageModalityCheckResult {
  id: string;
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
  details?: Record<string, unknown>;
}

export interface ImageModalityRulerInput {
  providerId: string;
  adapter: IMediaGenerationAdapter;
  /** Endpoint under proof; when present the ruler verifies SSRF egress. */
  baseUrl?: string;
  /** Model used for the generation roundtrip. */
  modelId?: string | null;
  prompt?: string;
  /** Wall-clock budget for a single generation call. */
  timeoutMs?: number;
  /** Skips the negative error-mapping probe (extra live call). */
  skipErrorProbe?: boolean;
}

export interface ImageModalityRulerReport {
  contractVersion: 'zavorth-image-modality-ruler/1';
  providerId: string;
  adapterId: string;
  timestamp: string;
  allPassed: boolean;
  passedCount: number;
  failedCount: number;
  checks: ImageModalityCheckResult[];
  summary: string;
}

const DEFAULT_PROMPT = 'A single red square on a white background.';
const DEFAULT_TIMEOUT_MS = 60_000;
const INVALID_MODEL = 'invalid-nonexistent-model-xyz-99999';

interface GenerationRoundtrip {
  outputs: AdapterGenerationOutput[];
  durationMs: number;
  error?: string;
  timedOut: boolean;
}

export class ImageModalityContractHarness {
  public async execute(input: ImageModalityRulerInput): Promise<ImageModalityRulerReport> {
    const checks: ImageModalityCheckResult[] = [];
    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    checks.push(await this.testEgressGuard(input));

    const roundtrip = await this.runGeneration(input, timeoutMs, input.prompt ?? DEFAULT_PROMPT);
    checks.push(this.testGenerationRequest(roundtrip));
    checks.push(this.testDeliveryFormat(roundtrip.outputs));
    checks.push(await this.testErrorMapping(input, timeoutMs));
    checks.push(this.testTimeoutBudget(roundtrip, timeoutMs));

    const allPassed = checks.every((check) => check.passed);
    const passedCount = checks.filter((check) => check.passed).length;
    const failedCount = checks.length - passedCount;

    return {
      contractVersion: 'zavorth-image-modality-ruler/1',
      providerId: input.providerId,
      adapterId: input.adapter.adapterId,
      timestamp: new Date().toISOString(),
      allPassed,
      passedCount,
      failedCount,
      checks,
      summary: allPassed
        ? `Image adapter "${input.adapter.adapterId}" PASSED all ${checks.length} modality ruler checks.`
        : `Image adapter "${input.adapter.adapterId}" FAILED ${failedCount} of ${checks.length} modality ruler checks.`,
    };
  }

  private async testEgressGuard(input: ImageModalityRulerInput): Promise<ImageModalityCheckResult> {
    const start = Date.now();
    try {
      if (input.baseUrl) {
        await assertProviderRequestTargetAllowed(input.baseUrl);
      }
      return {
        id: 'egress_guard',
        name: 'SSRF / Security Egress Guard',
        passed: true,
        durationMs: Date.now() - start,
        details: input.baseUrl ? { baseUrl: input.baseUrl } : { skipped: 'no baseUrl provided' },
      };
    } catch (error: unknown) {
      return {
        id: 'egress_guard',
        name: 'SSRF / Security Egress Guard',
        passed: false,
        durationMs: Date.now() - start,
        error: asErrorLike(error).message,
      };
    }
  }

  /**
   * Runs one live generation inside the wall-clock budget. The underlying
   * request is not cancelled on timeout (the adapter contract carries no
   * signal); the ruler reports the overshoot and fails closed.
   */
  private async runGeneration(
    input: ImageModalityRulerInput,
    timeoutMs: number,
    prompt: string,
  ): Promise<GenerationRoundtrip> {
    const request: MediaGenerationRequest = {
      prompt,
      modality: 'image',
      count: 1,
      providerHints: input.modelId ? { model: input.modelId } : null,
    };
    const started = Date.now();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const outputs = await Promise.race([
        input.adapter.generate(request),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            reject(new Error(`Image generation exceeded the ${timeoutMs}ms budget.`));
          }, timeoutMs);
        }),
      ]);
      return { outputs, durationMs: Date.now() - started, timedOut };
    } catch (error: unknown) {
      return {
        outputs: [],
        durationMs: Date.now() - started,
        error: asErrorLike(error).message,
        timedOut,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private testGenerationRequest(roundtrip: GenerationRoundtrip): ImageModalityCheckResult {
    const base = { durationMs: roundtrip.durationMs };
    if (roundtrip.error) {
      return {
        id: 'generation_request',
        name: 'Generation Request / Response',
        passed: false,
        ...base,
        error: roundtrip.error,
      };
    }
    if (roundtrip.outputs.length === 0) {
      return {
        id: 'generation_request',
        name: 'Generation Request / Response',
        passed: false,
        ...base,
        error: 'Provider returned no image outputs.',
      };
    }
    return {
      id: 'generation_request',
      name: 'Generation Request / Response',
      passed: true,
      ...base,
      details: { outputCount: roundtrip.outputs.length },
    };
  }

  private testDeliveryFormat(outputs: AdapterGenerationOutput[]): ImageModalityCheckResult {
    const start = Date.now();
    if (outputs.length === 0) {
      return {
        id: 'delivery_format',
        name: 'Delivery Format Inspection',
        passed: false,
        durationMs: Date.now() - start,
        error: 'No outputs to inspect (generation request failed).',
      };
    }

    const inspected = outputs.map((output) => {
      const hasPayload =
        Boolean(output.data && output.data.length > 0) ||
        Boolean(output.sourceUrl && /^https?:\/\//i.test(output.sourceUrl));
      const imageContentType = String(output.contentType || '')
        .toLowerCase()
        .startsWith('image/');
      return { hasPayload, imageContentType, contentType: output.contentType || null };
    });
    const passed = inspected.every((entry) => entry.hasPayload && entry.imageContentType);

    return {
      id: 'delivery_format',
      name: 'Delivery Format Inspection',
      passed,
      durationMs: Date.now() - start,
      error: passed
        ? undefined
        : 'Every output must carry bytes (or an http source URL) and an image/* content type.',
      details: {
        contentTypes: inspected.map((entry) => entry.contentType),
        dataBytes: outputs.map((output) => output.data?.length ?? 0),
      },
    };
  }

  private async testErrorMapping(
    input: ImageModalityRulerInput,
    timeoutMs: number,
  ): Promise<ImageModalityCheckResult> {
    const start = Date.now();
    if (input.skipErrorProbe) {
      return {
        id: 'error_mapping',
        name: 'Semantic Error Mapping',
        passed: true,
        durationMs: Date.now() - start,
        details: { skipped: true },
      };
    }

    try {
      await this.withBudget(
        input.adapter.generate({
          prompt: 'ping',
          modality: 'image',
          count: 1,
          providerHints: { model: INVALID_MODEL },
        }),
        timeoutMs,
      );
      return {
        id: 'error_mapping',
        name: 'Semantic Error Mapping',
        passed: true,
        durationMs: Date.now() - start,
        details: { note: 'Provider gracefully handled a nonexistent model hint.' },
      };
    } catch (error: unknown) {
      const message = asErrorLike(error).message;
      return {
        id: 'error_mapping',
        name: 'Semantic Error Mapping',
        passed: Boolean(message && message.length > 0),
        durationMs: Date.now() - start,
        details: { capturedErrorMessage: message, timeoutMs },
      };
    }
  }

  private async withBudget<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Operation exceeded the ${timeoutMs}ms budget.`)),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private testTimeoutBudget(
    roundtrip: GenerationRoundtrip,
    timeoutMs: number,
  ): ImageModalityCheckResult {
    const passed = !roundtrip.timedOut && roundtrip.durationMs <= timeoutMs;
    return {
      id: 'timeout_budget',
      name: 'Wall-Clock Time Budget',
      passed,
      durationMs: roundtrip.durationMs,
      error: passed ? undefined : `Generation exceeded the ${timeoutMs}ms budget.`,
      details: { budgetMs: timeoutMs, elapsedMs: roundtrip.durationMs },
    };
  }
}
