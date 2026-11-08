// Sovereign Zavorth Cockpit Routing Protocol & Path Resolution Engine
import { normalizeAtHashSlug } from "@zavorth/normalization-core/string-normalization";
import {
  inferControlUiFocusBasePath,
  matchControlUiCatalogSharePath,
  SESSION_UUID_SUFFIX_RE,
} from "@zavorth/session-url-contract";
import {
  normalizeRouteBasePath,
  normalizeRoutePath,
  type RouteLocation,
} from "@zavorth/uirouter";
import { isValidWorkboardBoardId } from "@zavorth/workboard-contract";
import {
  pluginCatalogIdFromRouteSuffix,
  pluginCatalogRouteSuffix,
} from "../../packages/plugin-package-contract/src/catalog-route.ts";
import { DEFAULT_AGENT_PANEL, isAgentsPanel, type AgentsPanel } from "./lib/agents/panels.ts";
import type { BoardFace } from "./lib/board/settings.ts";
import { takeGraphemes } from "./lib/graphemes.ts";

export const INTERNAL_AGENT_PATH_PARAM = "__zavorthAgentPath";
export const INTERNAL_ACTIVITY_PATH_PARAM = "__zavorthActivityPath";
export const INTERNAL_TERMINAL_PATH_PARAM = "__zavorthTerminalPath";
export const INTERNAL_SESSION_PATH_PARAM = "__zavorthSessionPath";
export const INTERNAL_MEMORY_PATH_PARAM = "__zavorthMemoryPath";
export const INTERNAL_PLUGINS_PATH_PARAM = "__zavorthPluginsPath";
export const INTERNAL_PLUGIN_SETTINGS_PATH_PARAM = "__zavorthPluginSettingsPath";
export const INTERNAL_TEMPLATES_PATH_PARAM = "__zavorthTemplatesPath";
export const INTERNAL_WORKBOARD_PATH_PARAM = "__zavorthWorkboardPath";
export const INTERNAL_PLUGIN_PATH_PARAM = "__zavorthPluginPath";
export const ACTIVITY_PERSON_PARAM = "person";

export const CONTROL_UI_DOCUMENT_ROUTE_PATHS = {
  approval: "/approve",
  question: "/ask",
} as const;

export type MemoryRouteTab = "overview" | "memories" | "dreams" | "settings";

type AgentRoutePath = {
  agentId: string;
  panel: AgentsPanel;
  panelSegment: AgentsPanel | null;
  invalidPanel: boolean;
};

type PluginTab = { pluginId: string; id: string; slug?: string };

type SovereignRouteMeta = {
  readonly path: string;
  readonly aliases?: readonly string[];
  readonly category: "workspace" | "operation" | "governance" | "configuration" | "external";
};

// Domain-partitioned Route Directory
const WORKSPACE_DOMAIN_ROUTES = {
  chat: { path: "/chat", category: "workspace" },
  terminal: { path: "/terminal", category: "workspace" },
  dashboard: { path: "/dashboard", category: "workspace" },
  dashboards: { path: "/dashboards", category: "workspace" },
  custodian: { path: "/custodian", category: "workspace" },
  "new-session": { path: "/new", category: "workspace" },
  workboard: { path: "/workboard", category: "workspace" },
  worktrees: { path: "/worktrees", aliases: ["/settings/worktrees"], category: "workspace" },
  sessions: { path: "/sessions", aliases: ["/settings/sessions"], category: "workspace" },
} as const;

const OPERATION_DOMAIN_ROUTES = {
  activity: { path: "/activity", category: "operation" },
  meetings: { path: "/meetings", category: "operation" },
  apps: { path: "/apps", category: "operation" },
  portals: { path: "/portals", category: "operation" },
  templates: { path: "/templates", category: "operation" },
  systems: { path: "/systems", category: "operation" },
  usage: { path: "/usage", category: "operation" },
  debug: { path: "/debug", category: "operation" },
  logs: { path: "/logs", category: "operation" },
  "skill-workshop": { path: "/skills/workshop", category: "operation" },
  skills: { path: "/skills", category: "operation" },
  plugins: { path: "/plugins", category: "operation" },
  "memory-import": { path: "/memory-import", aliases: ["/settings/memory-import"], category: "operation" },
} as const;

