import {
  buildAgentSecurityInventory,
  validateAgentSecurityInventory,
  type AgentSecurityInventoryEntry,
} from './AgentSecurityInventory.js';

export const SECURITY_SURFACE_FAMILIES = [
  'http',
  'websocket',
  'channel',
  'ipc',
  'native-tool',
  'protected-job',
] as const;

export type SecuritySurfaceFamily = (typeof SECURITY_SURFACE_FAMILIES)[number];

export const SECURITY_SURFACE_COMPLETENESS_VALUES = [
  'closed',
  'partial',
  'dynamic',
] as const;

export type SecuritySurfaceCompleteness =
  (typeof SECURITY_SURFACE_COMPLETENESS_VALUES)[number];

export const SECURITY_SURFACE_ACCESS_CLASSIFICATIONS = [
  'public',
  'protected',
] as const;

export type SecuritySurfaceAccessClassification =
  (typeof SECURITY_SURFACE_ACCESS_CLASSIFICATIONS)[number];

export type SecuritySurfaceIdentifierKind = 'static' | 'runtime' | 'dynamic';

export type SecuritySurfaceEvidenceReference = {
  readonly authorityId: string;
  readonly locator: string;
};

export type SecuritySurfaceGuard = {
  readonly kind: string;
  readonly reference: string;
};

export type SecuritySurfaceJustifiedAbsence = {
  readonly reason: string;
  readonly evidenceReferences: readonly SecuritySurfaceEvidenceReference[];
};

export type SecuritySurfaceSourceAuthority = {
  readonly authorityId: string;
  readonly reference: string;
};

export type SecuritySurfaceSourceEntry = {
  /** The identifier exactly as published by the canonical authority. */
  readonly canonicalIdentifier: string;
  readonly accessClassification: SecuritySurfaceAccessClassification;
  readonly identifierKind: SecuritySurfaceIdentifierKind;
  readonly evidenceReferences: readonly SecuritySurfaceEvidenceReference[];
  readonly guards?: readonly SecuritySurfaceGuard[];
  readonly justifiedAbsence?: SecuritySurfaceJustifiedAbsence;
  /** Optional locator for the exact authority record. */
  readonly authorityReference?: string;
};

export type SecuritySurfaceSourceSnapshot = {
  readonly family: SecuritySurfaceFamily;
  readonly authority: SecuritySurfaceSourceAuthority;
  readonly completeness: SecuritySurfaceCompleteness;
  readonly completenessReason?: string;
  readonly entries: readonly SecuritySurfaceSourceEntry[];
};

export type SecuritySurfaceScopedSourceResolution = {
  readonly scopeId: string;
  readonly completeness: SecuritySurfaceCompleteness;
  readonly entry: SecuritySurfaceSourceEntry;
};

export type SecuritySurfaceScopedResolutionRequest = {
  readonly family: SecuritySurfaceFamily;
  readonly canonicalIdentifier: string;
  readonly scopeId: string;
};

/**
 * A port to the canonical owner of one surface family.
 *
 * The source port owns the identifiers and their security metadata. The
 * inventory only projects that data; it never creates a second identifier
 * namespace.
 */
export interface CanonicalSecuritySurfaceSourcePort {
  readonly family: SecuritySurfaceFamily;
  readSnapshot(): SecuritySurfaceSourceSnapshot;
  /**
   * Optional exact lookup for a closed scope inside a partial/dynamic family.
   * The authority, not the caller, must attest that the scope is closed.
   */
  resolveScoped?(
    request: SecuritySurfaceScopedResolutionRequest,
  ): SecuritySurfaceScopedSourceResolution | null | undefined;
}

export type SecuritySurfaceCanonicalSourcePortMap = Partial<
  Record<SecuritySurfaceFamily, CanonicalSecuritySurfaceSourcePort>
>;

export type SecuritySurfaceInventoryOptions = {
  readonly sources?:
    | readonly CanonicalSecuritySurfaceSourcePort[]
    | SecuritySurfaceCanonicalSourcePortMap;
};

