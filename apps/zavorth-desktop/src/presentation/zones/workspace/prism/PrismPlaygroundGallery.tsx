import React, { useMemo, useState } from 'react';
import { IconCode, IconLayoutGrid, IconPlayerPlay, IconSparkles } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { assembleStreamingSandboxedDocument } from '@/core/prism/streamingStabilizer';
import { PrismBlockRenderer } from './PrismBlockRenderer';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';

export interface PrismPlaygroundPublishPayload {
  readonly slug: string;
  readonly title: string;
  readonly html: string;
  readonly css: string;
  readonly jsFunctions: string;
  readonly sampleArgsJson: string;
}

export interface PrismPlaygroundGalleryProps {
  readonly onPublishCustomComponent?: (payload: PrismPlaygroundPublishPayload) => void;
  readonly onSendIntent?: (prompt: string) => void;
}

const DEFAULT_PLAYGROUND_HTML = `<div class="p-3 font-sans">
  <h3 class="text-sm font-semibold">Custom Live Widget</h3>
  <p class="text-xs opacity-75 mt-1" id="args-out">Ready</p>
</div>`;

const DEFAULT_PLAYGROUND_CSS = `body { margin: 0; background: transparent; color: inherit; }`;

const DEFAULT_PLAYGROUND_JS = `const el = document.getElementById('args-out');
if (el && window.__args) { el.textContent = JSON.stringify(window.__args); }`;

const DEFAULT_SAMPLE_ARGS = JSON.stringify({ metric: 'Monthly Budget', target: 4500 }, null, 2);

const GALLERY_DEMO_WIDGET: DesktopWidgetSpec = {
  id: 'prism-gallery-demo-a2ui',
  title: 'Budget Allocation (A2UI 1.0)',
  template: 'ui-tree',
  createdAt: 1,
  updatedAt: 1,
  report: {
    components: [
      {
        component: 'Tabs',
        props: {
          tabs: [
            {
              id: 'budget',
              label: 'Allocation',
              children: [
                {
                  component: 'Breakdown',
                  props: {
                    bind: '@budget.total',
                    title: 'Monthly Split',
                    unit: 'USD',
                    parts: [
                      { key: 'housing', label: 'Housing', value: 1800, max: 4000, step: 50 },
                      { key: 'food', label: 'Food', value: 700, max: 2000, step: 25 },
                      { key: 'leisure', label: 'Leisure', value: 500, max: 2000, step: 25 },
                    ],
                  },
                },
              ],
            },
            {
              id: 'controls',
              label: 'Controls',
              children: [
                { component: 'DateTimeInput', props: { bind: '@budget.reviewDate', label: 'Review Date', value: '2026-12-15' } },
                { component: 'CheckBox', props: { bind: '@budget.alerts', label: 'Alert when over budget', checked: true } },
              ],
            },
          ],
        },
      },
    ],
  },
};

export const PrismPlaygroundGallery: React.FC<PrismPlaygroundGalleryProps> = ({
  onPublishCustomComponent,
  onSendIntent,
}) => {
  const t = useTranslator();
  const [tab, setTab] = useState<'gallery' | 'playground'>('gallery');
  const [slug, setSlug] = useState('budget-card');
  const [title, setTitle] = useState('Budget Card');
  const [html, setHtml] = useState(DEFAULT_PLAYGROUND_HTML);
  const [css, setCss] = useState(DEFAULT_PLAYGROUND_CSS);
  const [jsFunctions, setJsFunctions] = useState(DEFAULT_PLAYGROUND_JS);
  const [sampleArgsJson, setSampleArgsJson] = useState(DEFAULT_SAMPLE_ARGS);

  const assembledPreviewDoc = useMemo(() => {
    let argsBootstrap = 'window.__args = {};';
    try {
      const parsed = JSON.parse(sampleArgsJson) as unknown;
      argsBootstrap = `window.__args = ${JSON.stringify(parsed)};`;
    } catch {
      argsBootstrap = 'window.__args = {};';
    }
    return assembleStreamingSandboxedDocument({
      html,
      css,
      jsFunctions: `${argsBootstrap}\n${jsFunctions}`,
      title,
    });
  }, [html, css, jsFunctions, sampleArgsJson, title]);

  return (
    <section
      data-testid="prism-playground-gallery"
      className="flex flex-col gap-4 rounded-2xl border border-zv-line bg-zv-surface p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zv-line-subtle pb-3">
        <div className="flex items-center gap-2">
          <IconSparkles size={16} stroke={1.8} className="text-zv-accent" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-zv-primary">PrismUI Studio</h2>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-zv-line-subtle bg-zv-sunken p-0.5">
          <button
            type="button"
            onClick={() => setTab('gallery')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11.5px] font-medium cursor-pointer transition-colors ${
              tab === 'gallery' ? 'bg-zv-raised text-zv-primary' : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconLayoutGrid size={13} stroke={1.8} aria-hidden="true" />
            <span>{t('conversations.ui.gallery')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('playground')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11.5px] font-medium cursor-pointer transition-colors ${
              tab === 'playground' ? 'bg-zv-raised text-zv-primary' : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconCode size={13} stroke={1.8} aria-hidden="true" />
            <span>Playground</span>
          </button>
        </div>
      </header>

      {tab === 'gallery' ? (
        <div className="rounded-xl border border-zv-line-subtle bg-zv-canvas">
          <PrismBlockRenderer
            widget={GALLERY_DEMO_WIDGET}
            onSendIntent={(prompt) => onSendIntent?.(prompt)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                aria-label="Component slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="rounded-lg border border-zv-line bg-zv-sunken px-2.5 py-1.5 text-[12px] font-mono text-zv-primary"
              />
              <input
                type="text"
                aria-label="Component title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-lg border border-zv-line bg-zv-sunken px-2.5 py-1.5 text-[12px] text-zv-primary"
              />
            </div>
            <textarea
              aria-label="HTML template"
              rows={4}
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              className="rounded-lg border border-zv-line bg-zv-sunken p-2.5 text-[11.5px] font-mono text-zv-primary"
            />
            <textarea
              aria-label="Sample JSON arguments"
              rows={3}
              value={sampleArgsJson}
              onChange={(e) => setSampleArgsJson(e.target.value)}
              className="rounded-lg border border-zv-line bg-zv-sunken p-2.5 text-[11.5px] font-mono text-zv-primary"
            />
            <button
              type="button"
              onClick={() =>
                onPublishCustomComponent?.({
                  slug,
                  title,
                  html,
                  css,
                  jsFunctions,
                  sampleArgsJson,
                })
              }
              className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg bg-zv-primary px-3 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
            >
              <IconPlayerPlay size={13} stroke={2} aria-hidden="true" />
              <span>{`Publish custom_${slug.replace(/-/g, '_')}`}</span>
            </button>
          </div>
          <div className="rounded-xl border border-zv-line-subtle bg-zv-canvas overflow-hidden min-h-[220px]">
            <iframe
              title={title}
              sandbox="allow-scripts"
              srcDoc={assembledPreviewDoc}
              className="w-full h-full min-h-[220px] border-0"
            />
          </div>
        </div>
      )}
    </section>
  );
};
