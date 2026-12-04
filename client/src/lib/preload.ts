import {
  alertBannerUrl,
  avatarUrls,
  exitButtonUrl,
  gemFooterUrls,
  playersFrameUrl,
  playersSheetUrl,
  playersTabUrl,
  roomCodePanelUrl,
  leaderFrameUrl,
  noticeBannerUrl,
  promptBannerUrl,
  quizFrameUrl,
  rankBadgeUrls,
  resultFrameUrl,
  scoreboardFrameUrl,
  scorePillUrl,
  submitBannerUrl,
  timerFrameUrl,
  waitBannerUrl,
} from '../lobby/assets';

/** Art the in-game screens paint with. The lobby doesn't use it, so it would otherwise only start loading when the first question pops up. */
export const IN_GAME_ART = [
  quizFrameUrl,
  timerFrameUrl,
  promptBannerUrl,
  submitBannerUrl,
  waitBannerUrl,
  resultFrameUrl,
  noticeBannerUrl,
  scoreboardFrameUrl,
  leaderFrameUrl,
  scorePillUrl,
  ...rankBadgeUrls,
];

/** What a player sees right after joining (waiting room), then everything in-game. Warmed from the join page. */
export const PLAYER_ART = [
  roomCodePanelUrl,
  playersFrameUrl,
  playersTabUrl,
  playersSheetUrl,
  exitButtonUrl,
  alertBannerUrl,
  ...avatarUrls,
  ...Object.values(gemFooterUrls),
  ...IN_GAME_ART,
];

const warmed = new Set<string>();
// Safari has no requestIdleCallback
const idle = (fn: () => void) =>
  typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300);

/**
 * Fetch and decode images in the background, one at a time while the page is idle, so they
 * never compete with what is on screen. Skipped with Data Saver on. Safe to call repeatedly.
 */
export function warmImages(urls: readonly string[]) {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  const queue = urls.filter((u) => u && !warmed.has(u));
  queue.forEach((u) => warmed.add(u));
  const next = () => {
    const url = queue.shift();
    if (!url) return;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    img.decode().catch(() => {}).finally(() => idle(next));
  };
  idle(next);
}

let questionArt: Promise<string[]> | null = null;
/** The question pictures the server says the games will show (no answers in it). Fetched once per page load. */
function loadQuestionArt(): Promise<string[]> {
  questionArt ??= fetch('/api/preload')
    .then((r) => (r.ok ? r.json() : { images: [] }))
    .then((d: { images?: unknown }) => (Array.isArray(d.images) ? d.images.filter((u): u is string => typeof u === 'string') : []))
    .catch(() => {
      questionArt = null; // try again next time
      return [];
    });
  return questionArt;
}

/**
 * Everything a player will need, warmed in the background from the moment the join page opens:
 * the waiting-room and in-game art first, then the question pictures. By the time a round starts
 * the browser already has them, so they show at once.
 */
export function warmPlayerAssets() {
  warmImages(PLAYER_ART);
  void loadQuestionArt().then(warmImages);
}
