'use client';

/**
 * useConnectionCardStrings — the chat's leg of the design connection card's
 * locale system.
 *
 * The browser's own language is auto-detected and resolved against the
 * house's 37-language static catalog first (instant, no network). A locale
 * beyond the 37 rides the governed AI translation action on the workspace
 * route; any failure keeps the EN entry — strings are never null.
 */

import { useEffect, useState } from 'react';

import {
  isDesignConnectionCardLocale,
  resolveDesignConnectionCardStrings,
  type DesignConnectionCardStrings,
} from '../../../../../../domain/ecosystem/application/contracts/DesignConnectionCardLocaleCatalog.js';

function browserLocale(): string {
  if (typeof navigator === 'undefined') {
    return 'en';
  }
  return navigator.language || 'en';
}

export function useConnectionCardStrings(): DesignConnectionCardStrings {
  const [tag] = useState(browserLocale);
  const [strings, setStrings] = useState<DesignConnectionCardStrings>(() => resolveDesignConnectionCardStrings(tag));

  useEffect(() => {
    // The static catalog already answered for the house's 37.
    if (isDesignConnectionCardLocale(tag)) {
      return;
    }
    let cancelled = false;
    fetch('/api/web/canvas/workspace', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resolve-connection-card-strings', locale: tag }),
    })
      .then(async (response) => {
        if (!response.ok) {
          return; // keep the EN entry
        }
        const data = (await response.json()) as { ok?: boolean; result?: { strings?: DesignConnectionCardStrings } };
        if (!cancelled && data.ok && data.result?.strings) {
          setStrings(data.result.strings);
        }
      })
      .catch(() => {
        // Display-only refresh: the EN entry already paints.
      });
    return () => {
      cancelled = true;
    };
  }, [tag]);

  return strings;
}
