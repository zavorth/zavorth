import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { ToolManifestCatalog, ToolManifestEntry } from './ToolManifestCatalog.js';
import type { TrustedToolExecutionContext } from '../tool-runtime/types/IZavorthTool.js';

/**
 * Canonical Turn-1 alias map: legacy/duplicate names collapse onto a single
 * primary tool so the model never wastes schema tokens on duplicate definitions.
 */
export const CANONICAL_TURN1_TOOL_ALIASES: Readonly<Record<string, string>> = {
  read_file: 'workspace.read',
  list_directory: 'workspace.list',
  create_file: 'workspace.write',
  edit_file: 'workspace.edit',
  session_search: 'zavorth_session_search',
  capability_discovery: 'capability_search',
  zavorth_tool_catalog: 'capability_search',
  activate_capabilities: 'capability_invoke',
  zavorth_tool_plan: 'capability_describe',
};

/**
 * Interactive-UI-only tools hidden on CLI / headless surfaces unless explicitly requested.
 */
export const CLI_HIDDEN_UI_TOOLS: ReadonlySet<string> = new Set([
  'zavorth_show_widget',
  'avatar_set',
  'device_pairing',
  'meeting',
  'bot_manage',
]);

export type ToolExposureSurface = 'desktop' | 'web' | 'cli' | 'headless';

function truncateSentence(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/**
 * Lossless Turn-1 tool schema compactor: preserves 100% of parameter names,
 * types, enums, and `required` fields while capping verbose prose descriptions
 * so the frozen KV-cache tool manifest stays lean for both cloud and local models.
 */
export function compactTurn1ToolSchema(
  tool: ToolDefinition,
  options: { readonly maxDescriptionChars?: number; readonly maxParamDescriptionChars?: number } = {},
): ToolDefinition {
  const maxDesc = options.maxDescriptionChars ?? 220;
  const maxParamDesc = options.maxParamDescriptionChars ?? 120;
  const rawProps = tool.parameters?.properties;
  if (!rawProps || typeof rawProps !== 'object') {
    return {
      ...tool,
      description: truncateSentence(tool.description ?? '', maxDesc),
    };
  }

  const compactProps: Record<string, unknown> = {};
  for (const [key, propVal] of Object.entries(rawProps)) {
    if (propVal && typeof propVal === 'object' && !Array.isArray(propVal)) {
      const propObj = propVal as Record<string, unknown>;
      compactProps[key] = {
        ...propObj,
        ...(typeof propObj.description === 'string'
          ? { description: truncateSentence(propObj.description, maxParamDesc) }
          : {}),
      };
    } else {
      compactProps[key] = propVal;
    }
  }

  return {
    ...tool,
    description: truncateSentence(tool.description ?? '', maxDesc),
    parameters: {
      ...tool.parameters,
      properties: compactProps as ToolDefinition['parameters']['properties'],
    },
  };
}

/**
 * Deduplicates Turn-1 tool schemas using `CANONICAL_TURN1_TOOL_ALIASES` and
 * hides surface-irrelevant interactive UI tools on CLI / headless runs.
 */
export function deduplicateTurn1Tools(
  tools: readonly ToolDefinition[],
  surface: ToolExposureSurface = 'cli',
): ToolDefinition[] {
  const presentNames = new Set(tools.map((t) => t.name.trim().toLowerCase()));
  const hideUi = surface === 'cli' || surface === 'headless';
  const result: ToolDefinition[] = [];
  const seen = new Set<string>();

  for (const tool of tools) {
    const normalized = tool.name.trim().toLowerCase();
    if (seen.has(normalized)) {
      continue;
    }
    if (hideUi && CLI_HIDDEN_UI_TOOLS.has(normalized)) {
      continue;
    }
    const canonical = CANONICAL_TURN1_TOOL_ALIASES[normalized];
    if (canonical && presentNames.has(canonical.toLowerCase())) {
      continue;
    }
    seen.add(normalized);
    result.push(tool);
  }
  return result;
}

const MIN_QUERY_TERM_COVERAGE = 0.5;
const MAX_SCHEMA_RETRIES_PER_TOOL = 2;

function tokenizeQuery(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((token) => token.length >= 2);
}

function buildEntryTokens(entry: ToolManifestEntry): string[] {
  const combined = `${entry.name} ${entry.category} ${entry.tags.join(' ')} ${entry.description}`;
  return tokenizeQuery(combined);
}

/**
 * Deterministic BM25-style ranking over static `ToolManifestEntry` items with
 * a strict `MIN_QUERY_TERM_COVERAGE` gate so irrelevant/negative queries return `[]`.
 */
export function rankManifestCapabilities(
  entries: readonly ToolManifestEntry[],
  query: string,
  limit = 5,
): Array<{ entry: ToolManifestEntry; score: number }> {
  const queryTerms = Array.from(new Set(tokenizeQuery(query)));
  if (queryTerms.length === 0 || entries.length === 0) {
    return [];
  }

  const docs = entries.map((entry) => ({
    entry,
    tokens: buildEntryTokens(entry),
    nameLower: entry.name.toLowerCase(),
  }));

  const avgDocLen =
    docs.reduce((sum, doc) => sum + doc.tokens.length, 0) / Math.max(1, docs.length);
  const k1 = 1.5;
  const b = 0.75;

  const docFreq = new Map<string, number>();
  for (const term of queryTerms) {
    let df = 0;
    for (const doc of docs) {
      if (doc.tokens.some((tok) => tok === term || tok.includes(term))) {
        df += 1;
      }
    }
    docFreq.set(term, df);
  }

  const scored: Array<{ entry: ToolManifestEntry; score: number }> = [];
  for (const doc of docs) {
    let matchedTerms = 0;
    let score = 0;
    const dl = Math.max(1, doc.tokens.length);

    for (const term of queryTerms) {
      let tf = 0;
      for (const tok of doc.tokens) {
        if (tok === term) tf += 1.5;
        else if (tok.includes(term)) tf += 0.8;
      }
      if (doc.nameLower.includes(term)) {
        tf += 2.0;
      }
      if (tf > 0) {
        matchedTerms += 1;
        const df = docFreq.get(term) ?? 0;
        const idf = Math.log((docs.length - df + 0.5) / (df + 0.5) + 1);
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avgDocLen))));
      }
    }

    const coverage = matchedTerms / queryTerms.length;
    if (coverage >= MIN_QUERY_TERM_COVERAGE && score > 0) {
      scored.push({ entry: doc.entry, score: Number(score.toFixed(4)) });
    }
  }

  scored.sort((a, bItem) => bItem.score - a.score || a.entry.name.localeCompare(bItem.entry.name));
  return scored.slice(0, Math.max(1, Math.min(limit, 20)));
}

