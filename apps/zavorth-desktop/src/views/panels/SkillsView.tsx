import { useMemo, useState } from 'react';
import { t } from '../../i18n';
import type { ToolItem } from '../../apiClient';
import { readinessFromTool } from '../../desktop-state/readiness';
import { PageFrame, SearchBox, TextTabs } from '../panelChrome';
import { SkillRegistryOpsPanel } from './SkillRegistryOpsPanel';

type Mode = 'all' | 'live' | 'review' | 'registry';

export function SkillsView(props: { tools: ToolItem[] }) {
  const [mode, setMode] = useState<Mode>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return props.tools.filter((tool, index) => {
      const badge = readinessFromTool({ status: tool.status, risk: tool.risk });
      if (mode === 'live' && badge.state !== 'live') return false;
      if (mode === 'review' && badge.tone !== 'warning' && badge.tone !== 'danger') return false;
      if (mode === 'registry') return false;
      const id = tool.id || tool.name || `tool-${index}`;
      return !q || `${id} ${tool.title || ''} ${tool.description || ''} ${tool.source || ''}`.toLowerCase().includes(q);
    });
  }, [mode, props.tools, query]);

  const selected =
    visible.find((tool, index) => (tool.id || tool.name || `tool-${index}`) === selectedId) || visible[0] || null;
  const liveCount = props.tools.filter(
    (tool) => readinessFromTool({ status: tool.status, risk: tool.risk }).state === 'live',
  ).length;
  const reviewCount = props.tools.length - liveCount;

  const modeTabs = (
    <TextTabs<Mode>
      value={mode}
      onChange={setMode}
      items={[
        { value: 'all', label: t('skills.tabAll'), count: props.tools.length },
        { value: 'live', label: t('skills.tabLive'), count: liveCount },
        { value: 'review', label: t('skills.tabReview'), count: reviewCount },
        { value: 'registry', label: t('skills.tabRegistry') },
      ]}
    />
  );

  if (mode === 'registry') {
    return (
      <div className="zvd-skills-with-registry">
        <div style={{ padding: '0 0 0.75rem' }}>{modeTabs}</div>
        <SkillRegistryOpsPanel />
      </div>
    );
  }

  return (
    <PageFrame
      eyebrow="RUNTIME"
      title={t('skills.pageTitle')}
      description={t('skills.pageDesc')}
      meta={t('skills.metaCount').replace('{count}', String(props.tools.length))}
    >
      <div className="zvd-capability-summary" aria-label={t('skills.summary')}>
        <div>
          <strong>{props.tools.length}</strong>
          <span>{t('skills.total')}</span>
        </div>
        <div>
          <strong>{liveCount}</strong>
          <span>{t('skills.live')}</span>
        </div>
        <div>
          <strong>{reviewCount}</strong>
          <span>{t('skills.reviewTab')}</span>
        </div>
      </div>
      <div className="zvd-capability-toolbar">
        {modeTabs}
        <SearchBox value={query} onChange={setQuery} placeholder={t('search.skills')} />
      </div>
      <div className="zvd-capability-layout">
        <div className="zvd-capability-list" role="listbox" aria-label={t('skills.listLabel')}>
          {visible.length ? (
            visible.map((tool, index) => {
              const id = tool.id || tool.name || `tool-${index}`;
              const badge = readinessFromTool({ status: tool.status, risk: tool.risk });
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={(selected?.id || selected?.name) === (tool.id || tool.name)}
                  className={`zvd-capability-row ${(selected?.id || selected?.name) === (tool.id || tool.name) ? 'is-active' : ''}`}
                  key={id}
                  onClick={() => setSelectedId(id)}
                >
                  <span className="zvd-capability-row-icon" aria-hidden="true">
                    {(tool.title || tool.name || 'S').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="zvd-capability-row-copy">
                    <strong>{tool.title || tool.name || tool.id || t('skills.fallback')}</strong>
                    <small>{tool.source || 'runtime'}</small>
                  </span>
                  <span className="zvd-capability-row-status">{badge.label}</span>
                </button>
              );
            })
          ) : (
            <div className="zvd-capability-empty">
              <strong>{t('skills.noSkills')}</strong>
              <span>{t('marketplace.emptyBody')}</span>
            </div>
          )}
        </div>
        <aside className="zvd-capability-detail">
          {selected ? (
            <>
              <div className="zvd-capability-detail-heading">
                <span className="zvd-capability-detail-icon" aria-hidden="true">
                  {(selected.title || selected.name || 'S').slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h2>{selected.title || selected.name || selected.id}</h2>
                  <p>{selected.source || 'runtime'}</p>
                </div>
              </div>
              <p className="zvd-capability-description">{selected.description || t('skills.detailDescription')}</p>
              <dl className="zvd-capability-meta">
                <div>
                  <dt>{t('skills.stateLabel')}</dt>
                  <dd>{readinessFromTool({ status: selected.status, risk: selected.risk }).label}</dd>
                </div>
                <div>
                  <dt>{t('skills.riskLabel')}</dt>
                  <dd>{selected.risk || 'default'}</dd>
                </div>
                <div>
                  <dt>{t('skills.originLabel')}</dt>
                  <dd>{selected.source || 'runtime'}</dd>
                </div>
              </dl>
              <p style={{ marginTop: '0.75rem', fontSize: '0.85rem' }}>
                <button type="button" className="zvd-btn" onClick={() => setMode('registry')}>
                  {t('skills.openRegistry')} →
                </button>
              </p>
            </>
          ) : (
            <div className="zvd-capability-empty">
              <span>{t('skills.selectDetail')}</span>
            </div>
          )}
        </aside>
      </div>
    </PageFrame>
  );
}
