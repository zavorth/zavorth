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
    const faceSize = Math.floor(size * 0.62);
    const m1 = members[0]!;
    const m2 = members[1]!;

    return (
      <div
        className={`relative inline-block shrink-0 select-none ${className}`}
        style={{ width: size, height: size }}
        data-testid="channel-cluster-avatar"
      >
        <div
          className="absolute transition-transform duration-200 hover:scale-105"
          style={{
            top: 0,
            left: 0,
            width: faceSize,
            height: faceSize,
            zIndex: 1,
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.25))',
          }}
        >
          <ProceduralAvatar name={m1.name} shape={m1.shape} color={m1.color} size={faceSize} />
        </div>
        <div
          className="absolute transition-transform duration-200 hover:scale-105"
          style={{
            top: size - faceSize,
            left: size - faceSize,
            width: faceSize,
            height: faceSize,
            zIndex: 2,
            filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.3))',
          }}
        >
          <ProceduralAvatar name={m2.name} shape={m2.shape} color={m2.color} size={faceSize} />
        </div>
      </div>
    );
  }

  if (members.length === 3) {
    const faceSize = Math.floor(size * 0.54);
    const mTop = members[0]!;
    const mLeft = members[1]!;
    const mRight = members[2]!;
    const topCenterX = Math.round((size - faceSize) / 2);
    const bottomY = size - faceSize;
    const rightX = size - faceSize;

    return (
      <div
        className={`relative inline-block shrink-0 select-none ${className}`}
        style={{ width: size, height: size }}
        data-testid="channel-cluster-avatar"
      >
        {/* Top Center Character Blob */}
        <div
          className="absolute transition-transform duration-200 hover:scale-105"
          style={{
            top: 0,
            left: topCenterX,
            width: faceSize,
            height: faceSize,
            zIndex: 3,
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.25))',
          }}
        >
          <ProceduralAvatar name={mTop.name} shape={mTop.shape} color={mTop.color} size={faceSize} />
        </div>

        {/* Bottom Left Character Blob */}
        <div
          className="absolute transition-transform duration-200 hover:scale-105"
          style={{
            top: bottomY,
            left: 0,
            width: faceSize,
            height: faceSize,
            zIndex: 2,
            filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.3))',
          }}
        >
          <ProceduralAvatar name={mLeft.name} shape={mLeft.shape} color={mLeft.color} size={faceSize} />
        </div>

        {/* Bottom Right Character Blob */}
        <div
          className="absolute transition-transform duration-200 hover:scale-105"
          style={{
            top: bottomY,
            left: rightX,
            width: faceSize,
            height: faceSize,
            zIndex: 1,
            filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.3))',
          }}
        >
          <ProceduralAvatar name={mRight.name} shape={mRight.shape} color={mRight.color} size={faceSize} />
        </div>
      </div>
    );
  }

  // 4 or more members: render organic quad cluster (2x2 snug pile touching together)
  // Limited to top 4 agents so all 4 cute faces and eyes are clearly visible
  const faceSize = Math.floor(size * 0.50);
  const m1 = members[0]!;
  const m2 = members[1]!;
  const m3 = members[2]!;
  const m4 = members[3]!;
  const offset = size - faceSize;

  return (
    <div
      className={`relative inline-block shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      data-testid="channel-cluster-avatar"
    >
      {/* Top Left Blob */}
      <div
        className="absolute transition-transform duration-200 hover:scale-105"
        style={{
          top: 0,
          left: 0,
          width: faceSize,
          height: faceSize,
          zIndex: 4,
          filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))',
        }}
      >
        <ProceduralAvatar name={m1.name} shape={m1.shape} color={m1.color} size={faceSize} />
      </div>

      {/* Top Right Blob */}
      <div
        className="absolute transition-transform duration-200 hover:scale-105"
        style={{
          top: 0,
          left: offset,
          width: faceSize,
          height: faceSize,
          zIndex: 3,
          filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))',
        }}
      >
        <ProceduralAvatar name={m2.name} shape={m2.shape} color={m2.color} size={faceSize} />
      </div>

      {/* Bottom Left Blob */}
      <div
        className="absolute transition-transform duration-200 hover:scale-105"
        style={{
          top: offset,
          left: 0,
          width: faceSize,
          height: faceSize,
          zIndex: 2,
          filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))',
        }}
      >
        <ProceduralAvatar name={m3.name} shape={m3.shape} color={m3.color} size={faceSize} />
      </div>

      {/* Bottom Right Blob */}
      <div
        className="absolute transition-transform duration-200 hover:scale-105"
        style={{
          top: offset,
          left: offset,
          width: faceSize,
          height: faceSize,
          zIndex: 1,
          filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))',
        }}
      >
        <ProceduralAvatar name={m4.name} shape={m4.shape} color={m4.color} size={faceSize} />
      </div>
    </div>
  );
};
