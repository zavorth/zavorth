/**
 * Cost Rules — Domain Layer (T-19)
 *
 * Business rules for cost management: budget thresholds,
 * quota checking, and cost summaries per API key.
 * Uses the ADR-010 canonical provider event ledger for authoritative accounting.
 *
 * @module domain/costRules
 */

import { logger } from '@/shared/utils/logger';
import {
saveBudget,
  loadBudget,
  saveCostEntry,
  loadCostEntries,
  deleteAllCostData,
} from "../lib/db/domainState";
import type { CanonicalEventAggregation, CanonicalEventQuery } from '../../../../contracts/runtime/model/index.js';
import { TelemetryLedgerService } from '../../../../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';

interface BudgetConfig {
  dailyLimitUsd: number;
  monthlyLimitUsd?: number;
  warningThreshold?: number;
}

interface CostEntry {
  cost: number;
  timestamp: number;
}

function toCostEntries(value: unknown): CostEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: CostEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const cost = typeof record.cost === "number" ? record.cost : Number(record.cost ?? 0);
    const timestamp =
      typeof record.timestamp === "number" ? record.timestamp : Number(record.timestamp ?? 0);
    if (!Number.isFinite(cost) || !Number.isFinite(timestamp)) continue;
    entries.push({ cost, timestamp });
  }
  return entries;
}

/** Lazy-initialized canonical ledger for budget queries. */
let canonicalLedger: TelemetryLedgerService | null = null;

function getCanonicalLedger(): TelemetryLedgerService {
  if (!canonicalLedger) {
    canonicalLedger = new TelemetryLedgerService();
  }
  return canonicalLedger;
}

/**
 * @typedef {Object} BudgetConfig
 * @property {number} dailyLimitUsd - Max daily spend in USD
 * @property {number} [monthlyLimitUsd] - Max monthly spend in USD
 * @property {number} [warningThreshold=0.8] - Alert when usage reaches this fraction
 */

/**
 * @typedef {Object} CostEntry
 * @property {number} cost - Cost in USD
 * @property {number} timestamp - Unix timestamp
 */

/** @type {Map<string, BudgetConfig>} In-memory cache for budgets */
const budgets = new Map<string, BudgetConfig>();

/** @type {boolean} */
let _budgetsLoaded = false;

/**
 * Set budget for an API key.
 *
 * @param {string} apiKeyId
 * @param {BudgetConfig} config
 */
export function setBudget(apiKeyId: string, config: BudgetConfig) {
  const normalized = {
    dailyLimitUsd: config.dailyLimitUsd,
    monthlyLimitUsd: config.monthlyLimitUsd || 0,
    warningThreshold: config.warningThreshold ?? 0.8,
  };
  budgets.set(apiKeyId, normalized);
  try {
    saveBudget(apiKeyId, normalized);
  } catch (error: unknown) {// Non-critical: in-memory still works
      logger.warn('[cost Rules] operation failed', error);
    }
}

/**
 * Get budget config for an API key.
 *
 * @param {string} apiKeyId
 * @returns {BudgetConfig | null}
 */
export function getBudget(apiKeyId: string): BudgetConfig | null {
  // Check in-memory cache first
  if (budgets.has(apiKeyId)) {
    return budgets.get(apiKeyId);
  }
  // Try loading from DB
  try {
    const fromDb = loadBudget(apiKeyId) as BudgetConfig | null;
    if (fromDb) {
      budgets.set(apiKeyId, fromDb);
      return fromDb;
    }
  } catch (error: unknown) {// DB may not be ready
      logger.warn('[cost Rules] cache operation failed', error);
    }
  return null;
}

/**
 * Record a cost for an API key.
 *
 * @param {string} apiKeyId
 * @param {number} cost - Cost in USD
 */
export function recordCost(apiKeyId: string, cost: number): void {
  const timestamp = Date.now();
  try {
    saveCostEntry(apiKeyId, cost, timestamp);
  } catch (error: unknown) {// Non-critical
      logger.warn('[cost Rules] operation failed', error);
    }
}

/**
 * Check if an API key has remaining budget using canonical event ledger.
 * Includes pending reservations in the budget calculation (strict pre-call).
 * Fails closed when accounting or pricing is unavailable.
 *
 * @param {string} apiKeyId
 * @param {number} [estimatedCostMicroUsd=0] - Estimated cost in microUSD for pre-call reservation
 * @returns {{ allowed: boolean, reason?: string, dailyUsed: number, dailyLimit: number, warningReached: boolean, pendingReservations: number }}
 */
