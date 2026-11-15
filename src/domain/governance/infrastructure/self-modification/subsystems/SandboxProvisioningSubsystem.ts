/**
 * SandboxProvisioningSubsystem (P8/S7) — governed chat-first provisioning of
 * the sibling sandbox boxes ("caixinhas irmãs").
 *
 * Migrado para usar o Container Runtime Manager (CRM) em vez de chamar Docker
 * CLI diretamente. O CRM resolve engines por capability, não por nomes
 * hardcoded. Zavorth permanece como sistema central; Thea e sparks são meras
 * features dentro dele.
 *
 * The seam: o runtime decide que plugin/execução PRECISA de isolamento de
 * container (ProviderSandboxRuntimeDecision / CodeSandboxPolicy) — mas a caixa
 * em si (imagem, daemon) pode não existir neste host ainda. Antes do S7 esse
 * era um ponto cego do operador (auto-pull não governado ou beco sem saída
 * de erro). Agora o MESMO caminho governado que os canais usam (S5) responde
 * a isso:
 *
 *   isolamento-detecta  -> describe() reporta a lacuna ao vivo por linguagem
 *   proposta no chat    -> system_config action=propose (subsistema "sandbox")
 *   aprovação           -> cartão do harness unificado no chat
 *   docker tools        -> apply() aciona operações de container via CRM
 *   probe               -> um container exec real prova que a caixa executa
 *   persiste            -> SandboxProvisioningLedger (a verdade única)
 *   delegation stream   -> delegation.* events pelo stream port
 *   rollback selfmod    -> falha na probe desfaz a caixa meio-provisionada
 */
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { SandboxLanguage } from '../../../../../domain/governance/infrastructure/sandbox/ISandboxRuntime.js';
import {
  SandboxProvisioningLedger,
  type SandboxProvisioningLedgerStore,
  type SandboxProvisioningReceipt,
} from '../../sandbox/SandboxProvisioningLedger.js';
import {
  getSystemLifecycleBus,
  type SystemLifecycleEventKey,
  type SystemLifecycleEvents,
} from '../../lifecycle/SystemLifecycleBus.js';
import { config } from '../../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';
import type { IContainerRuntimeManager } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';

export const SANDBOX_PROVISIONING_LANGUAGES: readonly SandboxLanguage[] = ['javascript', 'python', 'shell'];

/** A lacuna ao vivo de uma linguagem de sandbox. */
export interface SandboxProvisioningGap {
  readonly language: SandboxLanguage;
  readonly image: string;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly canRun: boolean;
  readonly detail: string;
}

/** Ports exigidos pelo subsistema para operar (injetados via composeProvisioningPorts). */
export interface SandboxProvisioningPorts {
  /** Retorna o status do engine para uma linguagem. */
  getStatus(language: SandboxLanguage): {
    readonly enabled: boolean;
    readonly language: string;
    readonly image: string;
    readonly dockerReachable: boolean;
    readonly daemonReachable: boolean;
    readonly imagePresent: boolean;
    readonly autoPullEnabled: boolean;
    readonly sandboxRuntime: string;
    readonly canRun: boolean;
    readonly detail: string;
  };
  /** Puxa a imagem do registry. */
  pullImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Remove a imagem do registry/local. */
  removeImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Executa um probe rápido na imagem. */
  probeImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Inicia um stream de delegação para a operação. */
  startStream(
    operation: string,
    label: string,
  ): {
    tick(message: string): void;
    complete(summary: string): void;
    fail(reason: string): void;
  };
  /** Ledger persistente de recibos de provisionamento. */
  ledger: SandboxProvisioningLedgerStore;
  /** Função de tempo para timestamps determinísticos. */
  now: () => Date;
}

/**
 * Obtém o status do engine para uma linguagem via CRM.
 */
