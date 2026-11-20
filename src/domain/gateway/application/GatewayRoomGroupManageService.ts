/**
 * GatewayRoomGroupManageService — permite que o LLM opere a sala pelo gateway.
 *
 * Cada operação passa pelos mesmos handlers do control socket (sem caminho
 * paralelo), e cada operação é auditada. O LLM nunca escreve diretamente na
 * sala; ele solicita uma operação e o host valida e executa.
 *
 * Operações suportadas:
 *  - create: cria uma nova sala (grupo) com política e líder opcionais.
 *  - invite: adiciona um membro à sala.
 *  - set_leader: define o líder da sala (apenas se política for 'lead').
 *  - set_policy: muda a política de roteamento da sala.
 *  - send: envia uma mensagem em nome do grupo (room.send).
 *
 * Cada operação retorna um resultado estruturado com sucesso/erro e é
 * registrada em um log de auditoria para rastreabilidade.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';

export type GatewayRoomGroupManageOp =
  | 'create'
  | 'invite'
  | 'set_leader'
  | 'set_policy'
  | 'send';

export type GatewayRoomGroupManageResult =
  | { ok: true; op: GatewayRoomGroupManageOp; groupId: string; data: Record<string, unknown> }
  | { ok: false; op: GatewayRoomGroupManageOp; groupId: string; error: string };

export interface GatewayRoomGroupManageRecord {
  readonly id: string;
  readonly groupId: string;
  readonly op: GatewayRoomGroupManageOp;
  readonly actorSessionId: string;
  readonly params: Record<string, unknown>;
  readonly result: GatewayRoomGroupManageResult;
  readonly at: string;
}

export type GatewayRoomGroupManageOptions = {
  /** Diretório onde os logs de auditoria são gravados. */
  readonly directory?: string;
};

const DEFAULT_GROUP_MANAGE_DIR = path.resolve(process.cwd(), 'data', 'runtime', 'group-manage');

export class GatewayRoomGroupManageService {
  private readonly directory: string;
  private readonly recordsByGroup: Map<string, GatewayRoomGroupManageRecord[]> = new Map();

  constructor(options: GatewayRoomGroupManageOptions = {}) {
    this.directory = options.directory ?? envString('ZAVORTH_GROUP_MANAGE_DIR') ?? DEFAULT_GROUP_MANAGE_DIR;
    fs.mkdirSync(this.directory, { recursive: true });
    this.loadExistingRecords();
  }

  /**
   * Executa uma operação de gerenciamento de grupo. O LLM solicita a
   * operação; o host valida e executa através dos handlers existentes.
   */
  async manage(input: {
    readonly op: GatewayRoomGroupManageOp;
    readonly groupId: string;
    readonly actorSessionId: string;
    readonly params: Record<string, unknown>;
    /** Callback para executar a operação real (ex: room.send, sessions.groups.update). */
    readonly execute: (op: GatewayRoomGroupManageOp, params: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }): Promise<GatewayRoomGroupManageResult> {
    const record: GatewayRoomGroupManageRecord = {
      id: `group-manage-${randomUUID()}`,
      groupId: input.groupId,
      op: input.op,
      actorSessionId: input.actorSessionId,
      params: input.params,
      result: { ok: false, op: input.op, groupId: input.groupId, error: '' },
      at: new Date().toISOString(),
    };

    try {
      const result = await input.execute(input.op, input.params);
      record.result = { ok: true, op: input.op, groupId: input.groupId, data: result };
    } catch (error: unknown) {
      record.result = {
        ok: false,
        op: input.op,
        groupId: input.groupId,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    this.recordsByGroup.get(input.groupId)?.push(record) ?? this.recordsByGroup.set(input.groupId, [record]);
    this.appendToFile(record);

    logger.info('[GatewayRoomGroupManage] operation executed', {
      groupId: input.groupId,
      op: input.op,
      actor: input.actorSessionId,
      ok: record.result.ok,
    });

    return record.result;
  }

  /**
   * Retorna todos os registros de auditoria para um grupo, mais recentes primeiro.
   */
  auditFor(groupId: string): readonly GatewayRoomGroupManageRecord[] {
    return (this.recordsByGroup.get(groupId) ?? []).slice().reverse();
  }

  /** Carrega registros existentes do disco para sobreviver a reinícios. */
  private loadExistingRecords(): void {
    try {
      const files = fs.readdirSync(this.directory);
      for (const file of files) {
        if (!file.endsWith('.jsonl')) continue;
        const groupId = this.extractGroupId(file);
        if (!groupId) continue;
        const records = this.readFile(path.join(this.directory, file));
        if (records.length > 0) {
          this.recordsByGroup.set(groupId, records);
        }
      }
    } catch {
      // Diretório não existe ou está vazio.
    }
  }

  private extractGroupId(fileName: string): string | null {
    const match = fileName.match(/^(.+)-[0-9a-f]{12}\.jsonl$/);
    return match ? match[1] : null;
  }

  private readFile(filePath: string): GatewayRoomGroupManageRecord[] {
    const records: GatewayRoomGroupManageRecord[] = [];
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          records.push({
            id: String(parsed.id),
            groupId: String(parsed.groupId),
            op: parsed.op,
            actorSessionId: String(parsed.actorSessionId),
            params: parsed.params ?? {},
            result: parsed.result,
            at: String(parsed.at),
          });
        } catch {
          // Linha corrompida: pula.
        }
      }
    } catch {
      // Arquivo não existe ou não é legível.
    }
    return records;
  }

  private appendToFile(record: GatewayRoomGroupManageRecord): void {
    const filePath = path.join(this.directory, `${record.groupId}-${this.hashGroupId(record.groupId)}.jsonl`);
    const line = `${JSON.stringify(record)}\n`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, line, 'utf8');
    } catch (error: unknown) {
      logger.warn('[GatewayRoomGroupManage] failed to append record', {
        groupId: record.groupId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private hashGroupId(groupId: string): string {
    // Hash simples e estável para evitar colisões de nome de arquivo.
    let hash = 0;
    for (let i = 0; i < groupId.length; i++) {
      const char = groupId.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16).padStart(12, '0');
  }
}

let roomGroupManageInstance: GatewayRoomGroupManageService | null = null;

/** Process-wide singleton resolver for GatewayRoomGroupManageService. */
export function resolveGatewayRoomGroupManageService(): GatewayRoomGroupManageService {
  roomGroupManageInstance ??= new GatewayRoomGroupManageService();
  return roomGroupManageInstance;
}
