import { resolveZavorthHubBaseUrl } from "../../infra/zavorthhub-client.js";
import { fetchExactZavorthHubSkillSecurityVerdicts } from "../../infra/zavorthhub-skill-security.js";
import type { ZavorthHubSkillSecurityVerdictItem } from "../../infra/zavorthhub-skills.js";
import { groupPluginRecords as groupRecords } from "../../plugins/record-groups.js";
import type { buildWorkspaceSkillStatus } from "../discovery/status.js";

type ZavorthHubVerdictTarget = {
  registry: string;
  slug: string;
  ownerHandle?: string;
  version: string;
};

type ZavorthSkillSecurityVerdictItem = Omit<
  ZavorthHubSkillSecurityVerdictItem,
  "decision" | "error" | "security"
> & {
  registry: string;
  decision: string;
  requestedOwnerHandle?: string;
  securityStatus?: string | null;
  securityPassed?: boolean | null;
  error?: {
    code?: string;
    message?: string;
  };
};

function projectZavorthHubVerdictItem(
  item: ZavorthHubSkillSecurityVerdictItem,
  target: ZavorthHubVerdictTarget,
): ZavorthSkillSecurityVerdictItem {
  const projected: ZavorthSkillSecurityVerdictItem = {
    registry: target.registry,
    ok: item.ok,
    decision: item.decision,
    reasons: item.reasons,
    requestedSlug: target.slug,
    requestedVersion: target.version,
    ...(target.ownerHandle ? { requestedOwnerHandle: target.ownerHandle } : {}),
    ...(item.slug !== undefined ? { slug: item.slug } : {}),
    ...(item.version !== undefined ? { version: item.version } : {}),
    ...(item.displayName !== undefined ? { displayName: item.displayName } : {}),
    ...(item.publisherHandle !== undefined ? { publisherHandle: item.publisherHandle } : {}),
    ...(item.publisherDisplayName !== undefined
      ? { publisherDisplayName: item.publisherDisplayName }
      : {}),
    ...(item.createdAt !== undefined ? { createdAt: item.createdAt } : {}),
    ...(item.checkedAt !== undefined ? { checkedAt: item.checkedAt } : {}),
    ...(item.skillUrl !== undefined ? { skillUrl: item.skillUrl } : {}),
    ...(item.securityAuditUrl !== undefined ? { securityAuditUrl: item.securityAuditUrl } : {}),
  };
  const security = item.security;
  if (security && typeof security === "object") {
    if ("status" in security && typeof security.status === "string") {
      projected.securityStatus = security.status;
    }
    if ("passed" in security && typeof security.passed === "boolean") {
      projected.securityPassed = security.passed;
    }
  }
  if (item.error) {
    const error: ZavorthSkillSecurityVerdictItem["error"] = {};
    if (typeof item.error.code === "string") {
      error.code = item.error.code;
    }
    if (typeof item.error.message === "string") {
      error.message = item.error.message;
    }
    if (Object.keys(error).length > 0) {
      projected.error = error;
    }
  }
  return projected;
}

function normalizeAutoVerdictRegistryBase(registry: string): string | null {
  const url = URL.parse(registry);
  return url ? `${url.origin}${url.pathname.replace(/\/+$/, "")}` : null;
}

function canAutoFetchVerdictRegistry(registry: string): boolean {
  const configured = normalizeAutoVerdictRegistryBase(resolveZavorthHubBaseUrl());
  const target = normalizeAutoVerdictRegistryBase(registry);
  return configured !== null && target === configured;
}

export function collectZavorthHubVerdictTargets(
  report: ReturnType<typeof buildWorkspaceSkillStatus>,
): ZavorthHubVerdictTarget[] {
  const targets = new Map<string, ZavorthHubVerdictTarget>();
  for (const skill of report.skills) {
    const link = skill.zavorthhub;
    if (!link || link.status !== "linked" || !link.valid) {
      continue;
    }
    if (!canAutoFetchVerdictRegistry(link.registry)) {
      continue;
    }
    const key = `${link.registry}\0${link.ownerHandle ?? ""}\0${link.slug}\0${link.installedVersion}`;
    targets.set(key, {
      registry: link.registry,
      slug: link.slug,
      ...(link.ownerHandle ? { ownerHandle: link.ownerHandle } : {}),
      version: link.installedVersion,
    });
  }
  return [...targets.values()];
}

export async function fetchZavorthSkillSecurityVerdicts(
  targets: ZavorthHubVerdictTarget[],
): Promise<ZavorthSkillSecurityVerdictItem[]> {
  const byRegistry = groupRecords(targets, (target) => target.registry);

  const items: ZavorthSkillSecurityVerdictItem[] = [];
  for (const [registry, registryTargets] of byRegistry) {
    const verdicts = await fetchExactZavorthHubSkillSecurityVerdicts({
      baseUrl: registry,
      items: registryTargets.map(({ slug, ownerHandle, version }) => ({
        slug,
        ...(ownerHandle ? { ownerHandle } : {}),
        version,
      })),
      skipAuth: true,
    });
    for (const [index, item] of verdicts.entries()) {
      items.push(projectZavorthHubVerdictItem(item, registryTargets[index]!));
    }
  }
  return items;
}
