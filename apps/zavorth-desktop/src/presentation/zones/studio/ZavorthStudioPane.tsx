import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconAlertTriangle,
  IconCode,
  IconFileText,
  IconEye,
  IconGitCompare,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDeviceDesktop,
  IconDeviceFloppy,
  IconRotateClockwise,
  IconDownload,
  IconCheck,
  IconPlus,
  IconX,
  IconShieldCheck,
  IconSparkles,
  IconCopy,
  IconZoomIn,
  IconZoomOut,
  IconPin,
  IconGitBranch,
  IconMessagePlus,
} from '@tabler/icons-react';
import { MarginaliaGutter } from './marginalia/MarginaliaGutter';
import {
  $activeDocumentHtml,
  $marginaliaNotes,
  registerStudioDocumentUpdater,
} from '@/core/studio/marginalia/studioMarginaliaStore';
import {
  $annotationMode,
  toggleAnnotationMode,
  openWorktreeDialog,
} from '@/core/workspace/previewOverlayStore';
import { PreviewAnnotationOverlay } from '../workspace/PreviewAnnotationOverlay';
import { WorktreeDialog } from './WorktreeDialog';
import {
  $studioOpenTabs,
  $studioActiveTabId,
  $studioViewMode,
  $studioViewport,
  $studioLastEditNotice,
  $studioScale,
  selectStudioTab,
  closeStudioTab,
  updateStudioContent,
  saveStudioTab,
  rollbackStudioTab,
  applyDirectEdit,
  autoFixA11yAudit,
  createNewStudioFile,
  exportStudioDesign,
  setStudioScale,
} from '@/core/studio/StudioStore';
import { FileTypeIcon } from '../workspace/FileTypeIcon';
import { StudioLivingCanvasBackground } from './StudioLivingCanvasBackground';

type A11yCheckId = 'contrast' | 'controls' | 'headings' | 'language';

interface A11yCheckResult {
  readonly id: A11yCheckId;
  readonly passed: boolean;
  readonly detail: string;
}

interface A11yAuditReport {
  readonly score: number;
  readonly checks: readonly A11yCheckResult[];
}

type DiffLineEntry =
  | {
      readonly kind: 'added' | 'removed' | 'context';
      readonly oldLine: number | null;
      readonly newLine: number | null;
      readonly text: string;
    }
  | {
      readonly kind: 'separator';
      readonly count: number;
    };

interface LineDiffSummary {
  readonly entries: readonly DiffLineEntry[];
  readonly addedCount: number;
  readonly removedCount: number;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseColorToRgb(raw: string): readonly [number, number, number] | null {
  const value = raw.trim().toLowerCase();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }

  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(value);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (Number.isFinite(alpha) && alpha === 0) return null;
    const r = Math.min(255, Number(rgbMatch[1]));
    const g = Math.min(255, Number(rgbMatch[2]));
    const b = Math.min(255, Number(rgbMatch[3]));
    return [r, g, b];
  }

  return null;
}

