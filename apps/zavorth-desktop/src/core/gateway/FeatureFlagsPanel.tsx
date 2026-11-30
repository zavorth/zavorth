// Feature Flags Debug Panel
// Development-only UI for toggling feature flags.

import React, { useMemo } from 'react';
import { IconBug, IconCheck, IconX, IconRefresh } from '@tabler/icons-react';
import {
  getAllFeatureFlags,
  setFeatureFlag,
  resetFeatureFlags,
  enableAllFeatures,
  disableAllFeatures,
  type FeatureFlag,
} from './FeatureFlags.js';
import { useTranslator } from '@zavorth/ui';

const FLAG_LABELS: Record<FeatureFlag, string> = {
  FEAT_REAL_BOTS: 'Real Bots (from Gateway)',
  FEAT_REAL_SESSIONS: 'Real Sessions (from Gateway)',
  FEAT_REAL_CHAT: 'Real Chat (Gateway Events)',
  FEAT_REAL_MCP: 'Real MCP Catalog',
  FEAT_REAL_APPROVALS: 'Real Approvals',
};

const FLAG_DESCRIPTIONS: Record<FeatureFlag, string> = {
  FEAT_REAL_BOTS: 'Load agents from the gateway; when off, only agents created in this session are listed',
  FEAT_REAL_SESSIONS: 'Load sessions from gateway instead of local DB',
  FEAT_REAL_CHAT: 'Use gateway events for real-time chat streaming',
  FEAT_REAL_MCP: 'Load MCP servers/tools from gateway catalog',
  FEAT_REAL_APPROVALS: 'Handle approvals through gateway',
};

export const FeatureFlagsPanel: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  const flags = useMemo(() => getAllFeatureFlags(), []);
  const t = useTranslator();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md mx-4 bg-zv-raised border border-zv-line rounded-xl shadow-xl overflow-hidden">
        <header className="flex items-center justify-between px-4 py-3 border-b border-zv-line">
          <h2 className="text-lg font-semibold text-zv-primary flex items-center gap-2">
            <IconBug size={20} />
            Feature Flags
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors"
          >
            <IconX size={18} />
          </button>
        </header>

        <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
          {Object.entries(flags).map(([flag, enabled]) => (
            <div
              key={flag}
              className="flex items-center justify-between p-3 bg-zv-sunken rounded-lg border border-zv-line"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zv-accent px-2 py-0.5 rounded bg-zv-accent-soft">
                    {flag}
                  </span>
                  <span className="font-medium text-zv-primary truncate">
                    {FLAG_LABELS[flag as FeatureFlag]}
                  </span>
                </div>
                <p className="text-xs text-zv-muted mt-1 truncate">
                  {FLAG_DESCRIPTIONS[flag as FeatureFlag]}
                </p>
              </div>
              <button
                onClick={() => setFeatureFlag(flag as FeatureFlag, !enabled)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  enabled
                    ? 'bg-zv-success-soft text-zv-success hover:bg-zv-success'
                    : 'bg-zv-muted/10 text-zv-muted hover:bg-zv-muted/20'
                }`}
              >
                {enabled ? (
                  <>
                    <IconCheck size={14} /> {t('common.enabled')}
                  </>
                ) : (
                  <>
                    <IconX size={14} /> {t('common.disabled')}
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        <footer className="flex items-center justify-end gap-2 px-4 py-3 border-t border-zv-line bg-zv-raised/50">
          <button
            onClick={disableAllFeatures}
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-zv-danger-soft text-zv-danger hover:bg-zv-danger transition-colors"
          >
            <IconX size={14} className="inline mr-1" /> Disable All
          </button>
          <button
            onClick={enableAllFeatures}
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-zv-accent-soft text-zv-accent hover:bg-zv-accent transition-colors"
          >
            <IconCheck size={14} className="inline mr-1" /> Enable All
          </button>
          <button
            onClick={resetFeatureFlags}
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-zv-muted/10 text-zv-muted hover:bg-zv-muted/20 transition-colors"
          >
            <IconRefresh size={14} className="inline mr-1" /> {t('action.reset')}
          </button>
        </footer>
      </div>
    </div>
  );
};