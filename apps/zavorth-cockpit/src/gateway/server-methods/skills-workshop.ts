import path from 'node:path';
import fs from 'node:fs';
import {
  ErrorCodes,
  validateSkillsWorkshopListParams,
  validateSkillsWorkshopChangesParams,
  validateSkillsWorkshopReadParams,
  validateSkillsWorkshopArchiveParams,
  validateSkillsWorkshopRestoreParams,
  type SkillsWorkshopListResult,
  type SkillsWorkshopChangesResult,
  type SkillsWorkshopReadResult,
  type SkillWorkshopChange,
  type SkillWorkshopDraft,
  type SkillWorkshopSkillSummary,
  type SkillWorkshopArchivedSkill,
} from '../../../packages/gateway-protocol/src/index.js';
import { SkillWorkshopBridgeService } from '../../../../../src/domain/skills/application/SkillWorkshopBridgeService.js';
import { formatErrorMessage } from '../../infra/errors.js';
import { respondError } from './response.js';
import type { GatewayRequestHandlers } from './types.js';
import { defineValidatedGatewayHandler } from './validation.js';

let sharedBridgeService: SkillWorkshopBridgeService | null = null;

export function getSharedSkillWorkshopBridge(): SkillWorkshopBridgeService {
  if (!sharedBridgeService) {
    const defaultSkillsDir = path.resolve(
      process.env.HOME || process.env.USERPROFILE || '.',
      '.gemini',
      'config',
      'skills'
    );
    sharedBridgeService = new SkillWorkshopBridgeService({
      skillsRootDirectory: defaultSkillsDir,
    });
  }
  return sharedBridgeService;
}

