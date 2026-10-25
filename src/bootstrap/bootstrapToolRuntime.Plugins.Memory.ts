import { MemorySupermemoryService } from '../domain/memory/infrastructure/stores/MemorySupermemoryService.js';
import { MemoryByteroverService } from '../domain/memory/infrastructure/stores/MemoryByteroverService.js';
import { MemoryHindsightService } from '../domain/memory/infrastructure/stores/MemoryHindsightService.js';
import { MemoryHolographicService } from '../domain/memory/infrastructure/stores/MemoryHolographicService.js';
import { MemoryRetainDBService } from '../domain/memory/infrastructure/stores/MemoryRetainDBService.js';
import { MemorySemanticCacheService } from '../domain/memory/infrastructure/stores/MemorySemanticCacheService.js';
import { MemoryLanceDBService } from '../domain/memory/infrastructure/stores/MemoryLanceDBService.js';
import { MemoryHonchoService } from '../domain/memory/infrastructure/stores/MemoryHonchoService.js';
import { MemoryQdrantService } from '../domain/memory/infrastructure/stores/MemoryQdrantService.js';
import { ActiveMemoryService } from '../domain/memory/infrastructure/stores/ActiveMemoryService.js';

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
