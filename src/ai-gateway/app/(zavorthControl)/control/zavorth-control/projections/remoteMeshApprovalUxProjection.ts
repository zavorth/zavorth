import type {
  RemoteMeshNotebookApprovalUxCard,
  RemoteMeshNotebookApprovalUxSource,
} from '../../../../../../contracts/sandbox/RemoteMeshNotebookApprovalUxContract.js';
import { RemoteMeshNotebookApprovalUxService } from '../../../../../../domain/security/application/RemoteMeshNotebookApprovalUxService.js';

export const COMMAND_CENTER_REMOTE_MESH_APPROVAL_UX_PROJECTION_VERSION =
  'command-center-remote-mesh-approval-ux/v1' as const;

export type CommandCenterRemoteMeshApprovalUxProjection = {
  projectionVersion: typeof COMMAND_CENTER_REMOTE_MESH_APPROVAL_UX_PROJECTION_VERSION;
  commandCenterReady: true;
  rawJsonRequiredFromUser: false;
  commandActuallyExecuted: false;
  toolActuallyExecuted: false;
  card: RemoteMeshNotebookApprovalUxCard;
};

export function buildCommandCenterRemoteMeshApprovalUxProjection(
  source: RemoteMeshNotebookApprovalUxSource,
  options: { now?: () => Date } = {},
): CommandCenterRemoteMeshApprovalUxProjection {
  const card = new RemoteMeshNotebookApprovalUxService({ now: options.now }).buildCard(
    source,
    'zavorthControl',
  );
  return {
    projectionVersion: COMMAND_CENTER_REMOTE_MESH_APPROVAL_UX_PROJECTION_VERSION,
    commandCenterReady: true,
    rawJsonRequiredFromUser: false,
    commandActuallyExecuted: false,
    toolActuallyExecuted: false,
    card,
  };
}
