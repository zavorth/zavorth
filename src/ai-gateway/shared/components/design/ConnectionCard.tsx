'use client';

/**
 * ConnectionCard — one card for every connectable service, current or future.
 *
 * All identity flows from the connection payload (label, brand mark,
 * description, connected state) - the card knows no service by name. The
 * brand mark comes from the open simple-icons library (the official glyphs,
 * never an invented one), the check from lucide, the motion from
 * framer-motion: the gateway's own stack. Connecting means the surface
 * hands the token straight to the backend (the onConnect prop) - it never
 * travels through a model conversation.
 */

import { useEffect, useState, type ComponentType, type SVGProps } from 'react';
import { motion } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import { Icon } from '@iconify/react';
// The brands' modern product marks, from the theSVG Color set (MIT) - full
// color, the icons the products actually wear: Google Slides' 2026 mark and
// Canva's gradient app logo. Rendered offline through Iconify's official
// React component; no network, no invented glyphs.
import googleSlidesLogo from '@iconify-icons/thesvg-color/google-slides-2026';
import canvaLogo from '@iconify-icons/thesvg-color/canva';
import type { DesignConnectionCardStrings } from '../../../../domain/ecosystem/application/contracts/DesignConnectionCardLocaleCatalog.js';
import type { IconifyIcon } from '@iconify/react';

/** The card's copy contract — the domain locale catalog owns the shape. */
export type ConnectionCardStrings = DesignConnectionCardStrings;

export interface ConnectionCardProps {
  service: string;
  label: string;
  brandIcon: string;
  description: string;
  connected: boolean;
  tokenHint?: string;
  strings?: Partial<ConnectionCardStrings>;
  onConnect?: (service: string, token: string) => Promise<void> | void;
  onDisconnect?: (service: string) => Promise<void> | void;
  /**
   * Answers the backend's live connected state for the service. Optional:
   * without it the card keeps the payload's word; with it the backend owns
   * the state and the payload is just the first paint.
   */
  resolveConnected?: (service: string) => Promise<boolean>;
}

/** A brand's official glyph wearing its official simple-icons paint. */
interface BrandGlyph {
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  hex: string;
}

const BRAND_GLYPHS: Record<string, BrandGlyph> = {
  googleslides: { Icon: SiGoogleslides, hex: '#F4B400' },
  // canva deliberately has no glyph entry: its mark is not shippable (see
  // the import note); the lettermark chip below owns it.
};

/** Brand colors for the lettermark rung - a brand without a shippable glyph
 *  still arrives wearing its own paint, the way its app icon does. No
 *  network: identity without a fetch. */
const BRAND_COLORS: Record<string, string> = {
  canva: '#00C4CC',
};

const DEFAULT_STRINGS: ConnectionCardStrings = {
  connect: 'Connect',
  connecting: 'Connecting…',
  connected: 'Connected',
  disconnect: 'Disconnect',
  tokenPlaceholder: 'Paste your access token',
  tokenHelp: 'The token goes straight to the runtime - it never enters the conversation.',
};

/** Resolves the brand's mark: the official glyph when one is shippable,
 *  else the lettermark's paint. Never a network call. */
export function resolveBrandGlyph(brandIcon: string): { glyph: BrandGlyph | null; color: string } {
  return {
    glyph: BRAND_GLYPHS[brandIcon] ?? null,
    color: BRAND_COLORS[brandIcon] ?? BRAND_GLYPHS[brandIcon]?.hex ?? '#64748b',
  };
}