export type SecuritySurfaceCanonicalAuthorityReference = {
  readonly authorityId: string;
  readonly reference: string;
  readonly family: SecuritySurfaceFamily;
  readonly canonicalIdentifier: string;
};

export type SecuritySurfaceEntry = {
  readonly family: SecuritySurfaceFamily;
  readonly canonicalIdentifier: string;
  readonly identifierKind: SecuritySurfaceIdentifierKind;
  readonly canonicalAuthorityReference: SecuritySurfaceCanonicalAuthorityReference;
  readonly evidenceReferences: readonly SecuritySurfaceEvidenceReference[];
  readonly accessClassification: SecuritySurfaceAccessClassification;
  readonly guards: readonly SecuritySurfaceGuard[];
  readonly justifiedAbsence?: SecuritySurfaceJustifiedAbsence;
};

export type SecuritySurfaceTypedCounts = {
  readonly static: number;
  readonly runtime: number;
  readonly dynamic: number;
};

export type SecuritySurfaceFamilySnapshot = {
  readonly family: SecuritySurfaceFamily;
  readonly completeness: SecuritySurfaceCompleteness;
  readonly completenessReason?: string;
  readonly authority: SecuritySurfaceSourceAuthority | null;
  readonly canonicalIdentifiers: readonly string[];
  readonly entries: readonly SecuritySurfaceEntry[];
  readonly counts: SecuritySurfaceTypedCounts;
};

export type SecuritySurfaceFamilyStatus = {
  readonly family: SecuritySurfaceFamily;
  readonly completeness: SecuritySurfaceCompleteness;
  readonly completenessReason?: string;
  readonly authority: SecuritySurfaceSourceAuthority | null;
  readonly counts: SecuritySurfaceTypedCounts;
};

export type SecuritySurfaceResolutionOptions = {
  readonly scopeId?: string;
};

export type SecuritySurfaceInventoryErrorCode =
  | 'INVALID_AUTHORITY'
  | 'DUPLICATE_AUTHORITY'
  | 'INVALID_NATIVE_TOOL_AUTHORITY'
  | 'UNKNOWN_IDENTIFIER'
  | 'AMBIGUOUS_IDENTIFIER'
  | 'INCOMPLETE_FAMILY'
  | 'SCOPED_LOOKUP_UNAVAILABLE'
  | 'INVALID_SCOPE';

export class SecuritySurfaceInventoryError extends Error {
  public readonly code: SecuritySurfaceInventoryErrorCode;
  public readonly family?: SecuritySurfaceFamily;
  public readonly canonicalIdentifier?: string;
  public readonly scopeId?: string;

  public constructor(
    code: SecuritySurfaceInventoryErrorCode,
    message: string,
    details: {
      readonly family?: SecuritySurfaceFamily;
      readonly canonicalIdentifier?: string;
      readonly scopeId?: string;
    } = {},
  ) {
    super(`[SecuritySurfaceInventory] ${message}`);
    this.name = 'SecuritySurfaceInventoryError';
    this.code = code;
    this.family = details.family;
    this.canonicalIdentifier = details.canonicalIdentifier;
    this.scopeId = details.scopeId;
  }
}

const NATIVE_TOOL_AUTHORITY_ID = 'agent-security-inventory';
const NATIVE_TOOL_AUTHORITY_REFERENCE = 'src/domain/security/AgentSecurityInventory.ts';

function isSecuritySurfaceFamily(value: unknown): value is SecuritySurfaceFamily {
  return (
    typeof value === 'string' &&
    (SECURITY_SURFACE_FAMILIES as readonly string[]).includes(value)
  );
}

function isSecuritySurfaceCompleteness(
  value: unknown,
): value is SecuritySurfaceCompleteness {
  return (
    typeof value === 'string' &&
    (SECURITY_SURFACE_COMPLETENESS_VALUES as readonly string[]).includes(value)
  );
}

