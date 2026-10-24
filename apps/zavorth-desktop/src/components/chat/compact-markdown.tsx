import type { ComponentProps, ElementType, FC } from 'react'
import { memo } from 'react'
import { Streamdown } from 'streamdown'

import { ExternalLink } from '@/lib/external-link'
import { cn } from '@/lib/utils'

const MARKDOWN_TAG_CLASSES = {
  blockquote: 'mt-2 mb-2 border-l-2 border-(--ui-stroke-tertiary) pl-2.5 italic text-muted-foreground/85',
  h1: 'mt-3 mb-1.5 text-sm font-semibold tracking-tight text-foreground first:mt-0',
  h2: 'mt-3 mb-1.5 text-[0.82rem] font-semibold tracking-tight text-foreground first:mt-0',
  h3: 'mt-2.5 mb-1 text-[0.78rem] font-semibold text-foreground first:mt-0',
  h4: 'mt-2 mb-1 text-[0.74rem] font-semibold text-foreground first:mt-0',
  hr: 'my-2 border-(--ui-stroke-tertiary)',
  li: 'marker:text-muted-foreground/60',
  ol: 'mb-2 list-decimal pl-5 last:mb-0',
  p: 'mb-1.5 leading-relaxed last:mb-0',
  pre: 'mb-2 overflow-x-auto rounded-md border border-(--ui-stroke-tertiary) bg-background/70 p-2 font-mono text-[0.7rem] leading-[1.55] last:mb-0',
  td: 'px-2 py-1 align-top leading-snug',
  th: 'px-2 py-1 text-left text-[0.62rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80',
  thead: 'bg-muted/40',
  ul: 'mb-2 list-disc pl-5 last:mb-0'
} as const

function createTaggedComponent<T extends keyof typeof MARKDOWN_TAG_CLASSES>(tag: T) {
  const Component = (({ className, ...rest }: ComponentProps<T>) => {
    const Element = tag as ElementType
    return <Element className={cn(MARKDOWN_TAG_CLASSES[tag], className)} {...rest} />
  }) as FC<ComponentProps<T>>

  Component.displayName = `ZavorthMarkdown.${tag}`
  return Component
}

function MarkdownAnchor({ children, className, href, ...rest }: ComponentProps<'a'>) {
  if (!href || !/^https?:\/\//i.test(href)) {
    return (
      <a className={cn('ref', className)} href={href} {...rest}>
        {children}
      </a>
    )
  }

  return (
    <ExternalLink className={className} href={href}>
      {children}
    </ExternalLink>
  )
}

function MarkdownCode({ className, ...rest }: ComponentProps<'code'>) {
  return (
    <code
      className={cn('rounded bg-muted/80 px-1 py-px font-mono text-[0.86em] text-muted-foreground', className)}
      {...rest}
    />
  )
}

function MarkdownTable({ className, ...rest }: ComponentProps<'table'>) {
  return (
    <div className="mb-2 max-w-full overflow-x-auto rounded-md border border-(--ui-stroke-tertiary) last:mb-0">
      <table
        className={cn(
          'w-full border-collapse text-[0.72rem] [&_tr]:border-b [&_tr]:border-(--ui-stroke-tertiary) last:[&_tr]:border-0',
          className
        )}
        {...rest}
      />
    </div>
  )
}

const STREAMDOWN_COMPONENTS = {
  a: MarkdownAnchor,
  blockquote: createTaggedComponent('blockquote'),
  code: MarkdownCode,
  h1: createTaggedComponent('h1'),
  h2: createTaggedComponent('h2'),
  h3: createTaggedComponent('h3'),
  h4: createTaggedComponent('h4'),
  hr: createTaggedComponent('hr'),
  li: createTaggedComponent('li'),
  ol: createTaggedComponent('ol'),
  p: createTaggedComponent('p'),
  pre: createTaggedComponent('pre'),
  table: MarkdownTable,
  td: createTaggedComponent('td'),
  th: createTaggedComponent('th'),
  thead: createTaggedComponent('thead'),
  ul: createTaggedComponent('ul')
}

export const CompactMarkdown = memo(function CompactMarkdown({
  className,
  text
}: {
  className?: string
  text: string
}) {
  return (
    <div className={cn('max-w-full text-xs leading-relaxed text-muted-foreground/90 wrap-anywhere', className)}>
      <Streamdown components={STREAMDOWN_COMPONENTS} controls={false} mode="static" parseIncompleteMarkdown={false}>
        {text}
      </Streamdown>
    </div>
  )
})
