import React, { useState, useMemo } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

/**
 * Matches common API keys and bearer tokens in prose or inline code:
 * - sk-... (OpenAI / Anthropic style keys)
 * - ghp_... (GitHub personal access tokens)
 * - AIza... (Google API keys)
 * - AKIA... (AWS access key IDs)
 * - Bearer <token> (Authorization bearer tokens)
 */
const SECRET_TOKEN_REGEX =
  /\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{12,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,}|Bearer\s+[A-Za-z0-9._~+/-]{12,}=*)\b/g;

export function containsSecretToken(text: string): boolean {
  if (!text) return false;
  SECRET_TOKEN_REGEX.lastIndex = 0;
  return SECRET_TOKEN_REGEX.test(text);
}

interface SecretTokenChipProps {
  readonly token: string;
}

const SecretTokenChip: React.FC<SecretTokenChipProps> = ({ token }) => {
  const t = useTranslator();
  const [revealed, setRevealed] = useState(false);

  const label = revealed ? t('chat.secret.hide') : t('chat.secret.reveal');

  return (
    <span
      className="inline-flex items-center gap-1 rounded bg-zv-sunken border border-zv-line-subtle px-1.5 py-0.5 font-mono text-[11px] text-zv-secondary align-baseline"
      data-testid="secret-text-chip"
    >
      <span
        className={revealed ? 'text-zv-primary select-all' : 'tracking-widest text-zv-muted select-none'}
        data-testid={revealed ? 'secret-text-revealed' : 'secret-text-masked'}
      >
        {revealed ? token : '••••'}
      </span>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setRevealed((prev) => !prev);
        }}
        title={label}
        aria-label={label}
        aria-pressed={revealed}
        data-testid="secret-text-toggle"
        className="inline-flex items-center justify-center rounded p-0.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <Icon name={revealed ? 'chrome.eye-off' : 'chrome.eye'} size={11} />
      </button>
    </span>
  );
};

export interface SecretTextProps {
  readonly text: string;
}

export const SecretText: React.FC<SecretTextProps> = ({ text }) => {
  const parts = useMemo(() => {
    if (!text) return null;
    const segments: Array<{ readonly value: string; readonly isSecret: boolean }> = [];
    const matcher = new RegExp(SECRET_TOKEN_REGEX.source, 'g');
    let lastIndex = 0;
    let match: RegExpExecArray | null = matcher.exec(text);

    while (match !== null) {
      if (match.index > lastIndex) {
        segments.push({ value: text.slice(lastIndex, match.index), isSecret: false });
      }
      segments.push({ value: match[0], isSecret: true });
      lastIndex = match.index + match[0].length;
      match = matcher.exec(text);
    }

    if (lastIndex === 0) {
      return null;
    }

    if (lastIndex < text.length) {
      segments.push({ value: text.slice(lastIndex), isSecret: false });
    }

    return segments;
  }, [text]);

  if (!parts) {
    return <>{text}</>;
  }

  return (
    <>
      {parts.map((part, idx) =>
        part.isSecret ? (
          <SecretTokenChip key={idx} token={part.value} />
        ) : (
          <React.Fragment key={idx}>{part.value}</React.Fragment>
        ),
      )}
    </>
  );
};
