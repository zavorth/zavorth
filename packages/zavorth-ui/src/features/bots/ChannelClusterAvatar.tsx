import React from 'react';
import { ProceduralAvatar } from './ProceduralAvatar';

export interface ChannelMemberAvatar {
  readonly id: string;
  readonly name: string;
  readonly shape?: string | undefined;
  readonly color?: string | undefined;
}

export interface ChannelClusterAvatarProps {
  readonly members: readonly ChannelMemberAvatar[];
  readonly size?: number | undefined;
  readonly className?: string | undefined;
}

/**
 * Group avatar for a channel.
 *
 * A single member shows its own face; a group shows up to four faces on a
 * polar grid with a counter for the remainder.
 */
export const ChannelClusterAvatar: React.FC<ChannelClusterAvatarProps> = ({
  members,
  size = 36,
  className = '',
}) => {
  if (!members || members.length === 0) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-xl bg-zv-raised border border-zv-line text-zv-muted ${className}`}
        style={{ width: size, height: size }}
      >
        <span className="text-[11px] font-mono font-medium">#</span>
      </div>
    );
  }

  if (members.length === 1) {
    const member = members[0]!;
    return (
      <div className={`shrink-0 ${className}`} style={{ width: size, height: size }}>
        <ProceduralAvatar name={member.name} shape={member.shape} color={member.color} size={size} />
      </div>
    );
  }

  const faceSize = Math.round(size * 0.54);
  const shownMembers = members.length <= 4 ? members : members.slice(0, 3);
  const hiddenCount = members.length - shownMembers.length;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      data-testid="channel-cluster-avatar"
    >
      <div
        className="grid grid-cols-2 grid-rows-2 w-full h-full place-items-center"
        style={{ gap: '1px' }}
      >
        {shownMembers.map((member, index) => (
          <div
            key={member.id || index}
            className="flex items-center justify-center rounded-full overflow-visible ring-2 ring-zv-canvas shadow-xs"
            style={{ width: faceSize, height: faceSize, zIndex: index + 1 }}
          >
            <ProceduralAvatar name={member.name} shape={member.shape} color={member.color} size={faceSize} />
          </div>
        ))}

        {hiddenCount > 0 && (
          <div
            className="flex items-center justify-center rounded-full bg-zv-violet-soft border border-zv-line-violet text-zv-violet text-[9.5px] font-bold font-mono shadow-xs"
            style={{ width: faceSize, height: faceSize, zIndex: 10 }}
            title={`+${hiddenCount}`}
          >
            +{hiddenCount}
          </div>
        )}
      </div>
    </div>
  );
};
