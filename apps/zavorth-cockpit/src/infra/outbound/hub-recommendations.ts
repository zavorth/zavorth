import { truncateUtf16Safe } from "@zavorth/normalization-core/utf16-slice";
import { z } from "zod";
import type { ZavorthConfig } from "../../config/types.zavorth.js";
import { joinZavorthHubPluginCatalog } from "../../plugins/catalog-discovery.js";
import {
  registerZavorthHubCatalogIconUrls,
  resolveZavorthHubCatalogIconUrl,
} from "../../plugins/catalog-icon-registry.js";
import { listManagedPlugins } from "../../plugins/management-service.js";
import {
  ZAVORTHHUB_RECOMMENDATION_LIMIT,
  type ZavorthHubRecommendation,
} from "../../shared/zavorthhub-recommendations.js";
import { prepareWorkspaceSkillStatus } from "../../skills/discovery/status.js";
import { resolveZavorthHubBaseUrl, resolveZavorthHubImageUrl } from "../zavorthhub-client.js";
import { fetchZavorthHubPluginCatalog } from "../zavorthhub-plugin-catalog.js";
import { searchZavorthHubSkills } from "../zavorthhub-skills.js";

const requestSchema = z
  .object({
    query: z.string().trim().min(1).max(160),
    kind: z.enum(["plugin", "skill"]).optional(),
  })
  .strict();

export async function resolveZavorthHubRecommendations(params: {
  request: unknown;
  config: ZavorthConfig;
  agentId?: string;
  workspaceDir?: string;
}): Promise<{ cards: ZavorthHubRecommendation[]; text: string }> {
  const request = requestSchema.parse(params.request);
  const unavailable = {
    cards: [],
    text: "ZavorthHub recommendations are unavailable right now, so I could not verify a matching capability or its installation status. Please try again.",
  };
  let cards: ZavorthHubRecommendation[] = [];
  if (request.kind !== "skill") {
    const found = await Promise.all([
      fetchZavorthHubPluginCatalog({
        query: request.query,
        intent: "official",
        limit: ZAVORTHHUB_RECOMMENDATION_LIMIT,
      }),
      listManagedPlugins({ config: params.config }),
    ]).catch(() => undefined);
    if (!found) {
      return unavailable;
    }
    const [remote, local] = found;
    registerZavorthHubCatalogIconUrls(remote.items.map((entry) => entry.iconUrl));
    cards = joinZavorthHubPluginCatalog({ remote: remote.items, local })
      .filter((entry) => entry.catalog.official)
      .slice(0, ZAVORTHHUB_RECOMMENDATION_LIMIT)
      .map((entry) => ({
        type: "zavorthhub",
        kind: "plugin",
        id: entry.id,
        name: truncateUtf16Safe(entry.catalog.name, 120),
        description: entry.catalog.summary
          ? truncateUtf16Safe(entry.catalog.summary, 240)
          : undefined,
        iconUrl: entry.catalog.imageUrl
          ? resolveZavorthHubCatalogIconUrl(entry.catalog.imageUrl)
          : undefined,
        installed: entry.local.installed,
        official: true,
        pluginId: entry.local.pluginId,
      }));
  }
  if (request.kind !== "plugin" && cards.length === 0) {
    const remote = await searchZavorthHubSkills({ query: request.query, limit: 20 }).catch(
      () => undefined,
    );
    if (!remote) {
      return unavailable;
    }
    const official = remote
      .filter((entry) => entry.official === true && !entry.installOnly)
      .slice(0, ZAVORTHHUB_RECOMMENDATION_LIMIT);
    if (official.length > 0 && !params.workspaceDir) {
      throw new Error("ZavorthHub skill recommendations require the current agent workspace.");
    }
    const local =
      params.workspaceDir && official.length > 0
        ? (
            await prepareWorkspaceSkillStatus(params.workspaceDir, {
              config: params.config,
              agentId: params.agentId,
            })
          ).report.skills
        : [];
    cards = official.map((entry) => ({
      type: "zavorthhub",
      kind: "skill",
      registry: resolveZavorthHubBaseUrl(),
      id: entry.installRef,
      skillRef: entry.installRef,
      name: truncateUtf16Safe(entry.displayName, 120),
      description: entry.summary ? truncateUtf16Safe(entry.summary, 240) : undefined,
      iconUrl: resolveZavorthHubImageUrl(entry.icon),
      installed: local.some((skill) => {
        const link = skill.zavorthhub;
        return (
          link?.valid === true &&
          !link.requestedReference &&
          link.registry === resolveZavorthHubBaseUrl() &&
          `@${link.ownerHandle}/${link.slug}` === entry.installRef
        );
      }),
      official: true,
    }));
    registerZavorthHubCatalogIconUrls(cards.map((card) => card.iconUrl));
  }
  return {
    cards,
    text:
      cards.length > 0
        ? cards
            .map(
              (card) => `${card.name}: ${card.installed ? "Installed" : "Available to install"}.`,
            )
            .join("\n")
        : `No official ZavorthHub ${request.kind ?? "plugin or skill"} match was returned for “${request.query}”. Try a more specific capability name.`,
  };
}
