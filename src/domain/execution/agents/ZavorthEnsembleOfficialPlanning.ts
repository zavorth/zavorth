/**
 * Role planning for Zavorth Ensemble official swarms.
 *
 * Owns every role-shaping decision before a swarm runs: LLM-assisted role
 * selection with a deterministic sync fallback, library projection into
 * swarm roles, per-role working directories (temp worktrees), tool-spec
 * binding and the docker/WSL strong-isolation command wrappers.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { SwarmRole } from '../infrastructure/sessions/v2/SwarmOrchestrator.js';
import type { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { logger } from '../../../logger.js';
import {
  normalizeKey,
  parseJsonObject,
  resolveSyncRoleSelection,
} from './ZavorthEnsembleHelpers.js';
import type {
  LlmRuntimeChatOptions,
  ZavorthEnsembleIsolationMode,
  ZavorthEnsembleRoleLibraryEntry,
  ZavorthEnsembleRoleSelectionSnapshot,
  ZavorthEnsembleToolSpec,
} from './ZavorthEnsembleTypes.js';

export async function selectRoleIdsForObjective(input: {
  objective: string;
  desiredRoleCount: number;
  library: ZavorthEnsembleRoleLibraryEntry[];
  llmRuntime: Pick<LlmRuntimeService, 'chat'> | null;
}): Promise<ZavorthEnsembleRoleSelectionSnapshot> {
  const fallback = resolveSyncRoleSelection({
    objective: input.objective,
    library: input.library,
    selectedRoleIds: [],
    requestedRoles: [],
    autoSelectRoles: true,
    desiredRoleCount: input.desiredRoleCount,
  });
  if (!input.llmRuntime) {
    return fallback;
  }
  try {
    const available = input.library.map((role) => ({
      id: role.id,
      label: role.label,
      kind: role.kind,
      risk: role.risk,
      scope: role.scope,
      tags: role.tags,
    }));
    const response = await input.llmRuntime.chat(
      [
        {
          role: 'user',
          content: [
            'You are Zavorth Zavorth Ensemble role selector.',
            'Select the smallest useful role set for the objective.',
            'Return JSON only: {"selectedRoleIds":["planner"],"rationale":"short reason"}.',
            'Use only role IDs from the available list. Prefer planner, researcher, verifier and synthesizer for broad work.',
            `Desired role count: ${input.desiredRoleCount}`,
            `Objective: ${input.objective}`,
            `Available roles: ${JSON.stringify(available)}`,
          ].join('\n'),
        },
      ],
      [],
      {
        allowFallback: true,
        telemetry: {
          surface: 'zavorth-ensemble-role-selection',
          runId: 'zavorth-ensemble-role-selection',
          traceId: 'zavorth-ensemble-role-selection',
        },
      } satisfies LlmRuntimeChatOptions,
    );
    const parsed = parseJsonObject(response.content);
    const libraryIds = new Set(input.library.map((role) => role.id));
    const selected = Array.isArray(parsed?.selectedRoleIds)
      ? (parsed.selectedRoleIds as unknown[])
          .map((value: unknown) => normalizeKey(value, ''))
          .filter(
            (value: string, index: number, values: string[]) =>
              libraryIds.has(value) && values.indexOf(value) === index,
          )
          .slice(0, input.desiredRoleCount)
      : [];
    if (selected.length === 0) {
      return fallback;
    }
    return {
      mode: 'llm',
      requestedRoleCount: input.desiredRoleCount,
      selectedRoleIds: selected,
      availableRoleCount: input.library.length,
      rationale: String(parsed?.rationale || 'LLM selected roles from the persistent role library.').slice(0, 400),
    };
  } catch (error: unknown) {
    logger.warn('[Zavorth Ensemble] parsing failed', error);
    return fallback;
  }
}

export function prepareOfficialRoles(
  roles: SwarmRole[],
  input: {
    objective: string;
    maxRoles: number;
    isolationMode: ZavorthEnsembleIsolationMode;
    swarmId: string;
    toolSpecs: ZavorthEnsembleToolSpec[];
    isolationImage?: string | null;
    wslDistro?: string | null;
  },
): SwarmRole[] {
  return roles.slice(0, input.maxRoles).map((role, index) => {
    const id = normalizeKey(role.id || `role-${index + 1}`, `role-${index + 1}`);
    const cwd = resolveRoleCwd(input.swarmId, id, input.isolationMode, role.cwd);
    const toolSpec =
      !role.command && input.toolSpecs.length > 0 ? input.toolSpecs[index % input.toolSpecs.length] : null;
    const commandRole = toolSpec ? applyToolSpecToRole(role, toolSpec) : role;
    const isolatedCommand = applyStrongIsolationWrapper(commandRole, {
      mode: input.isolationMode,
      cwd,
      isolationImage: input.isolationImage,
      wslDistro: input.wslDistro,
    });
    return {
      ...isolatedCommand,
      id,
      label: String(role.label || `Role ${index + 1}`).trim(),
      systemPrompt: String(role.systemPrompt || 'Execute your part of the mission with objective, auditable output.').trim(),
      cwd,
      toolSpecId: toolSpec?.id || role.toolSpecId || null,
      isolation: {
        mode: input.isolationMode,
        workerId: `${input.swarmId}:${id}`,
        receiptId: `swarm-isolation:${input.swarmId}:${id}`,
        description: `Official Zavorth Ensemble worker for ${id}.`,
      },
    };
  });
}

function resolveRoleCwd(
  swarmId: string,
  roleId: string,
  mode: ZavorthEnsembleIsolationMode,
  requestedCwd?: string,
): string {
  if (mode === 'direct') {
    return requestedCwd || process.cwd();
  }
  if (mode === 'temp-worktree') {
    const root = path.join(os.tmpdir(), 'zavorth-zavorth-ensemble', normalizeKey(swarmId, 'swarm'), roleId);
    fs.mkdirSync(root, { recursive: true });
    return root;
  }
  return requestedCwd || process.cwd();
}

function applyToolSpecToRole(role: SwarmRole, tool: ZavorthEnsembleToolSpec): SwarmRole {
  return {
    ...role,
    command: tool.command,
    args: tool.args?.slice() || [],
    cwd: tool.cwd || role.cwd,
    stdinMode: 'none',
    toolSpecId: tool.id,
  };
}

function applyStrongIsolationWrapper(
  role: SwarmRole,
  input: {
    mode: ZavorthEnsembleIsolationMode;
    cwd: string;
    isolationImage?: string | null;
    wslDistro?: string | null;
  },
): SwarmRole {
  if (!role.command) {
    return role;
  }
  if (input.mode === 'docker') {
    const image = String(input.isolationImage || 'node:22').trim();
    return {
      ...role,
      command: 'docker',
      args: [
        'run',
        '--rm',
        '--network',
        'none',
        '-v',
        `${input.cwd}:/workspace`,
        '-w',
        '/workspace',
        image,
        role.command,
        ...(role.args || []),
      ],
      cwd: input.cwd,
      stdinMode: 'none',
    };
  }
  if (input.mode === 'wsl' && process.platform === 'win32') {
    const distro = String(input.wslDistro || '').trim();
    return {
      ...role,
      command: 'wsl.exe',
      args: [...(distro ? ['-d', distro] : []), '--cd', input.cwd, '--', role.command, ...(role.args || [])],
      cwd: input.cwd,
      stdinMode: 'none',
    };
  }
  return role;
}

export function rolesFromLibrary(library: ZavorthEnsembleRoleLibraryEntry[], ids: string[]): SwarmRole[] {
  const wanted = new Set(ids.map((id) => normalizeKey(id, '')));
  return library
    .filter((entry) => wanted.has(entry.id))
    .map(
      (entry): SwarmRole => ({
        id: entry.id,
        label: entry.label,
        systemPrompt: entry.systemPrompt,
      }),
    );
}
