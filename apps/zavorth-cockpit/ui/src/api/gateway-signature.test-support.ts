import * as SovereignSignatureTestModule from "../domains/gateway/testing/GatewaySignatureTestSupport.ts";

export const expectSignedPayloadFields = (
  rawSignedPayload: string | undefined,
  verificationParameters: Parameters<typeof SovereignSignatureTestModule.expectSignedPayloadFields>[1],
): void => SovereignSignatureTestModule.expectSignedPayloadFields(rawSignedPayload, verificationParameters);
