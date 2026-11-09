import type { Element, ElementContent, Parent, Root } from 'hast'
import { fromHtmlIsomorphic } from 'hast-util-from-html-isomorphic'
import { toText } from 'hast-util-to-text'
import katex from 'katex'
import remarkMath from 'remark-math'
import type { Pluggable } from 'unified'
import { SKIP, visitParents } from 'unist-util-visit-parents'
import type { VFile } from 'vfile'

import { LruCache } from '@/lib/lru-cache'

interface KatexMemoOptions {
  errorColor?: string
}

interface MathPluginConfig {
  singleDollarTextMath?: boolean
  errorColor?: string
}

type CachedRender = ElementContent[]

const MAXIMUM_EQUATIONS_CACHED = 512
const mathRenderCache = new LruCache<string, CachedRender>(MAXIMUM_EQUATIONS_CACHED)

function buildMathCacheKey(isDisplay: boolean, formulaText: string): string {
  return `${isDisplay ? 'display' : 'inline'}:${formulaText}`
}

function processMathEquation(
  mathExpression: string,
  isDisplayMode: boolean,
  fallbackColor: string,
  vfile: VFile,
  hastElement: Element
): ElementContent[] {
  let renderedHtml: string

  try {
    renderedHtml = katex.renderToString(mathExpression, {
      displayMode: isDisplayMode,
      throwOnError: true
    })
  } catch (error) {
    const errInstance = error as Error

    vfile.message('Could not render math with KaTeX', {
      cause: errInstance,
      place: hastElement.position,
      ruleId: errInstance.name?.toLowerCase() ?? 'katex',
      source: 'rehype-katex-memo'
    })

    try {
      renderedHtml = katex.renderToString(mathExpression, {
        displayMode: isDisplayMode,
        errorColor: fallbackColor,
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
            style: `color:${fallbackColor}`,
            title: String(error)
          },
          children: [{ type: 'text', value: mathExpression }]
        }
      ]
    }
  }

  const isomorphicTree = fromHtmlIsomorphic(renderedHtml, { fragment: true })
  return isomorphicTree.children as ElementContent[]
}

function createMemoizedRehypeKatex(options: KatexMemoOptions = {}): Pluggable {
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

        let isDisplay = isDisplayMath
        let targetElement: Element = element
        let parentNode: Parent | undefined = parentStack[parentStack.length - 1]

        if (
          isMathBlock &&
          parentNode &&
          parentNode.type === 'element' &&
          (parentNode as Element).tagName === 'pre'
        ) {
          targetElement = parentNode as Element
          parentNode = parentStack[parentStack.length - 2]
          isDisplay = true
        }

        if (!parentNode) {
          return
        }

        const rawMathSource = toText(targetElement, { whitespace: 'pre' })
        const cacheLookupKey = buildMathCacheKey(isDisplay, rawMathSource)
        let resolvedHast = mathRenderCache.get(cacheLookupKey)

        if (!resolvedHast) {
          resolvedHast = processMathEquation(rawMathSource, isDisplay, errorColor, file, targetElement)
          mathRenderCache.set(cacheLookupKey, resolvedHast)
        }

        const clonedSubtree = resolvedHast.map(node => structuredClone(node))
        const childPosition = parentNode.children.indexOf(targetElement as ElementContent)

        if (childPosition === -1) {
          return
        }

        parentNode.children.splice(childPosition, 1, ...clonedSubtree)
        return SKIP
      })
    }
}

export function createMemoizedMathPlugin(pluginConfig: MathPluginConfig = {}) {
  const remarkPlugin: Pluggable = [
    remarkMath,
    { singleDollarTextMath: pluginConfig.singleDollarTextMath ?? false }
  ]

  const rehypePlugin = createMemoizedRehypeKatex({ errorColor: pluginConfig.errorColor })

  return {
    name: 'katex' as const,
    type: 'math' as const,
    remarkPlugin,
    rehypePlugin,
    getStyles: () => 'katex/dist/katex.min.css'
  }
}
