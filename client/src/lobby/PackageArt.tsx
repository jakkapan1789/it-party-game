import { GAME_META } from '../lib/packages';
import { gameBtnPickUrl, gameBtnQuizUrl, pickPackagesBannerUrl } from './assets';

const GAME_THUMB: Record<string, string> = { pickImage: gameBtnPickUrl, quiz: gameBtnQuizUrl };

/**
 * Title art of each game's packages pages, with a blank painted pill for a label (box in % of the art).
 * `tone`: 'gold' = dark slanted text centred on a yellow pill; 'neon' = white text after the pill's painted icon.
 */
const PACKAGES_BANNER: Record<string, { url: string; pill: { l: number; t: number; w: number; h: number }; tone: 'gold' | 'neon' }> = {
  pickImage: { url: pickPackagesBannerUrl, pill: { l: 35.5, t: 63.7, w: 46.6, h: 25.3 }, tone: 'gold' },
  // the quiz game's button art (purple pill with a layers icon; its subtitle reads "โจทย์ข้อความ ตอบด้วยตัวเลือก A–D")
  quiz: { url: gameBtnQuizUrl, pill: { l: 43.9, t: 60.6, w: 26.1, h: 21.3 }, tone: 'neon' },
};

/** Props for AdminPage: the game's title art with `label` written into its pill (nothing for games without art). */
export function packagesBanner(gameId: string, label: string) {
  const art = PACKAGES_BANNER[gameId];
  if (!art) return {};
  return {
    bannerUrl: art.url,
    bannerClass: 'is-wide',
    bannerOverlay: (
      <span className={`art-banner-label ${art.tone === 'neon' ? 'is-neon' : ''}`} style={{ left: `${art.pill.l}%`, top: `${art.pill.t}%`, width: `${art.pill.w}%`, height: `${art.pill.h}%` }}>
        <span className="art-banner-text">{label}</span>
      </span>
    ),
  };
}

/** The game's own icon, cut out of its button art (the picture / question cards on the left of the button). */
export function GameThumb({ gameId }: { gameId: string }) {
  const url = GAME_THUMB[gameId];
  return (
    <span className="pk-thumb" aria-hidden>
      {url ? <span className="pk-thumb-art" style={{ backgroundImage: `url(${url})` }} /> : <span className="text-3xl">{GAME_META[gameId]?.icon ?? '🎮'}</span>}
    </span>
  );
}

export function LayersIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden fill="currentColor" className="shrink-0">
      <path d="M12 2 1.5 7.5 12 13l10.5-5.5L12 2Z" /><path d="m3.6 11.3-2.1 1.1L12 18l10.5-5.6-2.1-1.1L12 15.8l-8.4-4.5Z" /><path d="m3.6 15.8-2.1 1.1L12 22.5l10.5-5.6-2.1-1.1L12 20.3l-8.4-4.5Z" />
    </svg>
  );
}

export function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" className="shrink-0">
      <rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}
