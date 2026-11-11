import React from 'react';
import {
  IconRobot,
  IconShield,
  IconTerminal2,
  IconSparkles,
  IconDatabase,
  IconCloud,
  IconWorld,
} from '@tabler/icons-react';
import { Icon } from '../../icons';
import { AgentOrb, type AIOrbState, type OrbPaletteConfig } from './AgentOrb';
import { BotFace, type BotFaceShape, type BotFaceExpression } from './BotFace';

export type BotAvatarLook = 'orb' | 'face' | 'pet' | 'ai' | 'icon' | 'data-uri';

export interface BotAvatarProps {
  readonly look?: BotAvatarLook | undefined;
  readonly avatar?: string | undefined;
  readonly name?: string | undefined;
  readonly seed?: string | undefined;
  readonly shape?: BotFaceShape | string | undefined;
  readonly color?: string | undefined;
  readonly orbPalette?: OrbPaletteConfig | undefined;
  readonly orbState?: AIOrbState | undefined;
  readonly expression?: BotFaceExpression | undefined;
  readonly size?: number | undefined;
  readonly still?: boolean | undefined;
  readonly className?: string | undefined;
  readonly title?: string | undefined;
}

export const BotAvatar: React.FC<BotAvatarProps> = ({
  look,
  avatar,
  name = 'agent',
  seed,
  shape,
  color,
  orbPalette,
  orbState = 'idle',
  expression,
  size = 40,
  still = false,
  className = '',
  title,
}) => {
  const isDataUri = String(avatar || '').startsWith('data:');

  // Determine effective look
  let effectiveLook: BotAvatarLook = look || 'orb';
  if (!look) {
    if (isDataUri) {
      effectiveLook = 'data-uri';
    } else if (shape || color) {
      effectiveLook = 'face';
    } else {
      effectiveLook = 'orb';
    }
  }

  if (effectiveLook === 'orb') {
    return (
      <AgentOrb
        size={size}
        state={orbState}
        palette={orbPalette}
        seed={seed || name}
        still={still}
        className={className}
        title={title || name}
      />
    );
  }

  if (effectiveLook === 'face') {
    return (
      <BotFace
        size={size}
        name={name}
        shape={shape}
        color={color}
        expression={expression}
        className={className}
        title={title || name}
      />
    );
  }

  if (effectiveLook === 'pet') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-xl bg-zv-overlay border border-zv-line-accent shrink-0 text-base shadow-xs ${className}`}
        style={{ width: size, height: size }}
        title={title || name}
      >
        <Icon name="chrome.paw" size={16} />
      </div>
    );
  }

  if (effectiveLook === 'data-uri' && isDataUri) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-xl overflow-hidden shrink-0 ${className}`}
        style={{ width: size, height: size }}
        title={title || name}
      >
        <img
          src={avatar}
          alt={name}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  // Fallback icon rendering
  const renderIcon = () => {
    const iconSize = Math.max(Math.round(size * 0.55), 14);
    switch (avatar) {
      case 'shield':
        return <IconShield size={iconSize} className="text-zv-warning" />;
      case 'terminal':
        return <IconTerminal2 size={iconSize} className="text-zv-success" />;
      case 'sparkles':
        return <IconSparkles size={iconSize} className="text-zv-accent" />;
      case 'database':
        return <IconDatabase size={iconSize} className="text-zv-file-neutral" />;
      case 'cloud':
        return <IconCloud size={iconSize} className="text-zv-file-accent" />;
      case 'globe':
        return <IconWorld size={iconSize} className="text-zv-accent" />;
      case 'robot':
      default:
        return <IconRobot size={iconSize} className="text-zv-accent" />;
    }
  };

  return (
    <div
      className={`inline-flex items-center justify-center rounded-xl bg-zv-sunken border border-zv-line shrink-0 shadow-xs ${className}`}
      style={{ width: size, height: size }}
      title={title || name}
      data-testid="bot-avatar-icon"
    >
      {renderIcon()}
    </div>
  );
};
