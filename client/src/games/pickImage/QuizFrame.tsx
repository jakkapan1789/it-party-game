import type { CSSProperties, ImgHTMLAttributes, ReactNode } from 'react';
import { quizFrameUrl } from '../../lobby/assets';

// The frame art (720×737, trimmed): its window is transparent. Insets of the window in % of the art, pulled
// ~0.8% under the red band so the photo never shows a gap at the rounded inner edge.
const FRAME = { url: quizFrameUrl, w: 720, h: 737, win: [4.3, 12.4, 4.4, 9.6] } as const;
const LETTERS = ['A', 'B', 'C', 'D'];

interface Props {
  /** 0 = "A", 1 = "B": drawn as a badge on the frame's top-left corner. */
  index: number;
  /** '', 'is-selected', 'is-correct' or 'is-wrong': drawn as a glow around the frame (see index.css). */
  state?: string;
  /** The picture (and anything that belongs inside the window). */
  children: ReactNode;
  /** Laid over the whole card (hit areas, zoom button, chips…). */
  overlay?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/**
 * Gold-and-red picture card. The window is empty art, so nothing painted covers the picture: the A/B badge
 * (and the zoom button, passed in `overlay`) are HTML sitting on the frame's corners, over the border.
 * The card is sized by its parent's width; sizes inside scale with it (container units).
 */
export function QuizFrame({ index, state = '', children, overlay, className = '', style }: Props) {
  const vars = {
    '--frame': `url(${FRAME.url})`,
    '--ratio': `${FRAME.w} / ${FRAME.h}`,
    '--wl': `${FRAME.win[0]}%`,
    '--wt': `${FRAME.win[1]}%`,
    '--wr': `${FRAME.win[2]}%`,
    '--wb': `${FRAME.win[3]}%`,
    ...style,
  } as CSSProperties;
  return (
    <div className={`quiz-card ${state} ${className}`} style={vars}>
      <div className="quiz-window">{children}</div>
      <span aria-hidden className="quiz-art" />
      <span aria-hidden className="quiz-badge">{LETTERS[index] ?? ''}</span>
      {overlay}
    </div>
  );
}

/**
 * The whole picture, never cropped: shown at its own aspect ratio, with a blurred, zoomed copy of itself
 * filling the rest of the window instead of flat bars.
 */
export function QuizPhoto({ src, className = '', ...img }: { src: string } & ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <>
      <img aria-hidden src={src} alt="" draggable={false} decoding="async" className="quiz-photo-fill" />
      <img src={src} alt="" draggable={false} decoding="async" className={`quiz-photo ${className}`} {...img} />
    </>
  );
}
