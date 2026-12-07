import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/styles.css';
import { I18nProvider } from '../src/i18n';
import { FlipText, SoftReveal, StatusBars, TextReel, fillStatusDays, type StatusDay } from '../src/effects';

const INCIDENTS: readonly StatusDay[] = [
  { date: '2026-11-14', downtime: 18, incidents: [{ title: 'Gateway restart', minutes: 18 }] },
  { date: '2026-11-23', degraded: 9, incidents: [{ title: 'Elevated latency', minutes: 9 }] },
  { date: '2026-12-02', downtime: 42, incidents: [{ title: 'Provider timeout', minutes: 42 }] },
  { date: '2026-12-06', degraded: 4, incidents: [{ title: 'Queue backlog', minutes: 4 }] },
];

const DAYS = fillStatusDays('2026-11-08', '2026-12-07', INCIDENTS);

const REVEAL_LINES = ['Opening Zavorth...', 'Waking up your agents...', 'Connecting to your workspace...'];

function SoftRevealDemo(): React.ReactElement {
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % REVEAL_LINES.length), 2000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <p style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: 'var(--zv-alias-text-muted)' }}>
      <SoftReveal text={REVEAL_LINES[index] ?? ''} />
    </p>
  );
}

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section
      id={id}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        padding: 28,
        border: '1px solid var(--zv-alias-border-subtle)',
        borderRadius: 14,
        background: 'var(--zv-alias-surface-raised)',
      }}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h2>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--zv-alias-text-muted)' }}>{note}</p>
      </header>
      {children}
    </section>
  );
}

function EffectsPlayground(): React.ReactElement {
  return (
    <main
      style={{
        display: 'grid',
        gap: 24,
        width: 'min(980px, calc(100% - 48px))',
        margin: '0 auto',
        padding: '48px 0 80px',
      }}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{
            fontSize: 11,
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: 'var(--zv-alias-text-muted)',
          }}
        >
          @zavorth/ui · effects
        </span>
        <h1 style={{ margin: 0, fontSize: 28, letterSpacing: '-0.02em' }}>Animated interface details</h1>
      </header>

      <Section
        id="section-text-reel"
        title="Text Reel"
        note="Scroll the page: the stream picks up momentum and settles back to a cruise."
      >
        <TextReel
          prefix="Zavorth"
          items={['Build', 'Verify', 'Ship', 'Repeat']}
          height={300}
          fontSize="clamp(1.6rem, 4vw, 2.6rem)"
        />
      </Section>

      <Section
        id="section-status-bars"
        title="Status Bars"
        note="Hover, tap or focus and use the arrow keys: each bar is one day of uptime."
      >
        <StatusBars days={DAYS} label="Gateway" />
      </Section>

      <Section
        id="section-flip-text"
        title="Flip Text"
        note="Every glyph turns on its own axis, with a sine-staggered delay."
      >
        <div style={{ fontSize: 'clamp(1.8rem, 5vw, 3rem)', fontWeight: 700, letterSpacing: '-0.02em' }}>
          <FlipText text="Zavorth builds itself." />
        </div>
      </Section>

      <Section
        id="section-soft-reveal"
        title="Soft Reveal"
        note="The quiet swap used by the boot line: the old line dissolves upward, the new one resolves from a blur."
      >
        <SoftRevealDemo />
      </Section>
    </main>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root');

createRoot(container).render(
  <React.StrictMode>
    <I18nProvider locale="en">
      <EffectsPlayground />
    </I18nProvider>
  </React.StrictMode>,
);