export async function checkBudget(apiKeyId: string, estimatedCostMicroUsd = 0): Promise<{
  allowed: boolean;
  reason?: string;
  dailyUsed: number;
  dailyLimit: number;
  warningReached: boolean;
  pendingReservations: number;
}> {
  const budget = getBudget(apiKeyId);
  if (!budget) {
    return { allowed: true, dailyUsed: 0, dailyLimit: 0, warningReached: false, pendingReservations: 0 };
  }

  const ledger = getCanonicalLedger();
  
  // Get today's total cost from canonical events (completed events only)
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const since = todayStart.toISOString();
  
  let dailyTotalMicroUsd = 0;
  let pendingReservationsMicroUsd = 0;
  
  try {
    // Query completed events for today
    const aggregation = await ledger.getCanonicalEventAggregation({
      since,
      // Filter by session/api key if needed
    });
    dailyTotalMicroUsd = aggregation.totalCostMicroUsd;
    
    // Query pending reservations (in-flight events)
    const pendingAggregation = await ledger.getCanonicalEventAggregation({
      since,
      status: 'in-flight',
    });
    pendingReservationsMicroUsd = pendingAggregation.totalCostMicroUsd;
  } catch (error: unknown) {
    // Fail closed: if canonical ledger is unavailable, deny the request
    logger.error('[costRules] Canonical ledger unavailable, failing closed', error);
    return {
      allowed: false,
      reason: 'Budget check failed: canonical accounting unavailable',
      dailyUsed: 0,
      dailyLimit: budget.dailyLimitUsd,
      warningReached: true,
      pendingReservations: 0,
    };
  }
  
  const dailyUsedUsd = dailyTotalMicroUsd / 1_000_000;
  const pendingReservationsUsd = pendingReservationsMicroUsd / 1_000_000;
  const estimatedCostUsd = estimatedCostMicroUsd / 1_000_000;
  const projectedTotal = dailyUsedUsd + pendingReservationsUsd + estimatedCostUsd;
  const warningReached = projectedTotal >= budget.dailyLimitUsd * budget.warningThreshold;

  if (projectedTotal > budget.dailyLimitUsd) {
    return {
      allowed: false,
      reason: `Daily budget exceeded: $${projectedTotal.toFixed(4)} / $${budget.dailyLimitUsd.toFixed(2)} (used: $${dailyUsedUsd.toFixed(4)}, pending: $${pendingReservationsUsd.toFixed(4)}, estimated: $${estimatedCostUsd.toFixed(4)})`,
      dailyUsed: dailyUsedUsd,
      dailyLimit: budget.dailyLimitUsd,
      warningReached: true,
      pendingReservations: pendingReservationsUsd,
    };
  }

  return {
    allowed: true,
    dailyUsed: dailyUsedUsd,
    dailyLimit: budget.dailyLimitUsd,
    warningReached,
    pendingReservations: pendingReservationsUsd,
  };
}

/**
 * Get daily total cost for an API key.
 *
 * @param {string} apiKeyId
 * @returns {number} Total cost today in USD
 */
export function getDailyTotal(apiKeyId: string): number {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const startMs = todayStart.getTime();

  try {
    const entries = toCostEntries(loadCostEntries(apiKeyId, startMs));
    return entries.reduce((sum, e) => sum + e.cost, 0);
  } catch (error: unknown) {logger.warn('[cost Rules] lifecycle operation failed', error); return 0; }
}

/**
 * Get cost summary for an API key.
 *
 * @param {string} apiKeyId
 * @returns {{ dailyTotal: number, monthlyTotal: number, totalEntries: number, budget: BudgetConfig | null }}
 */
export function getCostSummary(apiKeyId: string) {
  const now = new Date();

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  try {
    const dailyEntries = toCostEntries(loadCostEntries(apiKeyId, todayStart.getTime()));
    const monthlyEntries = toCostEntries(loadCostEntries(apiKeyId, monthStart.getTime()));

    const dailyTotal = dailyEntries.reduce((sum, e) => sum + e.cost, 0);
    const monthlyTotal = monthlyEntries.reduce((sum, e) => sum + e.cost, 0);

    return {
      dailyTotal,
      monthlyTotal,
      totalEntries: monthlyEntries.length,
      budget: getBudget(apiKeyId),
    };
  } catch (error: unknown) {logger.warn('[cost Rules] lifecycle operation failed', error);
    return {
      dailyTotal: 0,
      monthlyTotal: 0,
      totalEntries: 0,
      budget: getBudget(apiKeyId),
    };
  }
}

/**
 * Clear all cost data (for testing).
 */
export function resetCostData() {
  budgets.clear();
  _budgetsLoaded = false;
  try {
    deleteAllCostData();
  } catch (error: unknown) {// Non-critical
      logger.warn('[cost Rules] delete operation failed', error);
    }
}
