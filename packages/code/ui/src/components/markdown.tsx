import { useMarked } from "../context/marked"
import { useI18n } from "../context/i18n"
import DOMPurify from "dompurify"
import morphdom from "morphdom"
import { checksum } from "@zavorth/shared/util/encode"
import { isServer, render } from "solid-js/web"
import { stream } from "./markdown-stream"
import { MermaidRenderer } from "./mermaid-renderer"

type Entry = {
  hash: string
  html: string
}

const max = 200
const cache = new Map<string, Entry>()

if (typeof window !== "undefined" && DOMPurify.isSupported) {
  DOMPurify.addHook("afterSanitizeAttributes", (node: Element) => {
    if (!(node instanceof HTMLAnchorElement)) return
    if (node.target !== "_blank") return

    const rel = node.getAttribute("rel") ?? ""
    const set = new Set(rel.split(/\s+/).filter(Boolean))
    set.add("noopener")
    set.add("noreferrer")
    node.setAttribute("rel", Array.from(set).join(" "))
  })
}

const config = {
  USE_PROFILES: { html: true, mathMl: true },
  SANITIZE_NAMED_PROPS: true,
  FORBID_TAGS: ["style"],
  FORBID_CONTENTS: ["style", "script"],
}

const iconPaths = {
  copy: '<path d="M6.2513 6.24935V2.91602H17.0846V13.7493H13.7513M13.7513 6.24935V17.0827H2.91797V6.24935H13.7513Z" stroke="currentColor" stroke-linecap="round"/>',
  check: '<path d="M5 11.9657L8.37838 14.7529L15 5.83398" stroke="currentColor" stroke-linecap="square"/>',
}

function sanitize(html: string) {
  if (!DOMPurify.isSupported) return ""
  return DOMPurify.sanitize(html, config)
}

