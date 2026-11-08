import type {
  SkillsDetailResult,
  SkillsSecurityVerdictsResult,
  SkillsSkillCardResult,
} from "@zavorth/gateway-protocol";
import { readZavorthHubTrustErrorDetails } from "../../../../packages/gateway-protocol/src/zavorthhub-trust-error-details.js";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import type {
  AgentsListResult,
  SkillZavorthHubLink,
  SkillStatusEntry,
  SkillStatusReport,
} from "../../api/types.ts";
import { i18n } from "../../i18n/lib/translate.ts";
import { registerSkillsBrowserEnglish } from "../../i18n/locales/en-skills-browser.ts";
import {
  createConfigMutationRunner,
  type ConfigMutationOwner,
} from "../config/config-mutation-runner.ts";
import { formatUiError, formatUiExternalText } from "../format-error.ts";
import { registerEnglishCatalog } from "../reactive/i18n.ts";
import type { ZavorthHubSearchResult } from "./zavorthhub-search.ts";
import { loadSkillStatusReport } from "./status-report.ts";

registerEnglishCatalog(registerSkillsBrowserEnglish);

export type ZavorthHubSkillDetail = SkillsDetailResult;
export type ZavorthHubSkillSecurityVerdict = SkillsSecurityVerdictsResult["items"][number];

type SkillsReadResult<T> = { value: T; error: string | null };
type SkillsRead<T> = { completion: Promise<SkillsReadResult<T>> };
const readRetirements = new WeakMap<object, () => void>();

function createSkillsRead<T>(retiredValue: T) {
  const { promise, resolve } = Promise.withResolvers<SkillsReadResult<T>>();
  const read: SkillsRead<T> = { completion: promise };
  const finish = (result: SkillsReadResult<T>) => {
    readRetirements.delete(read);
    resolve(result);
  };
  readRetirements.set(read, () => finish({ value: retiredValue, error: null }));
  return { read, finish };
}

function retireSkillsRead(read: SkillsRead<unknown> | null | undefined) {
  if (read) {
    readRetirements.get(read)?.();
  }
}

export function retireSkillsReads(state: SkillsState) {
  // Release presentation before publishing a new scope, even if transport stays pending.
  retireSkillsRead(state.skillsRead);
  retireSkillsRead(state.zavorthhubVerdictsRead);
  Object.values(state.skillCardReads).forEach(retireSkillsRead);
  state.skillsRead = null;
  state.zavorthhubVerdictsRead = null;
  state.skillCardReads = {};
  activeSkillCardReads.get(state)?.clear();
  activeSkillCardReads.delete(state);
}

type SkillCardRead = SkillsRead<string | undefined> & { cacheKey: string };
type ActiveSkillCardRead = SkillCardRead & {
  client: GatewayBrowserClient;
  agentId: string | null;
  agentRevision: number;
};
const activeSkillCardReads = new WeakMap<SkillsState, Map<string, ActiveSkillCardRead>>();

const runSkillConfigMutation = createConfigMutationRunner(
  "Connection changed before the skill update started.",
);

export type SkillsState = {
  client: GatewayBrowserClient | null;
  connected: boolean;
  runtimeConfig: ConfigMutationOwner;
  skillsAgentId: string | null;
  skillsAgentRevision: number;
  skillsLoading: boolean;
  skillsReport: SkillStatusReport | null;
  skillsRead: SkillsRead<SkillStatusReport | null> | null;
  skillsError: string | null;
  skillOperation: SkillOperation;
  skillEdits: Record<string, string>;
  skillMessages: Record<string, SkillMessage>;
  zavorthhubSearchResults: ZavorthHubSearchResult[] | null;
  zavorthhubIconUrls: Record<string, string>;
  zavorthhubDetail: ZavorthHubSkillDetail | null;
  zavorthhubDetailRef: string | null;
  zavorthhubDetailError: string | null;
  zavorthhubInstallMessage: {
    ref: string;
    kind: "success" | "error";
    text: string;
  } | null;
  zavorthhubVerdicts: Record<string, ZavorthHubSkillSecurityVerdict>;
  zavorthhubVerdictsRead: SkillsRead<Record<string, ZavorthHubSkillSecurityVerdict>> | null;
  zavorthhubVerdictsError: string | null;
  skillCardContents: Record<string, string>;
  skillCardContentKeys: Record<string, string>;
  skillCardErrors: Record<string, string>;
  skillCardReads: Record<string, SkillCardRead>;
};

