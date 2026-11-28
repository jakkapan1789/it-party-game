import { GemFooter } from '../lobby/GemFooter';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { EndedPayload, LeaderboardEntry, LeaderboardPayload, Phase, PlayerPublic } from '@ng/shared';
import { th } from '../i18n/th';
import { BlossomPanel, Button3D, LeaderFrame, PageBanner, RankBadge, SPRING_POP, fadeUp, fx, staggerChildren } from '../design';
import { scorePillUrl } from '../lobby/assets';
import { sfx } from '../lib/sfx';
import { firstTime } from '../lib/once';
import { Avatar } from '../mascot/Avatar';

const trend = (e: LeaderboardEntry) => {
  if (e.prevRank == null || e.prevRank === e.rank) return null;
  return e.prevRank > e.rank ? { sym: '▲', cls: 'text-go' } : { sym: '▼', cls: 'text-stop' };
};

/** Starts in last board's order, then re-sorts so rows visibly swap places. */
export function HostLeaderboard({ board }: { board: LeaderboardPayload }) {
  const byPrev = useMemo(
    () => [...board.top].sort((a, b) => (a.prevRank ?? 999) - (b.prevRank ?? 999) || a.rank - b.rank),
    [board],
  );
  const [order, setOrder] = useState(byPrev);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setOrder(byPrev);
    setSettled(false);
    const t = setTimeout(() => {
      setOrder([...board.top].sort((a, b) => a.rank - b.rank));
      setSettled(true);
    }, 900);
    return () => clearTimeout(t);
  }, [board, byPrev]);

  // Biggest climber since the last board (only if someone actually moved up).
  const climber = useMemo(() => {
    let best: { id: string; by: number } | null = null;
    for (const e of board.top) {
      const by = e.prevRank == null ? 0 : e.prevRank - e.rank;
      if (by > 0 && (!best || by > best.by)) best = { id: e.playerId, by };
    }
    return best?.id;
  }, [board]);

  return (
    <div className={`host-lb mx-auto flex w-full flex-1 flex-col gap-3 px-6 ${order.length > 5 ? 'max-w-[min(100%,90rem)]' : 'max-w-[min(100%,56rem)]'}`}>
      <PageBanner className="is-host">{th.game.leaderboard}</PageBanner>
      <BlossomPanel>
      <ul className={`host-lb-list ${order.length > 5 ? 'is-two' : ''}`}>
        {order.map((e) => {
          const t = trend(e);
          const hot = settled && e.playerId === climber;
          return (
            <motion.li
              layout
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              key={e.playerId}
              className={`lr flex items-center ${hot ? 'is-mine' : ''}`}
            >
              <RankBadge rank={e.rank} />
              <Avatar id={e.avatarId} size={48} />
              <span className="lr-name min-w-0 flex-1 truncate">{e.nickname}</span>
              {hot && (
                <motion.span
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: -6 }}
                  transition={SPRING_POP}
                  className="shrink-0 rounded-full border-[3px] border-ink bg-stop px-3 py-0.5 font-display text-lg text-white"
                >
                  🚀 {th.admin.biggestClimb}
                </motion.span>
              )}
              {t && <span className={`text-2xl ${t.cls}`}>{t.sym}</span>}
              <span className="score-pill" style={{ backgroundImage: `url(${scorePillUrl})` }}>{e.score.toLocaleString()}</span>
            </motion.li>
          );
        })}
      </ul>
      </BlossomPanel>
    </div>
  );
}

