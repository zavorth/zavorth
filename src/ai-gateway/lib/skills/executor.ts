import { skillRegistry } from "./registry";
import { SkillExecution, SkillStatus, SkillHandler } from "./types";
import { getDbInstance } from "../db/core";
import { getSettings } from "../db/settings";
import { protectPayloadForLog } from "../logPayloads";
import { randomUUID } from "crypto";
import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../../../utils/errorLike';

interface SkillExecutionRow {
  id: string;
  skill_id: string;
  api_key_id: string;
  session_id: string | null;
  input: string;
  output: string | null;
  status: string;
  error_message: string | null;
  duration_ms: number | null;
  created_at: string;
}

function rowToExecution(row: SkillExecutionRow): SkillExecution {
  return {
    id: row.id,
    skillId: row.skill_id,
    apiKeyId: row.api_key_id,
    sessionId: row.session_id || "",
    input: JSON.parse(row.input) as Record<string, unknown>,
    output: row.output ? (JSON.parse(row.output) as Record<string, unknown>) : null,
    status: row.status as SkillStatus,
    errorMessage: row.error_message,
    durationMs: row.duration_ms,
    createdAt: new Date(row.created_at),
  };
}

class SkillExecutor {
  private static instance: SkillExecutor;
  private handlers: Map<string, SkillHandler> = new Map();
  private timeout: number = 30000;
  private maxRetries: number = 3;

  private constructor() {}

  static getInstance(): SkillExecutor {
    if (!SkillExecutor.instance) {
      SkillExecutor.instance = new SkillExecutor();
    }
    return SkillExecutor.instance;
  }

  registerHandler(name: string, handler: SkillHandler): void {
    this.handlers.set(name, handler);
  }

  setTimeout(ms: number): void {
    this.timeout = ms;
  }

  setMaxRetries(count: number): void {
    this.maxRetries = count;
  }

  async execute(
    skillName: string,
    input: Record<string, unknown>,
    context: { apiKeyId: string; sessionId?: string }
  ): Promise<SkillExecution> {
    const settings = await getSettings();
    if (settings.skillsEnabled === false) {
      throw new Error("Skills execution is disabled. Enable Skills in Settings > AI.");
    }

    const skill = skillRegistry.getSkill(skillName, context.apiKeyId);
    if (!skill) {
      throw new Error(`Skill not found: ${skillName}`);
    }

    if (!skill.enabled) {
      throw new Error(`Skill is disabled: ${skillName}`);
    }

    const db = getDbInstance();
    const executionId = randomUUID();
    const startTime = Date.now();
    const storedInput = protectPayloadForLog(input);

    try {
      db.prepare(
        `INSERT INTO skill_executions (id, skill_id, api_key_id, session_id, input, status, created_at)
         VALUES (..., ..., ..., ..., ..., ..., ...)`
      ).run(
        executionId,
        skill.id,
        context.apiKeyId,
        context.sessionId || null,
        JSON.stringify(storedInput),
        SkillStatus.RUNNING,
        new Date().toISOString()
      );

      const handler = this.handlers.get(skill.handler);
      if (!handler) {
        throw new Error(`Handler not found: ${skill.handler}`);
      }

      let output: Record<string, unknown> | null = null;
      let errorMessage: string | null = null;
      let status = SkillStatus.SUCCESS;

      try {
        const result = await this.executeWithTimeout(
          handler(input, { apiKeyId: context.apiKeyId, sessionId: context.sessionId || "" })
        );
        output = result;
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.warn('[executor] process execution failed', error);
    errorMessage = String(protectPayloadForLog(err instanceof Error ? err.message : String(err)));
        status = SkillStatus.ERROR;
  }

      const durationMs = Date.now() - startTime;
      const storedOutput = output ? protectPayloadForLog(output) : null;

      db.prepare(
        `UPDATE skill_executions SET output = ..., status = ..., error_message = ..., duration_ms = - WHERE id = ...`
      ).run(storedOutput ? JSON.stringify(storedOutput) : null, status, errorMessage, durationMs, executionId);

      return {
        id: executionId,
        skillId: skill.id,
        apiKeyId: context.apiKeyId,
        sessionId: context.sessionId || "",
        input,
        output,
        status,
        errorMessage,
        durationMs,
        createdAt: new Date(),
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const durationMs = Date.now() - startTime;
      const errorMessage = String(protectPayloadForLog(err instanceof Error ? err.message : String(err)));

      db.prepare(
        `UPDATE skill_executions SET status = ..., error_message = ..., duration_ms = - WHERE id = ...`
      ).run(SkillStatus.ERROR, errorMessage, durationMs, executionId);

      throw err;
    }
  }

  private async executeWithTimeout<T>(promise: Promise<T>): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error("Skill execution timed out")), this.timeout)
      ),
    ]);
  }

  getExecution(executionId: string): SkillExecution | undefined {
    const db = getDbInstance();
    const row = db.prepare("SELECT * FROM skill_executions WHERE id = ...").get(executionId) as
      | SkillExecutionRow
      | undefined;
    if (!row) return undefined;

    return rowToExecution(row);
  }

  listExecutions(apiKeyId?: string, limit: number = 50): SkillExecution[] {
    const db = getDbInstance();
    const rows = (apiKeyId
      ? db
          .prepare(
            "SELECT * FROM skill_executions WHERE api_key_id = - ORDER BY created_at DESC LIMIT ..."
          )
          .all(apiKeyId, limit)
      : db.prepare("SELECT * FROM skill_executions ORDER BY created_at DESC LIMIT ...").all(limit)) as
      | SkillExecutionRow[];

    return rows.map(rowToExecution);
  }
}

export const skillExecutor = SkillExecutor.getInstance();