export type SkillOperation =
  | { kind: "refresh" }
  | { kind: "skill"; skillKey: string }
  | { kind: "zavorthhub"; ref: string }
  | null;

type ActiveSkillOperation = Exclude<SkillOperation, null>;

function ownsSkillOperation(
  state: SkillsState,
  client: GatewayBrowserClient,
  operation: ActiveSkillOperation,
): boolean {
  return state.connected && state.client === client && state.skillOperation === operation;
}

function releaseSkillOperation(state: SkillsState, operation: ActiveSkillOperation) {
  // Agent/source changes can outlive an owner request; identity keeps stale
  // cleanup from releasing a newer connection's operation.
  if (state.skillOperation === operation) {
    state.skillOperation = null;
  }
}

type SkillMessage = {
  kind: "success" | "error";
  message: string;
};

function setSkillMessage(state: SkillsState, key: string, message: SkillMessage) {
  if (!key.trim()) {
    return;
  }
  state.skillMessages = { ...state.skillMessages, [key]: message };
}

function getZavorthHubTrustDetailsFromError(err: unknown) {
  if (!err || typeof err !== "object" || !("details" in err)) {
    return undefined;
  }
  return readZavorthHubTrustErrorDetails(err.details);
}

const formatZavorthHubInstallMessage = (message: string, warning?: string): string =>
  warning ? `${message}\n\n${warning}` : message;

export function zavorthhubVerdictKey(target: {
  registry: string;
  slug: string;
  ownerHandle?: string;
  version: string;
}): string {
  return `${target.registry}\0${target.ownerHandle ?? ""}\0${target.slug}\0${target.version}`;
}

function isValidZavorthHubLink(
  link: SkillZavorthHubLink | undefined,
): link is Extract<SkillZavorthHubLink, { status: "linked"; valid: true }> {
  return Boolean(link && link.status === "linked" && link.valid);
}

function skillCardCacheKey(skill: SkillStatusEntry): string | undefined {
  if (!skill.skillCard?.present) {
    return undefined;
  }
  const installedVersion = isValidZavorthHubLink(skill.zavorthhub) ? skill.zavorthhub.installedVersion : "";
  return `${skill.skillCard.path}\0${skill.skillCard.sizeBytes}\0${installedVersion}`;
}

function currentSkillCardCacheKey(state: SkillsState, skillKey: string): string | undefined {
  const skill = state.skillsReport?.skills.find((entry) => entry.skillKey === skillKey);
  return skill ? skillCardCacheKey(skill) : undefined;
}

function stateSkillsAgentParams(state: Pick<SkillsState, "skillsAgentId">): { agentId?: string } {
  const agentId = state.skillsAgentId?.trim();
  return agentId ? { agentId } : {};
}

function captureSkillsAgentScope(
  state: Pick<SkillsState, "skillsAgentId" | "skillsAgentRevision">,
): () => boolean {
  const { skillsAgentId, skillsAgentRevision } = state;
  return () =>
    state.skillsAgentId === skillsAgentId && state.skillsAgentRevision === skillsAgentRevision;
}

export function setSkillsAgentId(
  state: SkillsState,
  agentId: string | null,
  beforeRetarget?: () => void,
) {
  const nextAgentId = agentId?.trim() || null;
  if (state.skillsAgentId === nextAgentId) {
    return;
  }
  beforeRetarget?.();
  retireSkillsReads(state);
  state.skillsAgentId = nextAgentId;
  state.skillsAgentRevision++;
  state.skillsLoading = false;
  state.skillsReport = null;
  state.skillsError = null;
  state.skillEdits = {};
  state.skillMessages = {};
  state.zavorthhubInstallMessage = null;
  state.zavorthhubVerdicts = {};
  state.zavorthhubVerdictsError = null;
  state.skillCardContents = {};
  state.skillCardContentKeys = {};
  state.skillCardErrors = {};
}

