import { DiagnosticsPrometheusService } from '../services/plugins/DiagnosticsPrometheusService.js';
import { DiagnosticsOtelService } from '../services/plugins/DiagnosticsOtelService.js';

export function createDiagnosticsPrometheusService(): DiagnosticsPrometheusService {
  return new DiagnosticsPrometheusService();
}

export function createDiagnosticsOtelService(): DiagnosticsOtelService {
  return new DiagnosticsOtelService();
}