export interface JsonSchemaValidationIssue {
  readonly field: string;
  readonly reason: string;
  readonly expected?: string;
}

interface SchemaPropertySpec {
  readonly type?: string | readonly string[];
  readonly enum?: readonly unknown[];
  readonly nullable?: boolean;
  readonly $ref?: string;
  readonly description?: string;
}

/**
 * Zero-dependency local JSON Schema validator for `capability_invoke`.
 * Supports `type`, `required`, `enum`, and `nullable: true`; fails open on
 * external `$ref` pointers so complex third-party schemas are never falsely rejected.
 */
export function validateArgumentsAgainstSchema(
  schema: ToolDefinition['parameters'] | undefined,
  args: Record<string, unknown>,
): readonly JsonSchemaValidationIssue[] {
  if (!schema || typeof schema !== 'object') {
    return [];
  }
  const issues: JsonSchemaValidationIssue[] = [];
  const required = Array.isArray(schema.required) ? schema.required : [];
  const properties = (schema.properties ?? {}) as Record<string, SchemaPropertySpec | undefined>;

  for (const field of required) {
    if (!(field in args) || args[field] === undefined) {
      const spec = properties[field];
      issues.push({
        field,
        reason: 'missing_required_field',
        expected: formatExpectedType(spec),
      });
    }
  }

  for (const [key, value] of Object.entries(args)) {
    const spec = properties[key];
    if (!spec || typeof spec !== 'object') {
      continue;
    }
    if (typeof spec.$ref === 'string' && spec.$ref.length > 0) {
      // Fail-open on external $ref pointers: the contract treats them as opaque.
      continue;
    }
    if (value === null) {
      if (spec.nullable === true) {
        continue;
      }
      if (Array.isArray(spec.type) && spec.type.includes('null')) {
        continue;
      }
      if (spec.type === 'null') {
        continue;
      }
      issues.push({
        field: key,
        reason: 'null_not_allowed',
        expected: formatExpectedType(spec),
      });
      continue;
    }
    if (value === undefined) {
      continue;
    }
    if (spec.type !== undefined && !matchesSchemaType(value, spec.type)) {
      issues.push({
        field: key,
        reason: 'type_mismatch',
        expected: formatExpectedType(spec),
      });
      continue;
    }
    if (Array.isArray(spec.enum) && spec.enum.length > 0 && !spec.enum.includes(value)) {
      issues.push({
        field: key,
        reason: 'invalid_enum_value',
        expected: `one of [${spec.enum.map(String).join(', ')}]`,
      });
    }
  }

  return issues;
}

