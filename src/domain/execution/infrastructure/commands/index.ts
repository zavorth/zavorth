export * from '../../../../contracts/commands/UniversalCommandContract.js';
export * from './UniversalCommandRegistry.js';
export * from './CommandToToolAdapter.js';
export * from './BuiltinWaveCommandDescriptors.js';
export * from './CliCommandBridge.js';
export * from './builtin/RedeemCommandDescriptor.js';
export * from './builtin/ResourceBudgetCommandDescriptor.js';
export * from './builtin/AutomationSchedulerCommandDescriptor.js';

import { globalCommandRegistry } from './UniversalCommandRegistry.js';
import { getBuiltinWaveCommandDescriptors } from './BuiltinWaveCommandDescriptors.js';
import { registerCliCommandsInUniversalRegistry } from './CliCommandBridge.js';
import { registerBuiltinSlashCommandPluginsOnKernel } from '../../../ecosystem/plugins/SlashCommandKernelPlugins.js';
import { registerCoreCliDomainCommandPlugins } from '../../../ecosystem/plugins/CliDomainCommandPlugins.js';
import { getSharedZavorthPluginKernel } from '../../../ecosystem/plugins/ZavorthPluginKernel.js';

let initialized = false;

export async function initializeBuiltinCommands(): Promise<void> {
  if (initialized) {
    return;
  }
  initialized = true;
  const kernel = getSharedZavorthPluginKernel();
  registerBuiltinSlashCommandPluginsOnKernel(
    kernel,
    globalCommandRegistry,
    getBuiltinWaveCommandDescriptors(),
  );
  registerCoreCliDomainCommandPlugins(kernel, globalCommandRegistry);
  await registerCliCommandsInUniversalRegistry();
}

export function resetBuiltinCommandsForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetBuiltinCommandsForTests is only allowed in test environment');
  }
  initialized = false;
  globalCommandRegistry.clear();
}