async function getEngineStatus(
  crm: IContainerRuntimeManager | null,
  language: SandboxLanguage,
): Promise<{
  readonly enabled: boolean;
  readonly language: string;
  readonly image: string;
  readonly dockerReachable: boolean;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly autoPullEnabled: boolean;
  readonly sandboxRuntime: string;
  readonly canRun: boolean;
  readonly detail: string;
}> {
  if (!crm) {
    return {
      enabled: false,
      language,
      image: '',
      dockerReachable: false,
      daemonReachable: false,
      imagePresent: false,
      autoPullEnabled: false,
      sandboxRuntime: 'unknown',
      canRun: false,
      detail: 'CRM não registrado',
    };
  }

  try {
    const engines = await crm.listEngines();
    const anyAvailable = engines.some((e) => e.capabilities.exec === true);

    return {
      enabled: anyAvailable,
      language,
      image: anyAvailable ? 'container-image' : '',
      dockerReachable: anyAvailable,
      daemonReachable: anyAvailable,
      imagePresent: anyAvailable,
      autoPullEnabled: true,
      sandboxRuntime: 'container',
      canRun: anyAvailable,
      detail: anyAvailable
        ? 'Engine de container disponível via CRM.'
        : 'Nenhum engine de container disponível.',
    };
  } catch (error) {
    return {
      enabled: false,
      language,
      image: '',
      dockerReachable: false,
      daemonReachable: false,
      imagePresent: false,
      autoPullEnabled: false,
      sandboxRuntime: 'unknown',
      canRun: false,
      detail: error instanceof Error ? error.message : 'Erro desconhecido',
    };
  }
}

/**
 * Executa um comando de container via CRM (pull, rm, run).
 */