function isSecuritySurfaceAccessClassification(
  value: unknown,
): value is SecuritySurfaceAccessClassification {
  return (
    typeof value === 'string' &&
    (SECURITY_SURFACE_ACCESS_CLASSIFICATIONS as readonly string[]).includes(value)
  );
}

function isSecuritySurfaceIdentifierKind(
  value: unknown,
): value is SecuritySurfaceIdentifierKind {
  return value === 'static' || value === 'runtime' || value === 'dynamic';
}

function requireNonBlank(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `${label} must be a non-blank string.`,
    );
  }
}

function cloneEvidenceReference(
  evidence: SecuritySurfaceEvidenceReference,
): SecuritySurfaceEvidenceReference {
  requireNonBlank(evidence?.authorityId, 'Evidence authorityId');
  requireNonBlank(evidence?.locator, 'Evidence locator');
  return {
    authorityId: evidence.authorityId,
    locator: evidence.locator,
  };
}

function cloneGuard(guard: SecuritySurfaceGuard): SecuritySurfaceGuard {
  requireNonBlank(guard?.kind, 'Guard kind');
  requireNonBlank(guard?.reference, 'Guard reference');
  return {
    kind: guard.kind,
    reference: guard.reference,
  };
}

function cloneJustifiedAbsence(
  absence: SecuritySurfaceJustifiedAbsence,
): SecuritySurfaceJustifiedAbsence {
  requireNonBlank(absence?.reason, 'Justified absence reason');
  if (!Array.isArray(absence.evidenceReferences) || absence.evidenceReferences.length === 0) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      'A justified absence must include at least one evidence reference.',
    );
  }
  return {
    reason: absence.reason,
    evidenceReferences: absence.evidenceReferences.map(cloneEvidenceReference),
  };
}

function cloneSourceAuthority(
  authority: SecuritySurfaceSourceAuthority,
): SecuritySurfaceSourceAuthority {
  requireNonBlank(authority?.authorityId, 'Authority id');
  requireNonBlank(authority?.reference, 'Authority reference');
  return {
    authorityId: authority.authorityId,
    reference: authority.reference,
  };
}

function projectSourceEntry(
  family: SecuritySurfaceFamily,
  authority: SecuritySurfaceSourceAuthority,
  sourceEntry: SecuritySurfaceSourceEntry,
): SecuritySurfaceEntry {
  requireNonBlank(sourceEntry?.canonicalIdentifier, 'Canonical identifier');
  if (!isSecuritySurfaceAccessClassification(sourceEntry.accessClassification)) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `Canonical identifier "${sourceEntry.canonicalIdentifier}" must declare an explicit public or protected classification.`,
      { family, canonicalIdentifier: sourceEntry.canonicalIdentifier },
    );
  }
  if (!isSecuritySurfaceIdentifierKind(sourceEntry.identifierKind)) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `Canonical identifier "${sourceEntry.canonicalIdentifier}" must declare a static, runtime, or dynamic identifier kind.`,
      { family, canonicalIdentifier: sourceEntry.canonicalIdentifier },
    );
  }
  if (!Array.isArray(sourceEntry.evidenceReferences) || sourceEntry.evidenceReferences.length === 0) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `Canonical identifier "${sourceEntry.canonicalIdentifier}" must include evidence references.`,
      { family, canonicalIdentifier: sourceEntry.canonicalIdentifier },
    );
  }

  const guards = (sourceEntry.guards ?? []).map(cloneGuard);
  const justifiedAbsence = sourceEntry.justifiedAbsence
    ? cloneJustifiedAbsence(sourceEntry.justifiedAbsence)
    : undefined;
  if (guards.length === 0 && !justifiedAbsence) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `Canonical identifier "${sourceEntry.canonicalIdentifier}" must declare guards or a justified absence of guards.`,
      { family, canonicalIdentifier: sourceEntry.canonicalIdentifier },
    );
  }

  if (sourceEntry.authorityReference !== undefined) {
    requireNonBlank(
      sourceEntry.authorityReference,
      `Authority reference for "${sourceEntry.canonicalIdentifier}"`,
    );
  }

  return {
    family,
    canonicalIdentifier: sourceEntry.canonicalIdentifier,
    identifierKind: sourceEntry.identifierKind,
    canonicalAuthorityReference: {
      authorityId: authority.authorityId,
      reference: sourceEntry.authorityReference ?? authority.reference,
      family,
      canonicalIdentifier: sourceEntry.canonicalIdentifier,
    },
    evidenceReferences: sourceEntry.evidenceReferences.map(cloneEvidenceReference),
    accessClassification: sourceEntry.accessClassification,
    guards,
    ...(justifiedAbsence ? { justifiedAbsence } : {}),
  };
}

