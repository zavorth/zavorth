import * as path from 'path';
import {
  firstArg,
  stateDir,
  readArray,
  readJson,
  render,
} from '../ZavorthCliSharedHelpers.js';
import { PluginStateBridgeService } from "../../../domain/ecosystem/infrastructure/plugins/PluginStateBridgeService.js";
import { PLUGIN_HELP_LINES } from './ZavorthCliPluginsHelp.js';
import {
  isPluginsControlPlaneAction,
  handlePluginsControlPlane,
} from './ZavorthCliPluginsControlPlaneHandler.js';
import {
  isPluginsAuthoringAction,
  handlePluginsAuthoring,
} from './ZavorthCliPluginsAuthoringHandler.js';
import { handlePluginsLifecycle } from './ZavorthCliPluginsLifecycleHandler.js';
import {
  isPluginsNativeCatalogAction,
  handlePluginsNativeCatalog,
} from './ZavorthCliPluginsNativeCatalogHandler.js';

type JsonObject = Record<string, unknown>;

export async function runPlugins(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'list');
  const pkg = (await readJson(path.join(root, 'package.json'), {})) as JsonObject;
  const deps = Object.keys({
    ...((pkg.dependencies as JsonObject) || {}),
    ...((pkg.devDependencies as JsonObject) || {}),
  });
  const pluginFile = path.join(stateDir(root), 'plugins.json');
  const local = await readArray(pluginFile);
  const runtimeFile = path.join(stateDir(root), 'plugins-runtime.json');
  const bridge = new PluginStateBridgeService({ projectRoot: root });

  if (action === 'help' || action === '--help' || action === '-h') {
    return render(args, 'Zavorth plugins', PLUGIN_HELP_LINES, { ok: true, commands: PLUGIN_HELP_LINES });
  }

  if (isPluginsNativeCatalogAction(action)) {
    return handlePluginsNativeCatalog(root, args);
  }

  if (isPluginsControlPlaneAction(action)) {
    return handlePluginsControlPlane(root, args, action, bridge);
  }

  if (isPluginsAuthoringAction(action)) {
    return handlePluginsAuthoring(root, args, action, bridge);
  }

  return handlePluginsLifecycle(root, args, action, bridge, local, pluginFile, runtimeFile, deps);
}