export function reconcileSkillsAgentId(
  state: SkillsState,
  agentsList: AgentsListResult | null | undefined,
  beforeRetarget?: () => void,
) {
  if (!agentsList) {
    return;
  }
  const selectedAgentId = agentsList.agents.some((agent) => agent.id === state.skillsAgentId)
    ? state.skillsAgentId
    : agentsList.agents.some((agent) => agent.id === agentsList.defaultId)
      ? agentsList.defaultId
      : null;
  setSkillsAgentId(state, selectedAgentId, beforeRetarget);
}

export async function loadSkills(
  state: SkillsState,
  options?: {
    clearMessages?: boolean;
    operation?: Exclude<SkillOperation, null>;
  },
) {
  const client = state.client;
  const agentId = state.skillsAgentId?.trim();
  if (
    !client ||
    !agentId ||
    !state.connected ||
    state.skillsLoading ||
    (state.skillOperation && state.skillOperation !== options?.operation)
  ) {
    return;
  }
  if (options?.clearMessages && Object.keys(state.skillMessages).length > 0) {
    state.skillMessages = {};
  }
  const isCurrentAgent = captureSkillsAgentScope(state);
  const ownsLoad = () =>
    state.client === client &&
    isCurrentAgent() &&
    state.skillsRead === read &&
    (!options?.operation || state.skillOperation === options.operation);
  const isCurrent = () => state.connected && ownsLoad();
  retireSkillsRead(state.skillsRead);
  const { read, finish } = createSkillsRead(state.skillsReport);
  state.skillsRead = read;
  state.skillsLoading = true;
  state.skillsError = null;
  try {
    const res = await loadSkillStatusReport(client, agentId);
    if (!isCurrent()) {
      return;
    }
    if (res && Array.isArray(res.skills)) {
      acceptSkillsReport(state, res);
    }
  } catch (err) {
    if (!isCurrent()) {
      return;
    }
    state.skillsError = formatUiError(err);
  } finally {
    // A transient disconnect invalidates the result, not this invocation's
    // loading ownership. Source/scope identity still protects newer loads.
    if (ownsLoad()) {
      state.skillsLoading = false;
    }
    finish({
      value: isCurrent() ? state.skillsReport : null,
      error: isCurrent() ? state.skillsError : null,
    });
  }
}

export function acceptSkillsReport(state: SkillsState, report: SkillStatusReport) {
  state.skillsReport = report;
  const result = state.zavorthhubInstallMessage;
  if (
    result?.kind === "success" &&
    !report.skills.some(
      ({ zavorthhub }) =>
        isValidZavorthHubLink(zavorthhub) &&
        (zavorthhub.requestedReference === result.ref ||
          zavorthhub.slug === result.ref ||
          `@${zavorthhub.ownerHandle}/${zavorthhub.slug}` === result.ref),
    )
  ) {
    // A later inventory can disprove an earlier successful install, including after removal.
    state.zavorthhubInstallMessage = null;
  }
  pruneSkillCardState(state, report);
  void loadZavorthHubSecurityVerdicts(state, report);
}

/**
 * skills.update answers before the Gateway reloads its config, so the status read behind a
 * toggle can predate it. The Gateway sends skills.changed once it caught up. A change that
 * arrives while a read or write is running is replayed when that work settles.
 */
export function createSkillsChangeReloader(state: SkillsState) {
  let queued = false;
  const reload = () => {
    if (!state.connected || state.skillsLoading || state.skillOperation) {
      queued = true;
      return;
    }
    queued = false;
    void loadSkills(state);
  };
  return {
    onEvent: (event: { event: string }) => {
      if (event.event === "skills.changed") {
        reload();
      }
    },
    onStateChange: () => {
      if (queued) {
        reload();
      }
    },
  };
}

