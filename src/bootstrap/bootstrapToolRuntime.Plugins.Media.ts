import { ZavorthVisionService } from '../domain/channels/media/ZavorthVisionService.js';
import { ZavorthAudioAnalyzerService } from '../domain/channels/media/ZavorthAudioAnalyzerService.js';
import { ZavorthVideoAnalyzerService } from '../domain/channels/media/ZavorthVideoAnalyzerService.js';

export function createZavorthVisionService(): ZavorthVisionService {
  return new ZavorthVisionService();
}

export function createZavorthAudioAnalyzerService(): ZavorthAudioAnalyzerService {
  return new ZavorthAudioAnalyzerService();
}

export function createZavorthVideoAnalyzerService(): ZavorthVideoAnalyzerService {
  return new ZavorthVideoAnalyzerService();
}
