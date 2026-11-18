import React from 'react';

export interface CodeSyntaxViewProps {
  readonly content: string;
  readonly language: string;
  readonly isWrapped?: boolean;
  readonly isGuarded?: boolean;
}

const MAX_GUARDED_LINES = 5000;

/**
 * Tokenizes and renders a single line of code with syntax highlighting
 * without external heavy libraries, preserving strict zero-dependency purity.
 */
function renderHighlightedLine(line: string, language: string): React.ReactNode {
  if (!line) {
    return <span className="inline-block">&nbsp;</span>;
  }

  // HTML / XML tag highlighting
  if (language === 'html' || language === 'xml') {
    if (line.trim().startsWith('<!--')) {
      return <span className="text-zv-code-comment italic">{line}</span>;
    }
    const htmlTokens = line.split(/(<[^>]+>)/g);
    return (
      <>
        {htmlTokens.map((tok, idx) => {
          if (tok.startsWith('<') && tok.endsWith('>')) {
            const parts = tok.split(/(\s+|="[^"]*"|='[^']*'|[a-zA-Z0-9_-]+)/g);
            return (
              <span key={idx}>
                {parts.map((p, pIdx) => {
                  if (p.startsWith('<') || p === '>') {
                    return <span key={pIdx} className="text-zv-code-tag">{p}</span>;
                  }
                  if (p.startsWith('="') || p.startsWith('=\'')) {
                    return (
                      <span key={pIdx}>
                        <span className="text-zv-code-punctuation">=</span>
                        <span className="text-zv-code-string">{p.slice(1)}</span>
                      </span>
                    );
                  }
                  if (/^[a-zA-Z0-9_-]+$/.test(p) && pIdx === 1) {
                    return <span key={pIdx} className="text-zv-code-tag font-semibold">{p}</span>;
                  }
                  if (/^[a-zA-Z0-9_-]+$/.test(p)) {
                    return <span key={pIdx} className="text-zv-code-attribute">{p}</span>;
                  }
                  return <span key={pIdx}>{p}</span>;
                })}
              </span>
            );
          }
          return <span key={idx} className="text-zv-code-plain">{tok}</span>;
        })}
      </>
    );
  }

  // Comments
  if (line.trim().startsWith('//') || line.trim().startsWith('#')) {
    return <span className="text-zv-code-comment italic">{line}</span>;
  }

  // Standard JS/TS/Python/CSS/JSON syntax tokenization
  const tokens = line.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\b(?:import|export|from|return|function|const|let|var|if|else|for|while|class|extends|interface|type|async|await|default|def|try|catch|new|null|undefined|true|false)\b|\b\d+\b|[{}()[\].,;:])/g);

  return (
    <>
      {tokens.map((token, i) => {
        if (!token) return null;

        // String literals
        if (
          (token.startsWith('"') && token.endsWith('"')) ||
          (token.startsWith("'") && token.endsWith("'")) ||
          (token.startsWith('`') && token.endsWith('`'))
        ) {
          return <span key={i} className="text-zv-code-string">{token}</span>;
        }

        // Keywords
        if (
          /^(import|export|from|return|function|const|let|var|if|else|for|while|class|extends|interface|type|async|await|default|def|try|catch|new)$/.test(
            token
          )
        ) {
          return <span key={i} className="text-zv-code-keyword font-medium">{token}</span>;
        }

        // Booleans & null/undefined
        if (/^(true|false|null|undefined)$/.test(token)) {
          return <span key={i} className="text-zv-code-boolean font-medium">{token}</span>;
        }

        // Numbers
        if (/^\d+$/.test(token)) {
          return <span key={i} className="text-zv-code-number">{token}</span>;
        }

        // Punctuation / braces
        if (/^[{}()[\].,;:]$/.test(token)) {
          return <span key={i} className="text-zv-code-punctuation">{token}</span>;
        }

        // Default code identifier
        return <span key={i} className="text-zv-code-plain">{token}</span>;
      })}
    </>
  );
}

export const CodeSyntaxView: React.FC<CodeSyntaxViewProps> = ({
  content,
  language,
  isWrapped = true,
  isGuarded = false,
}) => {
  const allLines = content.split('\n');
  const shouldGuard = isGuarded || content.length > 1024 * 1024;
  const lines = shouldGuard && allLines.length > MAX_GUARDED_LINES
    ? allLines.slice(0, MAX_GUARDED_LINES)
    : allLines;

  return (
    <div className="flex-1 min-h-0 overflow-auto font-mono text-[12px] select-text bg-zv-code">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, index) => (
            <tr key={index} className="hover:bg-zv-hover group">
              {/* Line Numbers Gutter */}
              <td className="w-10 select-none py-0.5 pr-2 pl-2 text-right bg-zv-code-gutter-surface border-r border-zv-line-subtle text-zv-code-gutter font-mono text-[11px] align-top whitespace-nowrap">
                {index + 1}
              </td>

              {/* Code Text Column */}
              <td
                className={`py-0.5 pl-3 pr-3 font-mono text-[12px] leading-[20px] text-zv-code-plain ${
                  isWrapped ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                }`}
              >
                {shouldGuard ? (
                  <span className="text-zv-code-plain">{line || '\u00A0'}</span>
                ) : (
                  renderHighlightedLine(line, language)
                )}
              </td>
            </tr>
          ))}
          {shouldGuard && allLines.length > MAX_GUARDED_LINES && (
            <tr>
              <td className="w-10 select-none py-1 pr-2 pl-2 text-right bg-zv-code-gutter-surface border-r border-zv-line-subtle text-zv-code-gutter font-mono text-[11px] align-top">
                ...
              </td>
              <td className="py-2 pl-3 pr-3 font-mono text-[11px] text-zv-muted italic">
                [Truncated {allLines.length - MAX_GUARDED_LINES} lines for protective UI performance]
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
