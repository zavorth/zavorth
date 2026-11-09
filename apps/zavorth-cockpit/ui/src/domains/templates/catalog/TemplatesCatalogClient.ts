import type {
  TemplateLifecyclePlanResult,
  TemplatePluginAcknowledgement,
  TemplateSkillAcknowledgement,
} from "../../../../../packages/gateway-protocol/src/schema/templates.js";
import type {
  ZavorthHubTemplateCatalogDetail,
  ZavorthHubTemplateCatalogEntry,
  ZavorthHubTemplateCatalogOverview,
  ZavorthHubTemplateCatalogPreview,
} from "../../../../../src/templates/hub-source.js";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";

export type TemplateCatalogEntry = ZavorthHubTemplateCatalogEntry;
export type TemplateCatalogDetail = ZavorthHubTemplateCatalogDetail;
export type TemplateCatalogSource = { packageName: string; version: string };
export type TemplateAddReviewPlan = TemplateLifecyclePlanResult;

export interface TemplateAddApplyResult {
  agentId: string;
  status: string;
  readiness: {
    ready: boolean;
    requirements?: Array<{ kind: string; owner: string }>;
  };
  error?: { code: string; message: string };
}

function verifyPublicDistribution(candidate: TemplateCatalogEntry): boolean {
  return candidate.channel === "official" || candidate.channel === "community";
}

export async function searchTemplates(
  client: GatewayBrowserClient,
  rawQuery: string,
  recordLimit?: number,
  options: { category?: string; featured?: boolean } = {},
): Promise<TemplateCatalogEntry[]> {
  const sanitizedQuery = rawQuery.trim();
  const response = await client.request<{ entries: TemplateCatalogEntry[] }>(
    "templates.catalog.search",
    {
      ...(sanitizedQuery ? { query: sanitizedQuery } : {}),
      ...(recordLimit ? { limit: recordLimit } : {}),
      ...(options.category ? { category: options.category } : {}),
      ...(options.featured ? { featured: true } : {}),
    },
  );
  return (response.entries ?? []).filter(verifyPublicDistribution);
}

export async function readTemplatesOverview(
  client: GatewayBrowserClient,
  maximumItems: number,
): Promise<ZavorthHubTemplateCatalogOverview | undefined> {
  const payload = await client.request<{ overview?: ZavorthHubTemplateCatalogOverview }>(
    "templates.catalog.search",
    { overview: true, limit: maximumItems },
  );
  if (!payload.overview) {
    return undefined;
  }
  return {
    featured: payload.overview.featured.filter(verifyPublicDistribution),
    sections: payload.overview.sections.map((sec) => ({
      category: sec.category,
      entries: sec.entries.filter(verifyPublicDistribution),
    })),
  };
}

export async function readTemplateDetail(
  client: GatewayBrowserClient,
  sourceCoordinate: TemplateCatalogSource,
): Promise<TemplateCatalogDetail> {
  const payload = await client.request<{ detail: TemplateCatalogDetail }>(
    "templates.catalog.detail",
    sourceCoordinate,
  );
  const detail = payload.detail;
  const isWellFormed =
    Boolean(detail) &&
    verifyPublicDistribution(detail) &&
    detail.packageName === sourceCoordinate.packageName &&
    detail.version === sourceCoordinate.version &&
    Boolean(detail.contents) &&
    Array.isArray(detail.contents.instructions) &&
    Array.isArray(detail.contents.skills) &&
    Array.isArray(detail.contents.integrations) &&
    Array.isArray(detail.contents.automations);

  if (!isWellFormed) {
    throw new Error("ZavorthHub did not return the contents of this Template release.");
  }
  return detail;
}

export async function readTemplatePreview(
  client: GatewayBrowserClient,
  sourceCoordinate: TemplateCatalogSource,
  previewDescriptor: Pick<ZavorthHubTemplateCatalogPreview, "kind" | "name">,
): Promise<ZavorthHubTemplateCatalogPreview> {
  const response = await client.request<{ preview: ZavorthHubTemplateCatalogPreview }>(
    "templates.catalog.preview",
    { ...sourceCoordinate, ...previewDescriptor },
  );
  return response.preview;
}

export async function readTemplateAddReviewPlan(
  client: GatewayBrowserClient,
  sourceCoordinate: TemplateCatalogSource,
): Promise<TemplateAddReviewPlan> {
  const lifecyclePlan = await client.request<TemplateLifecyclePlanResult>("templates.add.plan", {
    source: sourceCoordinate,
  });
  if (lifecyclePlan.operation !== "add" || !lifecyclePlan.planIntegrity) {
    throw new Error("ZavorthHub did not return a valid Add review.");
  }
  return lifecyclePlan;
}

export async function applyTemplateAdd(
  client: GatewayBrowserClient,
  sourceCoordinate: TemplateCatalogSource,
  options: {
    acknowledgeZavorthHubRisk?: boolean;
    reviewPlan?: TemplateAddReviewPlan;
  } = {},
): Promise<TemplateAddApplyResult> {
  const activePlan = options.reviewPlan;
  const planPayload = activePlan
    ? {
        planIntegrity: activePlan.planIntegrity,
        acknowledgeCapabilities: activePlan.pluginReviews
          .filter((rev) => rev.ownerAction === "install")
          .map((rev): TemplatePluginAcknowledgement => ({
            actionId: rev.actionId,
            pluginId: rev.pluginId,
            reviewToken: rev.reviewToken,
            capabilityGrants: rev.capabilityGrants,
            capabilityGrantsByPluginId: rev.capabilityGrantsByPluginId,
            acknowledgeRiskWarning: rev.riskWarning ? true : undefined,
          })),
        acknowledgeSkillWarnings: activePlan.skillReviews.map(
          (rev): TemplateSkillAcknowledgement => ({
            actionId: rev.actionId,
            ref: rev.ref,
            reviewToken: rev.reviewToken,
            acknowledgeRiskWarning: true,
          }),
        ),
      }
    : {};

  return await client.request<TemplateAddApplyResult>("templates.add.apply", {
    source: sourceCoordinate,
    ...(options.acknowledgeZavorthHubRisk ? { acknowledgeZavorthHubRisk: true } : {}),
    ...planPayload,
  });
}
