/**
 * The proactive update notice.
 *
 * It runs the same lazy check the About panel runs, but only surfaces a card
 * when a newer release is a fact. It never downloads or installs: the card
 * opens the release page and lets the operator decide.
 *
 * Dismissal is remembered per version, so the same release does not ask twice,
 * while a newer one still gets its own chance.
 */

import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';

import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { activeSurfaceStore } from '@/core/shell/SurfaceBus';
import {
  checkForUpdates,
  type DesktopUpdateResult,
} from '@/core/settings/updaterClient';
import { UpdateNoticeCard } from './UpdateNoticeCard';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

const DISMISSED_VERSION_KEY = 'zavorth.desktop.update.dismissedVersion';
const DEFAULT_DELAY_MS = 5_000;

function readDismissedVersion(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_VERSION_KEY);
  } catch {
    return null;
  }
}

function rememberDismissedVersion(version: string | undefined): void {
  if (!version) return;
  try {
    window.localStorage.setItem(DISMISSED_VERSION_KEY, version);
  } catch (error) { rendererLogger.debug('A blocked storage is not a reason to keep asking: the card is already gone.', error); }
}

function openReleasePage(rawUrl: string | undefined): void {
  if (!rawUrl) return;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return;
  }
  if (parsed.protocol !== 'https:') return;
  void desktopBridge.openExternalUrl(parsed.toString());
}

export interface UpdateNoticeHostProps {
  /** Injectable for tests; production always uses the real IPC check. */
  readonly check?: typeof checkForUpdates | undefined;
  readonly delayMs?: number | undefined;
}

export const UpdateNoticeHost: React.FC<UpdateNoticeHostProps> = ({
  check = checkForUpdates,
  delayMs = DEFAULT_DELAY_MS,
}) => {
  const surface = useStore(activeSurfaceStore);
  const [notice, setNotice] = useState<DesktopUpdateResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void check()
        .then((result) => {
          if (cancelled || result.status !== 'available') return;
          if (result.version && readDismissedVersion() === result.version) return;
          setNotice(result);
        })
        .catch(() => {
          // An unreachable update service is not a notice: About reports it on demand.
        });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [check, delayMs]);

  if (!notice || surface !== 'workspace') return null;

  return (
    <UpdateNoticeCard
      version={notice.version}
      onDownload={notice.url ? () => openReleasePage(notice.url) : undefined}
      onDismiss={() => {
        rememberDismissedVersion(notice.version);
        setNotice(null);
      }}
    />
  );
};
