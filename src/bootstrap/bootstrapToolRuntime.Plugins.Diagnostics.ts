import { DiagnosticsPrometheusService } from '../domain/observability/DiagnosticsPrometheusService.js';
import { DiagnosticsOtelService } from '../domain/observability/DiagnosticsOtelService.js';

export function createDiagnosticsPrometheusService(): DiagnosticsPrometheusService {
  return new DiagnosticsPrometheusService();
}

export function createDiagnosticsOtelService(): DiagnosticsOtelService {
  return new DiagnosticsOtelService();
}
