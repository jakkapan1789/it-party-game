import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { MotionConfig, motion, type Variants } from 'framer-motion';
import { ROOM_CODE_LENGTH, type RoomState } from '@ng/shared';
import { socket } from '../lib/socket';
import { adminPin, adminRoom } from '../lib/session';
import { th } from '../i18n/th';
import { usePhaseMusic } from '../lib/sfx';
import { BlossomPanel, Button3D, PromptBanner, ScreenSwap, screenKey } from '../design';
import { useGameFeed } from '../core/useGameFeed';
import { HostControls, HostEnded, HostLeaderboard } from '../core/HostScreens';
import { PlayersSheet } from '../lobby/PlayersSheet';
import { useNavigate } from 'react-router-dom';
import { getGameModule } from '../games';
import { RoundIntro } from '../core/QuestionIntro';
import { QuizFrame } from '../games/pickImage/QuizFrame';
import { GameHeader } from '../lobby/GameHeader';
import { PIN_LENGTH, PinInput } from '../lobby/PinInput';
import { LoginButton } from '../lobby/LoginButton';
import { HostShell } from '../lobby/HostShell';
import { FOOTER_BTN, FooterRow, GemFooter } from '../lobby/GemFooter';
import { adminBannerUrl, roomCodePanelUrl } from '../lobby/assets';
import { Avatar } from '../mascot/Avatar';
import { loadSelection, resolveSelection, startOnReturn, useCatalog } from '../lib/packages';
import { IN_GAME_ART, warmImages } from '../lib/preload';
import { SLOT_H, SLOT_W, SLOT_X, SLOT_Y } from '../lobby/RoomCodeInput';

/** `resume`: coming back to /admin already signed in, waiting for the server to confirm (shows only the backdrop). */
type Stage = 'login' | 'resume' | 'menu' | 'room';

/** Base URL phones should open. On localhost we swap in the machine's LAN IP. */
function useJoinBase() {
  const [base, setBase] = useState(location.origin);
  useEffect(() => {
    fetch('/api/lan')
      .then((r) => r.json())
      .then((d: { ips: string[]; publicUrl: string | null }) => {
        if (d.publicUrl) return setBase(d.publicUrl.replace(/\/$/, ''));
        const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
        if (isLocal && d.ips[0]) setBase(`${location.protocol}//${d.ips[0]}${location.port ? `:${location.port}` : ''}`);
      })
      .catch(() => {});
  }, []);
  return base;
}

// Login/menu entrance: same easing and pacing as the player's join page (RegistrationPanel).
const EASE = [0.22, 1, 0.36, 1] as const;
const ENTRANCE: Variants = { hidden: {}, show: { transition: { delayChildren: 0.15, staggerChildren: 0.14 } } };
const RISE: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE } },
};
/** The entrance plays once per page load. */
let introPlayed = false;
/** The PIN is asked for once per page load (see the auth effect). */
let pinAsked = false;
/** Where this page was when the host last left it (to another host page), so coming back starts there. */
let lastStage: Stage | null = null;
/** Coming back signed in but the server never answers (it is down): give up waiting and show the PIN form. */
const RESUME_TIMEOUT_MS = 5000;

/** First screen on mount. A fresh open always asks for the PIN; coming back with it saved goes straight to the
 *  menu, or waits on a blank backdrop for the room to come back, instead of flashing the PIN form meanwhile. */
function initialStage(): Stage {
  if (!pinAsked || !adminPin.get()) return 'login';
  return lastStage === 'menu' ? 'menu' : 'resume';
}