const CONFIGURATION_DOMAIN_ROUTES = {
  settings: { path: "/settings", category: "configuration" },
  agents: { path: "/settings/agents", category: "configuration" },
  channels: { path: "/settings/channels", aliases: ["/channels"], category: "configuration" },
  connection: { path: "/settings/connection", category: "configuration" },
  config: { path: "/settings/general", aliases: ["/config"], category: "configuration" },
  profile: { path: "/settings/profile", aliases: ["/profile"], category: "configuration" },
  communications: { path: "/settings/communications", aliases: ["/communications"], category: "configuration" },
  appearance: { path: "/settings/appearance", aliases: ["/appearance"], category: "configuration" },
  codex: { path: "/settings/codex", aliases: ["/codex"], category: "configuration" },
  device: { path: "/settings/device", category: "configuration" },
  "device-permissions": { path: "/settings/device/permissions", category: "configuration" },
  notifications: { path: "/settings/notifications", category: "configuration" },
  security: { path: "/settings/security", category: "configuration" },
  secrets: { path: "/settings/secrets", category: "configuration" },
  advanced: { path: "/settings/advanced", category: "configuration" },
  approvals: { path: "/settings/approvals", category: "configuration" },
  automation: { path: "/settings/automation", aliases: ["/automation"], category: "configuration" },
  mcp: { path: "/settings/mcp", aliases: ["/mcp"], category: "configuration" },
  memory: { path: "/settings/memory", category: "configuration" },
  search: { path: "/settings/search", category: "configuration" },
  talk: { path: "/settings/talk", category: "configuration" },
  infrastructure: { path: "/settings/infrastructure", aliases: ["/infrastructure"], category: "configuration" },
  labs: { path: "/settings/labs", category: "configuration" },
  updates: { path: "/settings/updates", category: "configuration" },
  about: { path: "/settings/about", category: "configuration" },
  "ai-agents": { path: "/settings/ai-agents", aliases: ["/ai-agents"], category: "configuration" },
  "model-setup": { path: "/settings/model-setup", aliases: ["/model-setup"], category: "configuration" },
  "model-providers": { path: "/settings/model-providers", aliases: ["/model-providers"], category: "configuration" },
  "skill-settings": { path: "/settings/skills", category: "configuration" },
  "plugin-settings": { path: "/settings/plugins", category: "configuration" },
  cron: { path: "/automations", aliases: ["/cron"], category: "configuration" },
  devices: { path: "/settings/devices", aliases: ["/nodes"], category: "configuration" },
  "cloud-workers": { path: "/settings/cloud-workers", category: "configuration" },
} as const;

const EXTERNAL_DOMAIN_ROUTES = {
  plugin: { path: "/plugin", category: "external" },
} as const;

export const APP_ROUTE_DEFINITIONS = {
  ...WORKSPACE_DOMAIN_ROUTES,
  ...OPERATION_DOMAIN_ROUTES,
  ...CONFIGURATION_DOMAIN_ROUTES,
  ...EXTERNAL_DOMAIN_ROUTES,
} as const;

export type RouteId = keyof typeof APP_ROUTE_DEFINITIONS;

class SovereignRouteDirectoryEngine {
  private readonly idList: readonly RouteId[];
  private readonly pathList: string[] = [];
  private readonly routeIdByPathIndex = new Map<string, RouteId>();
  private readonly segmentScope: Set<string>;

  constructor() {
    this.idList = Object.keys(APP_ROUTE_DEFINITIONS) as RouteId[];
    for (const id of this.idList) {
      const entry: SovereignRouteMeta = APP_ROUTE_DEFINITIONS[id];
      const variants = "aliases" in entry && entry.aliases ? [entry.path, ...entry.aliases] : [entry.path];
      for (const raw of variants) {
        const canonical = normalizeRoutePath(raw);
        this.pathList.push(canonical);
        if (!this.routeIdByPathIndex.has(canonical)) {
          this.routeIdByPathIndex.set(canonical, id);
        }
      }
    }
    this.segmentScope = new Set(this.pathList.map((p) => p.split("/")[1]));
  }

  get routeIds(): readonly RouteId[] {
    return this.idList;
  }

  get routePaths(): readonly string[] {
    return this.pathList;
  }

  hasSegment(segment: string): boolean {
    return this.segmentScope.has(segment);
  }

  resolveId(path: string): RouteId | undefined {
    return this.routeIdByPathIndex.get(path);
  }
}

const sovereignDirectory = new SovereignRouteDirectoryEngine();
export const APP_ROUTE_IDS = sovereignDirectory.routeIds as RouteId[];
export const APP_ROUTE_PATHS = sovereignDirectory.routePaths as string[];

