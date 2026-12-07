import React, { useEffect, useState } from 'react';
import { SoftReveal } from '@zavorth/ui';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import { ZavorthPlushCrewCanvas } from './ZavorthPlushCrewCanvas';

export const InteractiveCrewLineup: React.FC<{ readonly compact?: boolean }> = ({
  compact = false,
}) => (
  <div data-testid="zavorth-crew-lineup" className="flex items-center justify-center select-none">
    <style>{`
      @keyframes zvLoadingBarGlide {
        0% { transform: translateX(-110%); }
        50% { transform: translateX(65%); }
        100% { transform: translateX(210%); }
      }
      @media (prefers-reduced-motion: reduce) {
        .zv-loading-bar { animation: none !important; }
      }
    `}</style>
    <ZavorthPlushCrewCanvas compact={compact} />
  </div>
);

export interface ZavorthLoadingScreenProps {
  readonly label?: string;
  readonly visible?: boolean;
}

const LOADING_LINE_KEYS = [
  'app.loading.opening',
  'app.loading.wakingAgents',
  'app.loading.connectingWorkspace',
] as const;

export const ZavorthLoadingScreen: React.FC<ZavorthLoadingScreenProps> = ({
  label,
  visible = true,
}) => {
  const t = useLocaleTranslator();
  const lines = LOADING_LINE_KEYS;
  const [lineIdx, setLineIdx] = useState(0);

  useEffect(() => {
    if (!visible || label) return;
    const timer = window.setInterval(() => {
      setLineIdx((prev) => (prev + 1) % lines.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [visible, label, lines.length]);

  if (!visible) return null;

  const activeKey = lines[lineIdx] ?? lines[0];

  return (
    <div
      data-testid="zavorth-loading-screen"
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-zv-canvas px-6 text-zv-primary"
    >
      <InteractiveCrewLineup />

      <div className="flex flex-col items-center gap-3">
        <div
          aria-hidden="true"
          className="relative h-1.5 w-32 overflow-hidden rounded-full bg-zv-line/40"
        >
          <div
            className="zv-loading-bar h-full w-1/2 rounded-full bg-zv-success shadow-xs"
            style={{
              animation: 'zvLoadingBarGlide 1.45s cubic-bezier(0.4, 0, 0.2, 1) infinite',
            }}
          />
        </div>

        <p className="m-0 text-[13.5px] font-medium text-zv-muted">
          <SoftReveal text={label ?? t(activeKey)} />
        </p>
      </div>
    </div>
  );
};
