/**
 * Canonical workspace continuity context contract.
 *
 * The continuity context is serialized into surface payloads (web and chat
 * surfaces) and embedded into task metadata, so every boundary crossing
 * must be validated with the exported schemas.
 */
import { z } from 'zod';

export const WorkspaceContinuityWorkflowRunSchema = z.object({
  workflowRunId: z.string().nullable(),
  workflow: z.string().nullable(),
  status: z.string().nullable(),
  operatorState: z.enum(['active', 'closed']),
  operatorCloseReason: z.string().nullable(),
  checkpointCount: z.number(),
  lastEvent: z.string().nullable(),
  resumeStage: z
    .object({
      id: z.string().nullable(),
      label: z.string().nullable(),
      status: z.string().nullable(),
      reason: z.string().nullable(),
      prompt: z.string().nullable(),
    })
    .nullable(),
});

export type WorkspaceContinuityWorkflowRun = z.infer<typeof WorkspaceContinuityWorkflowRunSchema>;

export const WorkspaceContinuityActionSchema = z.object({
  kind: z.enum(['resume_workflow', 'open_latest_delivery', 'approve_task']),
  label: z.string(),
  command: z.string(),
  reason: z.string().nullable(),
  workflowRunId: z.string().nullable().optional(),
  stageId: z.string().nullable().optional(),
  taskId: z.string().nullable().optional(),
});

export type WorkspaceContinuityAction = z.infer<typeof WorkspaceContinuityActionSchema>;

export const WorkspaceContinuityContextSchema = z.object({
  titleHint: z.string().nullable(),
  operationalSummary: z.string().nullable(),
  operationalInsight: z.string().nullable(),
  responseStyle: z.string().nullable(),
  workflowRecommendation: z
    .object({
      workflow: z.string().nullable(),
      label: z.string().nullable(),
      reason: z.string().nullable(),
    })
    .nullable(),
  activeFocus: z
    .object({
      label: z.string().nullable(),
      reason: z.string().nullable(),
      taskId: z.string().nullable(),
      source: z.string().nullable(),
    })
    .nullable(),
  recentArtifact: z
    .object({
      name: z.string().nullable(),
      kind: z.string().nullable(),
      path: z.string().nullable(),
      taskId: z.string().nullable(),
    })
    .nullable(),
  workflowRun: WorkspaceContinuityWorkflowRunSchema.nullable(),
  followupPrompt: z.string().nullable(),
  nextActions: z.array(WorkspaceContinuityActionSchema),
});

export type WorkspaceContinuityContext = z.infer<typeof WorkspaceContinuityContextSchema>;