export default function AdminRoom() {
  const nav = useNavigate();
  // read in the initializer, set in an effect: StrictMode's double render must not see its own write
  const [introOnce] = useState(() => !introPlayed);
  useEffect(() => {
    introPlayed = true;
  }, []);
  const [stage, setStage] = useState<Stage>(initialStage);
  useEffect(() => {
    if (stage !== 'resume') lastStage = stage;
  }, [stage]);
  useEffect(() => {
    if (stage !== 'resume') return;
    const t = setTimeout(() => setStage('login'), RESUME_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [stage]);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  // wrong / incomplete PIN: shown only by the red, shaking boxes (the text is for screen readers)
  const [badPin, setBadPin] = useState('');
  const [shake, setShake] = useState(0);
  const feed = useGameFeed();
  const catalog = useCatalog(stage === 'room');
  const resolved = useMemo(
    () => (catalog.games && catalog.packages ? resolveSelection(loadSelection(), catalog.games, catalog.packages) : null),
    [catalog.games, catalog.packages],
  );
  const startPayload = resolved ? (resolved.pkg ? { packageId: resolved.pkg.id } : { moduleId: resolved.game.id }) : undefined;
  // "เริ่มเกม" pressed on a package page: show the ready screen; the host starts the game from there
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (stage === 'room' && feed.phase === 'LOBBY' && resolved && startOnReturn.take()) setReady(true);
  }, [stage, feed.phase, resolved]);
  useEffect(() => {
    if (feed.phase !== 'LOBBY') setReady(false); // the game is on (or over): the ready screen is done
  }, [feed.phase]);
  usePhaseMusic(feed.phase);
  const players = feed.players;
  const [showPlayers, setShowPlayers] = useState(false);
  const [showRoster, setShowRoster] = useState(false);
  // "ปิดห้อง" needs a second press within 3 s
  const [confirmClose, setConfirmClose] = useState(false);
  useEffect(() => {
    if (!confirmClose) return;
    const t = setTimeout(() => setConfirmClose(false), 3000);
    return () => clearTimeout(t);
  }, [confirmClose]);
  const joinBase = useJoinBase();
  useEffect(() => {
    if (stage === 'room') warmImages(IN_GAME_ART);
  }, [stage]);

  useEffect(() => {
    // Opening /admin fresh (first open or refresh) always asks for the PIN: forget the one saved earlier in this
    // tab. Coming back from another host page in the same visit, or a dropped connection, still signs in by itself.
    if (!pinAsked) adminPin.clear();
    pinAsked = true;
    const auth = () => {
      const saved = adminPin.get();
      if (saved) socket.emit('admin:auth', { pin: saved });
    };
    const onAuthed = () => {
      setError('');
      const code = adminRoom.get();
      if (code) socket.emit('admin:reconnect', { roomCode: code });
      else setStage('menu');
    };
    const onState = (s: RoomState) => {
      if (s.you) return; // player snapshot, not ours
      adminRoom.set(s.roomCode);
      setStage('room');
    };
    const onError = (e: { code: string }) => {
      if (e.code === 'ROOM_NOT_FOUND') {
        adminRoom.clear();
        setStage('menu');
        return;
      }
      if (e.code === 'UNAUTHORIZED') {
        // wrong PIN: no message, the boxes turn red, shake and empty for another try (like the player's join form)
        adminPin.clear();
        setStage('login');
        setPin('');
        setBadPin(th.errors.UNAUTHORIZED ?? th.errors.BAD_REQUEST);
        setShake((n) => n + 1);
        return;
      }
      setError(th.errors[e.code] ?? th.errors.BAD_REQUEST);
    };

    // the room was closed (by this host, or another host tab on the same room): back to the menu
    const onClosed = () => {
      adminRoom.clear();
      setReady(false);
      setStage('menu');
    };

    socket.on('connect', auth);
    socket.on('room:closed', onClosed);
    socket.on('admin:authed', onAuthed);
    socket.on('room:state', onState);
    socket.on('error', onError);
    if (socket.connected) auth();
    else socket.connect();
    return () => {
      socket.off('connect', auth);
      socket.off('room:closed', onClosed);
      socket.off('admin:authed', onAuthed);
      socket.off('room:state', onState);
      socket.off('error', onError);
    };
  }, []);

  // `value`: the PIN just completed by typing the sixth digit (state has not caught up yet)
  const login = (e?: FormEvent, value = pin) => {
    e?.preventDefault();
    if (value.length !== PIN_LENGTH) {
      setBadPin(th.admin.pinRequired);
      setShake((n) => n + 1);
      return;
    }
    setError('');
    setBadPin('');
    adminPin.set(value);
    socket.emit('admin:auth', { pin: value });
  };
  const create = () => socket.emit('admin:createRoom');
  // forget the PIN on this device (the server keeps no session for it): back to the PIN form
  const logout = () => {
    adminPin.clear();
    setPin('');
    setError('');
    setStage('login');
  };
  const newRoom = () => {
    adminRoom.clear();
    create();
  };

  // signed in and on the way back into the room: keep to the painted backdrop until the room shows up
  if (stage === 'resume' || (stage === 'room' && !feed.roomCode)) return <HostShell><div className="min-h-dvh" /></HostShell>;

  if (stage !== 'room' || !feed.roomCode) {
    return (
      <HostShell>
      <div className="flex min-h-dvh flex-col">
      {/* entrance like the player's join page: the logo, then the plate, the PIN and the button rise in one by one
          (first open / refresh only; coming back from another host page shows it at once) */}
      <MotionConfig reducedMotion="user">
      <motion.main
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-4 py-3"
        variants={ENTRANCE}
        initial={introOnce ? 'hidden' : false}
        animate="show"
      >
        {/* sized from the screen height so the whole form fits on a small phone */}
        <motion.div variants={RISE} className="[&_.title-banner]:!w-[min(300px,40vh)]"><GameHeader /></motion.div>
        <motion.div variants={RISE}>
          <img src={adminBannerUrl} alt={th.admin.title} className="admin-banner" draggable={false} />
        </motion.div>
        {stage === 'login' ? (
          <form onSubmit={login} className="space-y-4">
            <motion.div variants={RISE}>
            <PinInput
              value={pin}
              invalid={!!badPin}
              shakeKey={shake}
              onChange={(v) => {
                setPin(v);
                setBadPin('');
                setError('');
              }}
              onComplete={(v) => login(undefined, v)}
            />
            </motion.div>
            {badPin && <p role="alert" className="sr-only">{badPin}</p>}
            {/* other failures (too many tries, server errors) still need words */}
            {error && <p role="alert" className="pin-error">{error}</p>}
            {/* Enter in the PIN field still submits: a single-field form submits implicitly */}
            <motion.div variants={RISE}><LoginButton label={th.admin.login} /></motion.div>
          </form>
        ) : (
          <motion.div variants={RISE}>
          <BlossomPanel title={th.admin.menu} className="space-y-3">
            <Button3D block variant="orange" onClick={create}>{th.admin.createRoom}</Button3D>
            <Button3D block variant="alt" onClick={() => nav('/admin/games')}>{th.games.change}</Button3D>
          </BlossomPanel>
          </motion.div>
        )}
      </motion.main>
      </MotionConfig>
      {/* the PIN form stands alone (as designed); the menu keeps a footer for logging out */}
      {stage === 'menu' && (
        <GemFooter>
          <FooterRow>
            <Button3D variant="alt" className={FOOTER_BTN} onClick={logout}>{th.admin.logout}</Button3D>
          </FooterRow>
        </GemFooter>
      )}
      </div>
      </HostShell>
    );
  }

  const roomCode = feed.roomCode;
  const joinUrl = `${joinBase}/?code=${roomCode}`;
  const phase = feed.phase;
  const game = getGameModule(feed.question?.moduleId ?? feed.reveal?.moduleId);
  const progress = feed.reveal ?? feed.question ?? feed.leaderboard; // the board carries index/total too (after a reload)
  const send = {
    pause: () => socket.emit('admin:pause'),
    resume: () => socket.emit('admin:resume'),
    reveal: () => socket.emit('admin:reveal'),
    next: () => socket.emit('admin:next'),
    end: () => socket.emit('admin:end'),
    // same package again: back to the lobby (players stay), straight onto the ready screen
    restart: () => {
      socket.emit('admin:restart');
      setReady(true);
    },
    newRoom,
    // another game: back to the lobby (players stay) and off to the games page
    pickGame: () => {
      socket.emit('admin:restart');
      nav('/admin/games');
    },
    report: () => nav(`/admin/report?room=${roomCode}`),
  };
  const controls = (
    <HostControls
      phase={phase}
      index={progress?.index ?? 0}
      total={progress?.total ?? 0}
      isLast={!!progress && progress.index + 1 >= progress.total}
      playerCount={players.length}
      paused={!!feed.question?.paused}
      onShowPlayers={() => setShowPlayers(true)}
      on={send}
    />
  );

  if (phase === 'LOBBY' && ready && resolved) {
    // The in-game host page, laid out before question 1: the host starts the game from its bar.
    const pkgPath = resolved.pkg ? `/admin/games/${resolved.game.id}/${resolved.pkg.id}` : `/admin/games/${resolved.game.id}`;
    const pictures = resolved.game.id === 'pickImage';
    return (
      <HostShell calm>
      <div className="flex h-dvh flex-col">
        {/* sized from the screen height so the page fills a phone or a projector without empty bands */}
        <main className="ready-main">
          <RoomCodePanel code={roomCode} big />
          <PromptBanner text={resolved.pkg?.name ?? resolved.game.title} host />
          <p className="ready-sub">{resolved.game.title} · {th.admin.readyCount(resolved.ids.length)}</p>
          {pictures && (
            <div className="ready-cards">
              {[0, 1].map((i) => (
                <div key={i} className="ready-card">
                  <QuizFrame index={i}>
                    <span className="ready-slot"><span style={{ animationDelay: `${i * 0.35}s` }}>?</span></span>
                  </QuizFrame>
                </div>
              ))}
            </div>
          )}
          <div className={`ready-players ${players.length === 0 ? 'is-empty' : ''}`}>
            {players.length === 0 ? (
              <><span className="ready-dot" aria-hidden />{th.admin.readyWait}</>
            ) : (
              <>
                <span className="flex -space-x-2" aria-hidden>
                  {players.slice(0, 6).map((p) => <Avatar key={p.id} id={p.avatarId} size={34} />)}
                </span>
                {players.length > 6 && <span className="text-[#FFE08A]">+{players.length - 6}</span>}
                <span>{th.admin.readyJoined(players.length)}</span>
              </>
            )}
          </div>
          {error && <p role="alert" className="font-semibold text-white">{error}</p>}
        </main>
        <GemFooter>
          <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-2 sm:gap-3">
            <Button3D variant="alt" className={FOOTER_BTN} onClick={() => { setReady(false); nav(pkgPath); }}>← {th.admin.back}</Button3D>
            <Button3D variant="alt" className={FOOTER_BTN} onClick={() => setShowPlayers(true)}>{th.admin.playersBtn(players.length)}</Button3D>
            <Button3D variant="orange" className="!min-h-12 !px-2 sm:!min-h-14 sm:!text-2xl whitespace-nowrap" disabled={players.length === 0} onClick={() => socket.emit('admin:start', startPayload)}>▶ {th.admin.start}</Button3D>
          </div>
        </GemFooter>
        {showPlayers && (
          <PlayersSheet players={players} onKick={(id) => socket.emit('admin:kick', { playerId: id })} onClose={() => setShowPlayers(false)} />
        )}
      </div>
      </HostShell>
    );
  }

  if (phase !== 'LOBBY') {
    return (
      <HostShell calm>
      {/* the final board fills exactly one screen and scrolls inside its frame */}
      <div className={`flex flex-col ${phase === 'ENDED' ? 'h-dvh' : 'min-h-dvh'}`}>
        <header className="flex items-center justify-center px-6 pt-4">
          {/* the final board leaves room for the code at its big size, so latecomers can still read it */}
          <RoomCodePanel code={roomCode} big={phase === 'ENDED'} />
        </header>
        <main className="flex min-h-0 flex-1 flex-col pt-4">
          <ScreenSwap id={screenKey(phase, (feed.reveal ?? feed.question)?.questionId)} className="flex min-h-0 flex-1 flex-col">
            {(phase === 'QUESTION' || phase === 'REVEAL') && game && <game.HostView feed={feed} />}
            {phase === 'LEADERBOARD' && feed.leaderboard && <HostLeaderboard board={feed.leaderboard} />}
            {phase === 'ENDED' && feed.ended && <HostEnded ended={feed.ended} />}
          </ScreenSwap>
          <RoundIntro feed={feed} big />
          {error && <p role="alert" className="px-6 pt-3 font-semibold text-white">{error}</p>}
        </main>
        {controls}
        {showPlayers && (
          <PlayersSheet players={players} onKick={(id) => socket.emit('admin:kick', { playerId: id })} onClose={() => setShowPlayers(false)} />
        )}
      </div>
      </HostShell>
    );
  }

  return (
    <HostShell>
    <div className="flex h-dvh flex-col">
    <main className="mx-auto flex min-h-0 w-full max-w-[1400px] flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
      {/* banner, room code and QR scale with the screen height, so the whole waiting room fits on 720p */}
      <div className="[&_.title-banner]:!w-[min(440px,36vh)]"><GameHeader banner="lobby" /></div>

      {/* the room code, big: the player's code panel scaled up, digits drawn into its six boxes */}
      <div
        className="code-panel is-static host-code w-full max-w-[min(880px,76vh)]"
        style={{ backgroundImage: `url(${roomCodePanelUrl})` }}
        role="img"
        aria-label={`${th.admin.roomCode} ${roomCode}`}
      >
        {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
          <span key={i} className="code-slot is-filled" style={{ left: `${SLOT_X[i]}%`, top: `${SLOT_Y}%`, width: `${SLOT_W}%`, height: `${SLOT_H}%` }}>
            <span className="code-digit">{roomCode[i]}</span>
          </span>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-6 lg:grid-cols-[auto_1fr]">
      <section className="flex flex-col items-center gap-4 self-start">
        <BlossomPanel title={th.admin.scanToJoin} size="sm" className="flex flex-col items-center gap-2">
          <QRCodeSVG value={joinUrl} size={280} marginSize={2} level="M" style={{ width: 'min(280px, 25vh)', height: 'auto' }} />
          <p className="max-w-[280px] break-all text-center text-sm opacity-70">{joinUrl}</p>
        </BlossomPanel>
      </section>

      <section className="flex min-h-0 flex-col gap-4">
        {error && <p role="alert" className="font-semibold text-white">{error}</p>}
      </section>
      </div>
    </main>
    <GemFooter>
      {/* same widths as the ready screen: the main action gets the wider column */}
      <FooterRow columns="1fr 1fr 1.4fr">
        <Button3D
          variant="stop"
          className={FOOTER_BTN}
          onClick={() => {
            if (!confirmClose) return setConfirmClose(true);
            setConfirmClose(false);
            socket.emit('admin:closeRoom');
          }}
        >
          {confirmClose ? th.admin.confirmCloseRoom : th.admin.closeRoom}
        </Button3D>
        <Button3D variant="alt" className={FOOTER_BTN} onClick={() => setShowRoster(true)}>{th.admin.playersBtn(players.length)}</Button3D>
        <Button3D variant="orange" className={FOOTER_BTN} onClick={() => nav('/admin/games')}>▶ {th.games.pickToPlay}</Button3D>
      </FooterRow>
    </GemFooter>
    {showRoster && <PlayersSheet players={players} onKick={(id) => socket.emit('admin:kick', { playerId: id })} onClose={() => setShowRoster(false)} />}
    </div>
    </HostShell>
  );
}

/** The room code on the host's game pages: the same lantern panel the players see in their waiting room, small. */
function RoomCodePanel({ code, big }: { code: string; big?: boolean }) {
  return (
    <div className={`code-panel is-static host-code-mini ${big ? 'is-big' : ''}`} style={{ backgroundImage: `url(${roomCodePanelUrl})` }} role="img" aria-label={`${th.admin.roomCode} ${code}`}>
      {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
        <span key={i} className="code-slot is-filled" style={{ left: `${SLOT_X[i]}%`, top: `${SLOT_Y}%`, width: `${SLOT_W}%`, height: `${SLOT_H}%` }}>
          <span className="code-digit">{code[i]}</span>
        </span>
      ))}
    </div>
  );
}
