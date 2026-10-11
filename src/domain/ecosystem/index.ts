export * from './EcosystemFacade.js';
// Consolidated from src/plugin-sdk/index.ts (M6)
export * from './plugin-sdk/index.js';

// Absorbed from domain/platform-ecosystem (M10.1 split-brain merge)
export * from './PlatformEcosystemFacade.js';
export * from './application/PlatformEcosystemUseCases.js';
export * from './domain/PlatformEcosystemDomainTypes.js';
export * from './infrastructure/PlatformEcosystemAdapter.js';
export * from './presentation/PlatformEcosystemDomainPresenter.js';
// Absorbed from domain/platform (M10.1 split-brain merge)
export * from './PlatformFacade.js';
export * from './domain/PlatformDomainTypes.js';

// Absorbed from domain/skills (M10.2 split-brain merge)
export * from './application/PromoteSkillUseCase.js';
export * from './domain/SkillAuditPorts.js';

// Absorbed from domain/external-agents (M10.4 fold)
export * from './domain/external-agents/index.js';
