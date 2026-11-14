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
 * Organic teammate cluster avatar for multi-agent channels.
 *
 * Renders an authentic triangular cluster of procedural character avatars
 * touching together, exactly matching the autonomous team cluster visual.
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
        data-testid="channel-cluster-avatar"
      >
        <span className="text-[11px] font-mono font-medium">#</span>
      </div>
    );
  }

  if (members.length === 1) {
    const member = members[0]!;
    return (
      <div
        className={`shrink-0 ${className}`}
        style={{ width: size, height: size }}
        data-testid="channel-cluster-avatar"
      >
        <ProceduralAvatar name={member.name} shape={member.shape} color={member.color} size={size} />
      </div>
    );
  }

  if (members.length === 2) {
    const faceSize = Math.round(size * 0.64);
    const m1 = members[0]!;
    const m2 = members[1]!;

    return (
      <div
        className={`relative inline-block shrink-0 select-none ${className}`}
        style={{ width: size, height: size }}
        data-testid="channel-cluster-avatar"
      >
        <div
          className="absolute top-0 left-0 transition-transform duration-200 hover:scale-105"
          style={{ width: faceSize, height: faceSize, zIndex: 1, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))' }}
        >
          <ProceduralAvatar name={m1.name} shape={m1.shape} color={m1.color} size={faceSize} />
        </div>
        <div
          className="absolute bottom-0 right-0 transition-transform duration-200 hover:scale-105"
          style={{ width: faceSize, height: faceSize, zIndex: 2, filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.3))' }}
        >
          <ProceduralAvatar name={m2.name} shape={m2.shape} color={m2.color} size={faceSize} />
        </div>
      </div>
    );
  }

  // 3 or more members: render organic triangular cluster touching together (top-center, bottom-left, bottom-right)
  const faceSize = Math.round(size * 0.58);
  const mTop = members[0]!;
  const mLeft = members[1]!;
  const mRight = members[2]!;

  return (
    <div
      className={`relative inline-block shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      data-testid="channel-cluster-avatar"
    >
      {/* Top Center Character Blob */}
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 transition-transform duration-200 hover:scale-105"
        style={{ width: faceSize, height: faceSize, zIndex: 3, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.25))' }}
      >
        <ProceduralAvatar name={mTop.name} shape={mTop.shape} color={mTop.color} size={faceSize} />
      </div>

      {/* Bottom Left Character Blob */}
      <div
        className="absolute bottom-0 left-0 transition-transform duration-200 hover:scale-105"
        style={{ width: faceSize, height: faceSize, zIndex: 2, filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.3))' }}
      >
        <ProceduralAvatar name={mLeft.name} shape={mLeft.shape} color={mLeft.color} size={faceSize} />
      </div>

      {/* Bottom Right Character Blob */}
      <div
        className="absolute bottom-0 right-0 transition-transform duration-200 hover:scale-105"
        style={{ width: faceSize, height: faceSize, zIndex: 1, filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.3))' }}
      >
        <ProceduralAvatar name={mRight.name} shape={mRight.shape} color={mRight.color} size={faceSize} />
      </div>
    </div>
  );
};
