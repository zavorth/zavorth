/**
 * Workflow run vocabulary.
 *
 * Type-only re-export of the canonical workflow snapshot declarations so the
 * guarded domain tiers can depend on them from an allowed root. The concrete
 * services keep their own import path; identity is preserved by the re-export.
 */
export type * from '../../domain/execution/workflow-run/WorkflowRunTypes.js';