function countIdentifierKinds(
  entries: readonly SecuritySurfaceEntry[],
): SecuritySurfaceTypedCounts {
  return {
    static: entries.filter((entry) => entry.identifierKind === 'static').length,
    runtime: entries.filter((entry) => entry.identifierKind === 'runtime').length,
    dynamic: entries.filter((entry) => entry.identifierKind === 'dynamic').length,
  };
}

function assertUniqueCanonicalIdentifiers(
  family: SecuritySurfaceFamily,
  entries: readonly SecuritySurfaceEntry[],
): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = entry.canonicalIdentifier;
    if (seen.has(key)) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_AUTHORITY',
        `Canonical identifier "${entry.canonicalIdentifier}" is duplicated in the ${family} authority.`,
        { family, canonicalIdentifier: entry.canonicalIdentifier },
      );
    }
    seen.add(key);
  }
}

function buildFamilySnapshotFromPort(
  port: CanonicalSecuritySurfaceSourcePort,
): SecuritySurfaceFamilySnapshot {
  if (!isSecuritySurfaceFamily(port?.family)) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      'A canonical source port must declare a supported family.',
    );
  }
  if (port.family === 'native-tool') {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      'The native-tool family is owned by the canonical agent security inventory and cannot be replaced by a source port.',
      { family: 'native-tool' },
    );
  }

  let snapshot: SecuritySurfaceSourceSnapshot;
  try {
    snapshot = port.readSnapshot();
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `The ${port.family} canonical source could not be read: ${detail}`,
      { family: port.family },
    );
  }

  if (!snapshot || snapshot.family !== port.family) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `The ${port.family} canonical source returned a mismatched family.`,
      { family: port.family },
    );
  }
  if (!isSecuritySurfaceCompleteness(snapshot.completeness)) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `The ${port.family} canonical source must declare closed, partial, or dynamic completeness.`,
      { family: port.family },
    );
  }
  if (!Array.isArray(snapshot.entries)) {
    throw new SecuritySurfaceInventoryError(
      'INVALID_AUTHORITY',
      `The ${port.family} canonical source must return an entries array.`,
      { family: port.family },
    );
  }
  if (snapshot.completenessReason !== undefined) {
    requireNonBlank(
      snapshot.completenessReason,
      `Completeness reason for the ${port.family} authority`,
    );
  }

  const authority = cloneSourceAuthority(snapshot.authority);
  const entries = snapshot.entries.map((entry) =>
    projectSourceEntry(port.family, authority, entry),
  );
  assertUniqueCanonicalIdentifiers(port.family, entries);

  return {
    family: port.family,
    completeness: snapshot.completeness,
    ...(snapshot.completenessReason !== undefined
      ? { completenessReason: snapshot.completenessReason }
      : {}),
    authority,
    canonicalIdentifiers: entries.map((entry) => entry.canonicalIdentifier),
    entries,
    counts: countIdentifierKinds(entries),
  };
}

