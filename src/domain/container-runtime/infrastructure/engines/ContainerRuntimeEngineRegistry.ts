/**
 * ContainerRuntimeEngineRegistry — registers all available ContainerEngine
 * implementations into the EngineRegistryService at bootstrap.
 *
 * This is the single place where concrete engines are wired into the CRM.
 * To add a new engine, import it here and register it. Consumers (sparks,
 * browser, desktop, terminal, MCP) never import engines directly — they ask
 * the IEngineRegistry / IContainerRuntimeManager.
 */
import { EngineRegistryService } from '../../application/EngineRegistryService.js';
import { DockerEngine } from './docker/DockerEngine.js';
import { PodmanEngine } from './podman/PodmanEngine.js';
import { FirecrackerEngine } from './firecracker/FirecrackerEngine.js';
import { LocalJailEngine } from './local-jail/LocalJailEngine.js';
import { WasmEngine } from './wasm/WasmEngine.js';
import { DesktopEngine } from './desktop/DesktopEngine.js';
import { RemoteSshEngine } from './remote-ssh/RemoteSshEngine.js';
import { logger } from '../../../../logger.js';

let registered = false;

/**
 * Registers every available engine into the given registry. Idempotent.
 * Engines that are unavailable on this host are still registered — their
 * isAvailable() will return false at runtime and the CRM fallback chain will
 * skip them automatically.
 */
export function registerAllContainerEngines(registry: EngineRegistryService): void {
  if (registered) {
    return;
  }

  registry.register(new DockerEngine());
  registry.register(new PodmanEngine());
  registry.register(new FirecrackerEngine());
  registry.register(new LocalJailEngine());
  registry.register(new WasmEngine());
  registry.register(new DesktopEngine());
  registry.register(new RemoteSshEngine({ host: 'localhost', user: 'zavorth' }));

  registered = true;
  logger.info('[ContainerRuntimeEngineRegistry] All 7 container engines registered.');
}
