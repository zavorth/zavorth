import React, { useState, useCallback } from 'react';
import { t } from '../../i18n';

export interface SecretMaskFieldProps {
  label: string;
  value: string;
  placeholder?: string;
  readOnly?: boolean;
  onChange?: (val: string) => void;
  className?: string;
}

export function SecretMaskField({
  label,
  value,
  placeholder = '••••••••••••••••',
  readOnly = true,
  onChange,
  className,
}: SecretMaskFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleToggle = useCallback(() => {
    setRevealed((prev) => !prev);
  }, []);

  const handleCopy = useCallback(() => {
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      // Clipboard write failed gracefully
    });
  }, [value]);

  return (
    <div
      className={`zvd-secret-field flex flex-col gap-1.5 ${className || ''}`}
      style={{
        padding: '10px 12px',
        backgroundColor: 'rgba(22, 27, 34, 0.7)',
        border: '1px solid #30363d',
        borderRadius: '8px',
      }}
    >
      <div className="flex justify-between items-center text-xs text-slate-300 font-medium">
        <span>{label}</span>
        {value ? (
          <span className="text-[11px] text-slate-500 font-mono">
            {revealed ? 'plain' : 'masked'}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <input
          type={revealed ? 'text' : 'password'}
          value={value}
          readOnly={readOnly}
          placeholder={placeholder}
          onChange={(e) => onChange?.(e.target.value)}
          className="flex-1 bg-[#0d1117] text-slate-200 text-xs font-mono px-3 py-1.5 rounded border border-[#21262d] focus:border-[#3fb950] focus:outline-none transition-colors"
          style={{ letterSpacing: revealed ? 'normal' : '2px' }}
        />

        <button
          type="button"
          onClick={handleToggle}
          title={revealed ? t('settings.hideSecret') : t('settings.showSecret')}
          className="px-2.5 py-1.5 text-xs bg-[#21262d] hover:bg-[#30363d] text-slate-300 hover:text-white rounded border border-[#30363d] transition-colors"
        >
          {revealed ? '🔒' : '👁️'}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          title={t('settings.copySecret')}
          disabled={!value}
          className={`px-2.5 py-1.5 text-xs rounded border transition-colors ${
            copied
              ? 'bg-[rgba(63,185,80,0.15)] border-[#3fb950] text-[#3fb950]'
              : 'bg-[#21262d] hover:bg-[#30363d] text-slate-300 hover:text-white border-[#30363d]'
          }`}
        >
          {copied ? `✓ ${t('settings.copied')}` : t('settings.copySecret')}
        </button>
      </div>
    </div>
  );
}
