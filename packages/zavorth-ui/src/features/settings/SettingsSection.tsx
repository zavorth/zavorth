import type { ReactElement, ReactNode } from 'react';

import { cx } from '../../utils/cx';

export interface SettingsSectionProps {
  /** Name of the section. */
  readonly title: string;
  /** One sentence that says what the section decides. */
  readonly description?: string;
  /** Controls the section holds. */
  readonly children: ReactNode;
  /** Applied to the section element. */
  readonly className?: string;
}

/**
 * A titled block inside a settings tab.
 *
 * Every panel is a list of sections, and every section answers one question.
 * The header carries the question and the answer's scope; the body carries the
 * controls.
 */
export function SettingsSection({
  title,
  description,
  children,
  className,
}: SettingsSectionProps): ReactElement {
  return (
    <section className={cx('zv-settings__section', className)}>
      <header className="zv-settings__section-header">
        <h2 className="zv-settings__section-title">{title}</h2>
        {description ? <p className="zv-settings__section-description">{description}</p> : null}
      </header>
      <div className="zv-settings__section-body">{children}</div>
    </section>
  );
}
