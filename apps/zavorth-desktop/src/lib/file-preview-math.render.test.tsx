/**
 * Test suite: FilePreviewMathRender
 * Sovereign Zavorth Desktop Verification Contract
 */
import { render, waitFor } from '@testing-library/react'
import { Streamdown } from 'streamdown'
import { describe, expect, it } from 'vitest'

import { createMemoizedMathPlugin } from '@/lib/katex-memo'
import { normalizeFilePreviewMath } from '@/lib/markdown-preprocess'

describe('file-preview math rendering', () => {
  const mathPlugin = createMemoizedMathPlugin({ singleDollarTextMath: true })

  it('mounts and displays inline $..$ math as KaTeX', async () => {
    const { container } = render(
      <Streamdown mode="static" plugins={{ math: mathPlugin }}>
        {normalizeFilePreviewMath('The formula $x^2 + y^2$ here.')}
      </Streamdown>
    )

    await waitFor(() => {
      expect(container.querySelector('.katex')).not.toBeNull()
    })
    expect(container.textContent).not.toContain('$x^2')
  })

  it('mounts and displays $$..$$ display math as KaTeX', async () => {
    const { container } = render(
      <Streamdown mode="static" plugins={{ math: mathPlugin }}>
        {normalizeFilePreviewMath('Block:\n\n$$E = mc^2$$')}
      </Streamdown>
    )

    await waitFor(() => {
      expect(container.querySelector('.katex-display') || container.querySelector('.katex')).not.toBeNull()
    })
  })

  it('mounts and displays delimited math as KaTeX', async () => {
    const { container } = render(
      <Streamdown mode="static" plugins={{ math: mathPlugin }}>
        {normalizeFilePreviewMath('A fraction \\(\\frac{a}{b}\\) inline.')}
      </Streamdown>
    )

    await waitFor(() => {
      expect(container.querySelector('.katex')).not.toBeNull()
    })
    expect(container.querySelector('.katex-mathml, .katex-html')).not.toBeNull()
  })

  it('leaves a literal code-fence $ alone as code, not math', async () => {
    const { container } = render(
      <Streamdown mode="static" plugins={{ math: mathPlugin }}>
        {normalizeFilePreviewMath('```bash\necho $HOME\n```')}
      </Streamdown>
    )

    await waitFor(() => {
      expect(container.querySelector('.katex')).toBeNull()
    })
    expect(container.querySelector('code')?.textContent).toContain('$HOME')
  })
})
