import React, { useEffect, useState } from 'react';
import { t } from '../i18n';
import { apiRequest } from '../apiClient';
import { errorMessage } from '../lib/errors';

interface TempDirTrustProposed {
  trustId: string;
  workspaceId: string;
  rootSuffix: string;
  rootHash: string;
  kind: 'system-temp' | 'user-selected-external';
  displayName: string;
  allowedOperations: string[];
  createdAt: string;
}

interface TemporaryDirectoryTrustModalProps {
  workspaceId: string;
}

export function TemporaryDirectoryTrustModal({ workspaceId }: TemporaryDirectoryTrustModalProps) {
  const [proposed, setProposed] = useState<TempDirTrustProposed | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const poll = async () => {
      try {
        const result = await apiRequest<{ ok: boolean; proposed?: TempDirTrustProposed | null }>({
          method: 'GET',
          path: '/api/v2/workspace/temporary-directory-trusts/pending',
          query: { workspaceId }
        });
        if (!cancelled && result.ok && result.data) {
          setProposed(result.data.proposed ?? null);
        }
      } catch {
        // silent poll failure
      }
      if (!cancelled) {
        timer = setTimeout(poll, 2000);
      }
    };

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [workspaceId]);

  const handleResolve = async (approved: boolean) => {
    if (!proposed) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiRequest<{ ok: boolean; error?: string }>({
        method: 'POST',
        path: '/api/v2/workspace/temporary-directory-trusts/resolve',
        body: { workspaceId, trustId: proposed.trustId, approved }
      });
      if (result.ok && result.data?.ok) {
        setProposed(null);
      } else {
        setError(result.error || result.data?.error || t('trustTmp.resolveFailed'));
      }
    } catch (err: unknown) {
      setError(errorMessage(err, t('trustTmp.networkError')));
    } finally {
      setLoading(false);
    }
  };

  if (!proposed) return null;

  const isExternal = proposed.kind === 'user-selected-external';

  return (
    <div
      id="tmp-dir-trust-modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.65)',
        zIndex: 'var(--zvd-z-modal)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        id="tmp-dir-trust-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tmp-dir-trust-title"
        style={{
          background: '#1c1c2e',
          border: '1px solid #3b3b5c',
          borderRadius: '12px',
          padding: '28px 32px',
          maxWidth: '480px',
          width: '100%',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          color: '#e0e0f0',
          fontFamily: 'Inter, system-ui, sans-serif',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <span style={{ fontSize: '22px' }}>{isExternal ? '📁' : '🗂️'}</span>
          <h2
            id="tmp-dir-trust-title"
            style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#c9b8ff' }}
          >
            {isExternal ? t('trustTmp.titleExternal') : t('trustTmp.titleTemp')}
          </h2>
        </div>

        {/* Description */}
        <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#aaa', lineHeight: 1.6 }}>
          {t('trustTmp.desc')
            .replace('{scope}', isExternal ? t('trustTmp.scopeExternal') : t('trustTmp.scopeTemp'))
            .replace('{duration}', t('trustTmp.duration'))}
        </p>

        {/* Warning badge */}
        <div
          style={{
            background: isExternal ? '#1e2d3e' : '#2a1a3e',
            border: `1px solid ${isExternal ? '#3b6c8a' : '#7c5ccc'}`,
            borderRadius: '8px',
            padding: '10px 14px',
            marginBottom: '16px',
            fontSize: '12px',
            color: isExternal ? '#80cfff' : '#c9a0ff',
          }}
        >
          <strong>{t('trustTmp.notice')}</strong> {t('trustTmp.noticeBody')}
          {t('trustTmp.noExec')} <strong>{t('trustTmp.never')}</strong> {t('trustTmp.authorizedBy')}
          {t('trustTmp.filesNoteStart')}<code>.env</code>{t('trustTmp.filesNoteMid')}<code>.git</code>{t('trustTmp.filesNoteEnd')}
        </div>

        {/* Trust details */}
        <div
          style={{
            background: '#111124',
            border: '1px solid #2a2a45',
            borderRadius: '8px',
            padding: '12px 16px',
            marginBottom: '20px',
            fontSize: '13px',
          }}
        >
          <div style={{ marginBottom: '8px' }}>
            <span style={{ color: '#888' }}>{t('trustTmp.directory')} </span>
            <span
              style={{
                fontFamily: 'monospace',
                background: '#1a1a35',
                padding: '2px 6px',
                borderRadius: '4px',
                color: '#80cfff',
              }}
            >
              {proposed.displayName}
            </span>
          </div>
          <div style={{ marginBottom: '8px' }}>
            <span style={{ color: '#888' }}>{t('trustTmp.trustId')} </span>
            <span
              style={{
                fontFamily: 'monospace',
                fontSize: '11px',
                color: '#666',
              }}
            >
              {proposed.trustId}
            </span>
          </div>
          <div>
            <span style={{ color: '#888' }}>{t('trustTmp.allowedOps')} </span>
            <div style={{ marginTop: '4px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {proposed.allowedOperations.map(op => (
                <span
                  key={op}
                  style={{
                    background: '#1a2a1a',
                    border: '1px solid #2a4a2a',
                    color: '#80ff80',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontFamily: 'monospace',
                  }}
                >
                  {op}
                </span>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div
            style={{
              background: '#2a1a1a',
              border: '1px solid #cc4444',
              borderRadius: '6px',
              padding: '8px 12px',
              marginBottom: '16px',
              color: '#ff8080',
              fontSize: '12px',
            }}
          >
            {error}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            id="tmp-dir-trust-deny-btn"
            onClick={() => handleResolve(false)}
            disabled={loading}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: '1px solid #555',
              background: 'transparent',
              color: '#ccc',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '13px',
              opacity: loading ? 0.6 : 1,
            }}
          >
            {t('trustTmp.deny')}
          </button>
          <button
            id="tmp-dir-trust-approve-btn"
            onClick={() => handleResolve(true)}
            disabled={loading}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: 'none',
              background: loading ? '#4a3a7a' : '#6c4dcc',
              color: '#fff',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? t('trustTmp.processing') : t('trustTmp.approve')}
          </button>
        </div>
      </div>
    </div>
  );
}