export function ConnectionCard({
  service,
  label,
  brandIcon,
  description,
  connected,
  tokenHint,
  strings,
  onConnect,
  onDisconnect,
  resolveConnected,
}: ConnectionCardProps) {
  const text = { ...DEFAULT_STRINGS, ...strings };
  const [token, setToken] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [isFormOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(connected);
  const { glyph, color } = resolveBrandGlyph(brandIcon);

  // The payload rode a tool answer; the backend owns the live state. The
  // refresh is display-only, so a failed ask keeps the payload's word.
  useEffect(() => {
    if (!resolveConnected) {
      return;
    }
    let cancelled = false;
    resolveConnected(service)
      .then((isConnected) => {
        if (!cancelled) {
          setLiveConnected(isConnected);
        }
      })
      .catch(() => {
        // Display-only refresh: the card keeps the payload's word.
      });
    return () => {
      cancelled = true;
    };
  }, [resolveConnected, service]);

  const handleConnect = async () => {
    if (!token.trim()) {
      setError(text.tokenPlaceholder.toLowerCase() + '.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConnect?.(service, token.trim());
      setLiveConnected(true);
      setToken('');
      setFormOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The connection failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex w-full max-w-md items-start gap-3 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[rgba(16,18,26,0.6)] p-4 backdrop-blur-xl"
      data-testid="zv-connection-card"
      data-service={service}
      data-connected={liveConnected ? 'true' : 'false'}
    >
      <div
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[rgba(255,255,255,0.06)]"
        aria-hidden
      >
        {glyph ? (
          <glyph.Icon className="size-5" style={{ color: glyph.hex }} />
        ) : (
          // The lettermark: the brand's own initial wearing its own paint on
          // a rounded chip - the way its app icon presents it.
          <span
            className="flex size-6 items-center justify-center rounded-md text-[0.8125rem] font-bold leading-none text-white"
            data-testid="zv-connection-card-monogram"
            style={{ background: color }}
          >
            {label.trim().charAt(0).toUpperCase()}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-slate-100">{label}</span>
          {liveConnected ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[rgba(255,255,255,0.06)] px-2 py-0.5 text-[11px] font-medium text-slate-500"
              data-testid="zv-connection-card-connected"
            >
              <Check className="size-3" />
              {text.connected}
            </span>
          ) : null}
        </div>
        <p className="text-xs leading-relaxed text-slate-400">{description}</p>

        {liveConnected ? (
          <div className="mt-2 flex items-center gap-2 opacity-50 transition-opacity" data-testid="zv-connection-card-connected-state">
            <Check className="size-3.5 text-slate-500" />
            {onDisconnect ? (
              <button
                type="button"
                className="text-[11px] text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline"
                disabled={isBusy}
                onClick={() => {
                  setBusy(true);
                  Promise.resolve(onDisconnect(service)).finally(() => setBusy(false));
                }}
              >
                {text.disconnect}
              </button>
            ) : null}
          </div>
        ) : isFormOpen ? (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="mt-2 flex flex-col gap-1.5"
          >
            {tokenHint ? <p className="text-[11px] leading-relaxed text-slate-500">{tokenHint}</p> : null}
            <div className="flex gap-2">
              <input
                type="password"
                value={token}
                placeholder={text.tokenPlaceholder}
                className="min-w-0 flex-1 rounded-md border border-[rgba(255,255,255,0.1)] bg-[rgba(10,12,18,0.8)] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-[rgba(99,102,241,0.6)] focus:outline-none"
                onChange={(event) => {
                  setToken(event.target.value);
                  setError(null);
                }}
                data-testid="zv-connection-card-token"
              />
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-400 disabled:opacity-60"
                disabled={isBusy}
                onClick={() => void handleConnect()}
                data-testid="zv-connection-card-connect-submit"
              >
                {isBusy ? <Loader2 className="size-3 animate-spin" /> : null}
                {isBusy ? text.connecting : text.connect}
              </button>
            </div>
            {error ? <p className="text-[11px] text-rose-400" data-testid="zv-connection-card-error">{error}</p> : null}
            <p className="text-[10px] text-slate-600">{text.tokenHelp}</p>
          </motion.div>
        ) : (
          <button
            type="button"
            className="mt-2 w-fit rounded-md bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-400"
            onClick={() => setFormOpen(true)}
            data-testid="zv-connection-card-connect"
          >
            {text.connect}
          </button>
        )}
      </div>
    </div>
  );
}
