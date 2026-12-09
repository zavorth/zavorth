import React from 'react';
import { WorkspaceConversationsView } from '../conversations/WorkspaceConversationsView';

export interface SwarmRoomsViewProps {
  readonly onNavigateBack: () => void;
  readonly className?: string;
}

/**
 * Unified Salas surface: delegates directly to `WorkspaceConversationsView`
 * so rooms, threads, reactions, federation peers, Agora activity, and LAN
 * sharing share one cohesive implementation without fragmented dual UIs.
 */
export const SwarmRoomsView: React.FC<SwarmRoomsViewProps> = ({
  onNavigateBack,
  className = '',
}) => (
  <WorkspaceConversationsView
    onNavigateBack={onNavigateBack}
    className={className}
  />
);
