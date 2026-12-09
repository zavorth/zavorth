import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconActivity,
  IconCheck,
  IconCopy,
  IconLink,
  IconPlus,
  IconServer,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import { $sessionSlices } from '@/core/session/sessionSliceStore';
import { unreadSessionIdsStore } from '@/core/session/sessionUnreadStore';
import { sessionsStore } from '@/core/session/SessionBus';

interface FederatedPeerItem {
  readonly grantId: string;
  readonly roomId: string;
  readonly memberId: string;
  readonly installationId: string;
  readonly targetUrl: string;
  readonly authorityEpoch: number;
  readonly expiresAt: number;
}

interface FederationApiResponse {
  readonly ok: boolean;
  readonly roomId: string;
  readonly authorityEpoch: number;
  readonly peers: readonly FederatedPeerItem[];
}

interface LanShareResponse {
  readonly ok: boolean;
  readonly share?: {
    readonly token: string;
    readonly shareUrl: string;
    readonly expiresAt: number;
    readonly messages: readonly unknown[];
  };
}

export const AgoraPopoverButton: React.FC<{
  readonly onSelectSession?: (sessionId: string) => void;
}> = ({ onSelectSession }) => {
  const [open, setOpen] = useState(false);
  const slices = useStore($sessionSlices);
  const unreadIds = useStore(unreadSessionIdsStore);
  const sessions = useStore(sessionsStore);

  const items = useMemo(() => {
    const byId = new Map(sessions.map((s) => [s.id, s]));
    const active: Array<{
      readonly id: string;
      readonly title: string;
      readonly status: 'working' | 'unread';
    }> = [];
    for (const [id, slice] of Object.entries(slices)) {
      if (slice?.busy) {
        active.push({
          id,
          title: byId.get(id)?.title || id,
          status: 'working',
        });
      }
    }
    for (const id of unreadIds) {
      if (!active.some((a) => a.id === id)) {
        active.push({
          id,
          title: byId.get(id)?.title || id,
          status: 'unread',
        });
      }
    }
    return active;
  }, [slices, unreadIds, sessions]);

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="salas-agora-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-zv-line bg-zv-surface/80 px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
      >
        <IconActivity size={13} stroke={1.8} />
        <span>Agora</span>
        {items.length > 0 ? (
          <span className="rounded-full bg-zv-primary px-1.5 py-[1px] text-[10px] font-semibold text-zv-canvas tabular-nums">
            {items.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          data-testid="salas-agora-popover"
          className="absolute right-0 top-full z-40 mt-1.5 w-72 rounded-2xl border border-zv-line bg-zv-raised p-3 shadow-zv-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-zv-primary">Agora</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            >
              <IconX size={12} />
            </button>
          </div>
          {items.length === 0 ? (
            <p className="py-3 text-center text-[11.5px] text-zv-muted">
              No active runs or unread rooms right now.
            </p>
          ) : (
            <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSession?.(item.id);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-zv-hover cursor-pointer"
                >
                  <span className="truncate text-[12px] font-medium text-zv-primary">
                    {item.title}
                  </span>
                  <span className="shrink-0 rounded-full border border-zv-line bg-zv-sunken px-2 py-0.5 text-[10px] text-zv-secondary">
                    {item.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

export const FederationPeersButton: React.FC<{
  readonly roomId: string;
}> = ({ roomId }) => {
  const t = useLocaleTranslator();
  const [open, setOpen] = useState(false);
  const [peers, setPeers] = useState<readonly FederatedPeerItem[]>([]);
  const [epoch, setEpoch] = useState(1);
  const [memberId, setMemberId] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const loadFederation = async () => {
    const res = await fetchGatewayHttpJson<FederationApiResponse>(
      `/api/rooms/federation?roomId=${encodeURIComponent(roomId)}`,
    );
    if (res.ok && res.data) {
      setEpoch(res.data.authorityEpoch);
      setPeers(res.data.peers);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadFederation();
  }, [open, roomId]);

  const handleAddPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberId.trim() || !targetUrl.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetchGatewayHttpJson<FederationApiResponse>('/api/rooms/federation/peers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          memberId: memberId.trim(),
          installationId: `node-${memberId.trim()}`,
          targetUrl: targetUrl.trim(),
        }),
      });
      if (res.ok && res.data) {
        setEpoch(res.data.authorityEpoch);
        setPeers(res.data.peers);
        setMemberId('');
        setTargetUrl('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="salas-federation-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-zv-line bg-zv-surface/80 px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
      >
        <IconServer size={13} stroke={1.8} />
        <span>Peers</span>
        {peers.length > 0 ? (
          <span className="text-[10.5px] tabular-nums text-zv-muted">({peers.length})</span>
        ) : null}
      </button>

      {open ? (
        <div
          data-testid="salas-federation-popover"
          className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-2xl border border-zv-line bg-zv-raised p-3.5 shadow-zv-lg flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold text-zv-primary">Multi-Machine Peers</span>
              <span className="rounded-md bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
                epoch {epoch}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            >
              <IconX size={12} />
            </button>
          </div>

          {peers.length === 0 ? (
            <p className="text-[11.5px] text-zv-muted">
              No remote machine peers linked to this room yet.
            </p>
          ) : (
            <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
              {peers.map((peer) => (
                <div
                  key={peer.grantId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zv-line-subtle bg-zv-sunken/70 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11.5px] font-medium text-zv-primary">
                      {peer.memberId}
                    </div>
                    <div className="truncate font-mono text-[10px] text-zv-muted">
                      {peer.targetUrl}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-zv-raised px-2 py-0.5 text-[10px] text-zv-secondary">
                    e{peer.authorityEpoch}
                  </span>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleAddPeer(e)} className="flex flex-col gap-1.5 pt-1 border-t border-zv-line-subtle">
            <input
              type="text"
              data-testid="federation-peer-id-input"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              placeholder="Bot / machine ID (e.g. mac-studio)"
              className="rounded-lg border border-zv-line bg-zv-sunken px-2.5 py-1.5 text-[11.5px] text-zv-primary outline-none focus:border-zv-line-strong"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="federation-peer-url-input"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="http://192.168.1.40:20128"
                className="flex-1 rounded-lg border border-zv-line bg-zv-sunken px-2.5 py-1.5 text-[11.5px] text-zv-primary outline-none focus:border-zv-line-strong"
              />
              <button
                type="submit"
                data-testid="federation-add-peer-btn"
                disabled={saving || !memberId.trim() || !targetUrl.trim()}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-zv-primary px-2.5 text-[11px] font-medium text-zv-canvas disabled:opacity-40 cursor-pointer"
              >
                <IconPlus size={12} />
                <span>{t('action.add')}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};

export const LanShareButton: React.FC<{
  readonly roomId: string;
  readonly roomTitle: string;
}> = ({ roomId, roomTitle }) => {
  const [open, setOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleIssue = async () => {
    setBusy(true);
    try {
      const res = await fetchGatewayHttpJson<LanShareResponse>('/api/rooms/lan-share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          roomTitle,
          messages: [
            {
              id: `snapshot-${Date.now()}`,
              author: 'Zavorth',
              role: 'assistant',
              body: `Read-only LAN view enabled for room "${roomTitle}".`,
              timestamp: Date.now(),
            },
          ],
        }),
      });
      if (res.ok && res.data?.share) {
        setShareUrl(res.data.share.shareUrl);
        setToken(res.data.share.token);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!token) return;
    setBusy(true);
    try {
      await fetchGatewayHttpJson(`/api/rooms/lan-share?token=${encodeURIComponent(token)}`, {
        method: 'DELETE',
      });
      setShareUrl(null);
      setToken(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="salas-lan-share-btn"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !shareUrl) void handleIssue();
        }}
        aria-expanded={open}
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-zv-line bg-zv-surface/80 px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
      >
        <IconLink size={13} stroke={1.8} />
        <span>LAN</span>
      </button>

      {open ? (
        <div
          data-testid="salas-lan-share-popover"
          className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-2xl border border-zv-line bg-zv-raised p-3.5 shadow-zv-lg flex flex-col gap-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-zv-primary">Read-Only LAN Share</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            >
              <IconX size={12} />
            </button>
          </div>
          <p className="text-[11px] text-zv-muted leading-snug">
            Shares messages only on your local network. Files, tool logs, and credentials are stripped.
          </p>
          {shareUrl ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                data-testid="lan-share-url-input"
                value={shareUrl}
                className="flex-1 rounded-lg border border-zv-line bg-zv-sunken px-2.5 py-1.5 font-mono text-[10.5px] text-zv-primary outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(shareUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zv-line bg-zv-surface text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                {copied ? <IconCheck size={12} /> : <IconCopy size={12} />}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRevoke()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zv-line bg-zv-surface text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                <IconTrash size={12} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleIssue()}
              className="inline-flex h-7 items-center justify-center rounded-lg bg-zv-primary px-3 text-[11.5px] font-medium text-zv-canvas cursor-pointer"
            >
              {busy ? '...' : 'Generate LAN URL'}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
};
