import { useEffect, useState, type ReactElement } from 'react';

export interface DecodeTextProps {
  readonly text: string;
  readonly durationMs?: number | undefined;
  readonly scrambleChars?: string | undefined;
  readonly className?: string | undefined;
  readonly onComplete?: (() => void) | undefined;
}

const DEFAULT_SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+~';

/**
 * Text decryption / scramble animation resolving into target string over time.
 */
export function DecodeText({
  text,
  durationMs = 600,
  scrambleChars = DEFAULT_SCRAMBLE_CHARS,
  className,
  onComplete,
}: DecodeTextProps): ReactElement {
  const [displayText, setDisplayText] = useState(text);

  useEffect(() => {
    let frameId: number;
    const startTime = Date.now();
    const length = text.length;

    const tick = (): void => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const revealedCount = Math.floor(progress * length);

      let result = '';
      for (let i = 0; i < length; i++) {
        if (i < revealedCount) {
          result += text[i];
        } else if (text[i] === ' ') {
          result += ' ';
        } else {
          const randomIndex = Math.floor(Math.random() * scrambleChars.length);
          result += scrambleChars[randomIndex];
        }
      }

      setDisplayText(result);

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayText(text);
        onComplete?.();
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [text, durationMs, scrambleChars, onComplete]);

  return <span className={className}>{displayText}</span>;
}
