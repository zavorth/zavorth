import { MemorySupermemoryService } from '../services/plugins/MemorySupermemoryService.js';
import { MemoryByteroverService } from '../services/plugins/MemoryByteroverService.js';
import { MemoryHindsightService } from '../services/plugins/MemoryHindsightService.js';
import { MemoryHolographicService } from '../services/plugins/MemoryHolographicService.js';
import { MemoryRetainDBService } from '../services/plugins/MemoryRetainDBService.js';
import { MemorySemanticCacheService } from '../services/plugins/MemorySemanticCacheService.js';
import { MemoryLanceDBService } from '../services/plugins/MemoryLanceDBService.js';
import { MemoryHonchoService } from '../services/plugins/MemoryHonchoService.js';
import { MemoryQdrantService } from '../services/plugins/MemoryQdrantService.js';
import { ActiveMemoryService } from '../services/plugins/ActiveMemoryService.js';

export function createActiveMemoryService(): ActiveMemoryService {
  return new ActiveMemoryService();
}

export function createMemoryLanceDBService(): MemoryLanceDBService {
  return new MemoryLanceDBService();
}

export function createMemoryHonchoService(): MemoryHonchoService {
  return new MemoryHonchoService();
}

export function createMemoryQdrantService(): MemoryQdrantService {
  return new MemoryQdrantService();
}

export function createMemorySupermemoryService(): MemorySupermemoryService {
  return new MemorySupermemoryService();
}

export function createMemoryByteroverService(): MemoryByteroverService {
  return new MemoryByteroverService();
}

export function createMemoryHindsightService(): MemoryHindsightService {
  return new MemoryHindsightService();
}

export function createMemoryHolographicService(): MemoryHolographicService {
  return new MemoryHolographicService();
}

export function createMemoryRetainDBService(): MemoryRetainDBService {
  return new MemoryRetainDBService();
}

export function createMemorySemanticCacheService(): MemorySemanticCacheService {
  return new MemorySemanticCacheService();
}
