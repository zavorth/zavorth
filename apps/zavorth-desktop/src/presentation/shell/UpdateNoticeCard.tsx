/**
 * The update notice card.
 *
 * Zavorth checks for updates on its own; this card is the only place where
 * that fact reaches the operator. It informs and it stops there: nothing is
 * downloaded, nothing is installed, and the operator decides whether to go
 * and get the release. Every value it shows comes from the host — the card
 * invents no version and carries no link of its own.
 */

import React, { useState } from 'react';
import { Badge, Button, Card, CardBody, CardTitle, Icon, useTranslator } from '@zavorth/ui';

import './update-notice.css';

export type UpdateChangelogKind = 'added' | 'improved' | 'fixed';

export interface UpdateChangelogSection {
  readonly kind: UpdateChangelogKind;
  readonly label: string;
  readonly items: readonly string[];
}

export interface UpdateNoticeCardProps {
  readonly version?: string | undefined;
  readonly changelog?: readonly UpdateChangelogSection[] | undefined;
  readonly onDownload?: (() => void) | undefined;
  readonly onDismiss: () => void;
}

const CHANGELOG_TONE: Readonly<Record<UpdateChangelogKind, 'success' | 'accent' | 'warning'>> = {
  added: 'success',
  improved: 'accent',
  fixed: 'warning',
};

/**
 * A dismissible notice that a newer release exists.
 *
 * The card is presentational: it receives what is known and hands decisions
 * back. It never reaches for a release feed and it never persists anything.
 */
export const UpdateNoticeCard: React.FC<UpdateNoticeCardProps> = ({
  version,
  changelog,
  onDownload,
  onDismiss,
}) => {
  const t = useTranslator();
  const [notesExpanded, setNotesExpanded] = useState(false);

  const visibleSections = (changelog ?? []).filter((section) => section.items.length > 0);
  const body = version
    ? t('settings.about.updateAvailable', { version })
    : t('settings.about.updateAvailableGeneric');

  const handleDownload = (): void => {
    if (!onDownload) return;
    onDownload();
  };

  return (
    <div
      className="zv-update-notice fixed bottom-6 end-6 z-[45] w-[360px] max-w-[calc(100vw-3rem)]"
      role="status"
      aria-live="polite"
      data-testid="desktop-update-notice"
    >
      <Card className="zv-update-notice__card rounded-2xl shadow-zv-lg">
        <CardBody className="zv-update-notice__body">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden={true}
              className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-zv-accent-soft text-zv-accent"
            >
              <Icon name="chrome.rocket" size={15} />
            </span>

            <CardTitle className="flex-1 min-w-0">{t('settings.about.updatesTitle')}</CardTitle>

            <Button
              variant="ghost"
              size="sm"
              iconStart="chrome.x"
              aria-label={t('action.close')}
              onClick={onDismiss}
              className="shrink-0"
            />
          </div>

          <p className="mt-2.5 text-start text-[12.5px] leading-relaxed text-zv-secondary">{body}</p>

          {visibleSections.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                data-testid="desktop-update-notes-toggle"
                onClick={() => setNotesExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zv-accent hover:underline cursor-pointer"
              >
                <Icon
                  name={notesExpanded ? 'chrome.chevron-up' : 'chrome.chevron-down'}
                  size={13}
                />
                <span>{notesExpanded ? t('action.hide') : t('action.show')}</span>
              </button>

              {notesExpanded && (
                <div
                  data-testid="desktop-update-notes-body"
                  className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-zv-line/60 bg-zv-sunken/50 p-2.5 space-y-2.5"
                >
                  {visibleSections.map((section) => (
                    <div key={`${section.kind}-${section.label}`} className="space-y-1">
                      <Badge tone={CHANGELOG_TONE[section.kind]}>{section.label}</Badge>
                      <ul className="space-y-1 ps-3.5 list-disc text-[11.5px] leading-relaxed text-zv-secondary">
                        {section.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            <Button variant="secondary" size="sm" onClick={onDismiss}>
              {t('action.dismiss')}
            </Button>

            <Button
              variant="primary"
              size="sm"
              iconStart="chrome.download"
              onClick={handleDownload}
              disabled={!onDownload}
            >
              {t('action.download')}
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
};