function nativeToolEntry(
  entry: AgentSecurityInventoryEntry,
): SecuritySurfaceEntry {
  const evidenceReferences: readonly SecuritySurfaceEvidenceReference[] = [
    {
      authorityId: NATIVE_TOOL_AUTHORITY_ID,
      locator: `${entry.surface}:${entry.id}`,
    },
  ];
  const guards: readonly SecuritySurfaceGuard[] = entry.requiresConfirmation
    ? [
        {
          kind: 'confirmation',
          reference: `${NATIVE_TOOL_AUTHORITY_ID}:${entry.surface}:${entry.id}`,
        },
      ]
    : [];
  const justifiedAbsence = guards.length === 0
    ? {
        reason:
          'The canonical native-tool inventory declares no confirmation guard and does not declare anonymous public access.',
        evidenceReferences,
      }
    : undefined;

  return {
    family: 'native-tool',
    canonicalIdentifier: entry.id,
    identifierKind: 'static',
    canonicalAuthorityReference: {
      authorityId: NATIVE_TOOL_AUTHORITY_ID,
      reference: `${NATIVE_TOOL_AUTHORITY_REFERENCE}#${entry.surface}:${entry.id}`,
      family: 'native-tool',
      canonicalIdentifier: entry.id,
    },
    evidenceReferences,
    accessClassification: 'protected',
    guards,
    ...(justifiedAbsence ? { justifiedAbsence } : {}),
  };
}

function buildNativeToolFamilySnapshot(): SecuritySurfaceFamilySnapshot {
  let agentInventory: AgentSecurityInventoryEntry[];
  try {
    agentInventory = buildAgentSecurityInventory();
    const findings = validateAgentSecurityInventory(agentInventory);
    if (findings.length > 0) {
      const detail = findings
        .map((finding) => `${finding.severity}: ${finding.message}`)
        .join('; ');
      throw new Error(detail);
    }
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new SecuritySurfaceInventoryError(
      'INVALID_NATIVE_TOOL_AUTHORITY',
      `The canonical native-tool authority is invalid: ${detail}`,
      { family: 'native-tool' },
    );
  }

  const entries = agentInventory.map(nativeToolEntry);
  assertUniqueCanonicalIdentifiers('native-tool', entries);
  const authority: SecuritySurfaceSourceAuthority = {
    authorityId: NATIVE_TOOL_AUTHORITY_ID,
    reference: NATIVE_TOOL_AUTHORITY_REFERENCE,
  };

  return {
    family: 'native-tool',
    completeness: 'closed',
    completenessReason:
      'The canonical agent security inventory is validated and closed for the current build.',
    authority,
    canonicalIdentifiers: entries.map((entry) => entry.canonicalIdentifier),
    entries,
    counts: countIdentifierKinds(entries),
  };
}

function buildMissingFamilySnapshot(
  family: SecuritySurfaceFamily,
): SecuritySurfaceFamilySnapshot {
  return {
    family,
    completeness: 'partial',
    completenessReason:
      'No canonical source port was injected for this family; absence is not completeness.',
    authority: null,
    canonicalIdentifiers: [],
    entries: [],
    counts: {
      static: 0,
      runtime: 0,
      dynamic: 0,
    },
  };
}

function normalizeSourcePorts(
  sources: SecuritySurfaceInventoryOptions['sources'],
): Map<SecuritySurfaceFamily, CanonicalSecuritySurfaceSourcePort> {
  const ports = new Map<SecuritySurfaceFamily, CanonicalSecuritySurfaceSourcePort>();
  const register = (port: CanonicalSecuritySurfaceSourcePort): void => {
    if (!port || !isSecuritySurfaceFamily(port.family)) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_AUTHORITY',
        'Every canonical source port must declare a supported family.',
      );
    }
    if (ports.has(port.family)) {
      throw new SecuritySurfaceInventoryError(
        'DUPLICATE_AUTHORITY',
        `More than one canonical source port was injected for the ${port.family} family.`,
        { family: port.family },
      );
    }
    ports.set(port.family, port);
  };

  if (Array.isArray(sources)) {
    sources.forEach(register);
    return ports;
  }
  if (sources && typeof sources === 'object') {
    for (const [family, port] of Object.entries(sources)) {
      if (!port) {
        continue;
      }
      if (!isSecuritySurfaceFamily(family) || port.family !== family) {
        throw new SecuritySurfaceInventoryError(
          'INVALID_AUTHORITY',
          `Canonical source port "${family}" does not match its declared family.`,
        );
      }
      register(port);
    }
    return ports;
  }
  return ports;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const seen = new WeakSet<object>();
  const freeze = (current: object): void => {
    if (seen.has(current)) {
      return;
    }
    seen.add(current);
    for (const nested of Object.values(current as Record<string, unknown>)) {
      if (nested !== null && typeof nested === 'object') {
        freeze(nested);
      }
    }
    Object.freeze(current);
  };
  freeze(value);
  return value;
}

