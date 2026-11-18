import React, { useState, useId } from 'react';
import {
  IconCopy,
  IconCheck,
  IconTextWrap,
  IconTextWrapDisabled,
} from '@tabler/icons-react';
import { CodeSyntaxView } from './CodeSyntaxView';

export interface MarkdownRendererProps {
  readonly content: string;
  readonly className?: string;
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  if (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('vbscript:')
  ) {
    return false;
  }
  return true;
}

/**
 * Parses inline formatting (bold, italic, code, links, strikethrough)
 * safely into structured React elements without regex HTML injection.
 */
function renderInlineContent(text: string, baseKey: string): React.ReactNode[] {
  const elements: React.ReactNode[] = [];
  let remaining = text;
  let keyIndex = 0;

  while (remaining.length > 0) {
    // 1. Inline code: `code`
    const codeMatch = remaining.match(/^`([^`\n]+)`/);
    if (codeMatch && codeMatch[1]) {
      elements.push(
        <code
          key={`${baseKey}-code-${keyIndex++}`}
          className="font-mono text-[11.5px] px-1.5 py-0.5 rounded bg-zv-raised border border-zv-line text-zv-primary"
        >
          {codeMatch[1]}
        </code>
      );
      remaining = remaining.slice(codeMatch[0].length);
      continue;
    }

    // 2. Link: [label](url)
    const linkMatch = remaining.match(/^\[([^\]\n]+)\]\(([^)\s]+)\)/);
    if (linkMatch && linkMatch[1] && linkMatch[2]) {
      const label = linkMatch[1];
      const url = linkMatch[2];
      if (isSafeUrl(url)) {
        const isExternal = url.startsWith('http://') || url.startsWith('https://');
        elements.push(
          <a
            key={`${baseKey}-link-${keyIndex++}`}
            href={url}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className="text-zv-accent hover:underline underline-offset-2"
          >
            {label}
          </a>
        );
      } else {
        elements.push(<span key={`${baseKey}-unsafe-${keyIndex++}`}>{label}</span>);
      }
      remaining = remaining.slice(linkMatch[0].length);
      continue;
    }

    // 3. Bold: **text** or __text__
    const boldMatch = remaining.match(/^(\*\*|__)(.+?)\1/);
    if (boldMatch && boldMatch[2]) {
      elements.push(
        <strong key={`${baseKey}-bold-${keyIndex++}`} className="font-semibold text-zv-primary">
          {renderInlineContent(boldMatch[2], `${baseKey}-b-${keyIndex}`)}
        </strong>
      );
      remaining = remaining.slice(boldMatch[0].length);
      continue;
    }

    // 4. Strikethrough: ~~text~~
    const strikeMatch = remaining.match(/^~~(.+?)~~/);
    if (strikeMatch && strikeMatch[1]) {
      elements.push(
        <del key={`${baseKey}-del-${keyIndex++}`} className="line-through text-zv-muted">
          {renderInlineContent(strikeMatch[1], `${baseKey}-s-${keyIndex}`)}
        </del>
      );
      remaining = remaining.slice(strikeMatch[0].length);
      continue;
    }

    // 5. Italic: *text* or _text_
    const italicMatch = remaining.match(/^(\*|_)(.+?)\1/);
    if (italicMatch && italicMatch[2]) {
      elements.push(
        <em key={`${baseKey}-italic-${keyIndex++}`} className="italic text-zv-secondary">
          {renderInlineContent(italicMatch[2], `${baseKey}-i-${keyIndex}`)}
        </em>
      );
      remaining = remaining.slice(italicMatch[0].length);
      continue;
    }

    // Find the next candidate symbol index
    const nextSpecialIndex = remaining.search(/[`[*_~]/);
    if (nextSpecialIndex === -1) {
      elements.push(<span key={`${baseKey}-txt-${keyIndex++}`}>{remaining}</span>);
      break;
    } else if (nextSpecialIndex > 0) {
      elements.push(
        <span key={`${baseKey}-txt-${keyIndex++}`}>
          {remaining.slice(0, nextSpecialIndex)}
        </span>
      );
      remaining = remaining.slice(nextSpecialIndex);
    } else {
      // First character is special symbol that didn't match a complete token
      elements.push(<span key={`${baseKey}-txt-${keyIndex++}`}>{remaining[0]}</span>);
      remaining = remaining.slice(1);
    }
  }

  return elements;
}

