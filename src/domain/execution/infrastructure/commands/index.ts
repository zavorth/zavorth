export * from '../../../../contracts/commands/UniversalCommandContract.js';
export * from './UniversalCommandRegistry.js';
export * from './CommandToToolAdapter.js';
export * from './BuiltinWaveCommandDescriptors.js';
export * from './CliCommandBridge.js';
export * from './builtin/RedeemCommandDescriptor.js';
export * from './builtin/ResourceBudgetCommandDescriptor.js';
export * from './builtin/AutomationSchedulerCommandDescriptor.js';
export * from './builtin/ProviderAuthoringCommandDescriptor.js';
export * from './builtin/SparkCommandDescriptor.js';

import { globalCommandRegistry } from './UniversalCommandRegistry.js';
import { getBuiltinWaveCommandDescriptors } from './BuiltinWaveCommandDescriptors.js';
import { registerCliCommandsInUniversalRegistry } from './CliCommandBridge.js';

let initialized = false;

export function initializeBuiltinCommands(): void {
  if (initialized) {
    return;
  }
  initialized = true;
  for (const descriptor of getBuiltinWaveCommandDescriptors()) {
    globalCommandRegistry.register(descriptor);
  }
  // Every CLI product command also lives in the universal registry so the
  // slash-command surface can reach it; wave/agent aliases keep priority.
  registerCliCommandsInUniversalRegistry();
}

export function resetBuiltinCommandsForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetBuiltinCommandsForTests is only allowed in test environment');
  }
  initialized = false;
  globalCommandRegistry.clear();
}
