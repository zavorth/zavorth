import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeDefaultActions } from '@zavorth/core';
import '../src/styles.css';
import { I18nProvider } from '../src/i18n';
import {
  SpringSimulation,
  isAudioMuted,
  isHapticsMuted,
  playCompletionSound,
  playWakeSound,
  playTick,
  registerHapticChannel,
  registerAudioObserver,
  toggleAudioMuted,
  toggleHapticsMuted,
  triggerHaptic,
} from '../src/motion';
import type { HapticPulse } from '../src/motion';
import {
  AnimatedIcon,
  AnimatedInt,
  Button,
  CommandPalette,
  ConfirmDialog,
  ContextMenu,
  DecodeText,
  EmptyState,
  ErrorState,
  FadeScroll,
  FadeText,
  FailureCard,
  GlyphSpinner,
  Kbd,
  KbdCombo,
  KbdGroup,
  Loader,
  MenuItem,
  MenuSeparator,
  Popover,
  Skeleton,
  TipKeybindLabel,
} from '../src/primitives';

function ConfirmDialogPreviewPending(): React.ReactElement {
  useEffect(() => {
    const timer = setTimeout(() => {
      const btn = document.querySelector<HTMLButtonElement>('.zv-button--primary');
      btn?.click();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <ConfirmDialog
      open={true}
      onClose={() => {}}
      onConfirm={() => new Promise(() => {})}
      title="Deploying autonomous agent"
      description="Provisioning runtime containers and validating safety boundaries..."
      busyLabel="Deploying..."
    />
  );
}

function ConfirmDialogPreviewError(): React.ReactElement {
  useEffect(() => {
    const timer = setTimeout(() => {
      const btn = document.querySelector<HTMLButtonElement>('.zv-button--primary');
      btn?.click();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <ConfirmDialog
      open={true}
      onClose={() => {}}
      onConfirm={() => {
        throw new Error('Gateway connection failed: status 503 Service Unavailable');
      }}
      title="Sync cluster state"
      description="Attempting to reconcile distributed agent state with the central mesh."
    />
  );
}

function SpringTraceCanvas(): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const startY = 160;
    const targetY = 50;

    // Resolve design tokens dynamically so canvas never uses literal hex
    const rootStyle = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
    const accentColor = rootStyle?.getPropertyValue('--zv-alias-accent-solid').trim() || '';
    const targetLineColor = rootStyle?.getPropertyValue('--zv-alias-border-default').trim() || '';

    if (!accentColor || !targetLineColor) {
      // Honest no-op: if token does not resolve from the CSS environment, skip the trace
      return;
    }

    // Draw dashed target baseline
    ctx.strokeStyle = targetLineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.moveTo(0, targetY);
    ctx.lineTo(canvas.width, targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    // RK4 Simulation trace
    const sim = new SpringSimulation(startY, 0.5, 0.72);
    sim.target = targetY;

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, startY);

    const dt = 1 / 60;
    const totalFrames = 120;
    const xStep = canvas.width / totalFrames;

    for (let frame = 1; frame <= totalFrames; frame++) {
      sim.step(dt);
      const x = frame * xStep;
      const y = sim.value;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <canvas
        ref={canvasRef}
        width={720}
        height={200}
        style={{
          width: '100%',
          maxWidth: '720px',
          height: '200px',
          backgroundColor: 'var(--zv-alias-surface-sunken)',
          border: '1px solid var(--zv-alias-border-default)',
          borderRadius: 'var(--zv-radius-md)',
        }}
      />
      <div style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>
        RK4 Simulation: response = 0.5s, damping = 0.72, start = 160px, target = 50px (deterministic convergence).
      </div>
    </div>
  );
}

const ALL_37_ANIMATIONS = [
  'particle-rise',
  'particle-sway',
  'particle-pop',
  'particle-flash',
  'arc-border',
  'code-card-stream-enter',
  'code-card-stream-glow',
  'intro-caret',
  'intro-dot',
  'intro-float-a',
  'intro-float-b',
  'intro-float-c',
  'intro-hover-a',
  'intro-hover-b',
  'pet-egg-wobble',
  'pet-egg-glow',
  'pet-egg-shadow',
  'pet-reveal-pop',
  'progress-slide',
  'reaction-pop',
  'setting-field-flash',
  'thread-jump-in',
  'thread-jump-out',
  'timeline-loading',
  'tooltip-exit',
  'tour-pop-in',
  'tour-pop-next',
  'tour-arc-spin',
  'kanban-arc-spin',
  'voice-bar-pulse',
  'wake-indicator-breathe',
  'tip-outline-pulse',
  'dock-pulse',
  'dock-shimmer',
  'dock-typing',
  'glyph-spinner-advance',
  'hover-marquee',
] as const;

function ReducedMotionAudit(): React.ReactElement {
  const [evidence, setEvidence] = useState<string>('Auditing computed styles...');

  useEffect(() => {
    const checkEvidence = () => {
      const el = document.querySelector('.zv-anim-dock-pulse');
      if (el && typeof window !== 'undefined') {
        const computed = window.getComputedStyle(el);
        const duration = computed.animationDuration;
        const animation = computed.animationName;
        const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        setEvidence(
          `prefers-reduced-motion: ${isReduced ? 'reduce' : 'no-preference'} | ` +
          `computed animationDuration: ${duration} | animationName: ${animation}`
        );
      }
    };
    checkEvidence();
    const interval = setInterval(checkEvidence, 500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      id="reduced-motion-audit"
      data-testid="reduced-motion-audit"
      style={{
        padding: '0.75rem 1rem',
        border: '1px solid var(--zv-alias-border-default)',
        borderRadius: 'var(--zv-radius-md)',
        background: 'var(--zv-alias-surface-sunken)',
        fontFamily: 'monospace',
        fontSize: '0.75rem',
        color: 'var(--zv-alias-text-default)',
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: '0.25rem', color: 'var(--zv-alias-text-contrast)' }}>
        Reduced Motion Computed Verification:
      </div>
      <div>{evidence}</div>
    </div>
  );
}

function AnimationGallery(): React.ReactElement {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div
        id="animation-gallery-grid"
        data-testid="animation-gallery-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
          gap: '0.75rem',
          maxHeight: '440px',
          overflowY: 'auto',
          padding: '0.75rem',
          border: '1px solid var(--zv-alias-border-default)',
          borderRadius: 'var(--zv-radius-md)',
          background: 'var(--zv-alias-surface-sunken)',
        }}
      >
        {ALL_37_ANIMATIONS.map((name) => (
          <div
            key={name}
            style={{
              padding: '0.75rem 0.5rem',
              border: '1px solid var(--zv-alias-border-default)',
              borderRadius: 'var(--zv-radius-sm)',
              background: 'var(--zv-alias-surface-default)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: '85px',
            }}
          >
            <div
              className={`zv-anim-${name}`}
              style={{
                width: '28px',
                height: '28px',
                margin: '0 auto',
                background: 'var(--zv-alias-accent-solid)',
                borderRadius: name.includes('egg') || name.includes('dot') ? '50%' : 'var(--zv-radius-xs)',
              }}
            />
            <span
              style={{
                display: 'block',
                fontSize: '0.625rem',
                color: 'var(--zv-alias-text-muted)',
                marginTop: '0.5rem',
                wordBreak: 'break-word',
                lineHeight: 1.2,
              }}
            >
              {name}
            </span>
          </div>
        ))}
      </div>
      <ReducedMotionAudit />
    </div>
  );
}

function ChannelInspector(): React.ReactElement {
  const [logs, setLogs] = useState<string[]>([]);
  const [audioMuteState, setAudioMuteState] = useState(isAudioMuted());
  const [hapticsMuteState, setHapticsMuteState] = useState(isHapticsMuted());

  useEffect(() => {
    const unregisterHaptic = registerHapticChannel((pattern, options) => {
      const formatPulse = (p: HapticPulse) => {
        const delayStr = p.delay ? `+${p.delay}ms ` : '';
        const intensityStr = p.intensity !== undefined ? `@${p.intensity.toFixed(2)}` : '';
        return `${delayStr}${p.duration}ms${intensityStr}`;
      };
      const patternStr = `[${pattern.map(formatPulse).join(', ')}]`;
      const intent = options?.intent ?? 'unknown';
      const entry = `haptic:${intent} ${patternStr}`;
      setLogs((prev) => [entry, ...prev.slice(0, 9)]);
    });

    const unregisterAudio = registerAudioObserver((event) => {
      let paramStr = '';
      if (event.cue === 'tick') {
        paramStr = `{${event.params.freq}, ${event.params.dur}}`;
      } else if (event.cue === 'wake') {
        paramStr = `{notes: ${event.params.notes}, ${event.params.dur}s}`;
      } else if (event.cue === 'completion') {
        paramStr = `{preset: #${event.params.presetId} (${event.params.name}), voices: ${event.params.voices}, engines: ${event.params.engines}}`;
      } else {
        paramStr = JSON.stringify(event.params);
      }
      const entry = `audio:${event.cue} ${paramStr}`;
      setLogs((prev) => [entry, ...prev.slice(0, 9)]);
    });

    return () => {
      registerHapticChannel(null);
      unregisterAudio();
    };
  }, []);

  const handleAudioToggle = () => {
    const next = toggleAudioMuted();
    setAudioMuteState(next);
    setLogs((prev) => [`audio:state {muted: ${next}}`, ...prev.slice(0, 9)]);
  };

  const handleHapticsToggle = () => {
    const next = toggleHapticsMuted();
    setHapticsMuteState(next);
    setLogs((prev) => [`haptic:state {muted: ${next}}`, ...prev.slice(0, 9)]);
  };

  const handleWake = () => {
    playWakeSound();
    triggerHaptic('open');
  };

  const handleComplete = () => {
    playCompletionSound(1);
    triggerHaptic('success');
  };

  const handleTick = () => {
    playTick();
    triggerHaptic('selection');
  };

  const handleWarning = () => {
    triggerHaptic('warning');
  };

  return (
    <div style={{ border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <Button onClick={handleWake}>Trigger Wake</Button>
        <Button onClick={handleComplete} variant="primary">Trigger Complete</Button>
        <Button onClick={handleTick} variant="secondary">Trigger Tick</Button>
        <Button onClick={handleWarning} variant="danger">Trigger Warning Haptic</Button>
        <Button onClick={handleAudioToggle} variant="secondary">
          {audioMuteState ? 'Audio: MUTED (default)' : 'Audio: ACTIVE'}
        </Button>
        <Button onClick={handleHapticsToggle} variant="secondary">
          {hapticsMuteState ? 'Haptics: MUTED' : 'Haptics: ACTIVE (default)'}
        </Button>
      </div>
      <div
        id="channel-inspector-logs"
        data-testid="channel-inspector-logs"
        style={{
          background: 'var(--zv-alias-surface-sunken)',
          padding: '0.75rem 1rem',
          borderRadius: 'var(--zv-radius-sm)',
          fontFamily: 'monospace',
          fontSize: '0.75rem',
          minHeight: '80px',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.25rem',
        }}
      >
        {logs.length === 0 ? (
          <span style={{ color: 'var(--zv-alias-text-muted)' }}>Click sensory triggers above to observe dispatch logs.</span>
        ) : (
          logs.map((l, i) => (
            <div key={i} style={{ color: l.startsWith('audio:') ? 'var(--zv-alias-accent-solid)' : 'var(--zv-alias-text-default)' }}>
              {l}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function FailureCardSection(): React.ReactElement {
  return (
    <section id="section-failure-card" data-testid="section-failure-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
        FailureCard (Structured Error Taxonomy &amp; Recovery)
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
        <FailureCard
          surface={{
            layer: 'billing',
            code: 'free_tier_at_capacity',
            retryable: false,
            message: 'Free tier inference capacity is exhausted across all available model routes.',
          }}
          onAction={(action) => console.log('Action triggered:', action)}
        />
        <FailureCard
          surface={{
            layer: 'gateway',
            code: 'timeout',
            retryable: true,
            message: 'Gateway timed out waiting for upstream inference cluster after 30000ms.',
            provider: 'zavorth-gateway',
            model: 'claude-3-7',
          }}
          onAction={(action) => console.log('Action triggered:', action)}
        />
        <FailureCard
          surface={{
            layer: 'auth',
            code: 'SESSION_NOT_OWNED',
            retryable: false,
            message: 'Current workspace credentials do not have permission to attach to this session container.',
          }}
          onAction={(action) => console.log('Action triggered:', action)}
        />
      </div>

      {/* Explicit toast and modal variants for visual proof */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem', marginTop: '0.5rem' }}>
        <div id="failure-card-toast" data-testid="failure-card-toast" style={{ padding: '0.75rem', backgroundColor: 'var(--zv-alias-surface-sunken)', borderRadius: 'var(--zv-radius-md)' }}>
          <FailureCard
            variant="toast"
            surface={{
              layer: 'streaming',
              code: 'stream_drop',
              retryable: true,
              message: 'SSE stream interrupted unexpectedly mid-response.',
            }}
            onDismiss={() => {}}
            onAction={(action) => console.log('Action triggered:', action)}
          />
        </div>
        <div id="failure-card-modal" data-testid="failure-card-modal" style={{ padding: '0.75rem', backgroundColor: 'var(--zv-alias-surface-sunken)', borderRadius: 'var(--zv-radius-md)' }}>
          <FailureCard
            variant="modal"
            surface={{
              layer: 'provider',
              code: 'context_overflow',
              retryable: false,
              message: 'Conversation exceeded the 200k token context window.',
            }}
            onDismiss={() => {}}
            onAction={(action) => console.log('Action triggered:', action)}
          />
        </div>
      </div>
    </section>
  );
}

function CommandPaletteSection(): React.ReactElement {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    initializeDefaultActions();
  }, []);

  return (
    <section id="section-command-palette" data-testid="section-command-palette" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
        CommandPalette &amp; TipKeybindLabel
      </h2>
      <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <Button onClick={() => setOpen(true)} variant="primary">
          Open Command Palette (Ctrl+K)
        </Button>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>Action Hotkeys:</span>
          <TipKeybindLabel combo="mod+k" />
          <TipKeybindLabel combo="ctrl+shift+p" />
          <TipKeybindLabel combo="mod+shift+m" />
        </div>
      </div>
      <CommandPalette isOpen={open} onOpenChange={setOpen} />
    </section>
  );
}

function FineFeedbackSection(): React.ReactElement {
  const [counter, setCounter] = useState(1337);
  const [textKey, setTextKey] = useState(0);
  const texts = ['Autonomous Engine Active', 'Compiling Distributed State', 'Converging Safety Policies'];

  return (
    <section id="section-fine-feedback" data-testid="section-fine-feedback" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
        Fine Feedback Primitives (§2.1 / Ficha D.3)
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
        {/* DecodeText */}
        <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
          <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>DecodeText</h4>
          <div style={{ fontFamily: 'var(--zv-font-mono)', fontSize: '1.125rem', fontWeight: 600 }}>
            <DecodeText key={textKey} text="ZAVORTH_SOVEREIGN_SYSTEM" />
          </div>
          <Button size="sm" variant="secondary" onClick={() => setTextKey((k) => k + 1)} style={{ marginTop: '0.75rem' }}>
            Retrigger Scramble
          </Button>
        </div>

        {/* FadeText */}
        <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
          <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>FadeText</h4>
          <div style={{ fontSize: '1rem', fontWeight: 500, minHeight: '1.5rem' }}>
            <FadeText>{texts[textKey % texts.length] ?? 'Autonomous Engine Active'}</FadeText>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setTextKey((k) => k + 1)} style={{ marginTop: '0.75rem' }}>
            Next Status Text
          </Button>
        </div>

        {/* AnimatedInt (RK4 Spring Counter) */}
        <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
          <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>AnimatedInt (RK4 Spring)</h4>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--zv-alias-accent-solid)' }}>
            <AnimatedInt value={counter} />
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
            <Button size="sm" variant="secondary" onClick={() => setCounter((c) => c + 250)}>+250</Button>
            <Button size="sm" variant="secondary" onClick={() => setCounter((c) => Math.max(0, c - 200))}>-200</Button>
          </div>
        </div>

        {/* GlyphSpinner & AnimatedIcon */}
        <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
          <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>GlyphSpinner &amp; AnimatedIcon</h4>
          <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center', marginTop: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <GlyphSpinner label="Spinning" />
              <span style={{ fontSize: '0.875rem' }}>Glyph Spinner</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AnimatedIcon name="chrome.loader" size={20} animate="spin" />
              <span style={{ fontSize: '0.875rem' }}>Animated Icon</span>
            </div>
          </div>
        </div>

        {/* FadeScroll */}
        <div style={{ gridColumn: '1 / -1', padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
          <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>FadeScroll (Masked Fade Indicator)</h4>
          <div style={{ border: '1px solid var(--zv-alias-border-subtle)', borderRadius: 'var(--zv-radius-sm)', padding: '0.5rem 1rem' }}>
            <FadeScroll maxHeight={120}>
              {Array.from({ length: 15 }, (_, i) => (
                <p key={i} style={{ margin: '0.25rem 0', fontSize: '0.875rem', color: 'var(--zv-alias-text-muted)' }}>
                  System Event Stream #{i + 1} — Verification passed with zero policy deviations.
                </p>
              ))}
            </FadeScroll>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PlaygroundApp(): React.ReactElement {
  const [popoverOpen, setPopoverOpen] = useState(true);
  const [dialogQuery, setDialogQuery] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      setDialogQuery(params.get('dialog'));
    }
  }, []);

  if (dialogQuery === 'idle') {
    return (
      <I18nProvider locale="en">
        <ConfirmDialog
          open={true}
          onClose={() => {}}
          title="Discard unsaved changes?"
          description="Your recent edits to the system prompt will be lost if you leave without saving."
          confirmLabel="Discard"
          cancelLabel="Keep Editing"
        />
      </I18nProvider>
    );
  }

  if (dialogQuery === 'pending') {
    return (
      <I18nProvider locale="en">
        <ConfirmDialogPreviewPending />
      </I18nProvider>
    );
  }

  if (dialogQuery === 'error') {
    return (
      <I18nProvider locale="en">
        <ConfirmDialogPreviewError />
      </I18nProvider>
    );
  }

  if (dialogQuery === 'destructive') {
    return (
      <I18nProvider locale="en">
        <ConfirmDialog
          open={true}
          onClose={() => {}}
          destructive={true}
          title="Delete worktree and branches?"
          description="This will permanently delete local directory and unpushed git commits. This operation cannot be undone."
          confirmLabel="Delete Permanently"
          cancelLabel="Cancel"
          secondaryAction={{
            label: 'Archive Worktree',
            onClick: () => {},
          }}
        />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider locale="en">
      <div style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '3rem', maxWidth: '1000px', margin: '0 auto' }}>
        <header>
          <h1 style={{ margin: 0, fontSize: '1.75rem', fontWeight: 600 }}>Zavorth UI Living Gallery (F0)</h1>
          <p style={{ margin: '0.5rem 0 0', color: 'var(--zv-alias-text-muted)' }}>
            Living verification catalog for shared design system primitives.
          </p>
        </header>

        {/* 1. Loader */}
        <section id="section-loader" data-testid="section-loader" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Loader (Standard, Sized &amp; Reduced Motion)
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '2rem', flexWrap: 'wrap' }}>
            <div>
              <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>sm (16px)</span>
              <Loader size="sm" label="Small Loader" />
            </div>
            <div>
              <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>md (40px, default)</span>
              <Loader size="md" label="Medium Loader" />
            </div>
            <div>
              <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>lg (64px)</span>
              <Loader size="lg" label="Large Loader" />
            </div>
            <div>
              <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>reduced-motion (static)</span>
              <div className="zv-loader--reduced-motion">
                <Loader size="md" label="Static Loader" />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Skeleton */}
        <section id="section-skeleton" data-testid="section-skeleton" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Skeleton (3 Variants)
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>variant="rect"</span>
              <Skeleton variant="rect" style={{ height: '80px' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>variant="circle"</span>
              <Skeleton variant="circle" style={{ width: '80px', height: '80px' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>variant="text" (lines=3)</span>
              <Skeleton variant="text" lines={3} />
            </div>
          </div>
        </section>

        {/* 3. EmptyState */}
        <section id="section-empty-state" data-testid="section-empty-state" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            EmptyState
          </h2>
          <div style={{ border: '1px dashed var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
            <EmptyState
              title="No agent sessions found"
              description="Connect an AI provider or trigger a command to launch a session."
            />
          </div>
        </section>

        {/* 4. ErrorState */}
        <section id="section-error-state" data-testid="section-error-state" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            ErrorState (with Action Children)
          </h2>
          <div style={{ border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)' }}>
            <ErrorState
              title="Connection refused"
              description="The gateway endpoint at localhost:4242 did not acknowledge the heartbeat within 5000ms."
            >
              <Button variant="danger">Retry Connection</Button>
              <Button variant="secondary">Check Diagnostics</Button>
            </ErrorState>
          </div>
        </section>

        {/* 5. Kbd */}
        <section id="section-kbd" data-testid="section-kbd" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Kbd, KbdGroup &amp; KbdCombo
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '3rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>Kbd (single vs word):</span>
              <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
              <Kbd>Enter</Kbd>
              <Kbd>Escape</Kbd>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>KbdGroup:</span>
              <KbdGroup keys={['Ctrl', 'Shift', 'P']} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>KbdCombo:</span>
              <KbdCombo combo="⌘ + Shift + F" />
            </div>
          </div>
        </section>

        {/* 6. Popover */}
        <section id="section-popover" data-testid="section-popover" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minHeight: '180px' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Popover (Open Anchor Verification)
          </h2>
          <div>
            <Popover
              open={popoverOpen}
              onOpenChange={setPopoverOpen}
              trigger={(props) => (
                <Button variant="secondary" {...props}>
                  Popover Trigger
                </Button>
              )}
            >
              <div style={{ padding: '0.75rem 1rem', width: '220px' }}>
                <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem' }}>Anchored Overlay</h4>
                <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)' }}>
                  Non-modal floating surface with dynamic collision flip and motion token exit.
                </p>
              </div>
            </Popover>
          </div>
        </section>

        {/* 7. ContextMenu */}
        <section id="section-context-menu" data-testid="section-context-menu" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            ContextMenu (Virtual Anchor Target)
          </h2>
          <div>
            <ContextMenu
              items={
                <>
                  <MenuItem>Inspect Element</MenuItem>
                  <MenuItem>Copy Diagnosis</MenuItem>
                  <MenuSeparator />
                  <MenuItem>Restart Runtime</MenuItem>
                </>
              }
            >
              <div
                id="context-menu-surface"
                data-testid="context-menu-surface"
                style={{
                  padding: '1.5rem',
                  border: '1px solid var(--zv-alias-border-default)',
                  borderRadius: 'var(--zv-radius-md)',
                  backgroundColor: 'var(--zv-alias-surface-sunken)',
                  textAlign: 'center',
                  cursor: 'context-menu',
                }}
              >
                Right-click or press Shift+F10 here to summon ContextMenu
              </div>
            </ContextMenu>
          </div>
        </section>

        {/* 8. ConfirmDialog Launchers */}
        <section id="section-confirm-dialog" data-testid="section-confirm-dialog" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            ConfirmDialog (Interactive Variants)
          </h2>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <Button onClick={() => window.open('?dialog=idle', '_blank')}>Open Idle Variant</Button>
            <Button onClick={() => window.open('?dialog=destructive', '_blank')} variant="danger">Open Destructive Variant</Button>
            <Button onClick={() => window.open('?dialog=pending', '_blank')}>Open Pending Variant</Button>
            <Button onClick={() => window.open('?dialog=error', '_blank')}>Open Error Variant</Button>
          </div>
        </section>

        {/* 9. Motion Spring Simulation (RK4) */}
        <section id="section-motion-spring" data-testid="section-motion-spring" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Motion v2 — RK4 Spring Convergence Trajectory
          </h2>
          <SpringTraceCanvas />
        </section>

        {/* 10. Motion Animation Gallery */}
        <section id="section-motion-animations" data-testid="section-motion-animations" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Motion v2 — Keyframe Utility Animation Gallery
          </h2>
          <AnimationGallery />
        </section>

        {/* 11. Audio & Haptics Channel Inspector */}
        <section id="section-motion-channels" data-testid="section-motion-channels" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.125rem', borderBottom: '1px solid var(--zv-alias-border-default)', paddingBottom: '0.5rem' }}>
            Motion v2 — WebAudio &amp; Sensory Haptic Dispatcher
          </h2>
          <ChannelInspector />
        </section>

        {/* 12. FailureCard */}
        <FailureCardSection />

        {/* 13. CommandPalette & Keybinds */}
        <CommandPaletteSection />

        {/* 14. Fine Feedback Primitives */}
        <FineFeedbackSection />
      </div>
    </I18nProvider>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(<PlaygroundApp />);
}
