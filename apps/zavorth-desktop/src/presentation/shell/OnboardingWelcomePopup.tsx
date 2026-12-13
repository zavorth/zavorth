import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconX } from '@tabler/icons-react';
import {
  $onboardingWelcomeVisible,
  dismissOnboardingWelcomePopup,
} from '@/core/shell/guidedTourStore';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import { AegisCanvasMascot } from '@/presentation/zones/onboarding/AegisCanvasMascot';

const AUTO_DISMISS_MS = 6000;

interface ConfettiParticle {
  readonly id: string;
  readonly side: 'left' | 'right';
  readonly tx: number;
  readonly ty: number;
  readonly rot: number;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly color: string;
  readonly shape: 'pill' | 'dot' | 'diamond';
}

const CONFETTI_PARTICLES: readonly ConfettiParticle[] = [
  { id: 'l1', side: 'left', tx: -68, ty: -32, rot: -140, delayMs: 40, durationMs: 1450, color: 'var(--zv-alias-text-success)', shape: 'pill' },
  { id: 'l2', side: 'left', tx: -88, ty: 8, rot: 210, delayMs: 90, durationMs: 1600, color: 'var(--zv-alias-text-info)', shape: 'diamond' },
  { id: 'l3', side: 'left', tx: -54, ty: 34, rot: -95, delayMs: 120, durationMs: 1500, color: 'var(--zv-alias-text-warning)', shape: 'dot' },
  { id: 'l4', side: 'left', tx: -102, ty: -16, rot: 165, delayMs: 160, durationMs: 1750, color: 'var(--zv-alias-text-accent)', shape: 'pill' },
  { id: 'l5', side: 'left', tx: -46, ty: -42, rot: 110, delayMs: 70, durationMs: 1400, color: 'var(--zv-alias-text-danger)', shape: 'dot' },
  { id: 'l6', side: 'left', tx: -76, ty: 26, rot: -190, delayMs: 190, durationMs: 1680, color: 'var(--zv-alias-text-success)', shape: 'diamond' },
  { id: 'r1', side: 'right', tx: 68, ty: -32, rot: 140, delayMs: 40, durationMs: 1450, color: 'var(--zv-alias-text-success)', shape: 'pill' },
  { id: 'r2', side: 'right', tx: 88, ty: 8, rot: -210, delayMs: 90, durationMs: 1600, color: 'var(--zv-alias-text-info)', shape: 'diamond' },
  { id: 'r3', side: 'right', tx: 54, ty: 34, rot: 95, delayMs: 120, durationMs: 1500, color: 'var(--zv-alias-text-warning)', shape: 'dot' },
  { id: 'r4', side: 'right', tx: 102, ty: -16, rot: -165, delayMs: 160, durationMs: 1750, color: 'var(--zv-alias-text-accent)', shape: 'pill' },
  { id: 'r5', side: 'right', tx: 46, ty: -42, rot: -110, delayMs: 70, durationMs: 1400, color: 'var(--zv-alias-text-danger)', shape: 'dot' },
  { id: 'r6', side: 'right', tx: 76, ty: 26, rot: 190, delayMs: 190, durationMs: 1680, color: 'var(--zv-alias-text-success)', shape: 'diamond' },
];

const POPUP_STYLES = `
  @keyframes zvWelcomePillEnter {
    0% {
      opacity: 0;
      transform: translate3d(0, -14px, 0) scale(0.92);
    }
    65% {
      opacity: 1;
      transform: translate3d(0, 2px, 0) scale(1.015);
    }
    100% {
      opacity: 1;
      transform: translate3d(0, 0, 0) scale(1);
    }
  }

  @keyframes zvWelcomeMascotHop {
    0%, 100% {
      transform: translate3d(0, 0, 0) rotate(0deg);
    }
    28% {
      transform: translate3d(0, -4px, 0) rotate(-3deg);
    }
    56% {
      transform: translate3d(0, 1px, 0) rotate(2.5deg);
    }
    78% {
      transform: translate3d(0, -2px, 0) rotate(-1.5deg);
    }
  }

  @keyframes zvWelcomeConfettiBurst {
    0% {
      opacity: 0;
      transform: translate3d(0, 0, 0) scale(0.35) rotate(0deg);
    }
    16% {
      opacity: 1;
      transform: translate3d(calc(var(--confetti-tx) * 0.42), calc(var(--confetti-ty) * 0.48), 0) scale(1.05) rotate(calc(var(--confetti-rot) * 0.35));
    }
    75% {
      opacity: 0.92;
      transform: translate3d(var(--confetti-tx), var(--confetti-ty), 0) scale(0.95) rotate(var(--confetti-rot));
    }
    100% {
      opacity: 0;
      transform: translate3d(calc(var(--confetti-tx) * 1.12), calc(var(--confetti-ty) + 18px), 0) scale(0.55) rotate(calc(var(--confetti-rot) * 1.2));
    }
  }

  .zv-welcome-pill-enter {
    animation: zvWelcomePillEnter 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .zv-welcome-mascot-hop {
    animation: zvWelcomeMascotHop 1.9s ease-in-out infinite;
  }

  .zv-welcome-confetti {
    animation: zvWelcomeConfettiBurst var(--confetti-dur, 1500ms) cubic-bezier(0.16, 1, 0.3, 1) var(--confetti-delay, 0ms) both;
  }

  @media (prefers-reduced-motion: reduce) {
    .zv-welcome-pill-enter,
    .zv-welcome-mascot-hop,
    .zv-welcome-confetti {
      animation: none !important;
    }
  }
`;

