import type { FC, ReactNode } from 'react';

export interface CompactMarkdownProps {
  readonly text: string;
}

const MAX_COMPACT_CHARS = 380;
const MAX_COMPACT_LINES = 8;

/**
 * Returns true when a response contains rich blocks (code fences, tables) or
 * exceeds compact Companion dimensions and belongs in the main Zavorth view.
 */
export function isComplexCompanionResponse(text: string): boolean {
  if (!text) return false;
  if (/```[\s\S]*?```/.test(text)) return true;
  if (/^\|.+\|\s*\n\|[\s:-]+\|/m.test(text)) return true;
  if (text.length > MAX_COMPACT_CHARS) return true;
  if (text.split(/\r?\n/).length > MAX_COMPACT_LINES) return true;
  return false;
}

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let keyIndex = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <span key={`code-${keyIndex++}`} className="font-medium opacity-95">
          {token.slice(1, -1)}
        </span>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={`strong-${keyIndex++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={`em-${keyIndex++}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = tokenRegex.lastIndex;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export const CompactMarkdown: FC<CompactMarkdownProps> = ({ text }) => {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/```[\w-]*\n?([\s\S]*?)```/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) {
    return <div className="companion-markdown" />;
  }

  const blocks = normalized.split(/\n{2,}/);
  const nodes: ReactNode[] = blocks.map((block, bIndex) => {
    const lines = block.split('\n');
    const isList = lines.every((line) => /^\s*[-*]\s+/.test(line));
    if (isList) {
      return (
        <ul key={`ul-${bIndex}`}>
          {lines.map((line, lIndex) => (
            <li key={`li-${lIndex}`}>{renderInline(line.replace(/^\s*[-*]\s+/, ''))}</li>
          ))}
        </ul>
      );
    }

    return (
      <p key={`p-${bIndex}`} className="whitespace-pre-wrap break-words">
        {lines.map((line, lIndex) => (
          <span key={`l-${lIndex}`}>
            {lIndex > 0 ? <br /> : null}
            {renderInline(line)}
          </span>
        ))}
      </p>
    );
  });

  return <div className="companion-markdown">{nodes}</div>;
};
