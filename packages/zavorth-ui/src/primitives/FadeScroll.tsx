import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';

export interface FadeScrollProps {
  readonly children: ReactNode;
  readonly maxHeight?: string | number | undefined;
  readonly className?: string | undefined;
}

/**
 * Scrollable container applying CSS mask-image linear gradients to dynamically
 * fade out top and bottom overflowing content edges.
 */
export function FadeScroll({
  children,
  maxHeight = '240px',
  className,
}: FadeScrollProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fadeTop, setFadeTop] = useState(false);
  const [fadeBottom, setFadeBottom] = useState(false);

  const updateMask = (): void => {
    const el = containerRef.current;
    if (!el) return;

    const hasTop = el.scrollTop > 4;
    const hasBottom = el.scrollHeight - el.scrollTop - el.clientHeight > 4;

    setFadeTop(hasTop);
    setFadeBottom(hasBottom);
  };

  useEffect(() => {
    updateMask();
    const el = containerRef.current;
    if (!el) return;

    el.addEventListener('scroll', updateMask, { passive: true });
    window.addEventListener('resize', updateMask);
    return () => {
      el.removeEventListener('scroll', updateMask);
      window.removeEventListener('resize', updateMask);
    };
  }, []);

  const maskImage = (() => {
    if (fadeTop && fadeBottom) {
      return 'linear-gradient(to bottom, transparent 0%, black 16px, black calc(100% - 16px), transparent 100%)';
    }
    if (fadeTop) {
      return 'linear-gradient(to bottom, transparent 0%, black 16px, black 100%)';
    }
    if (fadeBottom) {
      return 'linear-gradient(to bottom, black 0%, black calc(100% - 16px), transparent 100%)';
    }
    return 'none';
  })();

  return (
    <div
      ref={containerRef}
      className={className}
      data-fade-top={fadeTop ? 'true' : undefined}
      data-fade-bottom={fadeBottom ? 'true' : undefined}
      style={{
        maxHeight,
        overflowY: 'auto',
        maskImage,
        WebkitMaskImage: maskImage,
      }}
    >
      {children}
    </div>
  );
}
