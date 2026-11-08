import {
  ErrorCodes,
  errorShape,
  validateTemplatesCatalogDetailParams,
  validateTemplatesCatalogPreviewParams,
  validateTemplatesCatalogSearchParams,
} from "../../../packages/gateway-protocol/src/index.js";
import { createSubsystemLogger } from "../../logging/subsystem.js";
import {
  ZavorthHubSourceError,
  listZavorthHubTemplates,
  readZavorthHubTemplateDetail,
  readZavorthHubTemplatePreview,
  readZavorthHubTemplatesOverview,
  searchZavorthHubTemplates,
} from "../../templates/zavorthhub-source.js";
import {
  assertTemplatesLabsEnabled,
  TemplatesLabsDisabledError,
} from "../../templates/labs-gate.js";
import type { GatewayRequestHandlers } from "./types.js";
import { defineValidatedGatewayHandler } from "./validation.js";

const log = createSubsystemLogger("gateway/templates");

function mapZavorthHubError(error: unknown) {
  if (error instanceof TemplatesLabsDisabledError) {
    return errorShape(ErrorCodes.FORBIDDEN, error.message);
  }
  const message =
    error instanceof ZavorthHubSourceError ? error.message : "ZavorthHub catalog is unavailable.";
  log.error(
    `ZavorthHub Template request failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  return errorShape(ErrorCodes.UNAVAILABLE, message);
}

export const templatesHandlers: GatewayRequestHandlers = {
  "templates.catalog.search": defineValidatedGatewayHandler(
    "templates.catalog.search",
    validateTemplatesCatalogSearchParams,
    async ({ params, respond, context }) => {
      assertTemplatesLabsEnabled(context.getRuntimeConfig());
      if (params.overview && !params.query?.trim() && !params.category && !params.featured) {
        const overview = await readZavorthHubTemplatesOverview({ limit: params.limit ?? 8 });
        assertTemplatesLabsEnabled(context.getRuntimeConfig());
        respond(true, { entries: [], ...(overview ? { overview } : {}) });
        return;
      }
      const entries = params.query?.trim()
        ? await searchZavorthHubTemplates({
            query: params.query,
            ...(params.category ? { category: params.category } : {}),
            ...(params.limit ? { limit: params.limit } : {}),
          })
        : await listZavorthHubTemplates({
            ...(params.category ? { category: params.category } : {}),
            ...(params.featured ? { featured: true } : {}),
          });
      assertTemplatesLabsEnabled(context.getRuntimeConfig());
      respond(true, { entries: entries.slice(0, params.limit ?? entries.length) });
    },
    mapZavorthHubError,
  ),
  "templates.catalog.detail": defineValidatedGatewayHandler(
    "templates.catalog.detail",
    validateTemplatesCatalogDetailParams,
    async ({ params, respond, context }) => {
      assertTemplatesLabsEnabled(context.getRuntimeConfig());
      const detail = await readZavorthHubTemplateDetail(params);
      assertTemplatesLabsEnabled(context.getRuntimeConfig());
      respond(true, { detail });
    },
    mapZavorthHubError,
  ),
  "templates.catalog.preview": defineValidatedGatewayHandler(
    "templates.catalog.preview",
    validateTemplatesCatalogPreviewParams,
    async ({ params, respond, context }) => {
      assertTemplatesLabsEnabled(context.getRuntimeConfig());
      const preview = await readZavorthHubTemplatePreview(params);
      assertTemplatesLabsEnabled(context.getRuntimeConfig());
      respond(true, { preview });
    },
    mapZavorthHubError,
  ),
};
