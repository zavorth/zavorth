import { readNonBlankString } from "@zavorth/normalization-core/string-coerce";
import { isProtocolRecord } from "./protocol-value-normalization.js";

/** Structured ZavorthHub trust details carried in gateway error payloads. */
export const ZavorthHubTrustErrorCodes = {
  SECURITY_UNAVAILABLE: "zavorthhub_security_unavailable",
  DOWNLOAD_BLOCKED: "zavorthhub_download_blocked",
} as const;

type ZavorthHubTrustErrorCode = (typeof ZavorthHubTrustErrorCodes)[keyof typeof ZavorthHubTrustErrorCodes];

export type ZavorthHubTrustErrorDetails = {
  zavorthhubTrustCode?: ZavorthHubTrustErrorCode;
  version?: string;
  warning?: string;
};

export function isZavorthHubTrustErrorCode(value: unknown): value is ZavorthHubTrustErrorCode {
  return (
    value === ZavorthHubTrustErrorCodes.SECURITY_UNAVAILABLE ||
    value === ZavorthHubTrustErrorCodes.DOWNLOAD_BLOCKED
  );
}

export function buildZavorthHubTrustErrorDetails(params: {
  code?: ZavorthHubTrustErrorCode;
  version?: string;
  warning?: string;
}): ZavorthHubTrustErrorDetails | undefined {
  if (!params.code && !params.version && !params.warning) {
    return undefined;
  }
  return {
    ...(params.code ? { zavorthhubTrustCode: params.code } : {}),
    ...(params.version ? { version: params.version } : {}),
    ...(params.warning ? { warning: params.warning } : {}),
  };
}

export function readZavorthHubTrustErrorDetails(
  details: unknown,
): ZavorthHubTrustErrorDetails | undefined {
  if (!isProtocolRecord(details)) {
    return undefined;
  }
  return buildZavorthHubTrustErrorDetails({
    code: isZavorthHubTrustErrorCode(details.zavorthhubTrustCode) ? details.zavorthhubTrustCode : undefined,
    version: readNonBlankString(details.version),
    warning: readNonBlankString(details.warning),
  });
}
