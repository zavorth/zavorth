import * as SovereignHandshakeTestModule from "../domains/gateway/testing/GatewayHandshakeTestSupport.ts";

export const useSocketHarness = (): SovereignHandshakeTestModule.ClientFactory =>
  SovereignHandshakeTestModule.useSocketHarness();

export const useHandshakeHarness = (
  customCryptoMock?: unknown,
): SovereignHandshakeTestModule.ClientFactory =>
  SovereignHandshakeTestModule.useHandshakeHarness(customCryptoMock);

export const startConnect = (
  clientUnderVerification: Parameters<typeof SovereignHandshakeTestModule.startConnect>[0],
  challengeNonceValue?: string,
) => SovereignHandshakeTestModule.startConnect(clientUnderVerification, challengeNonceValue);
