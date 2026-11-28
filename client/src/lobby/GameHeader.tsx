import type { CSSProperties } from 'react';
import { th } from '../i18n/th';
import { lobbyBannerUrl, titleLanternUrl, titleLogoUrl } from './assets';

// The two banner artworks: url, aspect ratio of the trimmed art, and the heading screen readers get.
const BANNERS = {
  title: { url: titleLogoUrl, ratio: '1000 / 772', label: () => th.join.title, logo: true },
  lobby: { url: lobbyBannerUrl, ratio: '2091 / 506', label: () => th.lobby.bannerTitle, logo: false },
} as const;

const SIDES = ['l', 'r'] as const;

// Sparkles around the banner: position (% of banner), size (px), delay (s).
const SPARKLES = [
  { x: 9, y: 34, s: 16, d: 0 },
  { x: 92, y: 30, s: 14, d: -1.2 },
  { x: 50, y: 3, s: 18, d: -2.1 },
  { x: 96, y: 72, s: 12, d: -0.6 },
  { x: 4, y: 76, s: 12, d: -1.8 },
];

/**
 * Title banner artwork centred at the top, with light effects: a breathing glow behind, a shine
 * that sweeps across the art (masked to the banner's own shape) and twinkling sparkles. The IT
 * PARTY logo stays still with a swaying, glowing lantern hung on each side. The real <h1> stays for
 * screen readers.
 */
export function GameHeader({ banner = 'title' }: { banner?: keyof typeof BANNERS }) {
  const b = BANNERS[banner];
  return (
    <header className="lobby-header">
      <h1 className="sr-only">{b.label()}</h1>
      <div className={`title-banner ${b.logo ? 'is-logo' : ''}`} aria-hidden style={{ '--banner': `url(${b.url})`, '--banner-ratio': b.ratio } as CSSProperties}>
        <span className="title-glow" />
        {/* each lantern's candle light sways with it but sits behind the logo, so it never washes out the letters */}
        {b.logo &&
          SIDES.map((side) => (
            <span key={side} className={`title-lantern is-${side}`}>
              <span className="title-lantern-light" />
            </span>
          ))}
        <img src={b.url} alt="" className="title-banner-art" draggable={false} />
        <span className="title-shine" />
        {/* the logo gets a lit lantern hanging in front of each side, swaying out of step */}
        {b.logo &&
          SIDES.map((side) => (
            <span key={side} className={`title-lantern is-${side}`}>
              <img src={titleLanternUrl} alt="" draggable={false} />
            </span>
          ))}
        {SPARKLES.map((p, i) => (
          <span key={i} className="title-sparkle" style={{ left: `${p.x}%`, top: `${p.y}%`, fontSize: p.s, animationDelay: `${p.d}s` }}>
            ✦
          </span>
        ))}
      </div>
    </header>
  );
}
