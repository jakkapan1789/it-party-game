import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { adminPin } from '../lib/session';
import { useCatalog } from '../lib/packages';
import { th } from '../i18n/th';
import { BlossomPanel } from '../design';
import { AdminPage, NeedLogin } from '../lobby/AdminPage';
import { CalendarIcon, GameThumb, LayersIcon, packagesBanner } from '../lobby/PackageArt';
import { sfx } from '../lib/sfx';

const PAGE = 5;
const MAX_PACKAGES = 30;
const thaiDate = (t: number) => new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });

/** Host page, step 2: the packages of one game. Open one ("รายละเอียด") to edit its questions and start the game from there. */
export default function AdminGamePackages() {
  const { gameId = '' } = useParams();
  const nav = useNavigate();
  const pin = adminPin.get();
  const { games, packages, failed } = useCatalog(!!pin);
  const [page, setPage] = useState(0);

  if (!pin) return <NeedLogin title={th.games.title} text={th.editor.needLogin} cta={th.editor.goLogin} />;
  const game = games?.find((g) => g.id === gameId);
  const title = game?.title ?? th.games.title;
  // one way out, in the footer: back to the games page
  const back = [{ to: '/admin/games', label: th.games.back }];
  const banner = packagesBanner(gameId, th.games.manage);
  if (!games || !packages || !game) {
    return (
      <AdminPage title={title} back={back} {...banner}>
        <BlossomPanel size="sm"><p className="py-4 text-center font-semibold">{failed || (games && !game) ? th.packages.loadFailed : th.editor.loading}</p></BlossomPanel>
      </AdminPage>
    );
  }

  const mine = packages.filter((p) => p.moduleId === game.id);
  const all = mine.map((p) => ({ id: p.id, name: p.name, pkg: p }));
  const pages = Math.max(1, Math.ceil(all.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const have = new Set(game.questions.map((q) => q.id));
  const open = (id: string) => { sfx.click(); nav(`/admin/games/${game.id}/${id}`); };

  const row = ({ id, name, pkg }: (typeof all)[number]) => {
    const count = pkg.questionIds.filter((x) => have.has(x)).length;
    return (
      <li key={id} className="pk-row">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => open(id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <GameThumb gameId={game.id} />
            <span className="min-w-0 flex-1">
              <span className="pk-name">{name}</span>
              <span className="pk-meta"><LayersIcon />{th.games.questionsN(count)}{pkg.shuffle ? ` · ${th.games.shuffled}` : ''}</span>
              <span className="pk-meta"><CalendarIcon />{pkg.updatedAt ? th.games.updated(thaiDate(pkg.updatedAt)) : '–'}</span>
            </span>
          </button>
          {/* playing happens from the detail page (its "เริ่มเกม" button) */}
          <button type="button" className="pk-detail" onClick={() => open(id)}>{th.games.detailsBtn}</button>
        </div>
      </li>
    );
  };

  return (
    <AdminPage title={title} back={back} {...banner}>
      <p className="text-center text-lg font-bold text-white [text-shadow:0_2px_0_var(--color-ink)]">{th.games.manageFor(game.title)}</p>
      <BlossomPanel title={<><LayersIcon size={22} />{th.games.packagesN(all.length)}</>} className="space-y-3">
        <div className="flex justify-end">
          <button type="button" className="pk-new" disabled={mine.length >= MAX_PACKAGES} onClick={() => open('new')}>
            <span aria-hidden className="text-xl leading-none">+</span>
            {th.games.newPackage.replace(/^\+\s*/, '')}
          </button>
        </div>
        {all.length === 0 ? (
          <p className="py-6 text-center font-semibold text-[#8A4A1A]">{th.games.noPackages}</p>
        ) : (
          <ul className="space-y-3">{all.slice(pg * PAGE, pg * PAGE + PAGE).map(row)}</ul>
        )}
        {pages > 1 && (
          <nav className="pk-pages" aria-label="pages">
            <button type="button" aria-label={th.games.prevPage} disabled={pg === 0} onClick={() => setPage(pg - 1)}>‹</button>
            {Array.from({ length: pages }, (_, i) => (
              <button type="button" key={i} aria-label={th.games.page(i + 1)} aria-current={i === pg ? 'page' : undefined} className={i === pg ? 'is-on' : ''} onClick={() => setPage(i)}>{i + 1}</button>
            ))}
            <button type="button" aria-label={th.games.nextPage} disabled={pg === pages - 1} onClick={() => setPage(pg + 1)}>›</button>
          </nav>
        )}
      </BlossomPanel>
    </AdminPage>
  );
}
