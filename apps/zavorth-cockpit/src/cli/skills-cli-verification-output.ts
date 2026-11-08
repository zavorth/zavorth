import {
  ZAVORTHHUB_SKILLS_SH_TRUST_LABEL,
  type ZavorthHubSkillVerificationResponse,
} from "../infra/zavorthhub-skills.js";
import {
  readVerifiedZavorthHubSkillSourceUrl,
  type resolveZavorthHubSkillVerificationTarget,
} from "../skills/lifecycle/zavorthhub.js";

export function buildSkillVerificationOutput(
  result: ZavorthHubSkillVerificationResponse,
  target: Extract<Awaited<ReturnType<typeof resolveZavorthHubSkillVerificationTarget>>, { ok: true }>,
): Record<string, unknown> {
  const verifiedSourceUrl = readVerifiedZavorthHubSkillSourceUrl(result.provenance);
  return {
    ...result,
    zavorth: {
      resolution: {
        source: target.resolution.source,
        selector: target.resolution.selector,
        registry: target.resolution.registry,
        installedVersion: target.resolution.installedVersion,
        ...(target.requestedReference ? { reference: target.requestedReference } : {}),
      },
      ...(target.trustState
        ? {
            trust: {
              state: target.trustState,
              label: ZAVORTHHUB_SKILLS_SH_TRUST_LABEL,
            },
          }
        : {}),
      ...(verifiedSourceUrl ? { verifiedSourceUrl } : {}),
    },
  };
}