const activePluginTabs = new Map<string, PluginTab>();
const suppressedPluginSlugs = new Set<string>();

function sanitizePluginSlug(tab: PluginTab): string | undefined {
  const slug = tab.slug;
  if (!slug) return undefined;
  if (sovereignDirectory.hasSegment(slug)) {
    if (!suppressedPluginSlugs.has(slug)) {
      suppressedPluginSlugs.add(slug);
      console.warn(`[zavorth] /${slug} is a native route; using /plugin.`);
    }
    return undefined;
  }
  return slug;
}

export function setPluginTabSlugs(tabs: readonly PluginTab[] = []): void {
  activePluginTabs.clear();
  for (const tab of tabs) {
    const slug = sanitizePluginSlug(tab);
    if (slug && !activePluginTabs.has(slug)) {
      activePluginTabs.set(slug, tab);
    }
  }
}

export function pluginSlugCandidate(pathname: string, basePath = ""): string | null {
  const norm = normalizeRoutePath(pathname);
  const base = normalizeRouteBasePath(basePath);
  const prefix = `${base}/`;
  if (!norm.startsWith(prefix)) return null;
  const slug = norm.slice(prefix.length);
  const isValid = slug.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
  return isValid && !sovereignDirectory.hasSegment(slug) ? slug : null;
}

export function pluginTabSlugFromPath(pathname: string, basePath = ""): PluginTab | null {
  const candidate = pluginSlugCandidate(pathname, basePath);
  return candidate ? activePluginTabs.get(candidate) ?? null : null;
}

export function pluginTabLocation(tab: PluginTab, basePath = ""): RouteLocation {
  const slug = sanitizePluginSlug(tab);
  return {
    pathname: slug ? `${normalizeRouteBasePath(basePath)}/${slug}` : pathForRoute("plugin", basePath),
    search: slug ? "" : `?${new URLSearchParams({ plugin: tab.pluginId, id: tab.id })}`,
    hash: "",
  };
}

export function canonicalPluginTabLocation(location: RouteLocation, basePath = ""): RouteLocation {
  if (normalizeRoutePath(location.pathname) !== pathForRoute("plugin", basePath)) {
    return location;
  }
  const query = new URLSearchParams(location.search);
  const tab = [...activePluginTabs.values()].find(
    (t) => t.pluginId === query.get("plugin") && t.id === query.get("id"),
  );
  if (!tab) return location;
  const forwarded = new URLSearchParams([...query].filter(([k]) => k.startsWith("p.")));
  return {
    ...pluginTabLocation(tab, basePath),
    search: forwarded.size ? `?${forwarded}` : "",
    hash: location.hash,
  };
}

export function isRouteId(routeId: string): routeId is RouteId {
  return Object.hasOwn(APP_ROUTE_DEFINITIONS, routeId);
}

export function routePageSpec<Id extends RouteId>(
  routeId: Id,
): { id: Id; path: string; aliases?: readonly string[] } {
  return { id: routeId, ...APP_ROUTE_DEFINITIONS[routeId] };
}

export { normalizeRouteBasePath as normalizeBasePath };

export function pathForRoute(routeId: RouteId, basePath = ""): string {
  return `${normalizeRouteBasePath(basePath)}${APP_ROUTE_DEFINITIONS[routeId].path}`;
}

function extractPathSuffix(pathname: string, routeId: RouteId, basePath: string): string | null {
  const norm = normalizeRoutePath(pathname);
  const target = pathForRoute(routeId, basePath);
  if (norm === target) return "";
  const prefix = `${target}/`;
  return norm.startsWith(prefix) ? norm.slice(prefix.length) || null : null;
}

const SHORT_REF_REGEX = /(?:^|-)([0-9a-f]{8,32})$/u;

function isStrictProfileUuid(id: string): boolean {
  return id.length === 36 && SESSION_UUID_SUFFIX_RE.test(id);
}

export function activityPersonLocation(
  personId: string,
  basePath = "",
  label?: string,
  minimumRefLength = 12,
): { pathname: string; search: string; href: string } {
  const isUuid = isStrictProfileUuid(personId);
  const cleanSlug = takeGraphemes(normalizeAtHashSlug(label), 48).replace(/-+$/u, "");
  const descriptor = isUuid
    ? `${cleanSlug ? `${cleanSlug}-` : ""}${personId.replaceAll("-", "").slice(0, minimumRefLength).toLowerCase()}`
    : personId;
  let encoded = encodeURIComponent(
    isStrictProfileUuid(descriptor) ? `person-${descriptor}` : descriptor,
  ).replaceAll(".", "%2E");
  if (!isUuid) {
    encoded = encoded.replace(/-(?=[0-9a-f]{8,32}$)/u, "%2D");
  }
  const pathname = `${pathForRoute("activity", basePath)}/${encoded}`;
  return { pathname, search: "", href: pathname };
}

