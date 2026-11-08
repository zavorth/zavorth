import { stableStringify } from "@zavorth/normalization-core";
import { redactConfigObject } from "../../config/redact-snapshot.js";
import type { ZavorthConfig } from "../../config/types.zavorth.js";
import { sha256Hex } from "../../infra/crypto-digest.js";

let configFingerprints = new WeakMap<ZavorthConfig, string>();

export function fingerprintSkillSnapshotConfig(config: ZavorthConfig): string {
  const cached = configFingerprints.get(config);
  if (cached) {
    return cached;
  }
  const fingerprint = sha256Hex(stableStringify(redactConfigObject(config)));
  configFingerprints.set(config, fingerprint);
  return fingerprint;
}

export function resetSkillSnapshotConfigFingerprintCache(): void {
  configFingerprints = new WeakMap();
}
