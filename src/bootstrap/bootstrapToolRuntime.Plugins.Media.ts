import { ZavorthVisionService } from '../services/plugins/ZavorthVisionService.js';
import { ZavorthAudioAnalyzerService } from '../services/plugins/ZavorthAudioAnalyzerService.js';
import { ZavorthVideoAnalyzerService } from '../services/plugins/ZavorthVideoAnalyzerService.js';

export function createZavorthVisionService(): ZavorthVisionService {
  return new ZavorthVisionService();
}

export function createZavorthAudioAnalyzerService(): ZavorthAudioAnalyzerService {
  return new ZavorthAudioAnalyzerService();
}

export function createZavorthVideoAnalyzerService(): ZavorthVideoAnalyzerService {
  return new ZavorthVideoAnalyzerService();
}