export function activityPersonFromPath(pathname: string, basePath = ""): string | null {
  const ref = extractPathSuffix(pathname, "activity", basePath);
  const decoded = decodeRouteToken(ref);
  if (!decoded?.trim() || decoded === "." || decoded === "..") return null;
  return isStrictProfileUuid(decoded) ? decoded : (ref?.match(SHORT_REF_REGEX)?.[1] ?? decoded);
}

export function pathForWorkboardBoard(boardId: string, basePath = ""): string {
  if (!isValidWorkboardBoardId(boardId)) {
    throw new Error("Invalid Workboard board id.");
  }
  return `${pathForRoute("workboard", basePath)}/${encodeURIComponent(boardId).replaceAll(".", "%2E")}`;
}

export function pathForAgentPanel(
  agentId: string,
  panel: AgentsPanel | null = null,
  basePath = "",
): string {
  if (!agentId || agentId.includes("/") || agentId === "." || agentId === "..") {
    throw new Error("Invalid agent id for a route path.");
  }
  const root = `${pathForRoute("agents", basePath)}/${encodeURIComponent(agentId).replaceAll(".", "%2E")}`;
  return panel ? `${root}/${panel}` : root;
}

export function agentRouteFromPath(pathname: string, basePath = ""): AgentRoutePath | null {
  const rawSuffix = extractPathSuffix(pathname, "agents", basePath);
  if (!rawSuffix) return null;
  const segments = rawSuffix.split("/");
  if (segments.length > 2 || !segments[0]) return null;
  const agentId = decodeRouteToken(segments[0]);
  if (!agentId || agentId.includes("/") || agentId === "." || agentId === "..") return null;
  const candidatePanel = segments[1] ?? null;
  const resolvedPanel = candidatePanel && isAgentsPanel(candidatePanel) ? candidatePanel : null;
  return {
    agentId,
    panel: resolvedPanel ?? DEFAULT_AGENT_PANEL,
    panelSegment: resolvedPanel,
    invalidPanel: candidatePanel !== null && resolvedPanel === null,
  };
}

export function pathForMemoryTab(tab: MemoryRouteTab, basePath = ""): string {
  const base = pathForRoute("memory", basePath);
  return tab === "overview" ? base : `${base}/${tab}`;
}

export function memoryTabFromPath(pathname: string, basePath = ""): MemoryRouteTab | null {
  const s = extractPathSuffix(pathname, "memory", basePath);
  if (s === "") return "overview";
  return s === "memories" || s === "dreams" || s === "settings" ? s : null;
}

function checkLegacyDiscovery(pathname: string, basePath = ""): boolean {
  return normalizeRoutePath(pathname) === `${pathForRoute("plugin-settings", basePath)}/discover`;
}

function validatePluginCatalogIdentifier(id: string): boolean {
  return /^[A-Za-z0-9_-]+$/u.test(id);
}

export function pathForPluginCatalogEntry(id: string, basePath = ""): string {
  if (!validatePluginCatalogIdentifier(id)) {
    throw new Error("Invalid plugin catalog id for a route path.");
  }
  return `${pathForRoute("plugins", basePath)}/${pluginCatalogRouteSuffix(id)}`;
}

export function pluginCatalogIdFromPath(pathname: string, basePath = ""): string | null {
  const suffix = extractPathSuffix(pathname, "plugins", basePath);
  return suffix ? pluginCatalogIdFromRouteSuffix(suffix) : null;
}

function validateCatalogPackageName(name: string): boolean {
  return /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u.test(name);
}

export function pathForTemplateCatalogEntry(packageName: string, basePath = ""): string {
  if (!validateCatalogPackageName(packageName)) {
    throw new Error("Invalid Template package name for a route path.");
  }
  return `${pathForRoute("templates", basePath)}/packages/${encodeURIComponent(packageName)}`;
}

