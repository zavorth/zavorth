import { useEffect, useState, type ReactElement } from 'react';

export interface FadeTextProps {
  readonly children: string;
  readonly durationMs?: number | undefined;
  readonly className?: string | undefined;
}

/**
 * Text wrapper providing smooth opacity cross-fading when content updates.
 */
export function FadeText({
  children,
  durationMs = 180,
  className,
}: FadeTextProps): ReactElement {
  const [currentText, setCurrentText] = useState(children);
  const [opacity, setOpacity] = useState(1);

  useEffect(() => {
    if (children !== currentText) {
      setOpacity(0);
      const timer = setTimeout(() => {
        setCurrentText(children);
        setOpacity(1);
      }, durationMs);
      return () => clearTimeout(timer);
    }
  }, [children, currentText, durationMs]);

  return (
    <span
      className={className}
      style={{
        opacity,
        transition: `opacity ${durationMs}ms var(--zv-motion-ease-standard)`,
        display: 'inline-block',
      }}
    >
      {currentText}
    </span>
  );
}
