import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button3D } from '../design/Button3D';
import { HostShell } from './HostShell';
import { PageBanner } from '../design/PageBanner';
import { FOOTER_BTN, FooterRow, GemFooter } from './GemFooter';

interface Props {
  title: string;
  /** Ways back (e.g. to the room), as buttons in the footer. */
  back?: { to: string; label: string }[];
  /** The footer's own buttons (save, start…), replacing the `back` buttons. Every page has the footer either way. */
  footer?: ReactNode;
  wide?: boolean;
  /** Art banner replacing the red title plate (the title is then only its alt text). */
  bannerUrl?: string;
  /** Extra class for the art banner (size). */
  bannerClass?: string;
  /** Laid over the art banner (e.g. a button on a painted pill), positioned in % of the art. */
  bannerOverlay?: ReactNode;
  children: ReactNode;
}

/**
 * Host sub-pages (games, packages, question editors, reports): the same painted scene as the player screens
 * behind, a red-and-gold title plate, and the content in blossom panels.
 */
export function AdminPage({ title, back = [], footer, wide, bannerUrl, bannerClass = '', bannerOverlay, children }: Props) {
  const go = useNavigate();
  // way-back labels are long ("กลับไปหน้าห้อง", "รายงานเกมที่ผ่านมา"): half the bar each, and they may wrap to two lines
  const nav = (
    <FooterRow min={2}>
      {back.map((b, i) => (
        <Button3D key={b.to} variant="alt" className={`${FOOTER_BTN} !whitespace-normal leading-tight`} onClick={() => go(b.to)}>
          <span className="inline-flex items-center gap-1.5">
            {b.to === '/admin' ? (
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="currentColor" stroke="var(--color-ink)" strokeWidth="1.6" paintOrder="stroke"><path d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3L12 3Z" /></svg>
            ) : i === 0 ? '←' : null}
            {b.label}
          </span>
        </Button3D>
      ))}
    </FooterRow>
  );
  return (
    <HostShell calm>
      <div className="flex min-h-dvh flex-col">
        <main className={`mx-auto w-full flex-1 space-y-5 px-4 pb-8 pt-4 ${wide ? 'max-w-5xl' : 'max-w-3xl'} print:max-w-none print:p-0`}>
          <div className="no-print">
            {bannerUrl ? (
              <div className={`art-banner ${bannerClass}`}>
                <img src={bannerUrl} alt={title} className="block h-auto w-full" draggable={false} />
                {bannerOverlay}
              </div>
            ) : (
              <PageBanner>{title}</PageBanner>
            )}
          </div>
          {children}
        </main>
        {/* every host page ends in the blue-and-gold gem panel; its controls sit in the blue well */}
        <GemFooter>{footer ?? nav}</GemFooter>
      </div>
    </HostShell>
  );
}

/** Shown on any host sub-page opened without the PIN. */
export function NeedLogin({ title, text, cta }: { title: string; text: string; cta: string }) {
  return (
    <AdminPage title={title} back={[{ to: '/admin', label: cta }]}>
      <div className="mx-auto max-w-md text-center">
        <p className="card-solid p-4 font-semibold">{text}</p>
      </div>
    </AdminPage>
  );
}
