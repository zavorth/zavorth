export function placeCaretAtEnd(editor: HTMLElement): void {
  const range = document.createRange()
  const selection = window.getSelection()

  if (!selection) {
    return
  }

  range.selectNodeContents(editor)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}
