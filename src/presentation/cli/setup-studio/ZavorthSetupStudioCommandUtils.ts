import { redactSensitiveText } from '../../../domain/security/SensitiveDataGuard.js';
import { REDACTED_SECRET } from '../../../domain/security/SecretRedactionService.js';
import type { ZavorthSetupStudioSnapshot } from './ZavorthSetupStudioSchema.js';
import { envString } from '@zavorth/config/runtimeEnv';

export async function withTimeout<T>(operation: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Live hatch timed out after ${timeoutMs}ms.`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/**
 * Masks everything a setup output must not carry.
 *
 * Two layers, each with a distinct job:
 *
 *   1. the values this setup flow is about to write into the environment —
 *      they are not in the environment yet, so the central masking cannot
 *      see them;
 *   2. the generic secret patterns, delegated to the central redaction
 *      service, so there is one list of secret patterns in the product
 *      instead of one per surface.
 */
export function sanitizeOutput(value: string, snapshot: ZavorthSetupStudioSnapshot): string {
  let output = String(value || '');
  for (const entry of snapshot.plan.envUpdates) {
    if (entry.value && entry.value !== entry.redactedValue) {
      output = output.split(entry.value).join(REDACTED_SECRET);
    }
  }
  return redactSensitiveText(output);
}

export function orange(value: string): string {
  if (String(envString('NO_COLOR') || '').trim()) {
    return value;
  }
  if (!process.stdout?.isTTY && !String(envString('FORCE_COLOR') || '').trim()) {
    return value;
  }
  // Product brand green `#00e88f` (orange brand retired)
  return `\u001b[38;2;0;232;143m${value}\u001b[0m`;
}