function relativeLuminance(rgb: readonly [number, number, number]): number {
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

function computeContrastRatio(
  fg: readonly [number, number, number],
  bg: readonly [number, number, number],
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function inspectInlineDeclarationIssues(declarationText: string): number {
  let issues = 0;
  const declarations = declarationText.split(';');
  let fgColor: readonly [number, number, number] | null = null;
  let bgColor: readonly [number, number, number] | null = null;

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();

    if (prop === 'color') {
      fgColor = parseColorToRgb(val);
    } else if (prop === 'background-color' || prop === 'background') {
      bgColor = parseColorToRgb(val);
    } else if (prop === 'width' || prop === 'height') {
      const pxMatch = /^(\d+(?:\.\d+)?)px$/i.exec(val);
      if (pxMatch && Number(pxMatch[1]) < 24) {
        issues += 1;
      }
    } else if (prop === 'font-size') {
      const pxMatch = /^(\d+(?:\.\d+)?)px$/i.exec(val);
      if (pxMatch && Number(pxMatch[1]) < 10) {
        issues += 1;
      }
    }
  }

  if (fgColor && bgColor && computeContrastRatio(fgColor, bgColor) < 4.5) {
    issues += 1;
  }
  return issues;
}

function inspectAccessibility(
  content: string,
  language: string,
  t: ReturnType<typeof useTranslator>,
): A11yAuditReport {
  if (language !== 'html' && language !== 'svg') {
    return { score: 100, checks: [] };
  }

  const doc =
    typeof DOMParser !== 'undefined'
      ? new DOMParser().parseFromString(content, 'text/html')
      : null;

  // 1. Document Language (SC 3.1.1)
  const hasHtmlElement = /<html\b/i.test(content);
  const langAttr = doc
    ? doc.documentElement.getAttribute('lang')?.trim() || ''
    : (/<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i.exec(content)?.[1]?.trim() ?? '');
  const langPassed = hasHtmlElement && langAttr.length > 0;
  const langCheck: A11yCheckResult = {
    id: 'language',
    passed: langPassed,
    detail: langPassed
      ? `lang="${langAttr}"`
      : t('studio.audit.detailMissingLang'),
  };

  // 2. Heading Monotonicity (SC 1.3.1)
  const headingLevels: number[] = doc
    ? Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6')).map((el) =>
        Number(el.tagName.slice(1)),
      )
    : Array.from(content.matchAll(/<h([1-6])\b/gi)).map((m) => Number(m[1]));

  let headingPassed = false;
  let headingDetail = t('studio.audit.detailNoHeadings');
  if (headingLevels.length > 0) {
    const firstLevel = headingLevels[0];
    if (firstLevel > 1) {
      headingPassed = false;
      headingDetail = t('studio.audit.detailMissingH1', { level: firstLevel });
    } else {
      let skippedLevel: number | null = null;
      for (let i = 1; i < headingLevels.length; i += 1) {
        if (headingLevels[i] - headingLevels[i - 1] > 1) {
          skippedLevel = headingLevels[i];
          break;
        }
      }
      if (skippedLevel !== null) {
        headingPassed = false;
        headingDetail = t('studio.audit.detailSkippedHeading', { level: skippedLevel });
      } else {
        headingPassed = true;
        const uniqueLevels: number[] = [];
        for (const lvl of headingLevels) {
          if (!uniqueLevels.includes(lvl)) uniqueLevels.push(lvl);
        }
        headingDetail = uniqueLevels.map((lvl) => `H${lvl}`).join(' → ');
      }
    }
  }
  const headingCheck: A11yCheckResult = {
    id: 'headings',
    passed: headingPassed,
    detail: headingDetail,
  };

  // 3. Interactive Controls & Image Alt Attributes (SC 1.1.1 / 4.1.2)
  let checkedControlsCount = 0;
  let controlIssues = 0;
  if (doc) {
    const images = Array.from(doc.querySelectorAll('img'));
    checkedControlsCount += images.length;
    for (const img of images) {
      if (!img.hasAttribute('alt')) {
        controlIssues += 1;
      }
    }

    const interactives = Array.from(
      doc.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea'),
    );
    checkedControlsCount += interactives.length;
    for (const el of interactives) {
      const id = el.getAttribute('id');
      const hasAssociatedLabel =
        Boolean(el.closest('label')) ||
        (Boolean(id) && Boolean(doc.querySelector(`label[for="${CSS?.escape ? CSS.escape(id!) : id}"]`)));
      const hasImgAlt = Array.from(el.querySelectorAll('img')).some(
        (img) => (img.getAttribute('alt')?.trim().length ?? 0) > 0,
      );
      const accessibleName =
        (el.getAttribute('aria-label') || '').trim() ||
        (el.getAttribute('aria-labelledby') || '').trim() ||
        (el.getAttribute('title') || '').trim() ||
        (el.textContent || '').trim();
      if (!accessibleName && !hasAssociatedLabel && !hasImgAlt) {
        controlIssues += 1;
      }
    }
  } else {
    const imgTags = Array.from(content.matchAll(/<img\b([^>]*)>/gi));
    checkedControlsCount += imgTags.length;
    for (const match of imgTags) {
      if (!/\balt\s*=/i.test(match[1])) {
        controlIssues += 1;
      }
    }
  }
  const controlsPassed = controlIssues === 0;
  const controlsCheck: A11yCheckResult = {
    id: 'controls',
    passed: controlsPassed,
    detail: controlsPassed
      ? t('studio.audit.detailControlsOk', { count: checkedControlsCount })
      : t('studio.audit.detailControlsIssues', { issues: controlIssues }),
  };

  // 4. Contrast & Target Size Style Inspection (SC 1.4.3 / 2.5.5)
  let styleIssues = 0;
  if (doc) {
    const styledEls = Array.from(doc.querySelectorAll('[style]'));
    for (const el of styledEls) {
      const inlineStyle = el.getAttribute('style');
      if (inlineStyle) {
        styleIssues += inspectInlineDeclarationIssues(inlineStyle);
      }
    }
    const styleTags = Array.from(doc.querySelectorAll('style'));
    for (const tag of styleTags) {
      const css = tag.textContent || '';
      const blocks = css.matchAll(/\{([^}]*)\}/g);
      for (const block of blocks) {
        styleIssues += inspectInlineDeclarationIssues(block[1]);
      }
    }
  } else {
    const inlineMatches = content.matchAll(/\bstyle\s*=\s*["']([^"']*)["']/gi);
    for (const match of inlineMatches) {
      styleIssues += inspectInlineDeclarationIssues(match[1]);
    }
  }
  const contrastPassed = styleIssues === 0;
  const contrastCheck: A11yCheckResult = {
    id: 'contrast',
    passed: contrastPassed,
    detail: contrastPassed
      ? t('studio.audit.detailContrastOk')
      : t('studio.audit.detailContrastIssues', { issues: styleIssues }),
  };

  const checks: readonly A11yCheckResult[] = [
    contrastCheck,
    controlsCheck,
    headingCheck,
    langCheck,
  ];
  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  return { score, checks };
}

