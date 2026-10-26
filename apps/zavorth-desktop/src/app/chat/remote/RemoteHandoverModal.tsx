import { useStore } from '@nanostores/react';
import type { FC } from 'react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Check, Clock, Copy, ExternalLink, QrCode } from '@/lib/icons';
import { cn } from '@/lib/utils';
import {
  $remoteHandoverState,
  closeRemoteHandoverModal,
  generateRemoteHandover,
} from '@/store/remote-handover';

export const RemoteHandoverModal: FC = () => {
  const state = useStore($remoteHandoverState);
  const [copied, setCopied] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(300);

  const handover = state.activeHandover;

  useEffect(() => {
    if (!state.isOpen || !handover) {
      return;
    }

    const interval = setInterval(() => {
      const diff = Math.max(0, Math.ceil((handover.expiresAt - Date.now()) / 1000));
      setRemainingSeconds(diff);
    }, 1000);

    return () => clearInterval(interval);
  }, [state.isOpen, handover]);

  if (!state.isOpen || !handover) {
    return null;
  }

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const formattedTime = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;

  const handleCopyLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(handover.handoverUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Fallback
    }
  };

  const handleRefresh = () => {
    generateRemoteHandover(handover.sessionId);
  };

  return (
    <Dialog onOpenChange={(open) => !open && closeRemoteHandoverModal()} open={state.isOpen}>
      <DialogContent className="max-w-md border-white/10 bg-background/95 backdrop-blur-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
              <QrCode className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">Remote Session Handover</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Continue this session on mobile or web companion with end-to-end sync.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 py-3">
          {/* QR Code Container */}
          <div className="relative flex size-44 items-center justify-center rounded-xl border border-white/10 bg-white p-3 shadow-inner">
            <svg
              className="size-full text-black"
              fill="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M2 2h8v8H2V2zm2 2v4h4V4H4zm10-2h8v8h-8V2zm2 2v4h4V4h-4zM2 14h8v8H2v-8zm2 2v4h4v-4H4zm14 0h4v4h-4v-4zm-4 4h4v4h-4v-4zm4-4h4v-4h-4v4zm-4-4h4v4h-4v-4zm-2 2h2v2h-2v-2zm0-4h2v2h-2v-2zm-2 2h2v2h-2v-2zm6 6h2v2h-2v-2z" />
            </svg>
          </div>

          {/* Countdown & Status */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="size-3.5 text-emerald-400" />
            <span>Valid for: {formattedTime}</span>
            {remainingSeconds === 0 && (
              <span className="text-rose-400 font-medium">(Expired)</span>
            )}
          </div>

          {/* URL Copy Box */}
          <div className="w-full flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.03] p-2 text-xs">
            <span className="truncate flex-1 font-mono text-muted-foreground text-[0.6875rem]">
              {handover.handoverUrl}
            </span>
            <Button
              className="h-7 shrink-0 text-xs gap-1"
              onClick={handleCopyLink}
              size="sm"
              variant="outline"
            >
              {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
          <Button
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={handleRefresh}
            size="sm"
            variant="ghost"
          >
            Regenerate Link
          </Button>
          <Button onClick={closeRemoteHandoverModal} size="sm" variant="default">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
