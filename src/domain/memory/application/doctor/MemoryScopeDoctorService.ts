/**
 * Doctor of the memory plane — the service that reads what the memory wrote
 * and states what is wrong with it.
 *
 * The doctor is the guard of the scope contract. It answers four questions
 * about the plane:
 *
 * - Did the anchor hold? A session that wrote to two scopes drifted.
 * - Is every fact attributable? A scope nobody can read back is an orphan.
 * - Is every fact where it belongs? A fact of one project in the personal
 *   profile is a leak waiting to happen; the same fact in two scopes is a
 *   shadow waiting to confuse a recall.
 * - Can every fact be audited? A memory without a receipt has no proof of
 *   where it came from.
 * - Does the operator still need it? A fact nobody has used in a long time
 *   keeps declaring itself in every project, and the shared scope is the
 *   wrong place for it.
 *
 * The doctor never asks the operator to govern memory and never deletes a
 * fact of the user: the repair demotes, hides and re-homes. What it cannot
 * prove, it reports as unknown instead of guessing: a check whose facts were
 * unreachable is skipped, never reported as healthy.
 */

import { parseScopeId, scopeIdentityOf } from '../../domain/scope/MemoryScope.js';
import { canonicalScopeId, createProjectScope } from '../../domain/scope/MemoryScope.js';
import {
  decideMemoryGarbageCollection,
  MEMORY_GC_IDLE_DAYS,
} from '../../domain/doctor/MemoryGarbageCollection.js';
import { memoryReceiptId } from '../AgentProvenanceMemoryBridge.js';
import { logger } from '../../../../logger.js';
import type {
  MemoryDoctorCheckId,
  MemoryDoctorFinding,
  MemoryDoctorRepair,
  MemoryDoctorReport,
} from '../../domain/doctor/MemoryDoctorTypes.js';
import { summarizeMemoryDoctor } from '../../domain/doctor/MemoryDoctorTypes.js';
import type {
  MemoryDoctorDataPort,
  MemoryDoctorEvidencePort,
  MemoryDoctorRow,
  MemoryReceiptPort,
  MnemosScopeCatalogPort,
} from './MemoryDoctorPorts.js';

/** The confidence a classification needs before the doctor trusts it. */
export const MEMORY_DOCTOR_TRUSTED_CONFIDENCE = 0.8;

/** How specific a scope is: the more specific one wins a conflict. */
const LEVEL_SPECIFICITY: Record<string, number> = {
  session: 3,
  anchor: 2,
  profile: 1,
};

type CheckOutcome = {
  readonly finding: MemoryDoctorFinding;
  readonly repair?: () => Promise<MemoryDoctorRepair>;
};

/**
 * The owner of a fact. `unavailable` means the facts could not be reached,
 * which is different from "no project owns it": the first skips the check,
 * the second passes it.
 */
type Ownership =
  | { readonly owner: string | null }
  | { readonly unavailable: true };

export type MemoryDoctorInput = {
  /** The operator to audit; every operator when absent. */
  readonly userId?: string | null;
};