function formatExpectedType(spec: SchemaPropertySpec | undefined): string {
  if (!spec) return 'unknown';
  const base =
    typeof spec.type === 'string'
      ? spec.type
      : Array.isArray(spec.type)
        ? spec.type.join(' | ')
        : 'any';
  return spec.nullable ? `${base} | null` : base;
}

function matchesSchemaType(value: unknown, expected: string | readonly string[]): boolean {
  const allowed = Array.isArray(expected) ? expected : [expected];
  for (const typeName of allowed) {
    if (typeName === 'string' && typeof value === 'string') return true;
    if (typeName === 'number' && typeof value === 'number' && Number.isFinite(value)) return true;
    if (typeName === 'integer' && typeof value === 'number' && Number.isInteger(value)) return true;
    if (typeName === 'boolean' && typeof value === 'boolean') return true;
    if (typeName === 'array' && Array.isArray(value)) return true;
    if (typeName === 'object' && typeof value === 'object' && value !== null && !Array.isArray(value)) return true;
    if (typeName === 'null' && value === null) return true;
  }
  return false;
}

export type GovernedInnerToolDispatcher = (
  toolName: string,
  args: Record<string, unknown>,
  context?: Record<string, unknown> | TrustedToolExecutionContext,
) => Promise<string>;

export interface CapabilityBridgeDeps {
  readonly catalog: ToolManifestCatalog;
  readonly onBeforeAccess?: () => void;
  readonly dispatchInnerTool?: GovernedInnerToolDispatcher;
  readonly allowedTools?: readonly string[];
  readonly maxSchemaRetries?: number;
}

export class CapabilitySearchTool extends BaseTool {
  public readonly name = 'capability_search';
  public readonly description =
    'Search on-demand Zavorth tools and capabilities by keyword or intent. Returns matching tool names, categories, and short descriptions.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search terms describing the needed capability.' },
      limit: { type: 'integer', description: 'Maximum number of matches to return (1-20, default 5).' },
    },
    required: ['query'],
  };

  private readonly catalog: ToolManifestCatalog;
  private readonly onBeforeAccess?: () => void;

  constructor(deps: Pick<CapabilityBridgeDeps, 'catalog' | 'onBeforeAccess'>) {
    super();
    this.catalog = deps.catalog;
    this.onBeforeAccess = deps.onBeforeAccess;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    this.onBeforeAccess?.();
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const limit = typeof args.limit === 'number' && Number.isFinite(args.limit) ? args.limit : 5;
    if (!query) {
      return JSON.stringify({ query: '', matches: [] });
    }
    const ranked = rankManifestCapabilities(this.catalog.listManifests(), query, limit);
    return JSON.stringify({
      query,
      matches: ranked.map(({ entry, score }) => ({
        name: entry.name,
        category: entry.category,
        effectClass: entry.effectClass,
        description: entry.description,
        score,
      })),
    });
  }
}

export class CapabilityDescribeTool extends BaseTool {
  public readonly name = 'capability_describe';
  public readonly description =
    'Inspect the exact parameter schema and required fields of a capability before invoking it.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Exact capability/tool name returned by capability_search.' },
    },
    required: ['name'],
  };

  private readonly catalog: ToolManifestCatalog;
  private readonly onBeforeAccess?: () => void;

  constructor(deps: Pick<CapabilityBridgeDeps, 'catalog' | 'onBeforeAccess'>) {
    super();
    this.catalog = deps.catalog;
    this.onBeforeAccess = deps.onBeforeAccess;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    this.onBeforeAccess?.();
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name) {
      return JSON.stringify({ ok: false, error: 'Missing required parameter: name' });
    }
    const manifest = this.catalog.getManifest(name);
    if (!manifest) {
      return JSON.stringify({ ok: false, error: `Unknown capability: ${name}` });
    }
    return JSON.stringify({
      ok: true,
      name: manifest.name,
      category: manifest.category,
      effectClass: manifest.effectClass,
      description: manifest.description,
      parameters: manifest.parameters,
    });
  }
}

