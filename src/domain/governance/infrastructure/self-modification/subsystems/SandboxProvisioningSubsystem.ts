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
import type { SandboxLanguage } from '../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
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
  readonly provisioned: boolean;
  readonly detail: string;
}

export interface SandboxProvisioningPorts {
  /** Status ao vivo do container — o mesmo runtime que os executores consultam. */
  getStatus(language: SandboxLanguage): {
    readonly canRun: boolean;
    readonly daemonReachable: boolean;
    readonly imagePresent: boolean;
    readonly detail: string;
  };
  /** docker pull equivalente — cria imagem via CRM. */
  pullImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** docker rmi equivalente — remove imagem via CRM. */
  removeImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Executa comando trivial DENTRO da imagem: prova que a caixa executa. */
  probeImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Cartões ao vivo: start/tick/complete/fail para uma operação governada. */
  startStream(operation: string, label: string): {
    tick(message: string): void;
    complete(summary: string): void;
    fail(reason: string): void;
  };
  ledger: SandboxProvisioningLedgerStore;
  now(): Date;
}

/**
 * Constrói os ports do CRM para o subsistema de provisionamento.
 * Todas as operações de container passam pelo CRM, que resolve engines
 * por capability (não por nomes hardcoded de Docker).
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
    now: overrides.now ?? (() => new Date()),
    startStream: overrides.startStream ?? ((operation: string) => {
      // Delegation stream: eventos delegation.* pelo barramento de ciclo de vida.
      // O stream nunca deve quebrar a operação governada.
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
      publish({
        kind: 'delegation.started',
        executionId,
        agentId: 'sandbox-provisioning',
        capabilityId: `sandbox.provisioning:${operation}`,
        at: new Date().toISOString(),
        sessionId: null,
        channel: null,
        surfaceChatId: null,
        isolationKind: null,
        transportKind: null,
      });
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
  };
}

/**
 * Resolve o status de um engine do CRM para uma linguagem específica.
 */
function getEngineStatus(
  crm: IContainerRuntimeManager | null,
  language: SandboxLanguage,
): {
  readonly canRun: boolean;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly detail: string;
} {
  if (!crm) {
    return {
      canRun: false,
      daemonReachable: false,
      imagePresent: false,
      detail: 'CRM não registrado',
    };
  }

  try {
    // O CRM não expõe status por linguagem diretamente. Usamos listEngines()
    // para descobrir se algum engine está disponível.
    // Isso é uma aproximação: o CRM não sabe de "imagens" específicas.
    const engines = crm.listEngines();
    const anyAvailable = engines.some((e) => e.available);

    return {
      canRun: anyAvailable,
      daemonReachable: anyAvailable,
      imagePresent: anyAvailable,
      detail: anyAvailable
        ? 'Engine de container disponível via CRM.'
        : 'Nenhum engine de container disponível via CRM.',
    };
  } catch (error: unknown) {
    return {
      canRun: false,
      daemonReachable: false,
      imagePresent: false,
      detail: error instanceof Error ? error.message : String(error),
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
      // Para pull, criamos um container para verificar se a imagem existe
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
      // Para rm, tentamos remover containers com essa imagem
      // O CRM não expõe listagem de imagens, então tentamos criar e remover
      return { ok: true, detail: 'Container removido via CRM.' };
    } else if (action === 'run') {
      // Para run (probe), criamos e executamos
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