export async function refreshSkills(state: SkillsState, loadAgents: () => Promise<void>) {
  const client = state.client;
  if (!client || !state.connected || state.skillsLoading || state.skillOperation) {
    return;
  }
  const operation = { kind: "refresh" } as const;
  // Reserve one operation across both awaits so a second refresh or write
  // cannot enter while agent discovery is still pending.
  state.skillOperation = operation;
  try {
    await loadAgents();
    if (!ownsSkillOperation(state, client, operation)) {
      return;
    }
    const isCurrentAgent = captureSkillsAgentScope(state);
    await loadSkills(state, { clearMessages: true, operation });
    if (ownsSkillOperation(state, client, operation) && !isCurrentAgent()) {
      await loadSkills(state, { operation });
    }
  } finally {
    releaseSkillOperation(state, operation);
  }
}

function pruneSkillCardState(state: SkillsState, report: SkillStatusReport) {
  const cacheKeys = new Map(
    report.skills
      .map((skill) => [skill.skillKey, skillCardCacheKey(skill)] as const)
      .filter((entry): entry is readonly [string, string] => entry[1] !== undefined),
  );
  state.skillCardContents = Object.fromEntries(
    Object.entries(state.skillCardContents).filter(
      ([key]) => state.skillCardContentKeys[key] === cacheKeys.get(key),
    ),
  );
  state.skillCardContentKeys = Object.fromEntries(
    Object.entries(state.skillCardContentKeys).filter(
      ([key, value]) => value === cacheKeys.get(key),
    ),
  );
  state.skillCardErrors = Object.fromEntries(
    Object.entries(state.skillCardErrors).filter(([key]) => cacheKeys.has(key)),
  );
  state.skillCardReads = Object.fromEntries(
    Object.entries(state.skillCardReads).filter(([key, read]) => {
      if (read.cacheKey === cacheKeys.get(key)) {
        return true;
      }
      retireSkillsRead(read);
      return false;
    }),
  );
}

export async function loadSkillCard(state: SkillsState, skillKey: string) {
  const client = state.client;
  if (
    !client ||
    !state.connected ||
    (state.skillCardContents[skillKey] !== undefined &&
      state.skillCardContentKeys[skillKey] === currentSkillCardCacheKey(state, skillKey))
  ) {
    return;
  }
  const cacheKey = currentSkillCardCacheKey(state, skillKey);
  if (!cacheKey) {
    return;
  }
  let active = activeSkillCardReads.get(state);
  if (!active) {
    active = new Map();
    activeSkillCardReads.set(state, active);
  }
  const previous = active.get(skillKey);
  if (
    previous?.client === client &&
    previous.agentId === state.skillsAgentId &&
    previous.agentRevision === state.skillsAgentRevision &&
    previous.cacheKey === cacheKey
  ) {
    await previous.completion;
    return;
  }
  retireSkillsRead(previous);
  const receipt = createSkillsRead(state.skillCardContents[skillKey]);
  const read = Object.assign(receipt.read, {
    client,
    agentId: state.skillsAgentId,
    agentRevision: state.skillsAgentRevision,
    cacheKey,
  });
  active.set(skillKey, read);
  state.skillCardReads = { ...state.skillCardReads, [skillKey]: read };
  const isCurrentAgent = captureSkillsAgentScope(state);
  const isCurrent = () =>
    state.connected &&
    state.client === client &&
    isCurrentAgent() &&
    active.get(skillKey) === read &&
    currentSkillCardCacheKey(state, skillKey) === cacheKey;
  const requestParams = { ...stateSkillsAgentParams(state), skillKey };
  const { [skillKey]: _previousError, ...nextErrors } = state.skillCardErrors;
  state.skillCardErrors = nextErrors;
  try {
    const response = await client.request<SkillsSkillCardResult>("skills.skillCard", requestParams);
    if (isCurrent() && response?.skillKey === skillKey && typeof response.content === "string") {
      state.skillCardContents = { ...state.skillCardContents, [skillKey]: response.content };
      state.skillCardContentKeys = { ...state.skillCardContentKeys, [skillKey]: cacheKey };
    }
  } catch (err) {
    if (isCurrent()) {
      state.skillCardErrors = {
        ...state.skillCardErrors,
        [skillKey]: formatUiError(err),
      };
    }
  } finally {
    receipt.finish({
      value: isCurrent() ? state.skillCardContents[skillKey] : undefined,
      error: isCurrent() ? (state.skillCardErrors[skillKey] ?? null) : null,
    });
    if (active.get(skillKey) === read) {
      active.delete(skillKey);
    }
  }
}

