import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/tokens/tokens.css';
import '../src/primitives/primitives.css';
import '../src/motion/motion.css';
import { I18nProvider } from '../src/i18n';
import {
  SpringSimulation,
  isAudioMuted,
  isHapticsMuted,
  playCompletionSound,
  playWakeSound,
  registerHapticChannel,
  toggleAudioMuted,
  toggleHapticsMuted,
  triggerHaptic,
} from '../src/motion';
import {
  Button,
  ConfirmDialog,
  ContextMenu,
  EmptyState,
  ErrorState,
  Kbd,
  KbdCombo,
  KbdGroup,
  Loader,
  MenuItem,
  MenuSeparator,
  Popover,
  Skeleton,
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

    // Draw dashed target baseline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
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

    ctx.strokeStyle = '#3b82f6';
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

function AnimationGallery(): React.ReactElement {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1.5rem' }}>
      <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)', textAlign: 'center' }}>
        <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>zv-anim-arc-border</span>
        <div className="zv-anim-arc-border" style={{ width: '36px', height: '36px', margin: '0 auto', background: 'var(--zv-alias-accent-solid)', borderRadius: '50%' }} />
      </div>
      <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)', textAlign: 'center' }}>
        <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>zv-anim-intro-float-a</span>
        <div className="zv-anim-intro-float-a" style={{ width: '36px', height: '36px', margin: '0 auto', background: 'var(--zv-alias-accent-solid)', borderRadius: 'var(--zv-radius-sm)' }} />
      </div>
      <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)', textAlign: 'center' }}>
        <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>zv-anim-pet-egg-wobble</span>
        <div className="zv-anim-pet-egg-wobble" style={{ width: '30px', height: '40px', margin: '0 auto', background: 'var(--zv-alias-text-warning)', borderRadius: '50%' }} />
      </div>
      <div style={{ padding: '1rem', border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)', textAlign: 'center' }}>
        <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--zv-alias-text-muted)', marginBottom: '0.5rem' }}>zv-anim-dock-pulse</span>
        <div className="zv-anim-dock-pulse" style={{ width: '36px', height: '36px', margin: '0 auto', background: 'var(--zv-alias-text-success)', borderRadius: 'var(--zv-radius-md)' }} />
      </div>
    </div>
  );
}

function ChannelInspector(): React.ReactElement {
  const [logs, setLogs] = useState<string[]>([]);
  const [audioMuteState, setAudioMuteState] = useState(isAudioMuted());
  const [hapticsMuteState, setHapticsMuteState] = useState(isHapticsMuted());

  useEffect(() => {
    registerHapticChannel((pattern) => {
      const entry = `[Haptic] Dispatched pattern (${pattern.length} pulses)`;
      setLogs((prev) => [entry, ...prev.slice(0, 5)]);
    });
    return () => registerHapticChannel(null);
  }, []);

  const handleAudioToggle = () => {
    const next = toggleAudioMuted();
    setAudioMuteState(next);
    setLogs((prev) => [`[Audio] Mute state: ${next ? 'MUTED' : 'UNMUTED'}`, ...prev.slice(0, 5)]);
  };

  const handleHapticsToggle = () => {
    const next = toggleHapticsMuted();
    setHapticsMuteState(next);
    setLogs((prev) => [`[Haptics] Mute state: ${next ? 'MUTED' : 'UNMUTED'}`, ...prev.slice(0, 5)]);
  };

  const handleWake = () => {
    playWakeSound();
    triggerHaptic('open');
    setLogs((prev) => ['[Sensory] Triggered Wake Sound + Open Haptic', ...prev.slice(0, 5)]);
  };

  const handleComplete = () => {
    playCompletionSound();
    triggerHaptic('success');
    setLogs((prev) => ['[Sensory] Triggered Completion Sound + Success Haptic', ...prev.slice(0, 5)]);
  };

  return (
    <div style={{ border: '1px solid var(--zv-alias-border-default)', borderRadius: 'var(--zv-radius-md)', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <Button onClick={handleWake}>Trigger Wake</Button>
        <Button onClick={handleComplete} variant="primary">Trigger Complete</Button>
        <Button onClick={handleAudioToggle} variant="secondary">
          {audioMuteState ? 'Audio: MUTED (default)' : 'Audio: ACTIVE'}
        </Button>
        <Button onClick={handleHapticsToggle} variant="secondary">
          {hapticsMuteState ? 'Haptics: MUTED' : 'Haptics: ACTIVE (default)'}
        </Button>
      </div>
      <div style={{ background: 'var(--zv-alias-surface-sunken)', padding: '0.75rem', borderRadius: 'var(--zv-radius-sm)', fontFamily: 'monospace', fontSize: '0.75rem', minHeight: '60px' }}>
        {logs.length === 0 ? <span style={{ color: 'var(--zv-alias-text-muted)' }}>Click sensory triggers above to observe dispatch logs.</span> : logs.map((l, i) => <div key={i}>{l}</div>)}
      </div>
    </div>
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
      </div>
    </I18nProvider>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(<PlaygroundApp />);
}