type InventoryData = {
  readonly families: Readonly<Record<SecuritySurfaceFamily, SecuritySurfaceFamilySnapshot>>;
  readonly familyStatuses: Readonly<
    Record<SecuritySurfaceFamily, SecuritySurfaceFamilyStatus>
  >;
  readonly entries: readonly SecuritySurfaceEntry[];
  readonly countsByFamily: Readonly<
    Record<SecuritySurfaceFamily, SecuritySurfaceTypedCounts>
  >;
};

function buildInventoryData(options: SecuritySurfaceInventoryOptions): InventoryData {
  const ports = normalizeSourcePorts(options.sources);
  const families = {} as Record<SecuritySurfaceFamily, SecuritySurfaceFamilySnapshot>;
  const familyStatuses = {} as Record<SecuritySurfaceFamily, SecuritySurfaceFamilyStatus>;
  const countsByFamily = {} as Record<SecuritySurfaceFamily, SecuritySurfaceTypedCounts>;
  const entries: SecuritySurfaceEntry[] = [];

  for (const family of SECURITY_SURFACE_FAMILIES) {
    const snapshot = family === 'native-tool'
      ? buildNativeToolFamilySnapshot()
      : ports.has(family)
        ? buildFamilySnapshotFromPort(ports.get(family)!)
        : buildMissingFamilySnapshot(family);
    families[family] = snapshot;
    familyStatuses[family] = {
      family: snapshot.family,
      completeness: snapshot.completeness,
      ...(snapshot.completenessReason !== undefined
        ? { completenessReason: snapshot.completenessReason }
        : {}),
      authority: snapshot.authority,
      counts: snapshot.counts,
    };
    countsByFamily[family] = snapshot.counts;
    entries.push(...snapshot.entries);
  }

  return deepFreeze({
    families,
    familyStatuses,
    entries,
    countsByFamily,
  });
}

/**
 * Immutable federation of the canonical security-surface authorities.
 *
 * Identifiers remain family-scoped and are never replaced by inventory-owned
 * ids. Counts are also family-scoped; heterogeneous families are not summed.
 */
export class SecuritySurfaceInventory {
  public readonly families: Readonly<
    Record<SecuritySurfaceFamily, SecuritySurfaceFamilySnapshot>
  >;
  public readonly familyStatuses: Readonly<
    Record<SecuritySurfaceFamily, SecuritySurfaceFamilyStatus>
  >;
  public readonly entries: readonly SecuritySurfaceEntry[];
  public readonly countsByFamily: Readonly<
    Record<SecuritySurfaceFamily, SecuritySurfaceTypedCounts>
  >;

  private readonly scopedPorts: ReadonlyMap<
    SecuritySurfaceFamily,
    CanonicalSecuritySurfaceSourcePort
  >;

  public constructor(options: SecuritySurfaceInventoryOptions = {}) {
    const data = buildInventoryData(options);
    this.families = data.families;
    this.familyStatuses = data.familyStatuses;
    this.entries = data.entries;
    this.countsByFamily = data.countsByFamily;
    this.scopedPorts = new Map(normalizeSourcePorts(options.sources));
    Object.freeze(this);
  }

  public getFamilyStatus(family: SecuritySurfaceFamily): SecuritySurfaceFamilyStatus {
    this.requireFamily(family);
    return this.familyStatuses[family];
  }

