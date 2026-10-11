export * from './ExecutionFacade';
export * from './application/ExecutionUseCases';
export * from './infrastructure/DynamicHierarchySwarmService';
export * from './infrastructure/SwarmScalePlaneService';
export * from './domain/ExecutionDomainTypes';
export * from './infrastructure/InternalExecutionApiAdapter';
export * from './presentation/ExecutionDomainPresenter';

// Consolidated from src/loop/index.ts (M4)
export * from './loop/index.js';

// Absorbed from domain/ops (M10.11 fold)
export * from './infrastructure/ops/index.js';