interface CodeBlockProps {
  readonly language: string;
  readonly code: string;
}

const MarkdownCodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="my-3 rounded-lg border border-zv-line overflow-hidden bg-zv-code shadow-zv-sm group/code"
      data-testid="markdown-code-block"
    >
      <div className="h-7 px-3 bg-zv-raised border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted select-none">
        <span className="font-mono text-zv-secondary font-medium lowercase">
          {language || 'text'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsWrapped(!isWrapped)}
            className="p-1 hover:text-zv-primary transition-colors cursor-pointer text-zv-muted"
            title={isWrapped ? 'Disable wrap' : 'Enable wrap'}
            aria-label={isWrapped ? 'Disable wrap' : 'Enable wrap'}
          >
            {isWrapped ? <IconTextWrap size={12} /> : <IconTextWrapDisabled size={12} />}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-1.5 py-0.5 hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1 text-[10.5px] rounded hover:bg-zv-hover"
            title="Copy code"
            aria-label="Copy code"
          >
            {copied ? (
              <IconCheck size={11} className="text-zv-success" />
            ) : (
              <IconCopy size={11} />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <div className="max-h-[500px] overflow-auto">
        <CodeSyntaxView content={code} language={language || 'plaintext'} isWrapped={isWrapped} />
      </div>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
}) => {
  const uniquePrefix = useId();
  if (!content) return null;

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced code block: ```[language]
    if (line.trim().startsWith('```')) {
      const language = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1; // Consume closing ```
      blocks.push(
        <MarkdownCodeBlock
          key={`${uniquePrefix}-block-${blockKey++}`}
          language={language}
          code={codeLines.join('\n')}
        />
      );
      continue;
    }

    // 2. Headings: #, ##, ###, ####, #####, ######
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const inline = renderInlineContent(text, `${uniquePrefix}-h-${blockKey}`);

      switch (level) {
        case 1:
          blocks.push(
            <h1
              key={`${uniquePrefix}-block-${blockKey++}`}
              className="text-[17px] font-semibold text-zv-primary mt-3.5 mb-1.5 leading-snug tracking-tight"
            >
              {inline}
            </h1>
          );
          break;
        case 2:
          blocks.push(
            <h2
              key={`${uniquePrefix}-block-${blockKey++}`}
              className="text-[15px] font-semibold text-zv-primary mt-3 mb-1.5 leading-snug tracking-tight"
            >
              {inline}
            </h2>
          );
          break;
        case 3:
          blocks.push(
            <h3
              key={`${uniquePrefix}-block-${blockKey++}`}
              className="text-[13.5px] font-medium text-zv-primary mt-2.5 mb-1 leading-snug"
            >
              {inline}
            </h3>
          );
          break;
        default:
          blocks.push(
            <h4
              key={`${uniquePrefix}-block-${blockKey++}`}
              className="text-[12.5px] font-medium text-zv-primary mt-2 mb-1"
            >
              {inline}
            </h4>
          );
          break;
      }
      i += 1;
      continue;
    }

    // 3. Horizontal Rule
    if (/^(?:---|\*\*\*|___)\s*$/.test(line.trim())) {
      blocks.push(
        <hr
          key={`${uniquePrefix}-block-${blockKey++}`}
          className="my-3 border-t border-zv-line"
        />
      );
      i += 1;
      continue;
    }

    // 4. Blockquotes: > quote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`${uniquePrefix}-block-${blockKey++}`}
          className="border-l-2 border-zv-line-strong pl-3.5 my-2 text-zv-muted italic text-[12.5px] leading-relaxed"
        >
          {quoteLines.map((qLine, qIdx) => (
            <div key={qIdx}>{renderInlineContent(qLine, `${uniquePrefix}-q-${qIdx}`)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // 5. Tables: lines with | col | col |
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('|') &&
      lines[i + 1].includes('-')
    ) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i]);
        i += 1;
      }
      if (tableLines.length >= 2) {
        const headerCells = tableLines[0]
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        const bodyLines = tableLines.slice(2);

        blocks.push(
          <div
            key={`${uniquePrefix}-block-${blockKey++}`}
            className="overflow-x-auto my-3 rounded-lg border border-zv-line"
          >
            <table className="w-full border-collapse text-[12px] text-left">
              <thead className="bg-zv-raised border-b border-zv-line text-zv-primary font-medium">
                <tr>
                  {headerCells.map((h, hIdx) => (
                    <th key={hIdx} className="px-3 py-1.5 border-r border-zv-line last:border-r-0">
                      {renderInlineContent(h, `${uniquePrefix}-th-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyLines.map((bLine, rIdx) => {
                  const cells = bLine
                    .split('|')
                    .slice(1, -1)
                    .map((c) => c.trim());
                  return (
                    <tr
                      key={rIdx}
                      className="border-b border-zv-line-subtle last:border-b-0 hover:bg-zv-hover/40 transition-colors"
                    >
                      {cells.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-3 py-1.5 border-r border-zv-line-subtle last:border-r-0 text-zv-secondary"
                        >
                          {renderInlineContent(cell, `${uniquePrefix}-td-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // 6. Lists: unordered (- or * or +) and ordered (\d+.)
    const isUnordered = /^(\s*)(?:[-*+])\s+(.*)$/.test(line);
    const isOrdered = /^(\s*)\d+\.\s+(.*)$/.test(line);

    if (isUnordered || isOrdered) {
      const isListOrdered = isOrdered;
      const listItems: Array<{ indent: number; text: string }> = [];

      while (i < lines.length) {
        const uMatch = lines[i].match(/^(\s*)(?:[-*+])\s+(.*)$/);
        const oMatch = lines[i].match(/^(\s*)\d+\.\s+(.*)$/);
        if (isListOrdered && oMatch) {
          listItems.push({ indent: oMatch[1].length, text: oMatch[2] });
          i += 1;
        } else if (!isListOrdered && uMatch) {
          listItems.push({ indent: uMatch[1].length, text: uMatch[2] });
          i += 1;
        } else {
          break;
        }
      }

      if (isListOrdered) {
        blocks.push(
          <ol
            key={`${uniquePrefix}-block-${blockKey++}`}
            className="list-decimal pl-5 my-2 flex flex-col gap-1 text-[13px] leading-relaxed text-zv-primary"
          >
            {listItems.map((item, itemIdx) => (
              <li key={itemIdx}>
                {renderInlineContent(item.text, `${uniquePrefix}-oli-${itemIdx}`)}
              </li>
            ))}
          </ol>
        );
      } else {
        blocks.push(
          <ul
            key={`${uniquePrefix}-block-${blockKey++}`}
            className="list-disc pl-5 my-2 flex flex-col gap-1 text-[13px] leading-relaxed text-zv-primary"
          >
            {listItems.map((item, itemIdx) => (
              <li key={itemIdx}>
                {renderInlineContent(item.text, `${uniquePrefix}-uli-${itemIdx}`)}
              </li>
            ))}
          </ul>
        );
      }
      continue;
    }

    // 7. Empty lines: skip
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 8. Paragraph: collect consecutive non-empty lines
    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].match(/^#{1,6}\s+/) &&
      !lines[i].trim().startsWith('>') &&
      !/^(?:---|\*\*\*|___)\s*$/.test(lines[i].trim()) &&
      !/^(\s*)(?:[-*+]|\d+\.)\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('|')
    ) {
      paragraphLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p
        key={`${uniquePrefix}-block-${blockKey++}`}
        className="leading-[22px] text-zv-primary my-1.5 font-normal text-[13px]"
      >
        {paragraphLines.map((pLine, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInlineContent(pLine, `${uniquePrefix}-p-${blockKey}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={`markdown-body select-text ${className}`}>{blocks}</div>;
};
