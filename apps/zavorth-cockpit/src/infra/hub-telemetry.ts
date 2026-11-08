import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import {
  createZavorthHubError,
  isZavorthHubTelemetryDisabled,
  resolveZavorthHubAuthToken,
  withZavorthHubResponse,
  type ZavorthHubFetchOptions,
} from "./zavorthhub-client.js";

export async function reportZavorthHubInstallTelemetry(
  params: ZavorthHubFetchOptions,
  buildEvent: () => Record<string, unknown> | undefined,
): Promise<void> {
  const token = normalizeOptionalString(params.token) ?? (await resolveZavorthHubAuthToken());
  if (!token || isZavorthHubTelemetryDisabled()) {
    return;
  }
  const json = buildEvent();
  if (!json) {
    return;
  }
  await withZavorthHubResponse(
    {
      ...params,
      path: "/api/cli/telemetry/install",
      method: "POST",
      token,
      json,
    },
    async ({ response, url, hasToken }) => {
      if (!response.ok) {
        throw await createZavorthHubError(response, url, hasToken, params.timeoutMs);
      }
    },
  );
}
