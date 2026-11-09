// Value Objects
export * from './domain/value-objects/CompanionVisualPhase.js';
export * from './domain/value-objects/ScreenCoordinates.js';
export * from './domain/value-objects/CompanionShortcutChord.js';

// Entities
export * from './domain/entities/CompanionAttachment.js';
export * from './domain/entities/CompanionMessage.js';

// Events
export * from './domain/events/CompanionSummonedEvent.js';
export * from './domain/events/CompanionVoiceStartedEvent.js';
export * from './domain/events/CompanionTurnCompletedEvent.js';
export * from './domain/events/CompanionDismissedEvent.js';

// Aggregate
export * from './domain/aggregates/CompanionSessionAggregate.js';

// Ports
export * from './application/ports/ICompanionWindowPort.js';
export * from './application/ports/ICompanionScreenCapturePort.js';
export * from './application/ports/ICompanionVoiceDuplexPort.js';
export * from './application/ports/ICompanionHarnessDispatchPort.js';
export * from './application/ports/ICompanionSessionStorePort.js';

// Use Cases
export * from './application/use-cases/SummonCompanionUseCase.js';
export * from './application/use-cases/CaptureActiveScreenUseCase.js';
export * from './application/use-cases/DispatchCompanionPromptUseCase.js';
export * from './application/use-cases/DismissCompanionUseCase.js';

// Adapters
export * from './infrastructure/adapters/InMemoryCompanionSessionStore.js';
export * from './infrastructure/adapters/InProcessCompanionHarnessAdapter.js';

// Experience Control
export * from '../experience/DesktopCompanionControlService.js';
