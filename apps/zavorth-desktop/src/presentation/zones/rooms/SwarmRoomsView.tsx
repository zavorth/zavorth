import React from 'react';
import { IconArrowLeft } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { WorkspaceConversationsView } from '../conversations/WorkspaceConversationsView';

export interface SwarmRoomsViewProps {
  readonly onNavigateBack: () => void;
  readonly className?: string;
}

/**
 * Unified Salas surface: delegates directly to `WorkspaceConversationsView`
 * so rooms, threads, reactions, federation peers, Agora activity, and LAN
 * sharing share one cohesive implementation without fragmented dual UIs.
 * The conversations view owns no back affordance, so this wrapper provides
 * the shell-level exit its callers pass in.
 */
export const SwarmRoomsView: React.FC<SwarmRoomsViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  return (
    <div className={`flex min-h-0 flex-1 flex-col ${className}`}>
      <div className="flex items-center gap-2 px-3 pt-3">
        <button
          type="button"
          onClick={onNavigateBack}
          className="p-1.5 rounded-lg hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          title={t('action.back')}
          aria-label={t('action.back')}
        >
          <IconArrowLeft size={16} />
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <WorkspaceConversationsView />
      </div>
    </div>
  );
};