function computeLineDiff(original: string, current: string): LineDiffSummary {
  const oldLines = original.split('\n');
  const newLines = current.split('\n');

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const oldMid = oldLines.slice(prefix, oldLines.length - suffix);
  const newMid = newLines.slice(prefix, newLines.length - suffix);

  const rawOps: Array<{
    readonly kind: 'added' | 'removed' | 'context';
    readonly oldLine: number | null;
    readonly newLine: number | null;
    readonly text: string;
  }> = [];

  for (let i = 0; i < prefix; i += 1) {
    rawOps.push({ kind: 'context', oldLine: i + 1, newLine: i + 1, text: oldLines[i] });
  }

  if (oldMid.length <= 300 && newMid.length <= 300) {
    const rows = oldMid.length + 1;
    const cols = newMid.length + 1;
    const dp = new Uint16Array(rows * cols);

    for (let i = oldMid.length - 1; i >= 0; i -= 1) {
      for (let j = newMid.length - 1; j >= 0; j -= 1) {
        const idx = i * cols + j;
        if (oldMid[i] === newMid[j]) {
          dp[idx] = dp[(i + 1) * cols + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * cols + j];
          const right = dp[i * cols + (j + 1)];
          dp[idx] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < oldMid.length && j < newMid.length) {
      if (oldMid[i] === newMid[j]) {
        rawOps.push({
          kind: 'context',
          oldLine: prefix + i + 1,
          newLine: prefix + j + 1,
          text: oldMid[i],
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        rawOps.push({
          kind: 'removed',
          oldLine: prefix + i + 1,
          newLine: null,
          text: oldMid[i],
        });
        i += 1;
      } else {
        rawOps.push({
          kind: 'added',
          oldLine: null,
          newLine: prefix + j + 1,
          text: newMid[j],
        });
        j += 1;
      }
    }
    while (i < oldMid.length) {
      rawOps.push({ kind: 'removed', oldLine: prefix + i + 1, newLine: null, text: oldMid[i] });
      i += 1;
    }
    while (j < newMid.length) {
      rawOps.push({ kind: 'added', oldLine: null, newLine: prefix + j + 1, text: newMid[j] });
      j += 1;
    }
  } else {
    for (let i = 0; i < oldMid.length; i += 1) {
      rawOps.push({ kind: 'removed', oldLine: prefix + i + 1, newLine: null, text: oldMid[i] });
    }
    for (let j = 0; j < newMid.length; j += 1) {
      rawOps.push({ kind: 'added', oldLine: null, newLine: prefix + j + 1, text: newMid[j] });
    }
  }

  for (let k = 0; k < suffix; k += 1) {
    const oldIdx = oldLines.length - suffix + k;
    const newIdx = newLines.length - suffix + k;
    rawOps.push({
      kind: 'context',
      oldLine: oldIdx + 1,
      newLine: newIdx + 1,
      text: oldLines[oldIdx],
    });
  }

  // Collapse long unchanged context spans, keeping 2 lines around each change
  const contextRadius = 2;
  const keep = new Array<boolean>(rawOps.length).fill(false);
  let addedCount = 0;
  let removedCount = 0;

  for (let idx = 0; idx < rawOps.length; idx += 1) {
    const op = rawOps[idx];
    if (op.kind !== 'context') {
      if (op.kind === 'added') addedCount += 1;
      else removedCount += 1;
      const start = Math.max(0, idx - contextRadius);
      const end = Math.min(rawOps.length - 1, idx + contextRadius);
      for (let c = start; c <= end; c += 1) {
        keep[c] = true;
      }
    }
  }

  const entries: DiffLineEntry[] = [];
  let hiddenRun = 0;
  for (let idx = 0; idx < rawOps.length; idx += 1) {
    if (keep[idx]) {
      if (hiddenRun > 0) {
        entries.push({ kind: 'separator', count: hiddenRun });
        hiddenRun = 0;
      }
      entries.push(rawOps[idx]);
    } else {
      hiddenRun += 1;
    }
  }
  if (hiddenRun > 0 && entries.length > 0) {
    entries.push({ kind: 'separator', count: hiddenRun });
  }

  return { entries, addedCount, removedCount };
}

function buildWysiwygScript(): string {
  return `<script>
(() => {
  if (window.__zvWysiwygInitialized) return;
  window.__zvWysiwygInitialized = true;

  function buildSelector(el) {
    if (!el || el === document.body) return 'body';
    if (el.id) return '#' + el.id;
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent) return tag;
    const siblings = Array.from(parent.children).filter(c => c.tagName.toLowerCase() === tag);
    if (siblings.length <= 1) return buildSelector(parent) + ' > ' + tag;
    const index = siblings.indexOf(el) + 1;
    return buildSelector(parent) + ' > ' + tag + ':nth-of-type(' + index + ')';
  }

  function startInlineEdit(target) {
    const textTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'button', 'a', 'label', 'li'];
    const el = target.closest(textTags.join(','));
    if (!el || el.isContentEditable) return;

    const originalText = (el.innerText || el.textContent || '').trim();
    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBorderRadius = el.style.borderRadius;

    el.contentEditable = 'true';
    el.focus();
    el.style.outline = '2px solid #6366f1';
    el.style.outlineOffset = '2px';
    el.style.borderRadius = '4px';

    function finish() {
      el.contentEditable = 'false';
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOutlineOffset;
      el.style.borderRadius = prevBorderRadius;

      cleanup();
      const updatedText = (el.innerText || el.textContent || '').trim();
      if (updatedText && updatedText !== originalText) {
        const payload = {
          type: 'zavorth:design:direct-edit',
          selector: buildSelector(el),
          newText: updatedText,
          previousText: originalText,
        };
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(payload, '*');
        }
      }
    }

    function onKey(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finish();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        el.innerText = originalText;
        finish();
      }
    }

    function cleanup() {
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('blur', finish);
    }

    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', finish, { once: true });
  }

  document.addEventListener('dblclick', (e) => {
    if (e.target) startInlineEdit(e.target);
  }, true);
})();
</script>`;
}

export const ZavorthStudioPane: React.FC = () => {
  const t = useTranslator();
  const tabs = useStore($studioOpenTabs);
  const activeTabId = useStore($studioActiveTabId);
  const marginaliaNotes = useStore($marginaliaNotes);
  const [isMarginaliaOpen, setIsMarginaliaOpen] = useState(false);
  const viewMode = useStore($studioViewMode);
  const viewport = useStore($studioViewport);
  const lastEditNotice = useStore($studioLastEditNotice);
  const scale = useStore($studioScale);
  const isAnnotationActive = useStore($annotationMode);
  const [multiViewportMode, setMultiViewportMode] = useState<'single' | 'responsive-3x'>('single');
  const [canvasPointer, setCanvasPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isCanvasPointerActive, setIsCanvasPointerActive] = useState(false);

  const [copied, setCopied] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [isAuditing, setIsAuditing] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const codeGutterRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const activeTab = useMemo(() => {
    return (
      tabs.find((tab) => tab.id === activeTabId) ||
      tabs[0] || {
        id: 'default-tab',
        path: 'index.html',
        name: 'index.html',
        language: 'html',
        content: '<!DOCTYPE html><html><body><h1>Zavorth Studio</h1></body></html>',
        originalContent: '<!DOCTYPE html><html><body><h1>Zavorth Studio</h1></body></html>',
        isDirty: false,
        revision: 1,
      }
    );
  }, [tabs, activeTabId]);

  const auditReport = useMemo(
    () => inspectAccessibility(activeTab.content, activeTab.language, t),
    [activeTab.content, activeTab.language, t],
  );

  const lineDiff = useMemo(
    () =>
      activeTab.isDirty
        ? computeLineDiff(activeTab.originalContent, activeTab.content)
        : { entries: [], addedCount: 0, removedCount: 0 },
    [activeTab.isDirty, activeTab.originalContent, activeTab.content],
  );

  const codeLineCount = useMemo(
    () => activeTab.content.split('\n').length,
    [activeTab.content],
  );

  // Sync active Studio tab content with Marginalia coauthoring engine
  useEffect(() => {
    $activeDocumentHtml.set(activeTab.content);
    registerStudioDocumentUpdater((newHtml) => {
      updateStudioContent(activeTab.id, newHtml);
    });
    return () => registerStudioDocumentUpdater(null);
  }, [activeTab.id, activeTab.content]);

  // Close export dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    if (isExportMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen]);

  // Handle direct-edit messages from preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'zavorth:design:direct-edit') {
        const { previousText, newText } = event.data as { previousText?: string; newText?: string };
        if (typeof previousText === 'string' && typeof newText === 'string') {
          applyDirectEdit(activeTab.id, previousText, newText);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [activeTab.id]);

  const iframeSrcDoc = useMemo(() => {
    const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' data:; connect-src 'none';">`;
    if (activeTab.language !== 'html' && activeTab.language !== 'svg') {
      const title = escapeHtmlText(t('studio.previewNonVisualTitle'));
      const body = escapeHtmlText(t('studio.previewNonVisualBody'));
      return `<!DOCTYPE html><html><head>${cspMeta}</head><body style="font-family:sans-serif;padding:24px;color:rgb(148,163,184);background:rgb(9,10,15);"><h3>${title}</h3><p>${body}</p></body></html>`;
    }
    const wysiwygScript = buildWysiwygScript();
    let content = activeTab.content;
    if (content.includes('<head>')) {
      content = content.replace('<head>', `<head>${cspMeta}`);
    } else if (content.includes('<html>')) {
      content = content.replace('<html>', `<html><head>${cspMeta}</head>`);
    } else {
      content = `<head>${cspMeta}</head>${content}`;
    }
    if (content.includes('</body>')) {
      return content.replace('</body>', `${wysiwygScript}</body>`);
    }
    return `${content}${wysiwygScript}`;
  }, [activeTab.content, activeTab.language, t]);

  const handleCopyCode = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(activeTab.content);
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleAutoFix = () => {
    setIsAuditing(true);
    try {
      autoFixA11yAudit();
    } finally {
      setIsAuditing(false);
    }
  };

  const isVisualFile = activeTab.language === 'html' || activeTab.language === 'svg';
  const isDocFile = activeTab.language === 'markdown';
  const a11yScore = auditReport.score;

  const checkTitles: Readonly<Record<A11yCheckId, string>> = {
    contrast: t('studio.audit.checkContrast'),
    controls: t('studio.audit.checkControls'),
    headings: t('studio.audit.checkHeadings'),
    language: t('studio.audit.checkLanguage'),
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden select-none text-[12px]">
      {/* ===================================================================== */}
      {/* 1. CLAUDE DESIGN STYLE SLEEK HEADER                                   */}
      {/* ===================================================================== */}
      <header className="h-11 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0 z-20">
        {/* Left: Studio Branding Mark + File Crumb + Stage */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-[13px] text-zv-primary tracking-tight shrink-0">
            <span className="size-2 rounded-full bg-zv-success-solid animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
            <span>Zavorth Studio</span>
          </div>

          <span className="text-zv-disabled text-[11px] shrink-0">/</span>

          <div className="flex items-center gap-1.5 min-w-0 bg-zv-raised/70 px-2 py-0.5 rounded-md border border-zv-line">
            <FileTypeIcon fileName={activeTab.name} extension={activeTab.language} size={13} />
            <span className="font-medium text-[11.5px] text-zv-primary truncate max-w-[140px]">
              {activeTab.name}
            </span>

            {activeTab.isDirty && (
              <span className="size-1.5 rounded-full bg-zv-success-solid shrink-0 animate-pulse" title={t('files.unsavedChanges')} />
            )}

            <span className="rounded px-1.5 py-0.2 font-mono text-[9px] bg-zv-sunken/80 border border-zv-line text-zv-muted shrink-0">
              {t('studio.revisionShort', { rev: activeTab.revision })}
            </span>
          </div>

          <span className="rounded-full bg-zv-success-soft px-2 py-0.5 text-[9.5px] font-semibold text-zv-success border border-zv-line-success/20 uppercase tracking-wider font-mono shrink-0 hidden sm:inline-block">
            {t('studio.stageDraft')}
          </span>
        </div>

        {/* Center: Intelligent Segmented View Mode Toggle */}
        <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11px] font-medium">
          {isVisualFile ? (
            <>
              <button
                type="button"
                data-testid="studio-mode-canvas"
                onClick={() => $studioViewMode.set('canvas')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'canvas'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconEye size={12} />
                <span>{t('team.preview')}</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconCode size={12} />
                <span>{t('team.code')}</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-diff"
                onClick={() => $studioViewMode.set('diff')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'diff'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconShieldCheck size={12} />
                <span>{t('studio.modeAudit')}</span>
                <span
                  className={`rounded px-1 text-[9px] font-mono ${
                    a11yScore === 100
                      ? 'bg-zv-success-soft text-zv-success'
                      : 'bg-zv-warning-soft text-zv-warning'
                  }`}
                >
                  {a11yScore}%
                </span>
              </button>
            </>
          ) : isDocFile ? (
            <>
              <button
                type="button"
                data-testid="studio-mode-document"
                onClick={() => $studioViewMode.set('document')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'document'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconFileText size={12} />
                <span>{t('team.preview')}</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconCode size={12} />
                <span>{t('team.code')}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconCode size={12} />
                <span>{t('team.code')}</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-diff"
                onClick={() => $studioViewMode.set('diff')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'diff'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconGitCompare size={12} />
                <span>{t('studio.modeDiff')}</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Viewport Switcher + Annotate + Worktree + Copy + Export + Save */}
        <div className="flex items-center gap-1 shrink-0">
          {viewMode === 'canvas' && (
            <>
              {/* Single vs Responsive 3x Mode Toggle */}
              <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line mr-1">
                <button
                  type="button"
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    multiViewportMode === 'single'
                      ? 'bg-zv-raised text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                  onClick={() => setMultiViewportMode('single')}
                  title={t('viewport.single')}
                >
                  {t('viewport.single')}
                </button>
                <button
                  type="button"
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    multiViewportMode === 'responsive-3x'
                      ? 'bg-zv-raised text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                  onClick={() => setMultiViewportMode('responsive-3x')}
                  title={t('viewport.responsiveGrid')}
                >
                  {t('viewport.responsiveGrid')}
                </button>
              </div>

              {/* Single Viewport Device Switcher */}
              {multiViewportMode === 'single' && (
                <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line mr-1">
                  <button
                    type="button"
                    className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                      viewport === 'iphone-17-pro' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                    }`}
                    onClick={() => $studioViewport.set('iphone-17-pro')}
                    title={t('viewport.mobile')}
                  >
                    <IconDeviceMobile size={13} />
                  </button>
                  <button
                    type="button"
                    className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                      viewport === 'ipad-air' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                    }`}
                    onClick={() => $studioViewport.set('ipad-air')}
                    title={t('viewport.tablet')}
                  >
                    <IconDeviceTablet size={13} />
                  </button>
                  <button
                    type="button"
                    className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                      viewport === 'desktop' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                    }`}
                    onClick={() => $studioViewport.set('desktop')}
                    title={t('viewport.desktop')}
                  >
                    <IconDeviceDesktop size={13} />
                  </button>
                </div>
              )}

              {/* Pin Annotation Toggle Button */}
              <button
                type="button"
                onClick={toggleAnnotationMode}
                className={`size-7 rounded-md flex items-center justify-center transition-colors cursor-pointer mr-1 ${
                  isAnnotationActive
                    ? 'bg-zv-accent-solid text-zv-accent-contrast shadow-xs'
                    : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                }`}
                title={t('annotate.toggle')}
              >
                <IconPin size={13} />
              </button>
            </>
          )}

          {/* Git Worktree Dialog Trigger Button */}
          <button
            type="button"
            onClick={openWorktreeDialog}
            className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer mr-1"
            title={t('worktree.title')}
          >
            <IconGitBranch size={13} />
          </button>

          {/* Marginalia Toggle */}
          <button
            type="button"
            data-testid="studio-marginalia-toggle"
            onClick={() => setIsMarginaliaOpen((prev) => !prev)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              isMarginaliaOpen
                ? 'bg-zv-info-soft text-zv-info border-zv-line-info/30'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={t('studio.marginalia.title')}
          >
            <IconMessagePlus size={12} />
            {marginaliaNotes.length > 0 && (
              <span className="font-mono text-[10px]">{marginaliaNotes.length}</span>
            )}
          </button>

          {/* Copy Button */}
          <button
            type="button"
            onClick={handleCopyCode}
            className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={copied ? t('action.copied') : t('studio.copyCode')}
          >
            {copied ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
          </button>

          {/* Save Button */}
          <button
            type="button"
            onClick={() => saveStudioTab(activeTab.id)}
            disabled={!activeTab.isDirty}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              activeTab.isDirty
                ? 'bg-zv-accent-solid text-zv-accent-contrast border-transparent hover:opacity-90 shadow-xs'
                : 'bg-transparent text-zv-muted border-transparent opacity-60 cursor-default'
            }`}
            title={t('studio.saveShortcut')}
          >
            <IconDeviceFloppy size={12} />
            <span>{t('action.save')}</span>
          </button>

          {/* Export Menu */}
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
              title={t('studio.exportArtifact')}
            >
              <IconDownload size={13} />
            </button>

            {isExportMenuOpen && (
              <div className="absolute right-0 top-8 z-50 flex w-48 flex-col rounded-xl border border-zv-line bg-zv-raised p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('html');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCode size={13} className="text-zv-warning" />
                  <span>{t('studio.exportHtml')}</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('markdown');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconFileText size={13} className="text-zv-info" />
                  <span>{t('studio.exportMarkdown')}</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('component');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconSparkles size={13} className="text-zv-violet" />
                  <span>{t('studio.exportReact')}</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('json');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCheck size={13} className="text-zv-success" />
                  <span>{t('studio.exportJson')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* 2. ZERO-TOKEN EDIT SLIDING NOTIFICATION BANNER                        */}
      {/* ===================================================================== */}
      {lastEditNotice && (
        <div className="h-7 px-3 bg-zv-success-soft border-b border-zv-line-success/20 text-zv-success flex items-center justify-between text-[11px] font-mono animate-in slide-in-from-top-1 duration-200 shrink-0">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-zv-success-solid animate-pulse" />
            <span>{lastEditNotice}</span>
          </div>
          <span className="text-[10px] text-zv-success">{t('studio.deterministicUpdate')}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. MULTI-TAB STRIP                                                    */}
      {/* ===================================================================== */}
      <div className="h-8 bg-zv-sunken/40 border-b border-zv-line flex items-center px-1.5 overflow-x-auto scrollbar-none gap-1 shrink-0">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              data-testid={`studio-tab-${tab.name}`}
              onClick={() => selectStudioTab(tab.id)}
              className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-t-md text-[11.5px] font-medium cursor-pointer transition-colors border-t border-x ${
                isActive
                  ? 'bg-zv-canvas text-zv-primary border-zv-line border-b-transparent shadow-xs'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <FileTypeIcon fileName={tab.name} extension={tab.language} size={12} />
              <span className="truncate max-w-[130px]">{tab.name}</span>
              {tab.isDirty && (
                <span className="size-1.5 rounded-full bg-zv-success-solid shrink-0" title={t('files.unsavedChanges')} />
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeStudioTab(tab.id);
                  }}
                  className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-opacity"
                  title={t('workspace.files.closeTab')}
                >
                  <IconX size={10} />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => createNewStudioFile('untitled.md', 'markdown')}
          className="size-6 rounded flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer ml-1"
          title={t('studio.newFile')}
        >
          <IconPlus size={12} />
        </button>
      </div>

      {/* ===================================================================== */}
      {/* 4. WORKBENCH BODY: COLLAPSIBLE FILE EXPLORER + ACTIVE STUDIO SURFACE */}
      {/* ===================================================================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Main Studio Viewport */}
        <div className="flex-1 flex flex-col min-w-0 bg-zv-canvas overflow-hidden relative">
          {/* ================================================================= */}
          {/* MODE: CANVAS (Preview / Living Surface in Device Viewport)        */}
          {/* ================================================================= */}
          {viewMode === 'canvas' && (
            <div
              className="relative flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center p-6 bg-zv-code select-none"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setCanvasPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
              onMouseEnter={() => setIsCanvasPointerActive(true)}
              onMouseLeave={() => setIsCanvasPointerActive(false)}
            >
              <StudioLivingCanvasBackground
                pointerX={canvasPointer.x}
                pointerY={canvasPointer.y}
                isPointerActive={isCanvasPointerActive}
              />
              {multiViewportMode === 'responsive-3x' ? (
                /* RESPONSIVE 3X MULTI-VIEWPORT (375px / 768px / 1440px side-by-side) */
                <div className="w-full flex-1 min-h-0 overflow-auto flex items-start justify-center gap-6 p-6 z-10 select-none">
                  {/* 1. Mobile (375px) */}
                  <div className="flex flex-col items-center shrink-0">
                    <div className="flex items-center justify-between w-[375px] px-2 py-1 mb-2 text-[11px] font-mono text-zv-muted">
                      <span>{t('viewport.mobile')}</span>
                      <span className="text-[10px] text-zv-success">375px</span>
                    </div>
                    <div className="w-[375px] h-[640px] rounded-xl bg-black border border-white/10 shadow-zv-lg overflow-hidden flex flex-col relative">
                      <iframe
                        title="Zavorth Studio Preview Mobile 375"
                        srcDoc={iframeSrcDoc}
                        sandbox="allow-scripts"
                        className="flex-1 w-full bg-zv-canvas border-none"
                      />
                    </div>
                  </div>

                  {/* 2. Tablet (768px) */}
                  <div className="flex flex-col items-center shrink-0">
                    <div className="flex items-center justify-between w-[768px] px-2 py-1 mb-2 text-[11px] font-mono text-zv-muted">
                      <span>{t('viewport.tablet')}</span>
                      <span className="text-[10px] text-zv-success">768px</span>
                    </div>
                    <div className="w-[768px] h-[640px] rounded-xl bg-black border border-white/10 shadow-zv-lg overflow-hidden flex flex-col relative">
                      <iframe
                        title="Zavorth Studio Preview Tablet 768"
                        srcDoc={iframeSrcDoc}
                        sandbox="allow-scripts"
                        className="flex-1 w-full bg-zv-canvas border-none"
                      />
                    </div>
                  </div>

                  {/* 3. Desktop (1440px) */}
                  <div className="flex flex-col items-center shrink-0">
                    <div className="flex items-center justify-between w-[1440px] px-2 py-1 mb-2 text-[11px] font-mono text-zv-muted">
                      <span>{t('viewport.desktop')}</span>
                      <span className="text-[10px] text-zv-success">1440px</span>
                    </div>
                    <div className="w-[1440px] h-[640px] rounded-xl bg-black border border-white/10 shadow-zv-lg overflow-hidden flex flex-col relative">
                      <iframe
                        title="Zavorth Studio Preview Desktop 1440"
                        srcDoc={iframeSrcDoc}
                        sandbox="allow-scripts"
                        className="flex-1 w-full bg-zv-canvas border-none"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* SINGLE DEVICE VIEWPORT */
                <div
                  className={`transition-all duration-300 overflow-hidden relative z-10 flex flex-col ${
                    viewport === 'iphone-17-pro'
                      ? 'w-[340px] h-[640px] rounded-[42px] bg-black border-[4px] border-zinc-800 p-3 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.08)]'
                      : viewport === 'ipad-air'
                      ? 'w-[520px] h-[640px] rounded-[26px] bg-black border-[4px] border-zinc-800 p-2.5 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.08)]'
                      : 'w-full h-full rounded-xl bg-black border border-white/10 shadow-zv-lg'
                  }`}
                  style={{
                    transform: `scale(${scale / 100})`,
                    transformOrigin: 'center center',
                  }}
                >
                  {/* Dynamic Island Header for iPhone */}
                  {viewport === 'iphone-17-pro' && (
                    <div className="relative mb-2 flex h-5 items-center justify-center shrink-0">
                      <div className="h-4 w-24 rounded-full bg-zinc-900 border border-zinc-700/60 flex items-center justify-end px-2">
                        <div className="size-2 rounded-full bg-zv-violet-soft border border-zv-line-violet/40" />
                      </div>
                    </div>
                  )}

                  {/* Browser Chrome Header for Desktop */}
                  {viewport === 'desktop' && (
                    <div className="h-7 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400 font-mono shrink-0">
                      <div className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-zv-danger/80" />
                        <span className="size-2 rounded-full bg-zv-warning/80" />
                        <span className="size-2 rounded-full bg-zv-success/80" />
                      </div>
                      <div className="px-3 py-0.5 rounded bg-zinc-800/80 text-[10px] text-zinc-300 border border-zinc-700/50">
                        https://app.local/{activeTab.name}
                      </div>
                      <span className="text-[10px] text-zv-success">● 200 OK</span>
                    </div>
                  )}

                  {/* Sandboxed Live Preview Iframe */}
                  <iframe
                    ref={iframeRef}
                    title="Zavorth Studio Preview"
                    srcDoc={iframeSrcDoc}
                    sandbox="allow-scripts"
                    className={`flex-1 w-full bg-zv-canvas border-none ${
                      viewport === 'iphone-17-pro'
                        ? 'rounded-[28px]'
                        : viewport === 'ipad-air'
                        ? 'rounded-[16px]'
                        : 'rounded-b-xl'
                    }`}
                  />
                </div>
              )}

              {/* Pin Annotation Overlay on Preview Canvas */}
              <PreviewAnnotationOverlay pageTitle={activeTab.name} />

              {/* Floating Bottom Canvas Utility Pill */}
              <div className="absolute bottom-4 z-10 flex items-center gap-3 px-3 py-1.5 rounded-full bg-zv-raised/90 border border-zv-line backdrop-blur-md shadow-zv-md text-[11px] text-zv-muted font-mono">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setStudioScale(scale - 10)}
                    disabled={scale <= 50}
                    className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40"
                    title={t('commandPalette.action.zoomOut')}
                  >
                    <IconZoomOut size={12} />
                  </button>
                  <span className="w-10 text-center text-zv-primary font-medium">{scale}%</span>
                  <button
                    type="button"
                    onClick={() => setStudioScale(scale + 10)}
                    disabled={scale >= 150}
                    className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40"
                    title={t('commandPalette.action.zoomIn')}
                  >
                    <IconZoomIn size={12} />
                  </button>
                </div>

                <div className="h-3 w-px bg-zv-line" />

                <span className="truncate">
                  {multiViewportMode === 'responsive-3x'
                    ? t('viewport.responsiveGrid')
                    : viewport === 'iphone-17-pro'
                    ? t('workspace.viewport.iphone17Pro')
                    : viewport === 'ipad-air'
                    ? t('workspace.viewport.ipadAir')
                    : t('workspace.viewport.desktop')}
                </span>

                <div className="h-3 w-px bg-zv-line" />

                {/* CSP Hardened Notice */}
                <div className="flex items-center gap-1 text-[10px] text-zv-secondary font-mono">
                  <IconShieldCheck size={12} className="text-zv-success shrink-0" />
                  <span>{t('viewport.cspNotice')}</span>
                </div>

                <div className="h-3 w-px bg-zv-line" />

                <div className="flex items-center gap-1.5 text-zv-success font-medium">
                  <span className="size-1.5 rounded-full bg-zv-success-solid animate-pulse" />
                  <span>{t('studio.liveEditHint')}</span>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: CODE (Buffer with Gutter & Lockstep Scroll Sync)            */}
          {/* ================================================================= */}
          {viewMode === 'code' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11.5px] leading-relaxed">
              <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* Line numbers gutter */}
                <div
                  ref={codeGutterRef}
                  data-testid="studio-code-gutter"
                  aria-hidden="true"
                  className="w-10 py-3 pr-2.5 pl-2 select-none text-zv-disabled text-right border-r border-zv-line/40 bg-zv-canvas/40 shrink-0 font-mono text-[11px] overflow-hidden"
                >
                  {Array.from({ length: codeLineCount }, (_, idx) => (
                    <div key={idx} className="h-5 leading-5">{idx + 1}</div>
                  ))}
                </div>

                {/* Editable Code Buffer */}
                <textarea
                  data-testid="studio-code-textarea"
                  value={activeTab.content}
                  onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                  onScroll={(e) => {
                    if (codeGutterRef.current) {
                      codeGutterRef.current.scrollTop = e.currentTarget.scrollTop;
                    }
                  }}
                  wrap={isWrapped ? 'soft' : 'off'}
                  className="flex-1 h-full p-3 bg-transparent text-zv-secondary resize-none outline-none font-mono text-[11.5px] leading-5 overflow-auto scrollbar-thin scrollbar-thumb-zv-scrollbar"
                  spellCheck={false}
                />
              </div>

              {/* Status bar */}
              <div className="h-6 px-3 bg-zv-canvas border-t border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted font-mono shrink-0">
                <div className="flex items-center gap-3">
                  <span className="uppercase text-zv-accent">{activeTab.language}</span>
                  <span>{t('studio.linesCount', { count: codeLineCount })}</span>
                  <span>{t('studio.charsCount', { count: activeTab.content.length })}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsWrapped(!isWrapped)}
                    className="hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    {isWrapped ? t('studio.wrapOn') : t('studio.wrapOff')}
                  </button>
                  <span>UTF-8</span>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: DOCUMENT (Split Markdown Source & Editorial View)           */}
          {/* ================================================================= */}
          {viewMode === 'document' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-zv-canvas">
              {/* Document Toolbar */}
              <div className="h-7 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n# New Section\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-semibold cursor-pointer"
                  >
                    H1
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n## New Subsection\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-semibold cursor-pointer"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n- Bullet item\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    • {t('studio.doc.list')}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n\`\`\`ts\n// Code snippet\n\`\`\`\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-mono text-[10px] cursor-pointer"
                  >
                    {'</>'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n> Important quote\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    &ldquo; {t('studio.doc.quote')}
                  </button>
                </div>
                <span className="font-mono text-[10.5px]">{t('studio.doc.splitView')}</span>
              </div>

              {/* Split Body */}
              <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-zv-line">
                {/* Left: Markdown Source Editor */}
                <div className="flex-1 flex flex-col p-3 overflow-auto bg-zv-code">
                  <textarea
                    value={activeTab.content}
                    onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                    className="flex-1 w-full bg-transparent text-zv-primary resize-none outline-none font-mono text-[11.5px] leading-relaxed scrollbar-thin"
                    spellCheck={false}
                  />
                </div>

                {/* Right: Editorial Formatted Document View */}
                <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas font-sans leading-relaxed text-zv-primary select-text">
                  <div className="max-w-xl mx-auto space-y-4">
                    {activeTab.content.split('\n\n').map((block, idx) => {
                      const trimmed = block.trim();
                      if (trimmed.startsWith('# ')) {
                        return <h1 key={idx} className="text-[20px] font-bold text-zv-primary border-b border-zv-line pb-2">{trimmed.slice(2)}</h1>;
                      }
                      if (trimmed.startsWith('## ')) {
                        return <h2 key={idx} className="text-[16px] font-semibold text-zv-primary mt-4">{trimmed.slice(3)}</h2>;
                      }
                      if (trimmed.startsWith('### ')) {
                        return <h3 key={idx} className="text-[13px] font-semibold text-zv-secondary mt-3">{trimmed.slice(4)}</h3>;
                      }
                      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                        return (
                          <ul key={idx} className="list-disc pl-5 space-y-1 text-[12.5px] text-zv-secondary">
                            {trimmed.split('\n').map((item, itemIdx) => (
                              <li key={itemIdx}>{item.replace(/^[-*]\s+/, '')}</li>
                            ))}
                          </ul>
                        );
                      }
                      if (trimmed.startsWith('> ')) {
                        return (
                          <blockquote key={idx} className="border-l-2 border-zv-accent pl-3 italic text-zv-muted text-[12.5px]">
                            {trimmed.slice(2)}
                          </blockquote>
                        );
                      }
                      return <p key={idx} className="text-[12.5px] text-zv-secondary leading-relaxed">{trimmed}</p>;
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: AUDIT & DIFF (WCAG 2.2 AA Compliance Dashboard + Diffs)    */}
          {/* ================================================================= */}
          {viewMode === 'diff' && (
            <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas flex flex-col gap-5">
              {isVisualFile && (
                <>
                  {/* Score Hero Card */}
                  <div className="p-4 rounded-2xl border border-zv-line bg-zv-raised shadow-zv-sm flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4">
                      {/* Radial Progress Gauge Ring */}
                      <div className="relative size-16 flex items-center justify-center shrink-0">
                        <div
                          className="size-full rounded-full transition-all duration-500 ease-out"
                          style={{
                            background: `conic-gradient(${
                              a11yScore === 100
                                ? 'var(--color-zv-success)'
                                : 'var(--color-zv-warning)'
                            } ${a11yScore}%, var(--color-zv-sunken) ${a11yScore}%)`,
                            mask: 'radial-gradient(circle, transparent 60%, #000 61%)',
                            WebkitMask: 'radial-gradient(circle, transparent 60%, #000 61%)',
                          }}
                        />
                        <span
                          data-testid="studio-a11y-score"
                          className={`absolute text-[15px] font-bold font-mono ${
                            a11yScore === 100 ? 'text-zv-success' : 'text-zv-warning'
                          }`}
                        >
                          {a11yScore}%
                        </span>
                      </div>

                      <div>
                        <h3 className="text-[14px] font-semibold text-zv-primary flex items-center gap-2 flex-wrap">
                          <span>{t('studio.audit.title')}</span>
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                              a11yScore === 100
                                ? 'bg-zv-success-soft text-zv-success border-zv-line-success/20'
                                : 'bg-zv-warning-soft text-zv-warning border-zv-line-warning/20'
                            }`}
                          >
                            {a11yScore === 100 ? t('studio.audit.compliant') : t('studio.audit.warnings')}
                          </span>
                        </h3>
                        <p className="text-[11.5px] text-zv-muted mt-0.5 leading-relaxed">
                          {t('studio.audit.description')}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAutoFix}
                      disabled={isAuditing || a11yScore === 100}
                      className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-medium transition-all ${
                        a11yScore === 100
                          ? 'bg-zv-sunken text-zv-muted border border-zv-line cursor-default'
                          : 'bg-zv-success-solid hover:bg-zv-success-bright text-zv-success-contrast shadow-zv-sm hover:shadow-zv-md cursor-pointer'
                      }`}
                    >
                      <IconSparkles size={13} className={isAuditing ? 'animate-spin' : ''} />
                      <span>
                        {isAuditing
                          ? t('studio.audit.autoFixing')
                          : a11yScore === 100
                          ? t('studio.audit.allPassed')
                          : t('studio.audit.autoFixButton')}
                      </span>
                    </button>
                  </div>

                  {/* Deterministic Rules Checklist Matrix */}
                  <div className="grid grid-cols-1 gap-2.5" data-testid="studio-a11y-checklist">
                    {auditReport.checks.map((check) => (
                      <div
                        key={check.id}
                        data-testid={`studio-a11y-check-${check.id}`}
                        className={`p-3 rounded-xl bg-zv-raised border flex items-center justify-between gap-3 ${
                          check.passed ? 'border-zv-line' : 'border-zv-line-warning/40'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {check.passed ? (
                            <IconCheck size={14} className="text-zv-success shrink-0" />
                          ) : (
                            <IconAlertTriangle size={14} className="text-zv-warning shrink-0" />
                          )}
                          <span className="text-[12px] font-medium text-zv-primary truncate">
                            {checkTitles[check.id]}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10.5px] shrink-0 ${
                            check.passed ? 'text-zv-success' : 'text-zv-warning'
                          }`}
                        >
                          {check.passed
                            ? t('studio.audit.statusPassed', { detail: check.detail })
                            : t('studio.audit.statusFailed', { detail: check.detail })}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Surgical Revision Diff Viewer */}
              <div className="rounded-2xl border border-zv-line bg-zv-raised overflow-hidden">
                <div className="h-9 px-4 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold text-zv-primary">
                      {t('studio.diff.title')}
                    </span>
                    <span className="font-mono text-[10.5px] text-zv-muted">
                      {t('studio.revisionLabel', { rev: activeTab.revision })}
                    </span>
                    {activeTab.isDirty && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line text-zv-secondary">
                        {t('studio.diff.summary', {
                          added: lineDiff.addedCount,
                          removed: lineDiff.removedCount,
                        })}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => rollbackStudioTab(activeTab.id)}
                    disabled={!activeTab.isDirty}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors ${
                      activeTab.isDirty
                        ? 'bg-zv-danger-soft text-zv-danger border border-zv-line-danger/20 hover:bg-zv-danger-solid hover:text-zv-danger-contrast cursor-pointer'
                        : 'text-zv-disabled border border-transparent opacity-40 cursor-default'
                    }`}
                  >
                    <IconRotateClockwise size={11} />
                    <span>{t('studio.diff.rollback')}</span>
                  </button>
                </div>

                {activeTab.isDirty ? (
                  <div
                    data-testid="studio-line-diff"
                    className="py-2 bg-zv-code font-mono text-[11px] leading-5 overflow-x-auto max-h-[420px] overflow-y-auto"
                  >
                    {lineDiff.entries.map((entry, idx) => {
                      if (entry.kind === 'separator') {
                        return (
                          <div
                            key={`sep-${idx}`}
                            className="px-4 py-1 text-[10px] text-zv-muted bg-zv-sunken/30 border-y border-zv-line/30 select-none"
                          >
                            ··· {t('studio.diff.unchangedLines', { count: entry.count })} ···
                          </div>
                        );
                      }

                      const rowClass =
                        entry.kind === 'removed'
                          ? 'text-zv-danger bg-zv-danger-soft'
                          : entry.kind === 'added'
                          ? 'text-zv-success bg-zv-success-soft'
                          : 'text-zv-secondary';
                      const marker =
                        entry.kind === 'removed' ? '-' : entry.kind === 'added' ? '+' : ' ';

                      return (
                        <div key={`line-${idx}`} className={`flex items-start px-3 whitespace-pre ${rowClass}`}>
                          <span className="w-8 shrink-0 text-right pr-2 text-zv-disabled select-none">
                            {entry.oldLine ?? ''}
                          </span>
                          <span className="w-8 shrink-0 text-right pr-2 text-zv-disabled select-none">
                            {entry.newLine ?? ''}
                          </span>
                          <span className="w-4 shrink-0 select-none font-semibold">{marker}</span>
                          <span className="flex-1">{entry.text || ' '}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-6 text-center text-[12px] text-zv-muted font-mono bg-zv-canvas/40">
                    <IconCheck size={12} className="inline-block mr-1.5 -mt-0.5" aria-hidden="true" />
                    {t('studio.diff.cleanBuffer')}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        {isMarginaliaOpen && <MarginaliaGutter />}
      </div>
      {/* Git Worktrees Dialog */}
      <WorktreeDialog />
    </div>
  );
};
