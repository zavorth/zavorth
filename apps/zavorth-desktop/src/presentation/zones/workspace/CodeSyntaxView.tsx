import React from 'react';

export interface CodeSyntaxViewProps {
  readonly content: string;
  readonly language: string;
  readonly isWrapped?: boolean;
}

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
      return <span className="text-[#64748b] italic">{line}</span>;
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
                    return <span key={pIdx} className="text-[#f87171]">{p}</span>;
                  }
                  if (p.startsWith('="') || p.startsWith('=\'')) {
                    return (
                      <span key={pIdx}>
                        <span className="text-[#94a3b8]">=</span>
                        <span className="text-[#4ade80]">{p.slice(1)}</span>
                      </span>
                    );
                  }
                  if (/^[a-zA-Z0-9_-]+$/.test(p) && pIdx === 1) {
                    return <span key={pIdx} className="text-[#f87171] font-semibold">{p}</span>;
                  }
                  if (/^[a-zA-Z0-9_-]+$/.test(p)) {
                    return <span key={pIdx} className="text-[#c084fc]">{p}</span>;
                  }
                  return <span key={pIdx}>{p}</span>;
                })}
              </span>
            );
          }
          return <span key={idx} className="text-[#e2e8f0]">{tok}</span>;
        })}
      </>
    );
  }

  // Comments
  if (line.trim().startsWith('//') || line.trim().startsWith('#')) {
    return <span className="text-[#64748b] italic">{line}</span>;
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
          return <span key={i} className="text-[#86efac]">{token}</span>;
        }

        // Keywords
        if (
          /^(import|export|from|return|function|const|let|var|if|else|for|while|class|extends|interface|type|async|await|default|def|try|catch|new)$/.test(
            token
          )
        ) {
          return <span key={i} className="text-[#f472b6] font-medium">{token}</span>;
        }

        // Booleans & null/undefined
        if (/^(true|false|null|undefined)$/.test(token)) {
          return <span key={i} className="text-[#38bdf8] font-medium">{token}</span>;
        }

        // Numbers
        if (/^\d+$/.test(token)) {
          return <span key={i} className="text-[#fb923c]">{token}</span>;
        }

        // Punctuation / braces
        if (/^[{}()[\].,;:]$/.test(token)) {
          return <span key={i} className="text-[#94a3b8]">{token}</span>;
        }

        // Default code identifier
        return <span key={i} className="text-[#e2e8f0]">{token}</span>;
      })}
    </>
  );
}

export const CodeSyntaxView: React.FC<CodeSyntaxViewProps> = ({
  content,
  language,
  isWrapped = true,
}) => {
  const lines = content.split('\n');

  return (
    <div className="flex-1 min-h-0 overflow-auto font-mono text-[12px] select-text bg-[#141318]">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, index) => (
            <tr key={index} className="hover:bg-[#1a1922]/70 group">
              {/* Line Numbers Gutter */}
              <td className="w-10 select-none py-0.5 pr-2 pl-2 text-right bg-[#121116] border-r border-[#22212a] text-[#555260] font-mono text-[11px] align-top whitespace-nowrap">
                {index + 1}
              </td>

              {/* Code Text Column */}
              <td
                className={`py-0.5 pl-3 pr-3 font-mono text-[12px] leading-[20px] text-[#e0def2] ${
                  isWrapped ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                }`}
              >
                {renderHighlightedLine(line, language)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
