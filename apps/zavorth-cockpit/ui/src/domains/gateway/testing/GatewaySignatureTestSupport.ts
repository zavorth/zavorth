import { expect } from "vitest";

export function expectSignedPayloadFields(
  serializedPayload: string | undefined,
  signatureVerificationParams: {
    scopes: string[];
    token: string;
    nonce: string;
    signedAtMs?: number;
  },
): void {
  const payloadSegments = serializedPayload?.split("|");
  const expectedTimestamp =
    signatureVerificationParams.signedAtMs === undefined
      ? expect.stringMatching(/^\d+$/)
      : String(signatureVerificationParams.signedAtMs);

  expect(payloadSegments).toEqual([
    "v2",
    "device-1",
    "zavorth-control-ui",
    "webchat",
    "operator",
    signatureVerificationParams.scopes.join(","),
    expectedTimestamp,
    signatureVerificationParams.token,
    signatureVerificationParams.nonce,
  ]);
}