export class CapabilityInvokeTool extends BaseTool {
  public readonly name = 'capability_invoke';
  public readonly description =
    'Invoke an on-demand capability by name with validated JSON arguments. Enforces persona permissions and schema validation.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Exact capability/tool name to invoke.' },
      arguments: { type: 'object', description: 'Arguments matching the capability parameter schema.' },
    },
    required: ['name', 'arguments'],
  };

  private readonly catalog: ToolManifestCatalog;
  private readonly onBeforeAccess?: () => void;
  private readonly dispatchInnerTool?: GovernedInnerToolDispatcher;
  private readonly allowedTools?: ReadonlySet<string>;
  private readonly maxSchemaRetries: number;
  private readonly schemaFailureCounts = new Map<string, number>();

  constructor(deps: CapabilityBridgeDeps) {
    super();
    this.catalog = deps.catalog;
    this.onBeforeAccess = deps.onBeforeAccess;
    this.dispatchInnerTool = deps.dispatchInnerTool;
    this.allowedTools = deps.allowedTools
      ? new Set(deps.allowedTools.map((t) => t.trim().toLowerCase()))
      : undefined;
    this.maxSchemaRetries = deps.maxSchemaRetries ?? MAX_SCHEMA_RETRIES_PER_TOOL;
  }

  public async execute(
    args: Record<string, unknown>,
    context?: Record<string, unknown> | TrustedToolExecutionContext,
  ): Promise<string> {
    this.onBeforeAccess?.();
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    const innerArgs =
      args.arguments && typeof args.arguments === 'object' && !Array.isArray(args.arguments)
        ? (args.arguments as Record<string, unknown>)
        : {};

    if (!name) {
      return JSON.stringify({ ok: false, error: 'Missing required parameter: name' });
    }

    const normalizedName = name.toLowerCase();
    if (this.allowedTools && !this.allowedTools.has(normalizedName)) {
      return JSON.stringify({
        ok: false,
        code: 'PERSONA_CAPABILITY_DENIED',
        error: `Capability "${name}" is not permitted by active persona allowlist.`,
      });
    }

    const manifest = this.catalog.getManifest(name);
    if (!manifest) {
      return JSON.stringify({
        ok: false,
        code: 'CAPABILITY_NOT_FOUND',
        error: `Unknown capability: "${name}". Use capability_search to discover valid tools.`,
      });
    }

    const issues = validateArgumentsAgainstSchema(manifest.parameters, innerArgs);
    if (issues.length > 0) {
      const priorFailures = this.schemaFailureCounts.get(normalizedName) ?? 0;
      const attempt = priorFailures + 1;
      this.schemaFailureCounts.set(normalizedName, attempt);

      if (attempt > this.maxSchemaRetries) {
        return JSON.stringify({
          ok: false,
          code: 'SCHEMA_RETRY_LIMIT_EXCEEDED',
          error: `Exceeded maximum schema validation retries (${this.maxSchemaRetries}) for "${manifest.name}".`,
          issues,
        });
      }

      return JSON.stringify({
        ok: false,
        code: 'SCHEMA_VALIDATION_ERROR',
        attempt,
        maxRetries: this.maxSchemaRetries,
        expectedSchema: manifest.parameters,
        issues,
      });
    }

    this.schemaFailureCounts.delete(normalizedName);

    if (this.dispatchInnerTool) {
      return this.dispatchInnerTool(manifest.name, innerArgs, context);
    }

    const resolved = await this.catalog.resolveTool(manifest.name);
    if (!resolved) {
      return JSON.stringify({
        ok: false,
        code: 'CAPABILITY_LOADER_UNAVAILABLE',
        error: `Capability "${manifest.name}" has no registered loader or dispatcher.`,
      });
    }
    return resolved.execute(innerArgs, context);
  }
}

export function createCapabilityBridgeTools(deps: CapabilityBridgeDeps): BaseTool[] {
  return [
    new CapabilitySearchTool({ catalog: deps.catalog, onBeforeAccess: deps.onBeforeAccess }),
    new CapabilityDescribeTool({ catalog: deps.catalog, onBeforeAccess: deps.onBeforeAccess }),
    new CapabilityInvokeTool(deps),
  ];
}
