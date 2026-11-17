import React, { useId } from 'react';
import type { ReactElement } from 'react';

/**
 * Brand marks.
 *
 * A brand mark carries the identity of a third party: Telegram blue is
 * Telegram blue in every theme and on every host. Replacing those colours
 * with design tokens would misrepresent the brand, so the identity colours
 * live in this registry and nowhere else. This is the one documented
 * exception to the token rule.
 *
 * Everything that is *not* the brand — the radius, the elevation, the
 * border — comes from the shared tokens.
 */

/** The colour a brand glyph is drawn in when the brand paints it white. */
const ON_BRAND_GLYPH = '#ffffff';

interface BrandMark {
  /** The colour the brand is known by. */
  readonly surface: string;
  /** The glyph drawn on top of the surface. */
  readonly glyph: (size: number) => ReactElement;
}

interface BrandEntry {
  /** Words that identify the brand inside a catalog item identifier. */
  readonly keywords: readonly string[];
  readonly mark: BrandMark;
}

/**
 * The brand registry.
 *
 * Order is meaningful: the first entry whose keyword appears in the item
 * identifier wins, so a more specific brand has to be declared before a more
 * general one.
 */
const BRAND_MARKS: readonly BrandEntry[] = [
  {
    keywords: ['telegram'],
    mark: {
      surface: '#229ED9',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['discord'],
    mark: {
      surface: '#5865F2',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['whatsapp'],
    mark: {
      surface: '#25D366',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2M12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 15 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67M9.04 6.7C8.84 6.7 8.52 6.77 8.25 7.07C7.97 7.37 7.21 8.09 7.21 9.54C7.21 11 8.27 12.4 8.42 12.6C8.57 12.8 10.45 15.7 13.34 16.95C14.03 17.25 14.56 17.43 14.98 17.56C15.67 17.78 16.3 17.75 16.79 17.68C17.34 17.6 18.48 16.99 18.72 16.32C18.96 15.65 18.96 15.07 18.89 14.96C18.81 14.84 18.61 14.77 18.31 14.62C18.01 14.47 16.54 13.75 16.27 13.65C16 13.55 15.8 13.5 15.6 13.8C15.4 14.1 14.83 14.77 14.66 14.96C14.48 15.16 14.31 15.18 14.01 15.03C13.71 14.88 12.75 14.57 11.62 13.56C10.74 12.77 10.14 11.8 9.97 11.5C9.8 11.2 9.95 11.04 10.1 10.89C10.24 10.75 10.41 10.53 10.56 10.36C10.71 10.18 10.76 10.06 10.86 9.86C10.96 9.66 10.91 9.48 10.84 9.33C10.76 9.18 10.19 7.78 9.95 7.22C9.72 6.67 9.48 6.75 9.31 6.74C9.15 6.73 9 6.7 9.04 6.7Z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['slack'],
    mark: {
      surface: '#4A154B',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z" fill="#E01E5A" />
          <path d="M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z" fill="#36C5F0" />
          <path d="M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.269 0a2.528 2.528 0 0 1-2.522 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.522 2.522v6.312z" fill="#2EB67D" />
          <path d="M15.165 18.956a2.528 2.528 0 0 1 2.522 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.269a2.527 2.527 0 0 1-2.52-2.522 2.528 2.528 0 0 1 2.52-2.522h6.313A2.528 2.528 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.522h-6.313z" fill="#ECB22E" />
        </svg>
      ),
    },
  },
  {
    keywords: ['teams'],
    mark: {
      surface: '#464EB8',
      glyph: (size) => (
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M19.5 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm-9 1a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm9.5 2h-2c-.4 0-.8.1-1.1.3 1.3 1 2.1 2.5 2.1 4.2v3.5h3c.6 0 1-.4 1-1V13c0-1.1-.9-2-2-2zm-8.5 1h-4c-1.7 0-3 1.3-3 3v4h10v-4c0-1.7-1.3-3-3-3z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['instagram'],
    mark: {
      surface: 'linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      ),
    },
  },
  {
    keywords: ['imessage'],
    mark: {
      surface: 'linear-gradient(135deg, #34C759 0%, #30D158 100%)',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M20 12c0-4.418-4.03-8-9-8S2 7.582 2 12c0 2.553 1.34 4.832 3.456 6.312L4.5 21.5l3.586-1.196C9.07 20.72 10.015 20.9 11 20.9c4.97 0 9-3.582 9-8z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['signal'],
    mark: {
      surface: '#3A76F0',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['feishu', 'lark'],
    mark: {
      surface: 'linear-gradient(135deg, #00D6B9 0%, #3370FF 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
        </svg>
      ),
    },
  },
  {
    keywords: ['matrix'],
    mark: {
      surface: '#0dbd8b',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M.632.55v22.9h2.284v-1.127H1.76V1.677h1.156V.55H.632zm22.736 0v1.127h1.156v20.646h-1.156v1.127h2.284V.55h-2.284zM7.55 7.414c-1.144 0-2.115.498-2.617 1.408V7.55H2.949v10.024h1.984v-5.698c0-1.785 1.135-2.632 2.383-2.632 1.18 0 2.062.775 2.062 2.455v5.875h1.985v-5.918c0-2.932-1.722-4.242-3.813-4.242zm8.85 0c-1.144 0-2.115.498-2.617 1.408V7.55h-1.984v10.024h1.984v-5.698c0-1.785 1.135-2.632 2.383-2.632 1.18 0 2.062.775 2.062 2.455v5.875h1.985v-5.918c0-2.932-1.722-4.242-3.813-4.242z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['email'],
    mark: {
      surface: 'linear-gradient(135deg, #288BF7 0%, #0066DF 100%)',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
          <polyline points="22,6 12,13 2,6" />
        </svg>
      ),
    },
  },
  {
    keywords: ['googlechat', 'google-chat'],
    mark: {
      surface: '#00832d',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-3 11H7v-2h10v2zm0-3H7V8h10v2z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['twitch'],
    mark: {
      surface: '#9146FF',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0h1.714v5.143h-1.714zM2.143 0L0 5.143v14.571h5.143V24l4.286-4.286h3.428L24 8.571V0H2.143zm19.714 8.143l-3.428 3.428h-3.429l-3 3v-3H6.857V2.143h15v6z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['line'],
    mark: {
      surface: '#00B900',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2C6.48 2 2 5.92 2 10.76c0 4.34 3.59 7.97 8.44 8.66.33.07.78.23.89.53.1.27.07.69.03.97l-.14.92c-.04.27-.2 1.07.94.58 1.16-.49 6.22-3.67 8.49-6.28C22.66 14.43 23.4 12.68 23.4 10.76 23.4 5.92 18.28 2 12 2z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['home-assistant', 'homeassistant'],
    mark: {
      surface: '#038FC7',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      ),
    },
  },
  {
    keywords: ['sms', 'twilio'],
    mark: {
      surface: '#F22F46',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12c0 1.82.49 3.53 1.34 5L2 22l5.25-1.28c1.4.78 3.01 1.28 4.75 1.28 5.52 0 10-4.48 10-10S17.52 2 12 2zm-3 11a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['x', 'twitter'],
    mark: {
      surface: '#000000',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['github'],
    mark: {
      surface: '#161b22',
      glyph: (size) => (
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['linear'],
    mark: {
      surface: '#5E6AD2',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M3 13.5L13.5 3H21L3 21v-7.5zM21 10.5L10.5 21H3L21 3v7.5z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['notion'],
    mark: {
      surface: '#000000',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.093-.373L18.15 2.107c-.466-.373-.933-.607-1.726-.513L3.712 2.76c-.466.047-.56.327-.373.56zm.56 4.34v12.274c0 .84.42 1.167 1.353 1.12l14.288-.84c.933-.046 1.167-.56 1.167-1.307V7.615c0-.747-.327-1.12-1.073-1.074l-14.615.84c-.747.047-1.12.467-1.12 1.167zm12.368.607c.047.373 0 .746-.373.793l-.84.14v8.353c-.56.373-1.027.607-1.587.607-.84 0-1.073-.28-1.726-1.12l-4.76-7.468v7.094l1.353.327c.373.093.373.466.373.84 0 .373-.187.42-.56.42l-2.8-.187c-.373 0-.467-.187-.467-.42 0-.374.094-.747.467-.84l1.027-.233V9.855l-1.167-.187c-.373-.093-.42-.42-.42-.746s.233-.42.607-.42l3.033.187 4.9 7.421V9.808l-1.073-.14c-.373-.047-.42-.373-.42-.747 0-.373.233-.42.607-.42l2.846.187c.373 0 .42.233.42.467z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['obsidian'],
    mark: {
      surface: '#7C3AED',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <polygon points="12 2 2 8.5 4.5 19 12 22 19.5 19 22 8.5 12 2" />
        </svg>
      ),
    },
  },
  {
    keywords: ['gmail'],
    mark: {
      surface: '#ffffff',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.268H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z" fill="#EA4335" />
        </svg>
      ),
    },
  },
  {
    keywords: ['playwright'],
    mark: {
      surface: '#2EAD33',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <circle cx="8" cy="12" r="5" fill="#45BA4B" />
          <circle cx="16" cy="12" r="5" fill="#E23636" />
        </svg>
      ),
    },
  },
  {
    keywords: ['postgres', 'mcp'],
    mark: {
      surface: '#336791',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        </svg>
      ),
    },
  },
  {
    keywords: ['sqlite'],
    mark: {
      surface: '#003B57',
      glyph: (size) => (
        <span style={{ fontSize: `${size * 0.28}px`, fontWeight: 800, color: '#00b4d8', letterSpacing: '0.3px', fontFamily: 'system-ui, sans-serif' }}>
          SQL
        </span>
      ),
    },
  },
  {
    keywords: ['memory'],
    mark: {
      surface: '#6366f1',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <line x1="9" y1="1" x2="9" y2="4" />
          <line x1="15" y1="1" x2="15" y2="4" />
          <line x1="9" y1="20" x2="9" y2="23" />
          <line x1="15" y1="20" x2="15" y2="23" />
          <line x1="20" y1="9" x2="23" y2="9" />
          <line x1="20" y1="14" x2="23" y2="14" />
          <line x1="1" y1="9" x2="4" y2="9" />
          <line x1="1" y1="14" x2="4" y2="14" />
        </svg>
      ),
    },
  },
  {
    keywords: ['search', 'exa', 'firecrawl'],
    mark: {
      surface: '#0ea5e9',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      ),
    },
  },
  {
    keywords: ['security', 'guardian', 'secrets'],
    mark: {
      surface: '#d97706',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['figma'],
    mark: {
      surface: '#1e1e1e',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="3" fill="#1ABCFE" />
          <path d="M9 3H12V9H9C7.34 9 6 7.66 6 6C6 4.34 7.34 3 9 3Z" fill="#F24E1E" />
          <path d="M12 3H15C16.66 3 18 4.34 18 6C18 7.66 16.66 9 15 9H12V3Z" fill="#FF7262" />
          <path d="M12 9H15C16.66 9 18 10.34 18 12C18 13.66 16.66 15 15 15H12V9Z" fill="#1ABCFE" />
          <path d="M9 15H12V21H9C7.34 21 6 19.66 6 18C6 16.34 7.34 15 9 15Z" fill="#0ACF83" />
          <circle cx="9" cy="12" r="3" fill="#A259FF" />
        </svg>
      ),
    },
  },
  {
    keywords: ['canva'],
    mark: {
      surface: 'linear-gradient(135deg, #00C4CC 0%, #7D2AE8 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 14.5c-2.48 0-4.5-2.02-4.5-4.5S10.52 7.5 13 7.5c1.42 0 2.68.66 3.5 1.7l-1.3 1.3c-.56-.7-1.34-1-2.2-1-1.38 0-2.5 1.12-2.5 2.5s1.12 2.5 2.5 2.5c.86 0 1.64-.3 2.2-1l1.3 1.3c-.82 1.04-2.08 1.7-3.5 1.7z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['gdrive', 'drive'],
    mark: {
      surface: '#0F9D58',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M8.5 3L15.5 3L22 14.5L15 14.5L8.5 3Z" fill="#FFC107" />
          <path d="M1.5 14.5L5 8.5L12 20.5L8.5 20.5L1.5 14.5Z" fill="#2196F3" />
          <path d="M5.5 20.5L19 20.5L22.5 14.5L9 14.5L5.5 20.5Z" fill="#4CAF50" />
        </svg>
      ),
    },
  },
  {
    keywords: ['calendar'],
    mark: {
      surface: '#4285F4',
      glyph: (size) => (
        <span style={{ fontSize: `${size * 0.38}px`, fontWeight: 800, color: '#ffffff', fontFamily: 'system-ui, sans-serif' }}>
          31
        </span>
      ),
    },
  },
  {
    keywords: ['microsoft', 'office', 'm365'],
    mark: {
      surface: '#24292e',
      glyph: (size) => (
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="9" height="9" fill="#F25022" />
          <rect x="13" y="2" width="9" height="9" fill="#7FBA00" />
          <rect x="2" y="13" width="9" height="9" fill="#00A4EF" />
          <rect x="13" y="13" width="9" height="9" fill="#FFB900" />
        </svg>
      ),
    },
  },
  {
    keywords: ['higgsfield'],
    mark: {
      surface: '#151515',
      glyph: (size) => (
        <span style={{ fontSize: `${size * 0.42}px`, fontWeight: 900, color: '#30E391', fontFamily: 'system-ui, sans-serif' }}>
          H
        </span>
      ),
    },
  },
  {
    keywords: ['1password'],
    mark: {
      surface: '#0A85EA',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v8" />
        </svg>
      ),
    },
  },
  {
    keywords: ['cloudflare'],
    mark: {
      surface: '#F38020',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
          <path d="M18.6 15.5H7.4c-2.4 0-4.4-2-4.4-4.4 0-2.2 1.6-4 3.7-4.3C7.5 4 10 2 13 2c3.5 0 6.3 2.6 6.8 6 1.8.4 3.2 2 3.2 4 0 2.2-1.8 3.5-4.4 3.5z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['stripe'],
    mark: {
      surface: '#635BFF',
      glyph: (size) => (
        <span style={{ fontSize: `${size * 0.42}px`, fontWeight: 900, color: '#ffffff', fontFamily: 'system-ui, sans-serif' }}>
          S
        </span>
      ),
    },
  },
  {
    keywords: ['posthog'],
    mark: {
      surface: '#1d1f27',
      glyph: (size) => (
        <span style={{ fontSize: `${size * 0.36}px`, fontWeight: 800, color: '#F54E00', fontFamily: 'system-ui, sans-serif' }}>
          PH
        </span>
      ),
    },
  },
  {
    keywords: ['anthropic', 'claude'],
    mark: {
      surface: '#CC785C',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M13.83 3.5h3.92L24 20.5h-4.32l-1.57-3.92H9.89L8.32 20.5H4l6.25-17h3.58zm2.66 9.87l-2.48-6.22-2.48 6.22h4.96z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['openai', 'chatgpt', 'gpt'],
    mark: {
      surface: '#10A37F',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 8.487a4.485 4.485 0 0 1 2.365-1.98V12.1a.766.766 0 0 0 .388.677l5.815 3.355-2.02 1.169a.076.076 0 0 1-.071 0L4.01 14.59A4.504 4.504 0 0 1 2.34 8.487zm16.597 3.855l-5.833-3.387L15.119 7.8a.076.076 0 0 1 .071 0l4.807 2.773a4.5 4.5 0 0 1-.66 8.125v-5.267a.79.79 0 0 0-.395-.689h-.005zm2.01-3.017l-.142-.085-4.773-2.78a.776.776 0 0 0-.785 0L9.409 9.797V7.465a.08.08 0 0 1 .033-.062L14.26 4.55a4.5 4.5 0 0 1 6.69 4.775zM8.58 13.298l2.67-1.541 2.67 1.54v3.082l-2.67 1.541-2.67-1.541v-3.082z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['deepseek'],
    mark: {
      surface: 'linear-gradient(135deg, #1C64F2 0%, #4D6BFE 100%)',
      glyph: (size) => (
        <svg width={size * 0.65} height={size * 0.65} viewBox="0 0 50 50" fill="none" aria-hidden="true">
          <path
            d="M48.8354 10.0479C48.3232 9.79199 48.1025 10.2798 47.8032 10.5278C47.7007 10.6079 47.6143 10.7119 47.5273 10.8076C46.7793 11.624 45.9048 12.1597 44.7622 12.0957C43.0923 12 41.666 12.5356 40.4058 13.8398C40.1377 12.2319 39.2476 11.272 37.8926 10.6558C37.1836 10.3359 36.4668 10.0156 35.9702 9.31982C35.6235 8.82373 35.5293 8.27197 35.356 7.72754C35.2456 7.3999 35.1353 7.06396 34.7651 7.00781C34.3633 6.94385 34.2056 7.2876 34.0479 7.57568C33.418 8.75195 33.1733 10.0479 33.1973 11.3599C33.2524 14.312 34.4736 16.6641 36.8999 18.3359C37.1758 18.5278 37.2466 18.7197 37.1597 19C36.9946 19.5757 36.7974 20.1357 36.624 20.7119C36.5137 21.0801 36.3486 21.1597 35.9624 21C34.6309 20.4321 33.481 19.5918 32.4644 18.5757C30.7393 16.8721 29.1792 14.9917 27.2334 13.52C26.7764 13.1758 26.3193 12.856 25.8467 12.5518C23.8618 10.584 26.1069 8.96777 26.627 8.77588C27.1704 8.57568 26.8159 7.8877 25.0591 7.896C23.3022 7.90381 21.6953 8.50391 19.647 9.30371C19.3477 9.42383 19.0322 9.51172 18.7095 9.58398C16.8501 9.22363 14.9199 9.14355 12.9033 9.37598C9.10596 9.80762 6.07275 11.6396 3.84326 14.7681C1.16455 18.5278 0.53418 22.7998 1.30664 27.2559C2.11768 31.9521 4.46582 35.8398 8.07373 38.8799C11.8159 42.0322 16.1255 43.5762 21.041 43.2803C24.0269 43.104 27.3516 42.6963 31.1016 39.4561C32.0469 39.936 33.0396 40.1279 34.686 40.272C35.9546 40.3921 37.1758 40.208 38.1211 40.0078C39.6021 39.688 39.4995 38.2881 38.9639 38.0322C34.623 35.9678 35.5762 36.8081 34.71 36.1279C36.9155 33.4639 40.2402 30.6958 41.54 21.728C41.6426 21.0161 41.5557 20.5679 41.54 19.9917C41.5322 19.6396 41.6108 19.5039 42.0049 19.4639C43.0923 19.3359 44.1479 19.0317 45.1167 18.4878C47.9292 16.9199 49.064 14.3438 49.3315 11.2559C49.3711 10.7837 49.3237 10.2959 48.8354 10.0479ZM24.3262 37.8398C20.1196 34.4639 18.0791 33.3521 17.2358 33.3999C16.4482 33.4482 16.5898 34.3682 16.7632 34.9678C16.9443 35.5601 17.1812 35.9683 17.5117 36.4878C17.7402 36.832 17.8979 37.3442 17.2832 37.728C15.9282 38.584 13.5728 37.4399 13.4624 37.3838C10.7207 35.7358 8.42822 33.5601 6.81348 30.584C5.25342 27.7197 4.34766 24.6479 4.19775 21.3677C4.1582 20.5757 4.38672 20.2959 5.15869 20.1519C6.17529 19.96 7.22314 19.9199 8.23926 20.0718C12.5327 20.7119 16.1885 22.6719 19.2529 25.7759C21.002 27.5439 22.3252 29.6558 23.6885 31.7202C25.1377 33.9121 26.6978 36 28.6831 37.7119C29.3843 38.312 29.9434 38.7681 30.479 39.104C28.8643 39.2881 26.1699 39.3281 24.3262 37.8398ZM26.3433 24.6001C26.3433 24.248 26.6191 23.9678 26.9658 23.9678C27.0444 23.9678 27.1152 23.9839 27.1782 24.0078C27.2651 24.04 27.3438 24.0879 27.4067 24.1602C27.5171 24.272 27.5801 24.4321 27.5801 24.6001C27.5801 24.9521 27.3042 25.2319 26.9575 25.2319C26.6108 25.2319 26.3433 24.9521 26.3433 24.6001ZM32.6064 27.8799C32.2046 28.0479 31.8027 28.1919 31.4165 28.208C30.8179 28.2397 30.1641 27.9922 29.8096 27.688C29.2583 27.2158 28.8643 26.9521 28.6987 26.1279C28.6279 25.7759 28.6675 25.2319 28.7305 24.9199C28.8721 24.248 28.7144 23.8159 28.2495 23.4238C27.8716 23.104 27.3911 23.0161 26.8633 23.0161C26.666 23.0161 26.4849 22.9277 26.3511 22.856C26.1304 22.7441 25.9492 22.4639 26.1226 22.1201C26.1777 22.0078 26.4458 21.7358 26.5088 21.688C27.2256 21.272 28.0527 21.4077 28.8169 21.7197C29.5259 22.0161 30.0615 22.5601 30.834 23.3281C31.6216 24.2559 31.7632 24.5117 32.2124 25.208C32.5669 25.752 32.8901 26.312 33.1104 26.9521C33.2446 27.3521 33.0713 27.6802 32.6064 27.8799Z"
            fill={ON_BRAND_GLYPH}
          />
        </svg>
      ),
    },
  },
  {
    keywords: ['groq'],
    mark: {
      surface: '#F55036',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10h-3.8c0 3.42-2.78 6.2-6.2 6.2s-6.2-2.78-6.2-6.2S8.58 5.8 12 5.8c2.1 0 3.96 1.05 5.08 2.65L20.2 6.2C18.3 3.65 15.35 2 12 2z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['mistral'],
    mark: {
      surface: '#FF7000',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <rect x="2" y="2.5" width="3.6" height="3.6" rx="0.6" />
          <rect x="18.4" y="2.5" width="3.6" height="3.6" rx="0.6" />
          <rect x="2" y="7.3" width="3.6" height="3.6" rx="0.6" />
          <rect x="6.1" y="7.3" width="3.6" height="3.6" rx="0.6" />
          <rect x="14.3" y="7.3" width="3.6" height="3.6" rx="0.6" />
          <rect x="18.4" y="7.3" width="3.6" height="3.6" rx="0.6" />
          <rect x="2" y="12.1" width="3.6" height="3.6" rx="0.6" />
          <rect x="10.2" y="12.1" width="3.6" height="3.6" rx="0.6" />
          <rect x="18.4" y="12.1" width="3.6" height="3.6" rx="0.6" />
          <rect x="2" y="16.9" width="3.6" height="3.6" rx="0.6" />
          <rect x="18.4" y="16.9" width="3.6" height="3.6" rx="0.6" />
        </svg>
      ),
    },
  },
  {
    keywords: ['ollama'],
    mark: {
      surface: '#18181B',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M9.5 3a1.5 1.5 0 0 1 1.5 1.5V6h1a1.5 1.5 0 0 1 1.5-1.5 1.5 1.5 0 0 1 1.5 1.5v1.2c1.2.7 2 2 2 3.5 0 .8-.2 1.5-.7 2.1l1.2 3.7h-3l-.5-1.5H11.5l-.5 1.5H8l1.2-3.7A3.5 3.5 0 0 1 8.5 10.7V4.5A1.5 1.5 0 0 1 9.5 3zm-.5 13.5h6l.5 1.5v2.5a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5V18l.5-1.5z" />
          <circle cx="10.5" cy="9.5" r="0.75" fill="#18181B" />
        </svg>
      ),
    },
  },
  {
    keywords: ['gemini', 'google'],
    mark: {
      surface: 'linear-gradient(135deg, #1A73E8 0%, #8AB4F8 100%)',
      glyph: (size) => (
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
          <path d="M12 2C12 7.52 7.52 12 2 12c5.48 0 10 4.48 10 10 0-5.52 4.48-10 10-10-5.52 0-10-4.48-10-10z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['cohere'],
    mark: {
      surface: '#39594C',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="4.5" fill="#D46A6A" />
          <circle cx="15.5" cy="10" r="4" fill="#E8B4B8" />
          <circle cx="12" cy="15.5" r="4.5" fill="#ffffff" />
        </svg>
      ),
    },
  },
  {
    keywords: ['openrouter'],
    mark: {
      surface: 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12a8 8 0 0 1 16 0M4 12a8 8 0 0 0 16 0" />
          <circle cx="12" cy="12" r="3" fill={ON_BRAND_GLYPH} stroke="none" />
          <circle cx="6" cy="12" r="1.5" fill={ON_BRAND_GLYPH} stroke="none" />
          <circle cx="18" cy="12" r="1.5" fill={ON_BRAND_GLYPH} stroke="none" />
        </svg>
      ),
    },
  },
  {
    keywords: ['together'],
    mark: {
      surface: 'linear-gradient(135deg, #0F6CBD 0%, #004B87 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="4" stroke={ON_BRAND_GLYPH} strokeWidth="2" />
          <circle cx="5" cy="12" r="2" fill={ON_BRAND_GLYPH} />
          <circle cx="19" cy="12" r="2" fill={ON_BRAND_GLYPH} />
          <line x1="7" y1="12" x2="8" y2="12" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" />
          <line x1="16" y1="12" x2="17" y2="12" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" />
        </svg>
      ),
    },
  },
  {
    keywords: ['cerebras'],
    mark: {
      surface: 'linear-gradient(135deg, #DE381E 0%, #B32009 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <rect x="7" y="7" width="10" height="10" rx="1.5" fill={ON_BRAND_GLYPH} fillOpacity="0.25" />
          <circle cx="12" cy="12" r="2" fill={ON_BRAND_GLYPH} stroke="none" />
        </svg>
      ),
    },
  },
  {
    keywords: ['sambanova'],
    mark: {
      surface: 'linear-gradient(135deg, #1C1917 0%, #292524 100%)',
      glyph: (size) => (
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2.5L20 7.2v9.6L12 21.5l-8-4.7V7.2L12 2.5z" stroke="#FF6B00" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="3" fill="#FF8533" />
        </svg>
      ),
    },
  },
  {
    keywords: ['huggingface'],
    mark: {
      surface: '#FFD21E',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="#000000" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" stroke="#FFD21E" strokeWidth="2" strokeLinecap="round" fill="none" />
          <circle cx="9" cy="9" r="1.5" fill="#FFD21E" />
          <circle cx="15" cy="9" r="1.5" fill="#FFD21E" />
        </svg>
      ),
    },
  },
  {
    keywords: ['elevenlabs'],
    mark: {
      surface: '#000000',
      glyph: (size) => (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <rect x="7" y="4" width="3.5" height="16" rx="1.75" />
          <rect x="13.5" y="4" width="3.5" height="16" rx="1.75" />
        </svg>
      ),
    },
  },
  {
    keywords: ['minimax', 'hailuo'],
    mark: {
      surface: 'linear-gradient(135deg, #FF453A 0%, #FF9F0A 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M4 18h3V6H4v12zm5 0h3V10H9v8zm5 0h3V8h-3v10zm5 0h3V12h-3v6z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['vllm'],
    mark: {
      surface: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 4l8 16 8-16h-4l-4 9-4-9H4z" fill="#38BDF8" />
          <path d="M8 4l4 9 4-9h-2.5l-1.5 4-1.5-4H8z" fill="#818CF8" />
        </svg>
      ),
    },
  },
  {
    keywords: ['lmstudio', 'lm-studio'],
    mark: {
      surface: 'linear-gradient(135deg, #3B0764 0%, #5B21B6 100%)',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="11" height="11" rx="2" />
          <rect x="10" y="10" width="11" height="11" rx="2" fill="rgba(255,255,255,0.25)" />
        </svg>
      ),
    },
  },
  {
    keywords: ['xai', 'grok'],
    mark: {
      surface: '#000000',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M2.5 3h4.6l5.2 7.1L17.5 3h4l-6.8 9.3L22 21h-4.6l-5.6-7.6L6.5 21h-4l7.2-9.8L2.5 3z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['perplexity'],
    mark: {
      surface: '#1A2F34',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="#22D3EE" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2v20M4 8l16 8M4 16L20 8" />
          <circle cx="12" cy="12" r="3" fill="#22D3EE" stroke="none" />
        </svg>
      ),
    },
  },
  {
    keywords: ['runway'],
    mark: {
      surface: '#000000',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M4 4h7a5 5 0 0 1 5 5c0 2.2-1.4 4.1-3.4 4.7L18 20h-3.6l-4.8-5.8H7.5V20H4V4zm3.5 3.2v4h3.5a2 2 0 1 0 0-4H7.5z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['comfy', 'comfyui'],
    mark: {
      surface: '#2563EB',
      glyph: (size) => (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={ON_BRAND_GLYPH} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="6" height="6" rx="1" />
          <rect x="15" y="15" width="6" height="6" rx="1" />
          <path d="M9 6h6a3 3 0 0 1 3 3v6" />
        </svg>
      ),
    },
  },
];

/**
 * The isometric skill cube.
 *
 * The gradients need element ids, and an id has to be unique inside the
 * document: two skill cards on the same screen would otherwise share the
 * same gradient and the second one would win.
 */
function SkillCubeGlyph({ size }: { readonly size: number }): ReactElement {
  const gradientId = useId().replace(/:/g, '');
  const topId = `zv-cube-top-${gradientId}`;
  const leftId = `zv-cube-left-${gradientId}`;
  const rightId = `zv-cube-right-${gradientId}`;

  return (
    <svg width={size * 0.65} height={size * 0.65} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M14 3L24 8.5L14 14L4 8.5L14 3Z" fill={`url(#${topId})`} />
      <path d="M4 8.5L14 14V25L4 19.5V8.5Z" fill={`url(#${leftId})`} />
      <path d="M14 14L24 8.5V19.5L14 25V14Z" fill={`url(#${rightId})`} />
      <defs>
        <linearGradient id={topId} x1="4" y1="3" x2="24" y2="14" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFD166" />
          <stop offset="1" stopColor="#F78C6C" />
        </linearGradient>
        <linearGradient id={leftId} x1="4" y1="8.5" x2="14" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EF476F" />
          <stop offset="1" stopColor="#B5179E" />
        </linearGradient>
        <linearGradient id={rightId} x1="14" y1="14" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7209B7" />
          <stop offset="1" stopColor="#3A0CA3" />
        </linearGradient>
      </defs>
    </svg>
  );
}

const SKILL_CUBE_MARK: BrandMark = {
  surface: '#16181e',
  glyph: (size) => <SkillCubeGlyph size={size} />,
};

/**
 * Developer Custom Endpoint / Model Gateway Mark.
 *
 * Provides a distinctive, sophisticated developer neural/endpoint icon:
 * A modern microchip frame with terminal command prompt and active beacon,
 * giving custom and local endpoints a distinct, elite developer identity.
 */
function DevEndpointGlyph({ size }: { readonly size: number }): ReactElement {
  return (
    <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="3" width="19" height="18" rx="4.5" stroke="#38BDF8" strokeWidth="1.8" strokeOpacity="0.85" />
      <path d="M7 8.5L11 12L7 15.5" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="13.5" y1="15.5" x2="17.5" y2="15.5" stroke="#818CF8" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="15.5" cy="8.5" r="1.5" fill="#34D399" />
    </svg>
  );
}

const DEV_ENDPOINT_MARK: BrandMark = {
  surface: 'linear-gradient(135deg, #1C1E26 0%, #0F1116 100%)',
  glyph: (size) => <DevEndpointGlyph size={size} />,
};

const SKILL_CUBE_KEYWORDS = ['skill', 'arquiteto', 'clean-code'];

/**
 * Finds the brand mark for a catalog item.
 *
 * Custom and unmapped providers receive the elite Developer Gateway mark.
 */
export function resolveBrandMark(identifier: string): BrandMark {
  const normalized = identifier.toLowerCase();

  for (const entry of BRAND_MARKS) {
    if (entry.keywords.some((keyword) => normalized.includes(keyword))) {
      return entry.mark;
    }
  }

  if (SKILL_CUBE_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
    return SKILL_CUBE_MARK;
  }

  return DEV_ENDPOINT_MARK;
}

export interface BrandIconProps {
  readonly name: string;
  readonly size?: number;
  readonly className?: string;
}

/**
 * Renders the brand mark of a catalog item.
 *
 * The surface is the brand colour; the radius, the border and the elevation
 * come from the shared design tokens.
 */
export const BrandIcon: React.FC<BrandIconProps> = ({ name, size = 36, className }) => {
  const mark = resolveBrandMark(name);

  return (
    <div
      className={`flex items-center justify-center rounded-xl shrink-0 transition-transform ${className ?? ''}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        background: mark.surface,
        boxShadow: '0 2px 8px -1px rgba(0, 0, 0, 0.16), 0 1px 3px -1px rgba(0, 0, 0, 0.1)',
        border: '1px solid rgba(255, 255, 255, 0.15)',
      }}
    >
      {mark.glyph(size)}
    </div>
  );
};
