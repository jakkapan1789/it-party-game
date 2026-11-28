import { Children, type CSSProperties, type ReactNode } from 'react';
import { gemFooterUrls } from './assets';

/**
 * Bottom action bar of the host pages: the blue-and-gold gem panel across the full width, running off the screen
 * edges (see .gem-footer in index.css). Children sit centred in its blue well (max 720px wide).
 */
/** Size of every button in the gem footer, so all host pages share one bar. */
export const FOOTER_BTN = '!min-h-12 !px-2 !text-base sm:!min-h-14 sm:!text-xl whitespace-nowrap';

/**
 * The buttons in the footer, in equal columns. At least `min` columns, so one or two buttons keep the
 * same width as on the three-button pages (they line up from the left, like "ย้อนกลับ" does).
 * `columns` overrides the widths (a CSS grid template), e.g. to give a long main action more room.
 */
export function FooterRow({ children, min = 3, columns }: { children: ReactNode; min?: number; columns?: string }) {
  const items = Children.toArray(children);
  const cols = Math.max(min, items.length);
  return (
    <div className="grid gap-2 sm:gap-3" style={{ gridTemplateColumns: columns ?? `repeat(${cols}, minmax(0, 1fr))` } as CSSProperties}>
      {items}
    </div>
  );
}

export function GemFooter({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <footer
      className={`no-print gem-footer ${className}`}
      style={{
        ['--gf-l' as string]: `url(${gemFooterUrls.l})`,
        ['--gf-c' as string]: `url(${gemFooterUrls.c})`,
        ['--gf-r' as string]: `url(${gemFooterUrls.r})`,
        ['--gf-fl' as string]: `url(${gemFooterUrls.fl})`,
        ['--gf-fr' as string]: `url(${gemFooterUrls.fr})`,
      }}
    >
      <div className="gem-footer-well">{children}</div>
    </footer>
  );
}
