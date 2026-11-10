import type { HTMLAttributes, ReactElement, ReactNode } from 'react';
import { cx } from '../utils/cx';

/** Visual weight of a card. */
export type CardVariant = 'default' | 'quiet' | 'interactive';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Visual weight. Defaults to `default`. */
  readonly variant?: CardVariant;
  readonly children?: ReactNode;
}

/**
 * A surface that groups related content.
 *
 * The card is a container, not a decoration: it carries a border and a
 * surface, and it says nothing about what is inside it.
 */
export function Card({ variant = 'default', className, children, ...rest }: CardProps): ReactElement {
  return (
    <section
      className={cx('zv-card', variant !== 'default' && `zv-card--${variant}`, className)}
      {...rest}
    >
      {children}
    </section>
  );
}

export interface CardHeaderProps extends HTMLAttributes<HTMLElement> {
  readonly children?: ReactNode;
}

/** The title row of a card. */
export function CardHeader({ className, children, ...rest }: CardHeaderProps): ReactElement {
  return (
    <header className={cx('zv-card__header', className)} {...rest}>
      {children}
    </header>
  );
}

export interface CardTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  readonly children?: ReactNode;
}

/** The title of a card. */
export function CardTitle({ className, children, ...rest }: CardTitleProps): ReactElement {
  return (
    <h3 className={cx('zv-card__title', className)} {...rest}>
      {children}
    </h3>
  );
}

export interface CardBodyProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

/** The main region of a card. */
export function CardBody({ className, children, ...rest }: CardBodyProps): ReactElement {
  return (
    <div className={cx('zv-card__body', className)} {...rest}>
      {children}
    </div>
  );
}

export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

/** The action row of a card. */
export function CardFooter({ className, children, ...rest }: CardFooterProps): ReactElement {
  return (
    <footer className={cx('zv-card__footer', className)} {...rest}>
      {children}
    </footer>
  );
}
