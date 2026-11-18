import type { CSSProperties, ReactElement } from 'react';
import { CHROME_ICONS, EDITOR_ICONS, isChromeIconName } from './registry';
import type { IconName } from './registry';

/** Custom-property carrier for the icon box size. */
type IconStyle = CSSProperties & { '--zv-icon-size': string };

export interface IconProps {
  /** Qualified icon name. The family prefix is part of the name. */
  readonly name: IconName;
  /** Box size in pixels. Defaults to 16. */
  readonly size?: number;
  /** Stroke width for the chrome family. Defaults to 1.75. */
  readonly stroke?: number;
  /** Class applied to the rendered element. */
  readonly className?: string;
  /**
   * Accessible name. When it is absent the icon is decorative and is hidden
   * from assistive technology.
   */
  readonly label?: string;
}

function iconSizeStyle(size: number): IconStyle {
  return { '--zv-icon-size': `${size}px` };
}

/**
 * Renders an icon from the closed Zavorth registry.
 *
 * The chrome family is drawn as an SVG, the editor family as a glyph. Callers
 * never choose the technique: they choose the icon, and the family decides how
 * it is drawn.
 */
export function Icon({ name, size = 16, stroke = 1.75, className, label }: IconProps): ReactElement | null {
  const accessibility = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  if (!name || typeof name !== 'string') {
    return null;
  }

  if (isChromeIconName(name)) {
    const Glyph = CHROME_ICONS[name];
    if (!Glyph) return null;
    return (
      <Glyph
        size={size}
        stroke={stroke}
        className={className}
        {...accessibility}
      />
    );
  }

  const codicon = EDITOR_ICONS[name];
  if (!codicon) return null;
  const editorClassName = `codicon codicon-${codicon} zv-codicon ${className ?? ''}`.trim();
  return (
    <span
      className={editorClassName}
      style={iconSizeStyle(size)}
      data-codicon={codicon}
      {...accessibility}
    />
  );
}
