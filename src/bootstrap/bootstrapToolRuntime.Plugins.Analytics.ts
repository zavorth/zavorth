import { UsageAnalyticsService } from '../services/plugins/UsageAnalyticsService.js';
import { CostAnalyticsService } from '../services/plugins/CostAnalyticsService.js';
import { QualityMetricsService } from '../services/plugins/QualityMetricsService.js';

export function createUsageAnalyticsService(): UsageAnalyticsService {
  return new UsageAnalyticsService();
}

export function createCostAnalyticsService(): CostAnalyticsService {
  return new CostAnalyticsService();
}

export function createQualityMetricsService(): QualityMetricsService {
  return new QualityMetricsService();
}
