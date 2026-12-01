import type { FC, ReactNode } from 'react';

export interface CompactMarkdownProps {
  readonly text: string;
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
        <code
          key={`code-${keyIndex++}`}
          className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>,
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
  const normalized = text.replace(/\r\n/g, '\n');
  const blocks = normalized.split(/```([\w-]*)\n?([\s\S]*?)```/g);
  const nodes: ReactNode[] = [];

  for (let i = 0; i < blocks.length; i += 3) {
    const plain = blocks[i];
    if (plain && plain.trim()) {
      const paragraphs = plain.trim().split(/\n{2,}/);
      for (let pIndex = 0; pIndex < paragraphs.length; pIndex++) {
        const lines = paragraphs[pIndex].split('\n');
        nodes.push(
          <p key={`p-${i}-${pIndex}`} className="mb-2 last:mb-0 whitespace-pre-wrap break-words">
            {lines.map((line, lIndex) => (
              <span key={`l-${lIndex}`}>
                {lIndex > 0 ? <br /> : null}
                {renderInline(line)}
              </span>
            ))}
          </p>,
        );
      }
    }

    const codeBody = blocks[i + 2];
    if (typeof codeBody === 'string') {
      nodes.push(
        <pre
          key={`pre-${i}`}
          className="my-2 overflow-x-auto rounded-lg border border-white/10 bg-black/35 p-2.5 font-mono text-[11.5px] leading-relaxed"
        >
          <code>{codeBody.replace(/\n$/, '')}</code>
        </pre>,
      );
    }
  }

  return <div className="companion-markdown">{nodes}</div>;
};