  /**
   * Returns a complete family snapshot. Partial and dynamic families fail
   * closed here because their visible entries are not a complete catalog.
   */
  public getFamily(family: SecuritySurfaceFamily): SecuritySurfaceFamilySnapshot {
    const snapshot = this.families[this.requireFamily(family)];
    if (snapshot.completeness !== 'closed') {
      throw new SecuritySurfaceInventoryError(
        'INCOMPLETE_FAMILY',
        `The ${family} authority is ${snapshot.completeness}; a complete family lookup is not available.`,
        { family },
      );
    }
    return snapshot;
  }

  public resolve(
    family: SecuritySurfaceFamily,
    canonicalIdentifier: string,
    options: SecuritySurfaceResolutionOptions = {},
  ): SecuritySurfaceEntry {
    this.requireFamily(family);
    requireNonBlank(canonicalIdentifier, 'Canonical identifier');
    const snapshot = this.families[family];
    if (snapshot.completeness !== 'closed') {
      if (options.scopeId !== undefined) {
        return this.resolveScoped(family, canonicalIdentifier, options.scopeId);
      }
      throw new SecuritySurfaceInventoryError(
        'INCOMPLETE_FAMILY',
        `The ${family} authority is ${snapshot.completeness}; an unscoped resolution is not allowed.`,
        { family, canonicalIdentifier },
      );
    }

    const entry = snapshot.entries.find(
      (candidate) => candidate.canonicalIdentifier === canonicalIdentifier,
    );
    if (!entry) {
      throw new SecuritySurfaceInventoryError(
        'UNKNOWN_IDENTIFIER',
        `Unknown ${family} canonical identifier "${canonicalIdentifier}".`,
        { family, canonicalIdentifier },
      );
    }
    return entry;
  }