function escape(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function fallback(markdown: string) {
  return escape(markdown).replace(/\r\n.../g, "\n").replace(/\n/g, "<br>")
}

type CopyLabels = {
  copy: string
  copied: string
}

const urlPattern = /^https?:\/\/[^\s<>()`"']+$/

function codeUrl(text: string) {
  const href = text.trim().replace(/[),.;!...]+$/, "")
  if (!urlPattern.test(href)) return
  try {
    const url = new URL(href)
    return url.toString()
  } catch {
    return
  }
}

function createIcon(path: string, slot: string) {
  const icon = document.createElement("div")
  icon.setAttribute("data-component", "icon")
  icon.setAttribute("data-size", "small")
  icon.setAttribute("data-slot", slot)
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svg.setAttribute("data-slot", "icon-svg")
  svg.setAttribute("fill", "none")
  svg.setAttribute("viewBox", "0 0 20 20")
  svg.setAttribute("aria-hidden", "true")
  svg.innerHTML = path
  icon.appendChild(svg)
  return icon
}

function createCopyButton(labels: CopyLabels) {
  const button = document.createElement("button")
  button.type = "button"
  button.setAttribute("data-component", "icon-button")
  button.setAttribute("data-variant", "secondary")
  button.setAttribute("data-size", "small")
  button.setAttribute("data-slot", "markdown-copy-button")
  button.setAttribute("aria-label", labels.copy)
  button.setAttribute("data-tooltip", labels.copy)
  button.appendChild(createIcon(iconPaths.copy, "copy-icon"))
  button.appendChild(createIcon(iconPaths.check, "check-icon"))
  return button
}

function setCopyState(button: HTMLButtonElement, labels: CopyLabels, copied: boolean) {
  if (copied) {
    button.setAttribute("data-copied", "true")
    button.setAttribute("aria-label", labels.copied)
    button.setAttribute("data-tooltip", labels.copied)
    return
  }
  button.removeAttribute("data-copied")
  button.setAttribute("aria-label", labels.copy)
  button.setAttribute("data-tooltip", labels.copy)
}

function ensureCodeWrapper(block: HTMLPreElement, labels: CopyLabels) {
  const parent = block.parentElement
  if (!parent) return
  const wrapped = parent.getAttribute("data-component") === "markdown-code"
  if (!wrapped) {
    const wrapper = document.createElement("div")
    wrapper.setAttribute("data-component", "markdown-code")
    parent.replaceChild(wrapper, block)
    wrapper.appendChild(block)
    wrapper.appendChild(createCopyButton(labels))
    return
  }

  const buttons = Array.from(parent.querySelectorAll('[data-slot="markdown-copy-button"]')).filter(
    (el): el is HTMLButtonElement => el instanceof HTMLButtonElement,
  )

  if (buttons.length === 0) {
    parent.appendChild(createCopyButton(labels))
    return
  }

  for (const button of buttons.slice(1)) {
    button.remove()
  }
}

function markCodeLinks(root: HTMLDivElement) {
  const codeNodes = Array.from(root.querySelectorAll(":not(pre) > code"))
  for (const code of codeNodes) {
    const href = codeUrl(code.textContent ?? "")
    const parentLink =
      code.parentElement instanceof HTMLAnchorElement && code.parentElement.classList.contains("external-link")
        ? code.parentElement
        : null

    if (!href) {
      if (parentLink) parentLink.replaceWith(code)
      continue
    }

    if (parentLink) {
      parentLink.href = href
      continue
    }

    const link = document.createElement("a")
    link.href = href
    link.className = "external-link"
    link.target = "_blank"
    link.rel = "noopener noreferrer"
    code.parentNode?.replaceChild(link, code)
    link.appendChild(code)
  }
}

function tableToCsv(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll("tr"))
  return rows
    .map((row) => {
      const cells = Array.from(row.querySelectorAll("th, td"))
      return cells
        .map((cell) => {
          const text = (cell.textContent ?? "").trim().replace(/"/g, '""')
          return text.includes(",") || text.includes("\n") || text.includes('"') ? `"${text}"` : text
        })
        .join(",")
    })
    .join("\n")
}

function tableToMarkdown(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll("tr"))
  if (rows.length === 0) return ""
  const matrix: string[][] = rows.map((row) =>
    Array.from(row.querySelectorAll("th, td")).map((c) => (c.textContent ?? "").trim().replace(/\|/g, "\\|"))
  )
  const colCount = Math.max(...matrix.map((r) => r.length))
  const lines: string[] = []

  if (matrix.length > 0) {
    const header = matrix[0]
    while (header.length < colCount) header.push("")
    lines.push(`| ${header.join(" | ")} |`)
    lines.push(`| ${header.map(() => "---").join(" | ")} |`)

    for (let i = 1; i < matrix.length; i++) {
      const r = matrix[i]
      while (r.length < colCount) r.push("")
      lines.push(`| ${r.join(" | ")} |`)
    }
  }
  return lines.join("\n")
}

function sortTableByColumn(table: HTMLTableElement, colIndex: number, asc: boolean) {
  const tbody = table.querySelector("tbody") ?? table
  const rows = Array.from(tbody.querySelectorAll("tr"))
  const dataRows = rows.filter((r) => r.querySelector("td") !== null)

  dataRows.sort((rowA, rowB) => {
    const cellA = (rowA.children[colIndex]?.textContent ?? "").trim()
    const cellB = (rowB.children[colIndex]?.textContent ?? "").trim()
    const numA = Number(cellA)
    const numB = Number(cellB)

    if (!isNaN(numA) && !isNaN(numB) && cellA !== "" && cellB !== "") {
      return asc ? numA - numB : numB - numA
    }
    return asc ? cellA.localeCompare(cellB) : cellB.localeCompare(cellA)
  })

  for (const r of dataRows) {
    tbody.appendChild(r)
  }
}

function decorateTables(root: HTMLDivElement) {
  const tables = Array.from(root.querySelectorAll("table"))
  for (const table of tables) {
    if (table.parentElement?.classList.contains("zv-glass-table-wrapper")) continue

    const wrapper = document.createElement("div")
    wrapper.className = "zv-glass-table-wrapper"
    wrapper.setAttribute("data-component", "markdown-table-wrapper")

    const actions = document.createElement("div")
    actions.className = "zv-glass-table-actions"

    const copyCsvBtn = document.createElement("button")
    copyCsvBtn.type = "button"
    copyCsvBtn.className = "zv-glass-table-pill"
    copyCsvBtn.setAttribute("data-action", "copy-table-csv")
    copyCsvBtn.textContent = "Copy CSV"

    const copyMdBtn = document.createElement("button")
    copyMdBtn.type = "button"
    copyMdBtn.className = "zv-glass-table-pill"
    copyMdBtn.setAttribute("data-action", "copy-table-md")
    copyMdBtn.textContent = "Copy Markdown"

    actions.appendChild(copyCsvBtn)
    actions.appendChild(copyMdBtn)

    table.parentElement?.replaceChild(wrapper, table)
    wrapper.appendChild(actions)
    wrapper.appendChild(table)

    const thElements = Array.from(table.querySelectorAll("th"))
    for (const th of thElements) {
      if (!th.querySelector(".zv-sort-indicator")) {
        const indicator = document.createElement("span")
        indicator.className = "zv-sort-indicator"
        indicator.textContent = "⇅"
        th.appendChild(indicator)
      }
    }
  }
}

function decorateMermaid(root: HTMLDivElement) {
  const blocks = Array.from(root.querySelectorAll("pre"))
  for (const block of blocks) {
    const code = block.querySelector("code")
    const text = code?.textContent?.trim() || ""
    const isMermaid =
      code?.classList.contains("language-mermaid") ||
      code?.getAttribute("data-language") === "mermaid" ||
      text.startsWith("graph ") ||
      text.startsWith("flowchart ") ||
      text.startsWith("sequenceDiagram") ||
      text.startsWith("classDiagram") ||
      text.startsWith("stateDiagram") ||
      text.startsWith("erDiagram") ||
      text.startsWith("xychart-beta")

    if (isMermaid && text) {
      const container = document.createElement("div")
      container.setAttribute("data-component", "mermaid-wrapper")
      container.setAttribute("data-code", text)
      block.replaceWith(container)
    }
  }
}

function decorate(root: HTMLDivElement, labels: CopyLabels) {
  decorateMermaid(root)
  const blocks = Array.from(root.querySelectorAll("pre"))
  for (const block of blocks) {
    ensureCodeWrapper(block, labels)
  }
  markCodeLinks(root)
  decorateTables(root)
}

function mountMermaidContainers(root: HTMLDivElement, cleanups: Array<() => void>) {
  const containers = Array.from(
    root.querySelectorAll<HTMLDivElement>('[data-component="mermaid-wrapper"]:not([data-mounted="true"])'),
  )
  for (const container of containers) {
    const code = container.getAttribute("data-code") || ""
    if (code) {
      container.setAttribute("data-mounted", "true")
      const dispose = render(() => <MermaidRenderer code={code} />, container)
      cleanups.push(dispose)
    }
  }
}

function setupCodeCopy(root: HTMLDivElement, getLabels: () => CopyLabels) {
  const timeouts = new Map<HTMLElement, ReturnType<typeof setTimeout>>()

  const updateLabel = (button: HTMLButtonElement) => {
    const labels = getLabels()
    const copied = button.getAttribute("data-copied") === "true"
    setCopyState(button, labels, copied)
  }

  const handleClick = async (event: MouseEvent) => {
    const target = event.target
    if (!(target instanceof Element)) return

    // Table column header sort click
    const th = target.closest("th")
    if (th) {
      const table = th.closest("table")
      const headerRow = th.parentElement
      if (table && headerRow) {
        const colIdx = Array.from(headerRow.children).indexOf(th)
        if (colIdx >= 0) {
          const currentSort = th.getAttribute("data-sort") || "none"
          const nextSort = currentSort === "asc" ? "desc" : "asc"
          sortTableByColumn(table, colIdx, nextSort === "asc")
          headerRow.querySelectorAll("th").forEach((otherTh) => {
            otherTh.removeAttribute("data-sort")
            const ind = otherTh.querySelector(".zv-sort-indicator")
            if (ind) ind.textContent = "⇅"
          })
          th.setAttribute("data-sort", nextSort)
          const indicator = th.querySelector(".zv-sort-indicator")
          if (indicator) indicator.textContent = nextSort === "asc" ? "▲" : "▼"
        }
      }
      return
    }

    // Table Copy CSV click
    const copyCsvBtn = target.closest('[data-action="copy-table-csv"]')
    if (copyCsvBtn instanceof HTMLButtonElement) {
      const table = copyCsvBtn.closest(".zv-glass-table-wrapper")?.querySelector("table")
      if (table && navigator?.clipboard) {
        await navigator.clipboard.writeText(tableToCsv(table))
        const orig = copyCsvBtn.textContent
        copyCsvBtn.textContent = "Copied CSV!"
        const existing = timeouts.get(copyCsvBtn)
        if (existing) clearTimeout(existing)
        timeouts.set(copyCsvBtn, setTimeout(() => { copyCsvBtn.textContent = orig }, 2000))
      }
      return
    }

    // Table Copy Markdown click
    const copyMdBtn = target.closest('[data-action="copy-table-md"]')
    if (copyMdBtn instanceof HTMLButtonElement) {
      const table = copyMdBtn.closest(".zv-glass-table-wrapper")?.querySelector("table")
      if (table && navigator?.clipboard) {
        await navigator.clipboard.writeText(tableToMarkdown(table))
        const orig = copyMdBtn.textContent
        copyMdBtn.textContent = "Copied Markdown!"
        const existing = timeouts.get(copyMdBtn)
        if (existing) clearTimeout(existing)
        timeouts.set(copyMdBtn, setTimeout(() => { copyMdBtn.textContent = orig }, 2000))
      }
      return
    }

    // Code block copy button click
    const button = target.closest('[data-slot="markdown-copy-button"]')
    if (!(button instanceof HTMLButtonElement)) return
    const code = button.closest('[data-component="markdown-code"]')?.querySelector("code")
    const content = code?.textContent ?? ""
    if (!content) return
    const clipboard = navigator?.clipboard
    if (!clipboard) return
    await clipboard.writeText(content)
    const labels = getLabels()
    setCopyState(button, labels, true)
    const existing = timeouts.get(button)
    if (existing) clearTimeout(existing)
    const timeout = setTimeout(() => setCopyState(button, labels, false), 2000)
    timeouts.set(button, timeout)
  }

  const buttons = Array.from(root.querySelectorAll('[data-slot="markdown-copy-button"]'))
  for (const button of buttons) {
    if (button instanceof HTMLButtonElement) updateLabel(button)
  }

  root.addEventListener("click", handleClick)

  return () => {
    root.removeEventListener("click", handleClick)
    for (const timeout of timeouts.values()) {
      clearTimeout(timeout)
    }
  }
}

function touch(key: string, value: Entry) {
  cache.delete(key)
  cache.set(key, value)

  if (cache.size <= max) return

  const first = cache.keys().next().value
  if (!first) return
  cache.delete(first)
}

export function Markdown(
  props: ComponentProps<"div"> & {
    text: string
    cacheKey?: string
    streaming?: boolean
    class?: string
    classList?: Record<string, boolean>
  },
) {
  const [local, others] = splitProps(props, ["text", "cacheKey", "streaming", "class", "classList"])
  const marked = useMarked()
  const i18n = useI18n()
  const [root, setRoot] = createSignal<HTMLDivElement>()
  const [html] = createResource(
    () => ({
      text: local.text,
      key: local.cacheKey,
      streaming: local.streaming ?? false,
    }),
    async (src) => {
      if (isServer) return fallback(src.text)
      if (!src.text) return ""

      const base = src.key ?? checksum(src.text)
      return Promise.all(
        stream(src.text, src.streaming).map(async (block, index) => {
          const hash = checksum(block.raw)
          const key = base ? `${base}:${index}:${block.mode}` : hash

          if (key && hash) {
            const cached = cache.get(key)
            if (cached && cached.hash === hash) {
              touch(key, cached)
              return cached.html
            }
          }

          const next = await Promise.resolve(marked.parse(block.src))
          const safe = sanitize(next)
          if (key && hash) touch(key, { hash, html: safe })
          return safe
        }),
      )
        .then((list) => list.join(""))
        .catch(() => fallback(src.text))
    },
    { initialValue: fallback(local.text) },
  )

  let copyCleanup: (() => void) | undefined
  const mermaidCleanups: Array<() => void> = []

  createEffect(() => {
    const container = root()
    const content = local.text ? (html.latest ?? html() ?? "") : ""
    if (!container) return
    if (isServer) return

    if (!content) {
      container.innerHTML = ""
      return
    }

    const labels = {
      copy: i18n.t("ui.message.copy"),
      copied: i18n.t("ui.message.copied"),
    }
    const temp = document.createElement("div")
    temp.innerHTML = content
    decorate(temp, labels)

    morphdom(container, temp, {
      childrenOnly: true,
      onBeforeElUpdated: (fromEl, toEl) => {
        if (
          fromEl instanceof HTMLButtonElement &&
          toEl instanceof HTMLButtonElement &&
          fromEl.getAttribute("data-slot") === "markdown-copy-button" &&
          toEl.getAttribute("data-slot") === "markdown-copy-button" &&
          fromEl.getAttribute("data-copied") === "true"
        ) {
          setCopyState(toEl, labels, true)
        }
        if (fromEl.isEqualNode(toEl)) return false
        return true
      },
    })

    mountMermaidContainers(container, mermaidCleanups)

    if (!copyCleanup)
      copyCleanup = setupCodeCopy(container, () => ({
        copy: i18n.t("ui.message.copy"),
        copied: i18n.t("ui.message.copied"),
      }))
  })

  onCleanup(() => {
    if (copyCleanup) copyCleanup()
    for (const dispose of mermaidCleanups) {
      dispose()
    }
  })

  return (
    <div
      data-component="markdown"
      classList={{
        ...local.classList,
        [local.class ?? ""]: !!local.class,
      }}
      ref={setRoot}
      {...others}
    />
  )
}