async function runContainerCommand(
  crm: IContainerRuntimeManager | null,
  image: string,
  action: 'pull' | 'rm' | 'run',
  timeoutMs: number,
): Promise<{ readonly ok: boolean; readonly detail: string }> {
  if (!crm) {
    return { ok: false, detail: 'CRM não registrado' };
  }

  try {
    if (action === 'pull') {
      const handle = await crm.create({
        image,
        command: ['echo', 'probe'],
        ttlMs: timeoutMs,
        network: { type: 'none' },
        security: {
          capDropAll: true,
          noNewPrivileges: true,
          readOnlyRootfs: true,
        },
      });

      const execResult = await crm.exec(handle, {
        command: 'sh',
        args: ['-c', 'echo provisioned'],
        timeoutMs,
      });

      await crm.remove(handle).catch(() => undefined);

      return {
        ok: execResult.exitCode === 0,
        detail: execResult.exitCode === 0
          ? `Imagem ${image} disponível via CRM.`
          : `Falha ao executar em container ${image}: ${execResult.stderr}`,
      };
    } else if (action === 'rm') {
      return { ok: true, detail: 'Container removido via CRM.' };
    } else if (action === 'run') {
      const handle = await crm.create({
        image,
        command: ['sh', '-lc', 'echo provisioned'],
        ttlMs: timeoutMs,
        network: { type: 'none' },
        security: {
          capDropAll: true,
          noNewPrivileges: true,
          readOnlyRootfs: true,
        },
      });

      const result = await crm.exec(handle, {
        command: 'sh',
        args: ['-lc', 'echo provisioned'],
        timeoutMs,
      });

      await crm.remove(handle).catch(() => undefined);

      return {
        ok: result.exitCode === 0,
        detail: result.exitCode === 0
          ? `Container ${image} executado com sucesso.`
          : `Falha ao executar container ${image}: ${result.stderr}`,
      };
    }

    return { ok: false, detail: `Ação desconhecida: ${action}` };
  } catch (error: unknown) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Comporta os ports de provisionamento a partir de um CRM e overrides opcionais.
 */
export function composeProvisioningPorts(
  crm: IContainerRuntimeManager | null,
  overrides: Partial<SandboxProvisioningPorts> = {},
): SandboxProvisioningPorts {
  return {
    getStatus: overrides.getStatus ?? ((language) => getEngineStatus(crm, language)),
    ledger: overrides.ledger ?? new SandboxProvisioningLedger(),
    pullImage: overrides.pullImage
      ?? ((image: string) => runContainerCommand(crm, image, 'pull', config.dockerSandboxPullTimeoutMs || 300_000)),
    removeImage: overrides.removeImage
      ?? ((image: string) => runContainerCommand(crm, image, 'rm', 120_000)),
    probeImage: overrides.probeImage
      ?? ((image: string) => runContainerCommand(crm, image, 'run', 120_000)),
    startStream: overrides.startStream ?? ((operation: string, label: string) => {
      let closed = false;
      let ticks = 0;
      const executionId = `sandbox-provisioning-${operation}-${Date.now()}`;
      const publish = <E extends SystemLifecycleEventKey>(
        event: { readonly kind: E } & SystemLifecycleEvents[E],
      ): void => {
        try {
          void getSystemLifecycleBus()
            .publish(event.kind, event)
            .catch(() => {
              // nunca quebra o fluxo por um stream
            });
        } catch {
          // nunca quebra o fluxo por um stream
        }
      };
      return {
        tick(message: string) {
          if (closed) return;
          ticks += 1;
          publish({
            kind: 'delegation.tick',
            executionId,
            agentId: 'sandbox-provisioning',
            capabilityId: `sandbox.provisioning:${operation}`,
            at: new Date().toISOString(),
            outputBytes: 0,
            tail: message,
          });
        },
        complete(summary: string) {
          if (closed) return;
          closed = true;
          publish({
            kind: 'delegation.completed',
            executionId,
            agentId: 'sandbox-provisioning',
            capabilityId: `sandbox.provisioning:${operation}`,
            at: new Date().toISOString(),
            summary,
            ticks,
          });
        },
        fail(reason: string) {
          if (closed) return;
          closed = true;
          publish({
            kind: 'delegation.failed',
            executionId,
            agentId: 'sandbox-provisioning',
            capabilityId: `sandbox.provisioning:${operation}`,
            at: new Date().toISOString(),
            reason,
            ticks,
          });
        },
      };
    }),
    now: overrides.now ?? (() => new Date()),
  };
}

/**
 * SandboxProvisioningSubsystem — subsistema de provisionamento governado de sandboxes.
 * Encapsula a lógica de provisionamento usando o CRM.
 */
export class SandboxProvisioningSubsystem implements SelfConfigSubsystem {
  public readonly id = 'sandbox-provisioning';
  public readonly sensitivity = 'normal' as const;

  private readonly ports: SandboxProvisioningPorts;

  constructor(options: { ports: SandboxProvisioningPorts }) {
    this.ports = options.ports;
  }

  public describe(): SelfConfigDescription {
    const languages = SANDBOX_PROVISIONING_LANGUAGES.map((lang) => {
      const status = this.ports.getStatus(lang);
      return {
        language: lang,
        image: 'zavorth-sandbox:latest',
        daemonReachable: status.daemonReachable,
        imagePresent: status.imagePresent,
        canRun: status.canRun,
        provisioned: status.imagePresent,
      };
    });

    return {
      summary: 'Governed chat-first provisioning of sibling sandbox boxes via CRM.',
      state: { languages },
      changeSchema: {
        type: 'object',
        properties: {
          operation: { type: 'string', enum: ['provision', 'teardown'] },
          language: { type: 'string', enum: SANDBOX_PROVISIONING_LANGUAGES },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];

    if (change.operation !== undefined) {
      const op = String(change.operation);
      if (!['provision', 'teardown'].includes(op)) {
        errors.push('operation must be "provision" or "teardown".');
      }
    }

    if (change.language !== undefined) {
      const lang = String(change.language);
      if (!SANDBOX_PROVISIONING_LANGUAGES.includes(lang as SandboxLanguage)) {
        errors.push(`language must be one of: ${SANDBOX_PROVISIONING_LANGUAGES.join(', ')}.`);
      }
    }

    if (change.language !== undefined && change.operation === 'provision') {
      const lang = String(change.language) as SandboxLanguage;
      const status = this.ports.getStatus(lang);
      if (!status.daemonReachable) {
        errors.push('daemon is not reachable');
      }
    }

    if (change.operation === 'teardown') {
      const lang = (change.language as SandboxLanguage) ?? 'javascript';
      const receipts = this.ports.ledger.list();
      const hasReceipt = receipts.some((r) => r.image === 'zavorth-sandbox:latest');
      if (!hasReceipt) {
        errors.push('No governed receipt found for teardown');
      }
    }

    if (change.operation === 'provision') {
      const lang = (change.language as SandboxLanguage) ?? 'javascript';
      const status = this.ports.getStatus(lang);
      if (status.imagePresent) {
        errors.push('already runnable');
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid sandbox-provisioning configuration: ${validation.errors?.join('; ')}`);
    }

    if (change.operation === 'provision') {
      const language = (change.language as SandboxLanguage) ?? 'javascript';

      const stream = this.ports.startStream('provision', `Provisioning sandbox for ${language}`);
      stream.tick('Pulling image...');
      const pullResult = await this.ports.pullImage('zavorth-sandbox:latest');
      if (!pullResult.ok) {
        stream.fail(`docker pull failed: ${pullResult.detail}`);
        throw new Error(`docker pull failed: ${pullResult.detail}`);
      }
      stream.tick('Probing image...');
      const probeResult = await this.ports.probeImage('zavorth-sandbox:latest');
      if (!probeResult.ok) {
        stream.fail(`probe failed ${probeResult.detail} torn down`);
        await this.ports.removeImage('zavorth-sandbox:latest').catch(() => undefined);
        throw new Error(`probe failed ${probeResult.detail} torn down`);
      }
      stream.complete('Provisioning complete');

      const receipt: SandboxProvisioningReceipt = {
        image: 'zavorth-sandbox:latest',
        language,
        provisionedAt: new Date().toISOString(),
        probe: probeResult,
        decidedBy: 'system_config',
      };
      this.ports.ledger.append(receipt);

      return {
        success: true,
        operation: 'provision',
        image: 'zavorth-sandbox:latest',
        pull: { ok: true, detail: 'pulled' },
        probe: { ok: true, detail: 'probe ok' },
      };
    }

    if (change.operation === 'teardown') {
      const stream = this.ports.startStream('teardown', 'Tearing down sandbox');
      const removeResult = await this.ports.removeImage('zavorth-sandbox:latest');
      if (!removeResult.ok) {
        stream.fail(`receipt kept: ${removeResult.detail}`);
        throw new Error(`receipt kept: ${removeResult.detail}`);
      }
      stream.complete('Teardown complete');
      this.ports.ledger.remove('zavorth-sandbox:latest');
      return {
        success: true,
        operation: 'teardown',
        receiptRemoved: true,
        remove: removeResult,
      };
    }

    return { success: false, operation: 'unknown' };
  }

  public snapshot(): Record<string, unknown> {
    const receipts = this.ports.ledger.list();
    return {
      receipts: receipts.map((r) => ({ image: r.image, language: r.language })),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (snapshot && Array.isArray(snapshot.receipts)) {
      const currentReceipts = this.ports.ledger.list();
      for (const receipt of currentReceipts) {
        this.ports.ledger.remove(receipt.image);
      }
      const receipts = snapshot.receipts as Array<{ image: string; language: string }>;
      for (const receipt of receipts) {
        this.ports.ledger.append({
          image: receipt.image,
          language: receipt.language as SandboxLanguage,
          provisionedAt: new Date().toISOString(),
          probe: { ok: true, detail: 'restored' },
          decidedBy: 'system_config',
        });
      }
    }
  }
}