export class MemoryScopeDoctorService {
  constructor(
    private readonly memories: MemoryDoctorDataPort,
    private readonly receipts: MemoryReceiptPort | null = null,
    private readonly evidence: MemoryDoctorEvidencePort | null = null,
    private readonly mnemos: MnemosScopeCatalogPort | null = null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Reads the plane and reports what it finds. It changes nothing. */
  public async audit(input: MemoryDoctorInput = {}): Promise<MemoryDoctorReport> {
    const rows = await this.activeRows(input);
    const { outcomes, skipped } = await this.runChecks(rows);
    return this.report(outcomes, skipped, []);
  }

  /**
   * Reads the plane and repairs what can be repaired without a human.
   *
   * The repair only demotes: a fact of a project leaves the personal profile
   * for the project it belongs to, a duplicated fact becomes a shadow, a
   * memory without a receipt gets one. Nothing is erased.
   */
  public async repair(input: MemoryDoctorInput = {}): Promise<MemoryDoctorReport> {
    const rows = await this.activeRows(input);
    const { outcomes, skipped } = await this.runChecks(rows);

    const repairs: MemoryDoctorRepair[] = [];
    const settled: CheckOutcome[] = [];
    for (const outcome of outcomes) {
      settled.push(await this.applyRepair(outcome, repairs));
    }

    return this.report(settled, skipped, repairs);
  }

  /** Runs one repair and keeps the finding honest about what happened. */
  private async applyRepair(
    outcome: CheckOutcome,
    repairs: MemoryDoctorRepair[],
  ): Promise<CheckOutcome> {
    if (outcome.finding.status === 'ok' || !outcome.repair) {
      return outcome;
    }
    try {
      repairs.push(await outcome.repair());
      return { finding: { ...outcome.finding, repaired: true } };
    } catch (error: unknown) {
      // A repair that fails leaves the finding as it was: the doctor never
      // claims a repair it did not perform.
      logger.warn(
        `[MemoryDoctor] The repair of "${outcome.finding.id}" did not run`,
        error,
      );
      return outcome;
    }
  }

  private async activeRows(input: MemoryDoctorInput): Promise<MemoryDoctorRow[]> {
    const rows = await this.memories.listMemories({ userId: input.userId ?? null });
    return rows.filter((row) => !row.deletedAt);
  }

  private report(
    outcomes: readonly CheckOutcome[],
    skipped: readonly MemoryDoctorCheckId[],
    repairs: readonly MemoryDoctorRepair[],
  ): MemoryDoctorReport {
    const findings = outcomes.map((outcome) => outcome.finding);
    return {
      checkedAt: this.now().toISOString(),
      findings,
      summary: summarizeMemoryDoctor(findings),
      repairs,
      skipped,
    };
  }

  private async runChecks(rows: readonly MemoryDoctorRow[]): Promise<{
    outcomes: CheckOutcome[];
    skipped: MemoryDoctorCheckId[];
  }> {
    const skipped: MemoryDoctorCheckId[] = [];
    const outcomes: CheckOutcome[] = [];

    const collect = async (
      checkId: MemoryDoctorCheckId,
      outcome: Promise<CheckOutcome | null>,
    ): Promise<void> => {
      const resolved = await outcome;
      if (resolved) {
        outcomes.push(resolved);
        return;
      }
      skipped.push(checkId);
    };

    await collect('scope-index-health', this.checkScopeIndexHealth());
    await collect('orphan-scope', this.checkOrphanScopes(rows));
    await collect('semantic-overlap', this.checkSemanticOverlap(rows));
    await collect('profile-project-fact', this.checkProfileProjectFacts(rows));
    await collect('low-confidence-classification', this.checkLowConfidence(rows));
    await collect('missing-provenance', this.checkMissingProvenance(rows));
    await collect('mnemos-scope-collection', this.checkMnemosCollections(rows));
    await collect('scope-drift', this.checkScopeDrift(rows));
    await collect('stale-personal-fact', this.checkStalePersonalFacts(rows));

    return { outcomes, skipped };
  }

  /**
   * A personal fact the plane stopped using.
   *
   * The personal profile is shared by every project of the operator, so a
   * fact nobody has used in a long time keeps declaring itself in every read
   * of every project. The collector takes it out of the shared scope: the
   * fact loses priority and stays recoverable, because a fact of the user is
   * never erased by a rule. A fact the plane cannot date is left alone.
   */
  private async checkStalePersonalFacts(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome> {
    const verdicts = decideMemoryGarbageCollection(
      rows
        .filter((row) => levelOf(row.scopeId) === 'profile')
        .map((row) => ({
          id: row.id,
          scopeId: row.scopeId,
          level: 'profile' as const,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          lastRecalledAt: row.lastRecalledAt,
        })),
      this.now(),
    );
    const stale = verdicts.filter((verdict) => verdict.stale);

    return {
      finding: {
        id: 'stale-personal-fact',
        status: stale.length > 0 ? 'warning' : 'ok',
        title: 'Personal facts the plane stopped using',
        detail:
          stale.length > 0
            ? `${stale.length} personal fact(s) were not used for more than ${MEMORY_GC_IDLE_DAYS} days.`
            : `Every personal fact was used within the last ${MEMORY_GC_IDLE_DAYS} days.`,
        evidence: { idleDays: MEMORY_GC_IDLE_DAYS, facts: stale },
        remediation:
          stale.length > 0
            ? 'Run `zavorth doctor --fix`: the fact is demoted out of the shared profile and stays recoverable.'
            : null,
        repaired: false,
      },
      repair:
        stale.length === 0
          ? undefined
          : async () => {
              const at = this.now().toISOString();
              for (const fact of stale) {
                // The repair only demotes: the row stays, and a later read of
                // the whole plane can still bring the fact back.
                await this.memories.shadowMemory({ id: fact.id, at });
              }
              return {
                checkId: 'stale-personal-fact' as const,
                action: 'demote-unused-personal-fact',
                scopeId: null,
                detail: `${stale.length} personal fact(s) were demoted out of the shared profile after ${MEMORY_GC_IDLE_DAYS} days without a use.`,
              };
            },
    };
  }

  /**
   * The composite index and the scope columns. Without them a scoped read
   * degrades into a scan of the whole memory, and a row without a scope is a
   * memory every project can see.
   */
  private async checkScopeIndexHealth(): Promise<CheckOutcome> {
    const health = await this.memories.scopeIndexHealth();
    const healthy =
      !health.tableExists ||
      (health.scopedColumns && health.compositeIndex && health.rowsWithoutScope === 0);
    const repairable = health.tableExists && health.scopedColumns && !health.compositeIndex;

    return {
      finding: {
        id: 'scope-index-health',
        status: healthy ? 'ok' : 'error',
        title: 'Scope index and columns',
        detail: describeIndexHealth(health),
        evidence: {
          tableExists: health.tableExists,
          scopedColumns: health.scopedColumns,
          compositeIndex: health.compositeIndex,
          rowsWithoutScope: health.rowsWithoutScope,
          totalRows: health.totalRows,
        },
        remediation: healthy
          ? null
          : repairable
            ? 'Run `zavorth doctor --fix` to recreate the scope index.'
            : 'The previous schema must be recreated: memory starts empty by launch decision.',
        repaired: false,
      },
      repair: repairable
        ? async () => {
            const created = await this.memories.ensureScopeIndex();
            if (!created) {
              throw new Error('the composite scope index could not be recreated');
            }
            return {
              checkId: 'scope-index-health' as const,
              action: 'recreate-scope-index',
              scopeId: null,
              detail: 'The scope index was recreated.',
            };
          }
        : undefined,
    };
  }

  /**
   * A scope nobody can read back is an orphan: the identity it names is not
   * one the system knows. The project that never came back is a folder that
   * moved, and it is reported apart from the unknown identity.
   */
  private async checkOrphanScopes(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome | null> {
    const scopes = distinctScopes(rows);
    const unknown = scopes.filter((scopeId) => parseScopeId(scopeId) === null);
    if (unknown.length > 0) {
      return {
        finding: {
          id: 'orphan-scope',
          status: 'error',
          title: 'Orphan scopes',
          detail: `${unknown.length} scope(s) carry an identity the system cannot read.`,
          evidence: { unknownScopes: unknown, vanishedScopes: [], scopes: scopes.length },
          remediation:
            'A scope with an unreadable identity cannot be read back: re-anchor the session or recreate the database.',
          repaired: false,
        },
      };
    }

    const vanished = await this.vanishedProjectScopes(scopes);
    if (vanished === null) {
      return null;
    }

    return {
      finding: {
        id: 'orphan-scope',
        status: vanished.length > 0 ? 'warning' : 'ok',
        title: 'Orphan scopes',
        detail:
          vanished.length > 0
            ? `${vanished.length} project scope(s) never came back: the folder may have been moved.`
            : `${scopes.length} scope(s) in use, all with a readable identity.`,
        evidence: { unknownScopes: [], vanishedScopes: vanished, scopes: scopes.length },
        remediation:
          vanished.length > 0
            ? 'The project did not come back: re-anchor by the repository signature or move the memory to the active project.'
            : null,
        repaired: false,
      },
    };
  }

  /**
   * The same fact in two scopes. The most specific scope wins and the other
   * becomes a shadow: it stays in the table and can be brought back, but it
   * stops answering recalls.
   */
  private async checkSemanticOverlap(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome> {
    const groups = groupByFact(rows);
    const overlaps = groups.filter((group) => distinctScopes(group).length > 1);
    const shadowed = overlaps.flatMap((group) => shadowCandidates(group));

    return {
      finding: {
        id: 'semantic-overlap',
        status: overlaps.length > 0 ? 'warning' : 'ok',
        title: 'Overlap between scopes',
        detail:
          overlaps.length > 0
            ? `${overlaps.length} fact(s) exist in more than one scope; ${shadowed.length} become a shadow.`
            : 'No fact is duplicated across scopes.',
        evidence: {
          facts: overlaps.map((group) => ({
            key: group[0]?.key ?? '',
            scopes: distinctScopes(group),
          })),
          shadows: shadowed,
        },
        remediation:
          overlaps.length > 0
            ? 'Run `zavorth doctor --fix`: the copy in the least specific scope becomes a shadow, without erasing the fact.'
            : null,
        repaired: false,
      },
      repair: shadowed.length === 0
        ? undefined
        : async () => {
            const at = this.now().toISOString();
            for (const shadow of shadowed) {
              await this.memories.shadowMemory({ id: shadow.id, at });
            }
            return {
              checkId: 'semantic-overlap' as const,
              action: 'shadow-duplicate',
              scopeId: null,
              detail: `${shadowed.length} cross-scope copy/copies were hidden; the facts stay in the table.`,
            };
          },
    };
  }

  /**
   * A fact of one project living in the personal profile. It is visible from
   * every project of the operator, so it is a leak waiting to happen. The
   * doctor demotes it to the project it belongs to.
   */
  private async checkProfileProjectFacts(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome | null> {
    const candidates = rows.filter((row) => levelOf(row.scopeId) === 'profile');
    if (candidates.length === 0) {
      return {
        finding: {
          id: 'profile-project-fact',
          status: 'ok',
          title: 'Project facts in the personal profile',
          detail: 'No fact of a project lives in the personal profile.',
          evidence: { facts: [] },
          remediation: null,
          repaired: false,
        },
      };
    }

    const projectScopes = await this.projectScopesUnderReview(rows);
    if (projectScopes === null) {
      // The authority over projects cannot be reached: the question of
      // ownership is unknown, and the check is skipped instead of healthy.
      return null;
    }
    const belonging: { id: number; from: string; to: string }[] = [];
    for (const row of candidates) {
      const ownership = await this.projectThatOwns(row, projectScopes);
      if ('unavailable' in ownership) {
        return null;
      }
      if (ownership.owner && ownership.owner !== row.scopeId) {
        belonging.push({ id: row.id, from: row.scopeId, to: ownership.owner });
      }
    }

    return {
      finding: {
        id: 'profile-project-fact',
        status: belonging.length > 0 ? 'warning' : 'ok',
        title: 'Project facts in the personal profile',
        detail:
          belonging.length > 0
            ? `${belonging.length} fact(s) of the personal profile belong to a single project.`
            : 'No fact of a project lives in the personal profile.',
        evidence: { facts: belonging },
        remediation:
          belonging.length > 0
            ? 'Run `zavorth doctor --fix`: the fact is demoted to the project it describes.'
            : null,
        repaired: false,
      },
      repair: belonging.length === 0
        ? undefined
        : async () => {
            const at = this.now().toISOString();
            for (const fact of belonging) {
              await this.moveToScope(fact.id, fact.to, rows, at);
            }
            return {
              checkId: 'profile-project-fact' as const,
              action: 'demote-to-project',
              scopeId: null,
              detail: `${belonging.length} fact(s) were demoted from the personal profile to the project they describe.`,
            };
          },
    };
  }

  /**
   * A classification the system was not sure about. It waits for the
   * accumulation of evidence: when the evidence now says the fact belongs to
   * a project, the doctor demotes it.
   */
  private async checkLowConfidence(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome | null> {
    const unsure = rows.filter((row) => isLowConfidence(row));
    if (unsure.length === 0) {
      return {
        finding: {
          id: 'low-confidence-classification',
          status: 'ok',
          title: 'Low-confidence classifications',
          detail: 'No classification is pending review.',
          evidence: { facts: [] },
          remediation: null,
          repaired: false,
        },
      };
    }

    const projectScopes = await this.projectScopesUnderReview(rows);
    if (projectScopes === null) {
      // The authority over projects cannot be reached: the question of
      // ownership is unknown, and the check is skipped instead of healthy.
      return null;
    }
    const reclassified: { id: number; from: string; to: string }[] = [];
    for (const row of unsure) {
      const ownership = await this.projectThatOwns(row, projectScopes);
      if ('unavailable' in ownership) {
        return null;
      }
      if (ownership.owner && ownership.owner !== row.scopeId) {
        reclassified.push({ id: row.id, from: row.scopeId, to: ownership.owner });
      }
    }

    return {
      finding: {
        id: 'low-confidence-classification',
        status: unsure.length > 0 ? 'warning' : 'ok',
        title: 'Low-confidence classifications',
        detail: `${unsure.length} fact(s) were classified with low confidence and wait for accumulated evidence.`,
        evidence: {
          facts: unsure.map((row) => ({
            id: row.id,
            scopeId: row.scopeId,
            confidence: decisionConfidence(row),
          })),
          reclassified,
        },
        remediation:
          unsure.length > 0
            ? 'Run `zavorth doctor --fix`: the accumulated evidence reclassifies what is already clear.'
            : null,
        repaired: false,
      },
      repair: reclassified.length === 0
        ? undefined
        : async () => {
            const at = this.now().toISOString();
            for (const fact of reclassified) {
              await this.moveToScope(fact.id, fact.to, rows, at);
            }
            return {
              checkId: 'low-confidence-classification' as const,
              action: 'reclassify-by-evidence',
              scopeId: null,
              detail: `${reclassified.length} classification(s) were redone by the accumulated evidence.`,
            };
          },
    };
  }

  /**
   * The receipt of a write. A memory without one has no proof of where it
   * came from, and a receipt without a scope proves nothing about isolation.
   */
  private async checkMissingProvenance(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome | null> {
    if (!this.receipts) {
      return null;
    }

    const withoutReceipt: number[] = [];
    const withoutScope: number[] = [];
    for (const row of rows) {
      const receipt = await this.receipts.findReceipt({
        memoryId: memoryReceiptId(row.userId, row.key, row.scopeId),
      });
      if (!receipt) {
        withoutReceipt.push(row.id);
        continue;
      }
      if (!receipt.scopeId) {
        withoutScope.push(row.id);
      }
    }

    const total = withoutReceipt.length + withoutScope.length;
    return {
      finding: {
        id: 'missing-provenance',
        status: total > 0 ? 'warning' : 'ok',
        title: 'Provenance of the memories',
        detail:
          total > 0
            ? `${withoutReceipt.length} memory/memories without a receipt and ${withoutScope.length} without a scope in the receipt.`
            : `All ${rows.length} memory/memories carry a receipt with a scope.`,
        evidence: { withoutReceipt, withoutScope, total },
        remediation:
          total > 0
            ? 'Run `zavorth doctor --fix`: the missing receipt is written from the memory itself.'
            : null,
        repaired: false,
      },
      repair: total === 0
        ? undefined
        : async () => {
            const repairedRows = rows.filter(
              (row) => withoutReceipt.includes(row.id) || withoutScope.includes(row.id),
            );
            for (const row of repairedRows) {
              await this.receipts!.writeReceipt({
                memoryId: memoryReceiptId(row.userId, row.key, row.scopeId),
                userId: row.userId,
                key: row.key,
                value: row.value,
                category: row.category,
                scopeId: row.scopeId,
                sessionId: typeof row.metadata.sessionId === 'string' ? row.metadata.sessionId : null,
                confidence: decisionConfidence(row),
              });
            }
            return {
              checkId: 'missing-provenance' as const,
              action: 'write-missing-receipt',
              scopeId: null,
              detail: `${repairedRows.length} receipt(s) were written with the scope of the memory.`,
            };
          },
    };
  }

  /**
   * The vector vault holds one collection per scope. A scope with memories
   * but without a collection is a fact the semantic search cannot find.
   */
  private async checkMnemosCollections(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome | null> {
    if (!this.mnemos) {
      return null;
    }

    let collections: readonly { scopeId: string; collection: string; documents: number }[];
    try {
      collections = await this.mnemos.collections();
    } catch {
      return null;
    }

    const scopes = distinctScopes(rows);
    const known = new Set(collections.map((collection) => collection.scopeId));
    const without = scopes.filter((scopeId) => !known.has(scopeId));

    return {
      finding: {
        id: 'mnemos-scope-collection',
        status: without.length > 0 ? 'warning' : 'ok',
        title: 'Vault collections per scope',
        detail:
          without.length > 0
            ? `${without.length} scope(s) with memory have no collection in the vector vault.`
            : `The ${scopes.length} scope(s) in use have a collection in the vector vault.`,
        evidence: {
          scopes: scopes.length,
          collections: collections.length,
          withoutCollection: without,
        },
        remediation:
          without.length > 0
            ? 'A collection is born with the first write of the scope: index a document of that scope to create it.'
            : null,
        repaired: false,
      },
    };
  }

  /**
   * The anchor held or it did not. A session that wrote to two scopes wrote
   * outside its anchor, and the receipt is what proves it.
   */
  private async checkScopeDrift(rows: readonly MemoryDoctorRow[]): Promise<CheckOutcome | null> {
    if (!this.receipts) {
      return null;
    }

    const sessions = new Map<string, { scopeIds: Set<string>; rowIds: number[] }>();
    let observedSessions = 0;
    for (const row of rows) {
      const receipt = await this.receipts.findReceipt({
        memoryId: memoryReceiptId(row.userId, row.key, row.scopeId),
      });
      const sessionId = receipt?.sessionId ?? null;
      if (!sessionId) {
        continue;
      }
      observedSessions += 1;
      const entry = sessions.get(sessionId) ?? { scopeIds: new Set<string>(), rowIds: [] };
      entry.scopeIds.add(row.scopeId);
      entry.rowIds.push(row.id);
      sessions.set(sessionId, entry);
    }

    if (observedSessions === 0) {
      // No write carried a session: there is no anchor to have drifted.
      return null;
    }

    const drifted = [...sessions.entries()]
      .filter(([, entry]) => entry.scopeIds.size > 1)
      .map(([sessionId, entry]) => ({
        sessionId,
        scopes: [...entry.scopeIds],
        rows: entry.rowIds,
      }));

    return {
      finding: {
        id: 'scope-drift',
        status: drifted.length > 0 ? 'error' : 'ok',
        title: 'Scope drift per session',
        detail:
          drifted.length > 0
            ? `${drifted.length} session(s) wrote to more than one scope.`
            : 'No session wrote outside its anchor.',
        evidence: { sessions: drifted },
        remediation:
          drifted.length > 0
            ? 'The anchor is immutable per session: investigate the write that left the scope of the session.'
            : null,
        repaired: false,
      },
    };
  }

  /**
   * The project scopes a fact of the shared scope may belong to.
   *
   * The plane knows the projects it already holds facts for, but the authority
   * knows every project of the profile, including the ones the plane has
   * never heard of. A fact misplaced in the shared scope belongs to one of
   * them, and the doctor can only re-home it when it knows them all.
   *
   * Null when the authority cannot be reached: the question of ownership is
   * then unknown, and the caller skips its check instead of reporting the
   * plane as healthy.
   */
  private async projectScopesUnderReview(
    rows: readonly MemoryDoctorRow[],
  ): Promise<readonly string[] | null> {
    if (!this.evidence) {
      return null;
    }

    const scopes = new Set<string>();
    const profiles = new Set<string>();
    for (const row of rows) {
      const parsed = parseScopeId(row.scopeId);
      if (!parsed) {
        continue;
      }
      profiles.add(parsed.identity.profileId);
      if (parsed.identity.kind === 'project') {
        scopes.add(row.scopeId);
      }
    }

    for (const profileId of profiles) {
      let projects: readonly { projectId: string; rootPath: string | null }[];
      try {
        projects = await this.evidence.projectsForProfile(profileId);
      } catch {
        // The authority is unreachable: the ownership of a shared fact cannot
        // be proven, and a guess must never move a fact.
        return null;
      }
      for (const project of projects) {
        scopes.add(
          canonicalScopeId(createProjectScope({ profileId, projectId: project.projectId })),
        );
      }
    }

    return [...scopes];
  }

  /**
   * The project scopes whose folder the gateway no longer knows. Returns null
   * when the facts cannot be reached at all: the check is then skipped.
   */
  private async vanishedProjectScopes(scopes: readonly string[]): Promise<string[] | null> {
    if (!this.evidence) {
      return null;
    }
    const vanished: string[] = [];
    for (const scopeId of scopes) {
      const parsed = parseScopeId(scopeId);
      if (!parsed || parsed.identity.kind !== 'project') {
        // Only a project scope has a folder the gateway can lose. A profile
        // scope has none, and a repository or path scope carries its identity
        // without a folder to verify.
        continue;
      }
      try {
        const root = await this.evidence.projectRootFor({ scopeId });
        if (!root) {
          vanished.push(scopeId);
        }
      } catch {
        return null;
      }
    }
    return vanished;
  }

  /**
   * The project a fact belongs to, when the evidence says so. The answer is
   * null when the evidence binds the fact to no project or to more than one:
   * a fact of several projects is a fact of the operator.
   */
  private async projectThatOwns(
    row: MemoryDoctorRow,
    projectScopes: readonly string[],
  ): Promise<Ownership> {
    if (!this.evidence) {
      return { unavailable: true };
    }
    if (projectScopes.length === 0) {
      return { owner: null };
    }

    const owners: string[] = [];
    for (const scopeId of projectScopes) {
      let root: string | null;
      try {
        root = await this.evidence.projectRootFor({ scopeId });
      } catch {
        return { unavailable: true };
      }
      if (!root) {
        continue;
      }
      try {
        const entities = await this.evidence.boundEntitiesFor({
          scopeId,
          projectRoot: root,
          text: `${row.key}\n${row.value}`,
        });
        if (entities.length > 0) {
          owners.push(scopeId);
        }
      } catch {
        return { unavailable: true };
      }
    }

    return { owner: owners.length === 1 ? owners[0] : null };
  }

  /** Moves a memory to a scope, keeping the identity and label of that scope. */
  private async moveToScope(
    id: number,
    toScopeId: string,
    rows: readonly MemoryDoctorRow[],
    at: string,
  ): Promise<void> {
    const target = rows.find((row) => row.scopeId === toScopeId);
    await this.memories.moveMemory({
      id,
      toScopeId,
      toScopeIdentity: target?.scopeIdentity ?? identityOfScopeId(toScopeId),
      toScopeLabel: target?.scopeLabel ?? labelOfScopeId(toScopeId),
      at,
    });
  }
}

/** The identity a scope id stands for, as it is persisted beside the facts. */
const identityOfScopeId = (scopeId: string): string => {
  const parsed = parseScopeId(scopeId);
  return parsed ? scopeIdentityOf(parsed.identity) : scopeId;
};

/** The label of a scope id, as it is displayed to the operator. */
const labelOfScopeId = (scopeId: string): string => {
  const parsed = parseScopeId(scopeId);
  if (!parsed) {
    return scopeId;
  }
  return parsed.identity.kind === 'project' ? parsed.identity.projectId : scopeId;
};

const distinctScopes = (rows: readonly MemoryDoctorRow[]): string[] =>
  Array.from(new Set(rows.map((row) => row.scopeId)));

const groupByFact = (rows: readonly MemoryDoctorRow[]): MemoryDoctorRow[][] => {
  const groups = new Map<string, MemoryDoctorRow[]>();
  for (const row of rows) {
    const key = `${row.userId}\u0000${row.key}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
};

/**
 * The copies that lose a conflict. The most specific scope wins; the older
 * fact wins a tie, so the shadow is always the younger duplicate.
 */
const shadowCandidates = (group: readonly MemoryDoctorRow[]): { id: number; scopeId: string }[] => {
  const ordered = [...group].sort((left, right) => {
    const byLevel = levelSpecificity(right.scopeId) - levelSpecificity(left.scopeId);
    if (byLevel !== 0) {
      return byLevel;
    }
    return left.createdAt.localeCompare(right.createdAt);
  });
  return ordered.slice(1).map((loser) => ({ id: loser.id, scopeId: loser.scopeId }));
};

const levelOf = (scopeId: string): string | null => parseScopeId(scopeId)?.level ?? null;

const levelSpecificity = (scopeId: string): number => LEVEL_SPECIFICITY[levelOf(scopeId) ?? ''] ?? 0;

/** The confidence the write was classified with, when it recorded one. */
const decisionConfidence = (row: MemoryDoctorRow): number | null => {
  const decision = row.metadata.scopeDecision;
  if (!decision || typeof decision !== 'object') {
    return null;
  }
  const confidence = (decision as { confidence?: unknown }).confidence;
  return typeof confidence === 'number' ? confidence : null;
};

/** Whether the classification was unsure enough to deserve a second look. */
const isLowConfidence = (row: MemoryDoctorRow): boolean => {
  const confidence = decisionConfidence(row);
  return confidence !== null && confidence < MEMORY_DOCTOR_TRUSTED_CONFIDENCE;
};

const describeIndexHealth = (health: {
  tableExists: boolean;
  scopedColumns: boolean;
  compositeIndex: boolean;
  rowsWithoutScope: number;
  totalRows: number;
}): string => {
  if (!health.tableExists) {
    return 'Memory has not been created yet: there is nothing to audit.';
  }
  if (!health.scopedColumns) {
    return 'The memory table has no scope columns: it still carries the previous schema.';
  }
  if (!health.compositeIndex) {
    return 'The scope index does not exist and scoped reads degrade into a full scan.';
  }
  if (health.rowsWithoutScope > 0) {
    return `${health.rowsWithoutScope} memory/memories carry no scope.`;
  }
  return `The scope index exists and all ${health.totalRows} memory/memories carry a scope.`;
};
