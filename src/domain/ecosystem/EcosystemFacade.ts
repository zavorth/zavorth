import { DomainFacadeBase, type DomainSnapshot } from '../../shared/kernel/DomainFacadeBase.js';
import { PLUGIN_PERMISSIONS } from './plugin-sdk/manifest.js';
import { SecurityEngine } from './tool-runtime/security/SecurityEngine.js';

type EcosystemFacadeRuntime = {
  now?: () => Date;
};

export type EcosystemDomainSnapshot = DomainSnapshot & {
  metrics: {
    pluginPermissions: number;
    sandboxGateReady: boolean;
    consolidatedContexts: number;
  };
};

export class EcosystemFacade extends DomainFacadeBase<EcosystemDomainSnapshot> {
  constructor(runtime: EcosystemFacadeRuntime = {}) {
    super('ecosystem', 'Ecosystem', runtime.now);
  }

  public buildSnapshot(): EcosystemDomainSnapshot {
    const sandboxGateReady = typeof SecurityEngine.authorizeExecution === 'function';

    return this.composeSnapshot({
      summary:
        'Ecosystem facade active: skills, plugin SDK, MCP, tools and tool runtime consolidated with a pluggable execution sandbox.',
      details: [
        `${PLUGIN_PERMISSIONS.length} plugin permissions declared by the plugin SDK manifest.`,
        'Tool execution authorization is pluggable via ToolExecutionSandboxPort; the default adapter enforces the cooperative SecurityEngine gate (intent sanitization, schema validation, OS/IoT/Web sandbox checks).',
      ],
      metrics: {
        pluginPermissions: PLUGIN_PERMISSIONS.length,
        sandboxGateReady,
        consolidatedContexts: 5,
      },
    }) as EcosystemDomainSnapshot;
  }
}