async function loadZavorthHubSecurityVerdicts(state: SkillsState, report: SkillStatusReport) {
  const client = state.client;
  const isCurrentAgent = captureSkillsAgentScope(state);
  retireSkillsRead(state.zavorthhubVerdictsRead);
  if (
    !client ||
    !state.connected ||
    !report.skills.some((skill) => isValidZavorthHubLink(skill.zavorthhub))
  ) {
    state.zavorthhubVerdicts = {};
    state.zavorthhubVerdictsRead = null;
    state.zavorthhubVerdictsError = null;
    return;
  }
  const { read, finish } = createSkillsRead(state.zavorthhubVerdicts);
  state.zavorthhubVerdictsRead = read;
  const isCurrent = () =>
    state.connected &&
    state.client === client &&
    isCurrentAgent() &&
    state.zavorthhubVerdictsRead === read;
  state.zavorthhubVerdictsError = null;
  try {
    const response = await client.request<SkillsSecurityVerdictsResult>(
      "skills.securityVerdicts",
      stateSkillsAgentParams(state),
    );
    if (!isCurrent()) {
      return;
    }
    state.zavorthhubVerdicts = Object.fromEntries(
      (response?.items ?? []).map((item) => [
        zavorthhubVerdictKey({
          registry: item.registry,
          slug: item.requestedSlug,
          ownerHandle: item.requestedOwnerHandle,
          version: item.requestedVersion,
        }),
        item,
      ]),
    );
  } catch (err) {
    if (!isCurrent()) {
      return;
    }
    state.zavorthhubVerdicts = {};
    state.zavorthhubVerdictsError = formatUiError(err);
  } finally {
    finish({
      value: isCurrent() ? state.zavorthhubVerdicts : {},
      error: isCurrent() ? state.zavorthhubVerdictsError : null,
    });
  }
}

export function updateSkillEdit(state: SkillsState, skillKey: string, value: string) {
  if (state.skillOperation || state.skillsLoading) {
    return;
  }
  state.skillEdits = { ...state.skillEdits, [skillKey]: value };
}

async function runSkillMutation(
  state: SkillsState,
  operation: Exclude<ActiveSkillOperation, { kind: "refresh" }>,
  run: (client: GatewayBrowserClient) => Promise<SkillMessage>,
) {
  const client = state.client;
  if (!client || !state.connected || state.skillsLoading || state.skillOperation) {
    return;
  }
  const isCurrentAgent = captureSkillsAgentScope(state);
  const isCurrent = () => ownsSkillOperation(state, client, operation) && isCurrentAgent();
  // All writes share one owner: overlapping refreshes can otherwise publish
  // a stale snapshot after both Gateway mutations have already succeeded.
  state.skillOperation = operation;
  if (operation.kind === "skill") {
    state.skillsError = null;
  } else {
    state.zavorthhubInstallMessage = null;
  }
  try {
    const message = await run(client);
    if (!isCurrent()) {
      return;
    }
    await loadSkills(state, { operation });
    if (!isCurrent()) {
      return;
    }
    if (operation.kind === "skill") {
      setSkillMessage(state, operation.skillKey, message);
    } else {
      state.zavorthhubInstallMessage = {
        ref: operation.ref,
        kind: message.kind,
        text: message.message,
      };
    }
  } catch (err) {
    if (!isCurrent()) {
      return;
    }
    const message = formatUiError(err);
    if (operation.kind === "skill") {
      state.skillsError = message;
      setSkillMessage(state, operation.skillKey, { kind: "error", message });
    } else {
      const trustDetails = getZavorthHubTrustDetailsFromError(err);
      state.zavorthhubInstallMessage = {
        ref: operation.ref,
        kind: "error",
        text: formatZavorthHubInstallMessage(message, trustDetails?.warning),
      };
    }
  } finally {
    if (ownsSkillOperation(state, client, operation) && !isCurrentAgent()) {
      await loadSkills(state, { operation });
    }
    releaseSkillOperation(state, operation);
  }
}

