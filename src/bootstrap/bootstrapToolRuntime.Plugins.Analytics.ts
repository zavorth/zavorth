import { UsageAnalyticsService } from '../domain/observability/UsageAnalyticsService.js';
import { CostAnalyticsService } from '../domain/governance/CostAnalyticsService.js';
import { QualityMetricsService } from '../domain/observability/QualityMetricsService.js';

export function createUsageAnalyticsService(): UsageAnalyticsService {
  return new UsageAnalyticsService();
}

export function createCostAnalyticsService(): CostAnalyticsService {
  return new CostAnalyticsService();
}

export function createQualityMetricsService(): QualityMetricsService {
  return new QualityMetricsService();
}
