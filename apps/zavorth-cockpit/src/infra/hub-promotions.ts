import { isRecord as isJsonObject } from "@zavorth/normalization-core/record-coerce";
import {
  fetchZavorthHubJson,
  readZavorthHubBooleanField,
  readZavorthHubNonEmptyStringFields,
  readZavorthHubStringArrayField,
  readZavorthHubStringField,
  readRequiredZavorthHubBooleanField,
  readRequiredZavorthHubNumberField,
  readRequiredZavorthHubStringField,
} from "./zavorthhub-client.js";
import { parseRegistryNpmSpec } from "./npm-registry-spec.js";

// The payload is declarative only: provider/authChoiceId/pluginNames are
// validated against the local provider catalog by the caller before any
// install/auth action, so a malformed or hostile record cannot execute code.

type ZavorthHubPromotionModel = {
  modelRef: string;
  alias?: string;
  suggestedDefault?: boolean;
};

export type ZavorthHubPromotion = {
  slug: string;
  title: string;
  blurb: string;
  sponsor?: string;
  status: string;
  active: boolean;
  startsAt: number;
  endsAt: number;
  provider?: string;
  authChoiceId?: string;
  pluginNames?: string[];
  models: ZavorthHubPromotionModel[];
  signupUrl?: string;
  docsUrl?: string;
  launchPageUrl?: string;
};

// Shell-safe contract for provider/model refs: they are echoed into
// copy-paste CLI commands, so whitespace and shell metacharacters must fail
// parsing rather than reach a terminal.
const ZAVORTHHUB_PROMOTION_MODEL_REF_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;

function parseZavorthHubPromotionModel(value: unknown, context: string): ZavorthHubPromotionModel {
  if (!isJsonObject(value)) {
    throw new Error(`Malformed ZavorthHub ${context}: expected each model to be an object.`);
  }
  const modelRef = readRequiredZavorthHubStringField(value, "modelRef", context);
  if (!ZAVORTHHUB_PROMOTION_MODEL_REF_RE.test(modelRef)) {
    throw new Error(`Malformed ZavorthHub ${context}: modelRef contains unsupported characters.`);
  }
  const model: ZavorthHubPromotionModel = {
    modelRef,
    ...readZavorthHubNonEmptyStringFields(value, ["alias"], context),
  };
  const suggestedDefault = readZavorthHubBooleanField(value, "suggestedDefault", context);
  if (suggestedDefault !== undefined) {
    model.suggestedDefault = suggestedDefault;
  }
  return model;
}

// ZavorthHub's server-side slug contract. Enforced here because slugs are echoed
// into copy-paste CLI commands; anything else would be a shell-injection path.
const ZAVORTHHUB_PROMOTION_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

const ZAVORTHHUB_PROMOTION_IDENTIFIER_RE = /^[A-Za-z0-9][A-Za-z0-9._@/-]*$/;

function parseZavorthHubPromotion(value: unknown): ZavorthHubPromotion {
  const context = "promotion";
  if (!isJsonObject(value)) {
    throw new Error(`Malformed ZavorthHub ${context}: expected an object.`);
  }
  const modelsRaw = value.models;
  if (!Array.isArray(modelsRaw) || modelsRaw.length === 0) {
    throw new Error(`Malformed ZavorthHub ${context}: expected models to be a non-empty array.`);
  }
  const slug = readRequiredZavorthHubStringField(value, "slug", context);
  if (!ZAVORTHHUB_PROMOTION_SLUG_RE.test(slug)) {
    throw new Error(`Malformed ZavorthHub ${context}: slug must be lowercase [a-z0-9-].`);
  }
  const startsAt = readRequiredZavorthHubNumberField(value, "startsAt", context);
  const endsAt = readRequiredZavorthHubNumberField(value, "endsAt", context);
  if (endsAt <= startsAt) {
    throw new Error(`Malformed ZavorthHub ${context}: promotion window must end after it starts.`);
  }
  const promotion: Omit<ZavorthHubPromotion, "status" | "active"> = {
    slug,
    title: readRequiredZavorthHubStringField(value, "title", context),
    blurb: readRequiredZavorthHubStringField(value, "blurb", context),
    startsAt,
    endsAt,
    models: modelsRaw.map((entry) => parseZavorthHubPromotionModel(entry, context)),
    ...readZavorthHubNonEmptyStringFields(
      value,
      ["sponsor", "signupUrl", "docsUrl", "launchPageUrl"],
      context,
    ),
  };
  // Identifier fields are echoed into error messages and config; hold them to
  // a safe identifier grammar so remote payloads cannot smuggle terminal
  // controls or whitespace through failure paths.
  const identifierFields = ["provider", "authChoiceId"] as const;
  for (const field of identifierFields) {
    const parsed = readZavorthHubStringField(value, field, context);
    if (!parsed) {
      continue;
    }
    if (!ZAVORTHHUB_PROMOTION_IDENTIFIER_RE.test(parsed)) {
      throw new Error(`Malformed ZavorthHub ${context}: ${field} contains unsupported characters.`);
    }
    promotion[field] = parsed;
  }
  const pluginNames = readZavorthHubStringArrayField(value, "pluginNames", context);
  if (pluginNames && pluginNames.length > 0) {
    for (const name of pluginNames) {
      const parsed = parseRegistryNpmSpec(name);
      if (!parsed || parsed.selectorKind !== "none" || parsed.name !== name) {
        throw new Error(
          `Malformed ZavorthHub ${context}: pluginNames must contain npm package names.`,
        );
      }
    }
    promotion.pluginNames = pluginNames;
  }
  return {
    ...promotion,
    status: readRequiredZavorthHubStringField(value, "status", context),
    active: readRequiredZavorthHubBooleanField(value, "active", context),
  };
}

export async function fetchZavorthHubPromotions(): Promise<ZavorthHubPromotion[]> {
  const response = await fetchZavorthHubJson<unknown>({
    path: "/api/v1/promotions",
  });
  if (!isJsonObject(response) || !Array.isArray(response.promotions)) {
    throw new Error("Malformed ZavorthHub promotions response: expected a promotions array.");
  }
  return response.promotions.map((entry) => parseZavorthHubPromotion(entry));
}

export async function fetchZavorthHubPromotion(params: { slug: string }): Promise<ZavorthHubPromotion> {
  const response = await fetchZavorthHubJson<unknown>({
    path: `/api/v1/promotions/${encodeURIComponent(params.slug)}`,
  });
  return parseZavorthHubPromotion(response);
}
