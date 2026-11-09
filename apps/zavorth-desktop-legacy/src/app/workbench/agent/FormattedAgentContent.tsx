import type { FC, ReactNode } from 'react'

interface FormattedAgentContentProps {
  content: string
  className?: string
}

function parseInlineTokens(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g
  const parts = text.split(tokenRegex)

  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      const boldText = part.slice(2, -2)
      return (
        <strong key={index} className="font-semibold text-slate-100">
          {boldText}
        </strong>
      )
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      const codeText = part.slice(1, -1)
      return (
        <code
          key={index}
          className="rounded bg-white/[0.08] border border-white/[0.06] px-1.5 py-0.5 font-mono text-[10.5px] text-emerald-300"
        >
          {codeText}
        </code>
      )
    }

    return <span key={index}>{part}</span>
  })
}

export const FormattedAgentContent: FC<FormattedAgentContentProps> = ({
  content,
  className
}) => {
  const blockRegex = /(```[\s\S]*?```)/g
  const blocks = content.split(blockRegex)

  return (
    <div className={className}>
      {blocks.map((block, blockIndex) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const lines = block.slice(3, -3).trim().split('\n')
          const firstLine = lines[0]?.trim() ?? ''
          const hasLang = /^[a-zA-Z0-9_-]+$/.test(firstLine)
          const codeBody = hasLang ? lines.slice(1).join('\n') : lines.join('\n')

          return (
            <div
              key={blockIndex}
              className="my-2 overflow-hidden rounded-lg border border-white/[0.08] bg-[#0e1014] shadow-xs"
            >
              {hasLang && (
                <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02] px-3 py-1 text-[10px] font-mono text-slate-400">
                  <span>{firstLine}</span>
                </div>
              )}
              <pre className="p-3 overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-300 selection:bg-emerald-500/30">
                <code>{codeBody}</code>
              </pre>
            </div>
          )
        }

        const paragraphs = block.split(/\n\n+/)

        return (
          <div key={blockIndex} className="space-y-2">
            {paragraphs.map((p, pIndex) => {
              const lines = p.split('\n')
              const elements: ReactNode[] = []
              let currentList: string[] = []

              const flushList = () => {
                if (currentList.length > 0) {
                  const listItems = [...currentList]
                  elements.push(
                    <ul key={`list-${elements.length}`} className="my-1.5 space-y-1 pl-1 text-xs leading-relaxed text-slate-200">
                      {listItems.map((item, lIdx) => (
                        <li key={lIdx} className="flex items-start gap-2">
                          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-400/90 shadow-[0_0_6px_rgba(52,211,153,0.7)]" />
                          <span className="flex-1">{parseInlineTokens(item)}</span>
                        </li>
                      ))}
                    </ul>
                  )
                  currentList = []
                }
              }

              for (const line of lines) {
                const trimmed = line.trim()
                if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ')) {
                  const clean = trimmed.replace(/^[-•*]\s+/, '')
                  currentList.push(clean)
                } else if (trimmed.length > 0) {
                  flushList()
                  elements.push(
                    <p key={`p-${elements.length}`} className="text-xs leading-relaxed text-slate-200">
                      {parseInlineTokens(line)}
                    </p>
                  )
                }
              }
              flushList()

              return <div key={pIndex}>{elements}</div>
            })}
          </div>
        )
      })}
    </div>
  )
}