/** The same cat-framed final board the players see, with the fanfare and confetti as it lands. */
export function HostEnded({ ended }: { ended: EndedPayload }) {
  useEffect(() => {
    // once per game on this tab: coming back from the report page re-mounts this screen without
    // replaying the fanfare (the list is reset when the room goes back to the lobby for a new game).
    // Checked when the timer fires so StrictMode's mount→unmount→mount keeps it.
    const t = window.setTimeout(() => {
      if (!firstTime('ended:host')) return;
      sfx.fanfare();
      fx.win(5000);
    }, 800);
    return () => {
      window.clearTimeout(t);
      fx.reset();
    };
  }, [ended]);

  const rows = ended.top;
  return (
    <motion.div
      variants={staggerChildren(Math.max(25, Math.min(120, 1800 / Math.max(1, rows.length))), 300)}
      initial="hidden"
      animate="show"
      className="flex min-h-0 flex-1 flex-col gap-[1.5vh] px-4 pb-2"
    >
      <LeaderFrame>
        <ul className="leader-list">
          {rows.map((e) => (
            <motion.li key={e.playerId} variants={fadeUp} className="lr flex items-center">
              <RankBadge rank={e.rank} />
              <Avatar id={e.avatarId} size={36} />
              <span className="lr-name min-w-0 flex-1 truncate">{e.nickname}</span>
              <span className="score-pill" style={{ backgroundImage: `url(${scorePillUrl})` }}>{e.score.toLocaleString()}</span>
            </motion.li>
          ))}
        </ul>
      </LeaderFrame>
    </motion.div>
  );
}

interface ControlsProps {
  phase: Phase;
  index: number;
  total: number;
  isLast: boolean;
  playerCount: number;
  paused: boolean;
  onShowPlayers: () => void;
  on: { pause(): void; resume(): void; reveal(): void; next(): void; end(): void; restart(): void; newRoom(): void; report(): void; pickGame(): void };
}

/** Bottom bar: one primary button that always advances to the next phase. */
export function HostControls({ phase, index, total, isLast, playerCount, paused, onShowPlayers, on }: ControlsProps) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3000);
    return () => clearTimeout(t);
  }, [confirming]);

  const inGame = phase !== 'LOBBY' && phase !== 'ENDED';

  // the gem panel holds the main action(s) in one row; a slim row of small controls floats just above it
  const big = '!min-h-12 !px-2 !text-base sm:!min-h-14 sm:!text-xl whitespace-nowrap';
  const small = '!min-h-10 !px-3 !text-sm sm:!text-base whitespace-nowrap';
  return (
    <div className="z-10" style={{ position: 'sticky', bottom: 0 }}>
      {phase !== 'LOBBY' && (
        <div className="host-info-row">
          {inGame && <span className="gold-pill whitespace-nowrap !text-sm sm:!text-base">{th.admin.question(index + 1, total)}</span>}
          <div className="ml-auto flex items-center gap-2">
            <Button3D variant="alt" className={small} onClick={onShowPlayers}>{th.admin.playersBtn(playerCount)}</Button3D>
            {inGame && (
              <Button3D variant="stop" className={small} onClick={() => (confirming ? on.end() : setConfirming(true))}>
                {confirming ? th.admin.confirmFinish : th.admin.finish}
              </Button3D>
            )}
            {phase === 'ENDED' && (
              <>
                <Button3D variant="alt" className={small} onClick={on.report}>{th.report.open2}</Button3D>
                <Button3D variant="alt" className={small} onClick={on.newRoom}>{th.admin.newRoom}</Button3D>
              </>
            )}
          </div>
        </div>
      )}
      <GemFooter className="is-nested">
        {phase === 'QUESTION' && (
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <Button3D variant="alt" className={big} onClick={paused ? on.resume : on.pause}>{paused ? `▶ ${th.admin.resume}` : `⏸ ${th.admin.pause}`}</Button3D>
            <Button3D variant="orange" className={big} onClick={on.reveal}>{th.admin.reveal}</Button3D>
          </div>
        )}
        {/* no leaderboard between questions: straight to the next one */}
        {(phase === 'REVEAL' || phase === 'LEADERBOARD') && (
          <Button3D variant="orange" block className={big} onClick={on.next}>{isLast ? th.admin.finish : `${th.admin.next} →`}</Button3D>
        )}
        {phase === 'ENDED' && (
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <Button3D variant="alt" className={big} onClick={on.restart}>{th.admin.playAgain}</Button3D>
            <Button3D variant="orange" className={big} onClick={on.pickGame}>{th.admin.pickGame}</Button3D>
          </div>
        )}
      </GemFooter>
    </div>
  );
}