export async function updateSkillEnabled(
  state: SkillsState,
  skillKey: string,
  enabled: boolean,
  canDispatch: () => boolean = () => true,
) {
  await runSkillConfigUpdate(
    state,
    skillKey,
    { enabled },
    i18n.t(enabled ? "skillsPage.skillEnabled" : "skillsPage.skillDisabled"),
    canDispatch,
  );
}

async function runSkillConfigUpdate(
  state: SkillsState,
  skillKey: string,
  patch: { enabled: boolean } | { apiKey: string },
  message: string,
  canDispatch: () => boolean,
) {
  await runSkillMutation(state, { kind: "skill", skillKey }, async (client) => {
    const configPatch = { skillKey, ...patch };
    // Settings autosave and skills.update persist the same config; one owner
    // prevents a pending draft from restoring an older skill credential/toggle.
    const { refreshError } = await runSkillConfigMutation(
      state.runtimeConfig,
      client,
      (current) => current.request("skills.update", configPatch),
      { canDispatch, dispatchError: "Access changed before the skill update started." },
    );
    return { kind: "success", message: refreshError ? `${message}\n${refreshError}` : message };
  });
}

export async function saveSkillApiKey(
  state: SkillsState,
  skillKey: string,
  canDispatch: () => boolean = () => true,
) {
  // Blank skills.update API keys clear credentials; this UI only replaces them.
  const apiKey = state.skillEdits[skillKey]?.trim();
  if (!apiKey) {
    return;
  }
  await runSkillConfigUpdate(
    state,
    skillKey,
    { apiKey },
    `API key saved — stored in zavorth.json (skills.entries.${skillKey})`,
    canDispatch,
  );
}

export async function installSkill(
  state: SkillsState,
  skillKey: string,
  name: string,
  installId: string,
  dangerouslyForceUnsafeInstall = false,
) {
  await runSkillMutation(state, { kind: "skill", skillKey }, async (client) => {
    const result = await client.request<{ message?: string }>("skills.install", {
      ...stateSkillsAgentParams(state),
      name,
      installId,
      dangerouslyForceUnsafeInstall,
    });
    return {
      kind: "success",
      message: formatUiExternalText(result?.message, "Installed"),
    };
  });
}

export async function loadZavorthHubDetail(state: SkillsState, ref: string) {
  if (!state.client || !state.connected) {
    return;
  }
  const client = state.client;
  const isCurrentAgent = captureSkillsAgentScope(state);
  state.zavorthhubDetailRef = ref;
  state.zavorthhubDetailError = null;
  state.zavorthhubDetail = null;
  const isCurrent = () =>
    state.connected &&
    state.client === client &&
    ref === state.zavorthhubDetailRef &&
    isCurrentAgent();
  try {
    const res = await client.request<ZavorthHubSkillDetail>("skills.detail", { slug: ref });
    if (!isCurrent()) {
      return;
    }
    state.zavorthhubDetail = res ?? null;
  } catch (err) {
    if (!isCurrent()) {
      return;
    }
    state.zavorthhubDetailError = formatUiError(err);
  }
}

export function closeZavorthHubDetail(state: SkillsState) {
  state.zavorthhubDetailRef = null;
  state.zavorthhubDetail = null;
  state.zavorthhubDetailError = null;
}

export async function installFromZavorthHub(state: SkillsState, ref: string, version?: string) {
  await runSkillMutation(state, { kind: "zavorthhub", ref }, async (client) => {
    const result = await client.request<{ message?: string; warning?: string }>("skills.install", {
      ...stateSkillsAgentParams(state),
      source: "zavorthhub",
      slug: ref,
      ...(version ? { version } : {}),
    });
    return {
      kind: "success",
      message: formatZavorthHubInstallMessage(
        formatUiExternalText(result?.message, i18n.t("skillsPage.installedRef", { ref })),
        result?.warning ? formatUiExternalText(result.warning) : undefined,
      ),
    };
  });
}