export function templateCatalogPackageNameFromPath(pathname: string, basePath = ""): string | null {
  const tail = extractPathSuffix(pathname, "templates", basePath);
  if (tail?.startsWith("packages/")) {
    const pkg = decodeRouteToken(tail.slice("packages/".length));
    return pkg && validateCatalogPackageName(pkg) ? pkg : null;
  }
  return tail && /^[a-z0-9][a-z0-9._-]*$/u.test(tail) ? `@zavorth/${tail}` : null;
}

export function pathForPluginSettings(pluginId: string, basePath = ""): string {
  if (!pluginId || pluginId === "." || pluginId === "..") {
    throw new Error("Invalid plugin id for a route path.");
  }
  const cleanId = pluginId === "discover" ? "%64iscover" : encodeURIComponent(pluginId).replaceAll(".", "%2E");
  return `${pathForRoute("plugin-settings", basePath)}/${cleanId}`;
}

export function pluginSettingsIdFromPath(pathname: string, basePath = ""): string | null {
  const rawId = extractPathSuffix(pathname, "plugin-settings", basePath);
  if (rawId === "discover") return null;
  const decoded = decodeRouteToken(rawId);
  return decoded && decoded !== "." && decoded !== ".." ? decoded : null;
}

export function isSessionRouteId(routeId: string | null | undefined): routeId is BoardFace {
  return routeId === "chat" || routeId === "dashboard";
}

export function sessionRouteNamespaceFromPath(pathname: string, basePath = ""): BoardFace | null {
  const norm = normalizeRoutePath(pathname);
  const normBase = normalizeRouteBasePath(basePath);
  if (normBase && norm !== normBase && !norm.startsWith(`${normBase}/`)) {
    return null;
  }
  const rel = norm.slice(normBase.length);
  if (rel.startsWith("/chat/")) return "chat";
  if (rel.startsWith("/dashboard/")) return "dashboard";
  const share = matchControlUiCatalogSharePath({ pathname: norm, basePath: normBase });
  return share ? "chat" : null;
}

export function pathForTerminalSession(sessionId: string, basePath = ""): string {
  return `${pathForRoute("terminal", basePath)}/${encodeURIComponent(sessionId)}`;
}

function decodeRouteToken(token: string | null): string | null {
  if (!token || token.includes("/")) return null;
  try {
    return decodeURIComponent(token);
  } catch {
    return null;
  }
}

export function terminalSessionIdFromPath(pathname: string, basePath = ""): string | null {
  return decodeRouteToken(extractPathSuffix(pathname, "terminal", basePath))?.trim() || null;
}

export function workboardBoardIdFromPath(pathname: string, basePath = ""): string | null {
  const candidate = decodeRouteToken(extractPathSuffix(pathname, "workboard", basePath));
  return isValidWorkboardBoardId(candidate) ? candidate : null;
}

const DYNAMIC_ROUTE_PATH_PARAMS = {
  terminal: INTERNAL_TERMINAL_PATH_PARAM,
  plugin: INTERNAL_PLUGIN_PATH_PARAM,
  agents: INTERNAL_AGENT_PATH_PARAM,
  activity: INTERNAL_ACTIVITY_PATH_PARAM,
  workboard: INTERNAL_WORKBOARD_PATH_PARAM,
  memory: INTERNAL_MEMORY_PATH_PARAM,
  plugins: INTERNAL_PLUGINS_PATH_PARAM,
  templates: INTERNAL_TEMPLATES_PATH_PARAM,
  "plugin-settings": INTERNAL_PLUGIN_SETTINGS_PATH_PARAM,
  chat: INTERNAL_SESSION_PATH_PARAM,
  dashboard: INTERNAL_SESSION_PATH_PARAM,
} as const;

const GATEWAY_SHARED_ROUTE_IDS: ReadonlySet<RouteId> = new Set(["plugins", "plugin"]);
export const APP_ROUTE_OFFLINE_PREFIXES = APP_ROUTE_IDS.filter(
  (id) => !GATEWAY_SHARED_ROUTE_IDS.has(id) && Object.hasOwn(DYNAMIC_ROUTE_PATH_PARAMS, id),
).map((id) => `${pathForRoute(id)}/`);

const DYNAMIC_RESOLVER_TUPLES = [
  ["terminal", terminalSessionIdFromPath],
  ["plugin", pluginTabSlugFromPath],
  ["agents", agentRouteFromPath],
  ["activity", activityPersonFromPath],
  ["workboard", workboardBoardIdFromPath],
  ["memory", memoryTabFromPath],
  ["plugins", pluginCatalogIdFromPath],
  ["plugins", checkLegacyDiscovery],
  ["plugin-settings", pluginSettingsIdFromPath],
] as const;

