import { useState } from 'react';
import { t } from '../../i18n';
import type { ChannelItem } from '../../apiClient';
import { asRecord, panelLabels } from '../../primitives/desktopPrimitives';
import { StatusBadge } from '../../primitives';
import { readinessFromChannel } from '../../desktop-state/readiness';
import { DetailRows, PageFrame, SearchBox } from './panelPrimitives';

export function ChannelsPanel(props: { channels: ChannelItem[] }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = props.channels
    .filter(channel => {
      const record = asRecord(channel);
      const haystackstack = `${record.name || ''} ${record.channel || ''} ${record.id || ''} ${record.status || ''} ${record.summary || ''}`.toLowerCase();
      return !q || haystackstack.includes(q);
    })
    .map((channel, index) => {
      const record = asRecord(channel);
      const id = String(record.id || record.channel || record.name || `channel-${index}`);
      const badge = readinessFromChannel({
        status: String(record.status || ''),
        liveReady: Boolean(record.liveReady),
        configured: Boolean(record.configured),
        readiness: String(record.readiness || record.status || ''),
        summary: String(
          record.summary
            || (record.outboxOnly ? t('channels.outboxOnly') : '')
            || '',
        ),
      });
      // Catalog/configured alone must never read as "ready" — StatusBadge uses readiness state.
      const detail =
        badge.detail
        || (badge.state === 'needs_setup'
          ? t('channels.needsSetup')
          : badge.state === 'available'
            ? t('channels.catalogOnly')
            : badge.state === 'live'
              ? t('channels.liveReady')
              : undefined);

      return {
        id,
        title: String(record.name || record.channel || record.id || t('channels.untitled')),
        description: detail,
        tone: badge.tone,
        actions: <StatusBadge state={badge.state} label={badge.label} />,
      };
    });

  return (
    <PageFrame
      description={t('channels.description')}
      meta={t('channels.routes').replace('{count}', String(props.channels.length))}
      title={panelLabels.channels}
      actions={<SearchBox value={query} onChange={setQuery} placeholder={t('search.channels')} />}
    >
      <DetailRows rows={rows} empty={t('channels.empty')} />
    </PageFrame>
  );
}