export const skillsWorkshopHandlers: GatewayRequestHandlers = {
  'skills.workshop.list': defineValidatedGatewayHandler(
    'skills.workshop.list',
    validateSkillsWorkshopListParams,
    async ({ params, respond }) => {
      try {
        const bridge = getSharedSkillWorkshopBridge();
        const agentId = params.agentId || 'zavorth-prime';

        const [installed, proposals] = await Promise.all([
          bridge.listInstalledSkills(),
          bridge.listProposals({ status: 'proposed' }),
        ]);

        const skills: SkillWorkshopSkillSummary[] = installed.map((s) => {
          let sizeBytes = 1024;
          let updatedAtMs = Date.now();
          try {
            const stat = fs.statSync(s.path);
            sizeBytes = stat.size;
            updatedAtMs = stat.mtimeMs;
          } catch {
            // Use defaults if stat fails
          }
          return {
            name: s.name,
            description: s.description,
            updatedAtMs,
            sizeBytes,
            files: ['SKILL.md'],
          };
        });

        const drafts: SkillWorkshopDraft[] = proposals.map((p) => ({
          id: p.id,
          skillName: p.skillName,
          summary: p.description,
          createdAtMs: new Date(p.createdAt).getTime(),
        }));

        const archived: SkillWorkshopArchivedSkill[] = [];

        const result: SkillsWorkshopListResult = {
          agentId,
          mode: 'auto',
          root: path.resolve(process.env.HOME || process.env.USERPROFILE || '.', '.gemini', 'config', 'skills'),
          skills,
          archived,
          drafts,
        };

        respond(true, result, undefined);
      } catch (err) {
        respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
      }
    }
  ),

  'skills.workshop.changes': defineValidatedGatewayHandler(
    'skills.workshop.changes',
    validateSkillsWorkshopChangesParams,
    async ({ params, respond }) => {
      try {
        const bridge = getSharedSkillWorkshopBridge();
        const agentId = params.agentId || 'zavorth-prime';
        const limit = params.limit ?? 50;

        const auditChanges = await bridge.getAuditChanges(limit);
        const changes: SkillWorkshopChange[] = auditChanges.map((c) => ({
          id: c.id,
          agentId,
          skillName: c.skillName,
          action: c.action === 'approve' ? 'create' : c.action === 'reject' ? 'archive' : 'patch',
          actor: 'review',
          summary: c.notes || `Workshop mutation: ${c.action} on ${c.skillName}`,
          versionId: c.versionId,
          createdAtMs: new Date(c.timestamp).getTime(),
        }));

        const result: SkillsWorkshopChangesResult = { changes };
        respond(true, result, undefined);
      } catch (err) {
        respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
      }
    }
  ),

  'skills.workshop.read': defineValidatedGatewayHandler(
    'skills.workshop.read',
    validateSkillsWorkshopReadParams,
    async ({ params, respond }) => {
      try {
        const bridge = getSharedSkillWorkshopBridge();
        const { name, draftId, filePath } = params;
        const requestedFile = filePath || 'SKILL.md';

        if (draftId) {
          const proposal = await bridge.getProposal(draftId);
          if (!proposal) {
            respondError(respond, ErrorCodes.NOT_FOUND, `Draft proposal ${draftId} not found`);
            return;
          }
          const content = proposal.skillPackage.skillMarkdown;
          const result: SkillsWorkshopReadResult = {
            name: proposal.skillName,
            filePath: requestedFile,
            content,
            files: ['SKILL.md'],
          };
          respond(true, result, undefined);
          return;
        }

        // Live skill read
        const installed = await bridge.listInstalledSkills();
        const found = installed.find((s) => s.name === name);
        if (!found) {
          respondError(respond, ErrorCodes.NOT_FOUND, `Skill ${name} not found`);
          return;
        }

        const content = fs.existsSync(found.path) ? fs.readFileSync(found.path, 'utf8') : '';
        const result: SkillsWorkshopReadResult = {
          name,
          filePath: requestedFile,
          content,
          files: ['SKILL.md'],
        };
        respond(true, result, undefined);
      } catch (err) {
        respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
      }
    }
  ),

  'skills.workshop.applyDraft': async ({ params, respond, context }) => {
    try {
      const bridge = getSharedSkillWorkshopBridge();
      const p = params as { name: string; draftId: string; agentId?: string };
      if (!p.draftId) {
        respondError(respond, ErrorCodes.INVALID_PARAMS, 'draftId is required to apply draft');
        return;
      }

      await bridge.approveProposal(p.draftId, 'operator');
      const changes = await bridge.getAuditChanges(10);
      const mappedChanges: SkillWorkshopChange[] = changes.map((c) => ({
        id: c.id,
        agentId: p.agentId || 'zavorth-prime',
        skillName: c.skillName,
        action: 'create',
        actor: 'review',
        summary: c.notes || `Applied draft ${p.draftId}`,
        createdAtMs: new Date(c.timestamp).getTime(),
      }));

      respond(true, { changes: mappedChanges }, undefined);
    } catch (err) {
      respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
    }
  },

  'skills.workshop.discardDraft': async ({ params, respond, context }) => {
    try {
      const bridge = getSharedSkillWorkshopBridge();
      const p = params as { name: string; draftId: string; agentId?: string };
      if (!p.draftId) {
        respondError(respond, ErrorCodes.INVALID_PARAMS, 'draftId is required to discard draft');
        return;
      }

      await bridge.rejectProposal(p.draftId, 'operator', 'Discarded via Cockpit Workshop');
      const changes = await bridge.getAuditChanges(10);
      const mappedChanges: SkillWorkshopChange[] = changes.map((c) => ({
        id: c.id,
        agentId: p.agentId || 'zavorth-prime',
        skillName: c.skillName,
        action: 'archive',
        actor: 'review',
        summary: c.notes || `Discarded draft ${p.draftId}`,
        createdAtMs: new Date(c.timestamp).getTime(),
      }));

      respond(true, { changes: mappedChanges }, undefined);
    } catch (err) {
      respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
    }
  },

  'skills.workshop.archive': defineValidatedGatewayHandler(
    'skills.workshop.archive',
    validateSkillsWorkshopArchiveParams,
    async ({ params, respond }) => {
      try {
        respond(
          true,
          {
            change: {
              id: `chg-${Date.now()}`,
              agentId: params.agentId || 'zavorth-prime',
              skillName: params.name,
              action: 'archive',
              actor: 'user',
              summary: `Archived ${params.name}`,
              createdAtMs: Date.now(),
            },
          },
          undefined
        );
      } catch (err) {
        respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
      }
    }
  ),

  'skills.workshop.restore': defineValidatedGatewayHandler(
    'skills.workshop.restore',
    validateSkillsWorkshopRestoreParams,
    async ({ params, respond }) => {
      try {
        respond(
          true,
          {
            change: {
              id: `chg-${Date.now()}`,
              agentId: params.agentId || 'zavorth-prime',
              skillName: params.name,
              action: 'restore',
              actor: 'user',
              summary: `Restored ${params.name}`,
              createdAtMs: Date.now(),
            },
          },
          undefined
        );
      } catch (err) {
        respondError(respond, ErrorCodes.INTERNAL_ERROR, formatErrorMessage(err));
      }
    }
  ),
};
