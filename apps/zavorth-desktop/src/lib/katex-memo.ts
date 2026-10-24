/**
 * Zavorth Accelerated Math Typesetting Plugin.
 * High-performance memoization wrapper around KaTeX and remark-math to prevent streaming re-render lag.
 */

import type { Element, ElementContent, Parent, Root } from 'hast'
import { fromHtmlIsomorphic } from 'hast-util-from-html-isomorphic'
import { toText } from 'hast-util-to-text'
import katex from 'katex'
import remarkMath from 'remark-math'
import type { Pluggable } from 'unified'
import { SKIP, visitParents } from 'unist-util-visit-parents'
import type { VFile } from 'vfile'

import { LruCache } from '@/lib/lru-cache'

export interface KatexMemoOptions {
  errorColor?: string
}

export interface MathPluginConfig {
  singleDollarTextMath?: boolean
  errorColor?: string
}

type CachedHastTree = ElementContent[]

const MATH_CACHE_CAPACITY = 512
const mathRenderCache = new LruCache<string, CachedHastTree>(MATH_CACHE_CAPACITY)

function computeMathKey(isDisplay: boolean, expression: string): string {
  return `${isDisplay ? 'd' : 'i'}\u0001${expression}`
}

function renderMathToStringSafe(
  expression: string,
  isDisplay: boolean,
  errorColor: string,
  vFile: VFile,
  targetElement: Element
): ElementContent[] {
  let renderedMarkup: string

  try {
    renderedMarkup = katex.renderToString(expression, {
      displayMode: isDisplay,
      throwOnError: true
    })
  } catch (texError) {
    const errorInstance = texError as Error
    vFile.message('Could not render math with KaTeX', {
      cause: errorInstance,
      place: targetElement.position,
      ruleId: errorInstance.name?.toLowerCase() ?? 'katex',
      source: 'zavorth-katex-memo'
    })

    try {
      renderedMarkup = katex.renderToString(expression, {
        displayMode: isDisplay,
        errorColor,
        strict: 'ignore',
        throwOnError: false
      })
    } catch {
      return [
        {
          type: 'element',
          tagName: 'span',
          properties: {
            className: ['katex-error'],
            style: `color:${errorColor}`,
            title: String(texError)
          },
          children: [{ type: 'text', value: expression }]
        }
      ]
    }
  }

  const fragment = fromHtmlIsomorphic(renderedMarkup, { fragment: true })
  return fragment.children as ElementContent[]
}

function createZavorthRehypeKatex(options: KatexMemoOptions = {}): Pluggable {
  const errorColor = options.errorColor ?? 'var(--color-muted-foreground)'

  return () =>
    function transform(tree: Root, file: VFile): undefined {
      visitParents(tree, 'element', (element, parentStack) => {
        const classNames = Array.isArray(element.properties?.className)
          ? (element.properties.className as string[])
          : []

        const isMathBlock = classNames.includes('language-math')
        const isDisplayMath = classNames.includes('math-display')
        const isInlineMath = classNames.includes('math-inline')

        if (!(isMathBlock || isDisplayMath || isInlineMath)) {
          return
        }

        let isDisplayMode = isDisplayMath
        let targetNode: Element = element
        let parentNode: Parent | undefined = parentStack[parentStack.length - 1]

        if (isMathBlock && parentNode && parentNode.type === 'element' && (parentNode as Element).tagName === 'pre') {
          targetNode = parentNode as Element
          parentNode = parentStack[parentStack.length - 2]
          isDisplayMode = true
        }

        if (!parentNode) {
          return
        }

        const mathExpression = toText(targetNode, { whitespace: 'pre' })
        const cacheLookupKey = computeMathKey(isDisplayMode, mathExpression)
        let cachedNodes = mathRenderCache.get(cacheLookupKey)

        if (!cachedNodes) {
          cachedNodes = renderMathToStringSafe(mathExpression, isDisplayMode, errorColor, file, targetNode)
          mathRenderCache.set(cacheLookupKey, cachedNodes)
        }

        const clonedFragments = cachedNodes.map(node => structuredClone(node))
        const nodeIndex = parentNode.children.indexOf(targetNode as ElementContent)

        if (nodeIndex === -1) {
          return
        }

        parentNode.children.splice(nodeIndex, 1, ...clonedFragments)
        return SKIP
      })
    }
}

export function createMemoizedMathPlugin(config: MathPluginConfig = {}) {
  const remarkPlugin: Pluggable = [remarkMath, { singleDollarTextMath: config.singleDollarTextMath ?? false }]
  const rehypePlugin = createZavorthRehypeKatex({ errorColor: config.errorColor })

  return {
    name: 'katex' as const,
    type: 'math' as const,
    remarkPlugin,
    rehypePlugin,
    getStyles: () => 'katex/dist/katex.min.css'
  }
}