function renderParticleShape(shape: ConfettiParticle['shape'], color: string): React.ReactNode {
  if (shape === 'pill') {
    return (
      <span
        className="block h-2.5 w-1 rounded-full"
        style={{ backgroundColor: color }}
      />
    );
  }
  if (shape === 'diamond') {
    return (
      <span
        className="block size-2 rotate-45 rounded-[2px]"
        style={{ backgroundColor: color }}
      />
    );
  }
  return (
    <span
      className="block size-1.5 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}

export const OnboardingWelcomePopup: React.FC = () => {
  const visible = useStore($onboardingWelcomeVisible);
  const t = useLocaleTranslator();
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!visible || hovered) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissOnboardingWelcomePopup();
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [visible, hovered]);

  if (!visible) {
    return null;
  }

  const title = t('onboarding.welcome.title', {
    defaultValue: 'Congratulations! Welcome to Zavorth',
  });
  const subtitle = t('onboarding.welcome.subtitle', {
    defaultValue: 'Your workspace is ready.',
  });

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="onboarding-welcome-popup"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed top-12 left-1/2 -translate-x-1/2 z-50 pointer-events-auto select-none"
    >
      <style>{POPUP_STYLES}</style>

      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          {CONFETTI_PARTICLES.map((particle) => {
            const style = {
              '--confetti-tx': `${particle.tx}px`,
              '--confetti-ty': `${particle.ty}px`,
              '--confetti-rot': `${particle.rot}deg`,
              '--confetti-delay': `${particle.delayMs}ms`,
              '--confetti-dur': `${particle.durationMs}ms`,
            } as React.CSSProperties;

            return (
              <span
                key={particle.id}
                style={style}
                className={`zv-welcome-confetti absolute top-1/2 -translate-y-1/2 ${
                  particle.side === 'left' ? 'left-3' : 'right-3'
                }`}
              >
                {renderParticleShape(particle.shape, particle.color)}
              </span>
            );
          })}
        </div>

        <div className="zv-welcome-pill-enter group relative flex items-center gap-3 rounded-full border border-zv-line-subtle bg-zv-overlay/95 pl-2.5 pr-3.5 py-2 shadow-zv-xl backdrop-blur-xl ring-1 ring-inset ring-white/5 transition-all duration-200 hover:-translate-y-0.5 hover:border-zv-line">
          <div className="relative flex size-12 shrink-0 items-center justify-center">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 rounded-full bg-zv-success/15 blur-md transition-opacity duration-300 group-hover:opacity-90"
            />
            <div className="zv-welcome-mascot-hop relative z-10 drop-shadow-[0_4px_12px_rgba(3,20,12,0.24)]">
              <AegisCanvasMascot size={54} mood="happy" />
            </div>
          </div>

          <div className="min-w-0 pr-1.5 text-left">
            <p className="text-[13px] font-semibold tracking-[-0.01em] leading-tight text-zv-primary">
              {title}
            </p>
            <p className="mt-0.5 text-[11.5px] leading-tight text-zv-secondary">
              {subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={dismissOnboardingWelcomePopup}
            aria-label={t('action.close', { defaultValue: 'Close' })}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
          >
            <IconX size={14} aria-hidden={true} />
          </button>
        </div>
      </div>
    </div>
  );
};
