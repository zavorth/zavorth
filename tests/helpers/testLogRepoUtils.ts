import type { LogRepository } from '../../src/shared/infrastructure/storage/LogRepository.js';

export function createTestLogRepo(): LogRepository {
  return {
    log: jest.fn(),
    getRecentLogs: jest.fn(() => []),
  } as unknown as LogRepository;
}