function resolveDynamicRouteId(pathname: string, basePath = ""): keyof typeof DYNAMIC_ROUTE_PATH_PARAMS | null {
  if (templateCatalogPackageNameFromPath(pathname, basePath)) return "templates";
  for (const [id, matcher] of DYNAMIC_RESOLVER_TUPLES) {
    if (matcher(pathname, basePath)) return id;
  }
  return sessionRouteNamespaceFromPath(pathname, basePath);
}

export function dynamicRouteFromPath(pathname: string, basePath: string) {
  const id = pluginCatalogIdFromPath(pathname, basePath)
    ? "plugins"
    : templateCatalogPackageNameFromPath(pathname, basePath)
      ? "templates"
      : resolveDynamicRouteId(pathname, basePath);
  return id && !(id === "memory" && memoryTabFromPath(pathname, basePath) === "overview")
    ? ([id, DYNAMIC_ROUTE_PATH_PARAMS[id], pathname] as const)
    : null;
}

export function routeIdFromPath(pathname: string, basePath = ""): RouteId | null {
  const norm = normalizeRoutePath(pathname);
  const base = normalizeRouteBasePath(basePath);
  if (base && norm !== base && !norm.startsWith(`${base}/`)) {
    return null;
  }
  const rel = base ? norm.slice(base.length) || "/" : norm;
  if (pluginCatalogIdFromPath(norm, base)) return "plugins";
  if (templateCatalogPackageNameFromPath(norm, base)) return "templates";
  return sovereignDirectory.resolveId(rel.toLowerCase()) ?? resolveDynamicRouteId(norm, base);
}

function isNamespaceOwned(basePath: string): boolean {
  if (APP_ROUTE_PATHS.includes(basePath)) return true;
  const rootSegment = basePath.split("/").find(Boolean);
  return APP_ROUTE_PATHS.some((p) => p.startsWith(`/${rootSegment}/`));
}

export function inferBasePathFromPathname(pathname: string): string {
  const explicit = inferControlUiFocusBasePath(pathname);
  if (explicit !== null) return explicit;
  const norm = normalizeRoutePath(pathname);
  if (norm.toLowerCase().endsWith("/index.html")) {
    return normalizeRouteBasePath(norm.slice(0, -"/index.html".length));
  }
  if (norm === "/") return "";
  const parts = norm.split("/").filter(Boolean);
  for (let idx = 0; idx < parts.length; idx += 1) {
    const testPath = `/${parts.slice(idx).join("/")}`;
    const matchedStatic = sovereignDirectory.resolveId(testPath) ? testPath : undefined;
    const matchedDoc = Object.values(CONTROL_UI_DOCUMENT_ROUTE_PATHS).find(
      (doc) => testPath === doc || testPath.startsWith(`${doc}/`),
    );
    const matchedDyn = resolveDynamicRouteId(testPath);
    if (!matchedStatic && !matchedDoc && !matchedDyn) continue;
    const prev = parts[idx - 1];
    const candidatePath = matchedDoc ?? (matchedDyn ? APP_ROUTE_DEFINITIONS[matchedDyn].path : null);
    const targetSegment = (matchedStatic ?? candidatePath ?? "").split("/")[1];
    if (idx === 0 || prev === targetSegment) return "";
    const inferred = `/${parts.slice(0, idx).join("/")}`;
    return isNamespaceOwned(inferred) ? "" : inferred;
  }
  if (!pathname.trim().endsWith("/") || parts.length === 0) return "";
  const root = `/${parts.join("/")}`;
  return isNamespaceOwned(root) ? "" : root;
}

export function locationForRoute(routeId: RouteId, basePath: string): RouteLocation {
  return {
    pathname: pathForRoute(routeId, basePath),
    search: "",
    hash: "",
  };
}

export function restoreBridgedRouteLocation(
  location: RouteLocation,
  pathParam: string,
): RouteLocation {
  const query = new URLSearchParams(location.search);
  const target = query.get(pathParam) ?? location.pathname;
  query.delete(pathParam);
  const searchStr = query.toString();
  return {
    pathname: target,
    search: searchStr ? `?${searchStr}` : "",
    hash: location.hash,
  };
}

export function sameRouteLocation(
  left: RouteLocation | undefined,
  right: RouteLocation | undefined,
): boolean {
  return (
    left?.pathname === right?.pathname &&
    left?.search === right?.search &&
    left?.hash === right?.hash
  );
}