  /**
   * Resolves an exact identifier only when the canonical authority explicitly
   * closes the requested scope. A caller-provided scope alone is insufficient.
   */
  public resolveScoped(
    family: SecuritySurfaceFamily,
    canonicalIdentifier: string,
    scopeId: string,
  ): SecuritySurfaceEntry {
    this.requireFamily(family);
    requireNonBlank(canonicalIdentifier, 'Canonical identifier');
    requireNonBlank(scopeId, 'Scope id');
    const snapshot = this.families[family];
    if (snapshot.completeness === 'closed') {
      return this.resolve(family, canonicalIdentifier);
    }

    const port = this.scopedPorts.get(family);
    if (!port?.resolveScoped) {
      throw new SecuritySurfaceInventoryError(
        'SCOPED_LOOKUP_UNAVAILABLE',
        `The ${family} authority does not provide an explicit scoped lookup.`,
        { family, canonicalIdentifier, scopeId },
      );
    }

    let resolution: SecuritySurfaceScopedSourceResolution | null | undefined;
    try {
      resolution = port.resolveScoped({
        family,
        canonicalIdentifier,
        scopeId,
      });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new SecuritySurfaceInventoryError(
        'SCOPED_LOOKUP_UNAVAILABLE',
        `The ${family} scoped authority lookup failed: ${detail}`,
        { family, canonicalIdentifier, scopeId },
      );
    }
    if (!resolution) {
      throw new SecuritySurfaceInventoryError(
        'UNKNOWN_IDENTIFIER',
        `Unknown ${family} canonical identifier "${canonicalIdentifier}" in scope "${scopeId}".`,
        { family, canonicalIdentifier, scopeId },
      );
    }
    if (resolution.scopeId !== scopeId) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_SCOPE',
        'The scoped authority returned a result for a different scope.',
        { family, canonicalIdentifier, scopeId },
      );
    }
    if (!isSecuritySurfaceCompleteness(resolution.completeness)) {
      throw new SecuritySurfaceInventoryError(
        'INCOMPLETE_FAMILY',
        'The scoped authority must declare closed, partial, or dynamic completeness.',
        { family, canonicalIdentifier, scopeId },
      );
    }
    if (resolution.completeness !== 'closed') {
      throw new SecuritySurfaceInventoryError(
        'INCOMPLETE_FAMILY',
        `The ${family} authority did not close scope "${scopeId}"; resolution is denied.`,
        { family, canonicalIdentifier, scopeId },
      );
    }
    if (resolution.entry?.canonicalIdentifier !== canonicalIdentifier) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_SCOPE',
        'The scoped authority returned a different canonical identifier.',
        { family, canonicalIdentifier, scopeId },
      );
    }
    if (!snapshot.authority) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_AUTHORITY',
        `The ${family} family has no canonical authority.`,
        { family, canonicalIdentifier, scopeId },
      );
    }

    return deepFreeze(
      projectSourceEntry(family, snapshot.authority, resolution.entry),
    );
  }

  /**
   * Resolves an identifier without a family only when it is unique across all
   * families. Duplicate identifiers remain valid in their own families.
   */
  public resolveIdentifier(
    canonicalIdentifier: string,
    options: SecuritySurfaceResolutionOptions & {
      readonly family?: SecuritySurfaceFamily;
    } = {},
  ): SecuritySurfaceEntry {
    requireNonBlank(canonicalIdentifier, 'Canonical identifier');
    if (options.family !== undefined) {
      return this.resolve(options.family, canonicalIdentifier, options);
    }
    if (options.scopeId !== undefined) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_SCOPE',
        'A scoped identifier lookup must name its authority family.',
        { canonicalIdentifier, scopeId: options.scopeId },
      );
    }

    const matches: SecuritySurfaceEntry[] = [];
    for (const family of SECURITY_SURFACE_FAMILIES) {
      const snapshot = this.families[family];
      const match = snapshot.entries.find(
        (candidate) => candidate.canonicalIdentifier === canonicalIdentifier,
      );
      if (match) {
        matches.push(match);
      }
    }
    if (matches.length === 0) {
      throw new SecuritySurfaceInventoryError(
        'UNKNOWN_IDENTIFIER',
        `Unknown canonical identifier "${canonicalIdentifier}".`,
        { canonicalIdentifier },
      );
    }
    if (matches.length > 1) {
      throw new SecuritySurfaceInventoryError(
        'AMBIGUOUS_IDENTIFIER',
        `Canonical identifier "${canonicalIdentifier}" is not unique across authority families.`,
        { canonicalIdentifier },
      );
    }

    const match = matches[0];
    const snapshot = this.families[match.family];
    if (snapshot.completeness !== 'closed') {
      throw new SecuritySurfaceInventoryError(
        'INCOMPLETE_FAMILY',
        `The ${match.family} authority is ${snapshot.completeness}; an unscoped resolution is not allowed.`,
        { family: match.family, canonicalIdentifier },
      );
    }
    return match;
  }

  private requireFamily(family: SecuritySurfaceFamily): SecuritySurfaceFamily {
    if (!isSecuritySurfaceFamily(family)) {
      throw new SecuritySurfaceInventoryError(
        'INVALID_AUTHORITY',
        'Unknown security surface family.',
      );
    }
    return family;
  }
}

export function buildSecuritySurfaceInventory(
  options: SecuritySurfaceInventoryOptions = {},
): SecuritySurfaceInventory {
  return new SecuritySurfaceInventory(options);
}

export function resolveSecuritySurfaceEntry(
  inventory: SecuritySurfaceInventory,
  family: SecuritySurfaceFamily,
  canonicalIdentifier: string,
  options: SecuritySurfaceResolutionOptions = {},
): SecuritySurfaceEntry {
  return inventory.resolve(family, canonicalIdentifier, options);
}

export function resolveSecuritySurfaceIdentifier(
  inventory: SecuritySurfaceInventory,
  canonicalIdentifier: string,
  options: SecuritySurfaceResolutionOptions & {
    readonly family?: SecuritySurfaceFamily;
  } = {},
): SecuritySurfaceEntry {
  return inventory.resolveIdentifier(canonicalIdentifier, options);
}
