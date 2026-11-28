import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import type { GamePackage } from '@ng/shared';
import { adminPin } from '../lib/session';
import { adminHeaders, savePackages, saveSelection, startOnReturn, useCatalog } from '../lib/packages';
import { th } from '../i18n/th';
import { sfx } from '../lib/sfx';
import { BlossomPanel, Button3D } from '../design';
import { AdminPage, NeedLogin } from '../lobby/AdminPage';
import { LayersIcon, packagesBanner } from '../lobby/PackageArt';
import { BANKS, type BankQuestion } from '../editors';

const NEW = 'new';
const MAX_BANK = 100; // server limit per bank
const newPkgId = () => `p${Math.random().toString(36).slice(2, 8)}`;
type Msg = { kind: 'ok' | 'err'; text: string } | null;

/**
 * Host page: one package of a game (`new` = a package being made, starting empty).
 * Reorder, add, remove and edit its questions in place, copy questions in from another package,
 * then save and/or start the game from here.
 *
 * Storage: question content lives in the game's bank (one list per game); a package keeps ids + order.
 * Each package owns its questions: new ones and copies get fresh ids, and on save a question this package
 * dropped is deleted from the bank unless another package still uses it.
 */
export default function AdminPackageDetail() {
  const { gameId = '', packageId = '' } = useParams();
  const nav = useNavigate();
  const pin = adminPin.get();
  const def = BANKS[gameId];
  const { games, packages, failed, reload } = useCatalog(!!pin);

  const [loaded, setLoaded] = useState<BankQuestion[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [bank, setBank] = useState<BankQuestion[] | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [shuffle, setShuffle] = useState(false);
  const [pkgId] = useState(() => (packageId === NEW ? newPkgId() : packageId));
  const [missing, setMissing] = useState(false);
  const [dirty, setDirty] = useState({ bank: false, pkg: false });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [showSources, setShowSources] = useState(false);
  const [source, setSource] = useState<string | null>(null); // package being copied from
  const [copied, setCopied] = useState<Set<string>>(new Set()); // source question ids already copied in
  const [confirm, setConfirm] = useState<string | null>(null); // 'leave' | 'deletePkg'
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const savedList = useRef<GamePackage[] | null>(null); // newest package list we wrote (the catalog reloads a moment later)
  const owned = useRef(new Set<string>()); // questions this package had or made: candidates for cleanup when dropped

  useEffect(() => {
    if (!pin || !def) return;
    fetch(def.api, { headers: adminHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((raw: unknown[]) => setLoaded(raw.map(def.normalize).filter((q): q is BankQuestion => !!q)))
      .catch(() => setLoadErr(true));
  }, [pin, def]);

  // fill the form once both the bank and the package list are in
  useEffect(() => {
    if (bank || !loaded || !packages) return;
    if (packageId !== NEW) {
      const pkg = packages.find((p) => p.id === packageId && p.moduleId === gameId);
      if (!pkg) return setMissing(true);
      const have = new Set(loaded.map((q) => q.id));
      const ids = [...new Set(pkg.questionIds)].filter((id) => have.has(id));
      setOrder(ids);
      owned.current = new Set(ids);
      setName(pkg.name);
      setShuffle(pkg.shuffle);
    }
    setBank(loaded);
  }, [bank, loaded, packages, packageId, gameId]);

  const isNew = packageId === NEW;
  // a first tap on "ลบชุดเกมนี้" / "ย้อนกลับ" only arms it: without the second tap it disarms after a moment
  useEffect(() => {
    if (!confirm) return;
    const t = window.setTimeout(() => {
      setConfirm(null);
      if (confirm === 'leave') setMsg(null);
    }, 3000);
    return () => window.clearTimeout(t);
  }, [confirm]);
  useEffect(() => {
    if (msg?.kind !== 'ok') return;
    const t = window.setTimeout(() => setMsg(null), 2500);
    return () => window.clearTimeout(t);
  }, [msg]);
  const isDirty = dirty.bank || dirty.pkg || isNew;
  useEffect(() => {
    if (!dirty.bank && !dirty.pkg) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const listPath = `/admin/games/${gameId}`;
  if (packageId === 'all') return <Navigate to={listPath} replace />; // the old "play everything" page is gone
  if (!pin) return <NeedLogin title={th.games.detailLabel} text={th.editor.needLogin} cta={th.editor.goLogin} />;
  const game = games?.find((g) => g.id === gameId);
  const title = name.trim() || th.games.newPackage.replace(/^\+\s*/, '');
  // the game's title art, its pill naming the package (games without art get the red title plate instead)
  const banner = packagesBanner(gameId, title);

  if (!def || missing || loadErr || failed || (games && !game) || !bank) {
    const text = missing ? th.games.notFound : !def || loadErr || failed || (games && !game) ? th.packages.loadFailed : th.editor.loading;
    return (
      <AdminPage title={title} back={[{ to: listPath, label: th.games.allPackages }]} {...banner}>
        <BlossomPanel size="sm"><p className="py-4 text-center font-semibold">{text}</p></BlossomPanel>
      </AdminPage>
    );
  }

  const pkgList = savedList.current ?? packages ?? [];
  const others = pkgList.filter((p) => p.moduleId === gameId && p.id !== pkgId);
  const byId = new Map(bank.map((q) => [q.id, q]));
  const rows = order.map((id) => byId.get(id)).filter((q): q is BankQuestion => !!q);
  const Editor = def.Editor;
  const Thumb = def.Thumb;

  /** The bank without the questions this package dropped that no other package uses (never emptied: the server needs ≥ 1). */
  const cleanedBank = (keep: string[]) => {
    const used = new Set([...keep, ...others.flatMap((p) => p.questionIds)]);
    const next = bank.filter((q) => used.has(q.id) || !owned.current.has(q.id));
    return next.length ? next : bank;
  };
  const putBank = async (list: BankQuestion[]) => {
    const r = await fetch(def.api, { method: 'PUT', headers: { ...adminHeaders(), 'content-type': 'application/json' }, body: JSON.stringify(list.map((q) => ({ ...q, prompt: q.prompt.trim() }))) });
    if (!r.ok) {
      const e = (await r.json().catch(() => ({}))) as { issues?: { path: string; message: string }[] };
      throw new Error(e.issues?.[0] ? `: ${e.issues[0].path} ${e.issues[0].message}` : '');
    }
  };

  const touch = (part: { bank?: boolean; pkg?: boolean }) => {
    setDirty((d) => ({ bank: d.bank || !!part.bank, pkg: d.pkg || !!part.pkg }));
    setMsg(null);
    setConfirm(null);
  };
  const changeOrder = (next: string[]) => { setOrder(next); touch({ pkg: true }); };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    sfx.click();
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    changeOrder(next);
  };
  const patch = (id: string, p: Partial<BankQuestion>) => { setBank(bank.map((q) => (q.id === id ? { ...q, ...p } : q))); touch({ bank: true }); };
  const toggleOpen = (id: string) => { sfx.click(); setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const remove = (id: string) => { sfx.click(); changeOrder(order.filter((x) => x !== id)); };
  /** Adds questions to the bank and to the end of this package, owned by it. */
  const append = (qs: BankQuestion[], openThem = false) => {
    setBank([...bank, ...qs]);
    setOrder([...order, ...qs.map((q) => q.id)]);
    qs.forEach((q) => owned.current.add(q.id));
    if (openThem) setOpen((s) => { const n = new Set(s); qs.forEach((q) => n.add(q.id)); return n; });
    touch({ bank: true, pkg: true });
  };
  const addNew = () => { sfx.click(); append([def.blank()], true); };
  /** A copy with its own id, so editing it here leaves the other package alone (images are shared files, that's fine). */
  const copyIn = (srcIds: string[]) => {
    const fresh = srcIds.filter((id) => !copied.has(id) && byId.has(id));
    if (!fresh.length || bank.length + fresh.length > MAX_BANK) return;
    sfx.click();
    append(fresh.map((id) => ({ ...(JSON.parse(JSON.stringify(byId.get(id))) as BankQuestion), id: def.blank().id })));
    setCopied((s) => new Set([...s, ...fresh]));
  };

  const validate = (): string | null => {
    if (!name.trim()) return th.games.needName;
    if (rows.length === 0) return th.games.emptyPackage;
    for (const [i, q] of rows.entries()) {
      const p = def.problem(q);
      if (!p) continue;
      setOpen((s) => new Set(s).add(q.id));
      return th.games.problemAt(i + 1, p);
    }
    return null;
  };

  const save = async (): Promise<boolean> => {
    const problem = validate();
    if (problem) {
      setMsg({ kind: 'err', text: problem });
      return false;
    }
    setBusy(true);
    setMsg(null);
    try {
      const ids = rows.map((q) => q.id);
      const nextBank = cleanedBank(ids);
      if (dirty.bank || nextBank.length !== bank.length) {
        await putBank(nextBank);
        setBank(nextBank);
      }
      owned.current = new Set(ids);
      const pkg: GamePackage = { id: pkgId, name: name.trim(), moduleId: gameId, questionIds: ids, shuffle, updatedAt: Date.now() };
      const next = pkgList.some((p) => p.id === pkgId) ? pkgList.map((p) => (p.id === pkgId ? pkg : p)) : [...pkgList, pkg];
      await savePackages(next);
      savedList.current = next;
      if (isNew) nav(`${listPath}/${pkgId}`, { replace: true });
      setDirty({ bank: false, pkg: false });
      setMsg({ kind: 'ok', text: th.editor.saved });
      reload();
      return true;
    } catch (e) {
      setMsg({ kind: 'err', text: `${th.editor.saveFailed}${e instanceof Error ? e.message : ''}` });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    if (isDirty && !(await save())) return;
    saveSelection({ moduleId: gameId, packageId: pkgId });
    startOnReturn.set();
    nav('/admin');
  };

  const leave = () => {
    if ((dirty.bank || dirty.pkg) && confirm !== 'leave') {
      setConfirm('leave');
      return setMsg({ kind: 'err', text: th.games.leaveUnsaved });
    }
    nav(listPath);
  };

  const deletePackage = async () => {
    if (confirm !== 'deletePkg') return setConfirm('deletePkg');
    setBusy(true);
    try {
      // its questions go too, unless another package uses them
      owned.current = new Set([...owned.current, ...order]);
      const nextBank = cleanedBank([]);
      if (nextBank.length !== bank.length) await putBank(nextBank);
      await savePackages(pkgList.filter((p) => p.id !== pkgId));
      nav(listPath, { replace: true });
    } catch (e) {
      setMsg({ kind: 'err', text: `${th.editor.saveFailed}${e instanceof Error ? e.message : ''}` });
      setBusy(false);
    }
  };

  const exists = pkgList.some((p) => p.id === pkgId);
  const src = others.find((p) => p.id === source);
  const srcRows = src ? src.questionIds.map((id) => byId.get(id)).filter((q): q is BankQuestion => !!q) : [];

  return (
    <AdminPage
      title={title}
      {...banner}
      footer={
        <div className="relative w-full">
          {/* floats above the bar, so showing/hiding it never moves the page */}
          {msg && (
            <p role={msg.kind === 'err' ? 'alert' : 'status'} className={`pk-status ${msg.kind === 'err' ? 'is-err' : 'is-ok'}`}>{msg.text}</p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Button3D variant="alt" className="!min-h-12 !px-2 !text-base whitespace-nowrap" onClick={leave}>← {th.games.back}</Button3D>
            <Button3D variant="alt" className="relative !min-h-12 !px-2 !text-base whitespace-nowrap" disabled={busy || !isDirty} onClick={() => void save()} aria-label={dirty.bank || dirty.pkg ? `${th.editor.save} (${th.editor.unsaved})` : th.editor.save}>
              {th.editor.save}
              {(dirty.bank || dirty.pkg) && !busy && <span aria-hidden className="pk-unsaved-dot" />}
            </Button3D>
            <Button3D variant="orange" className="!min-h-12 !px-2 !text-base whitespace-nowrap" disabled={busy || rows.length === 0} onClick={() => void start()}>▶ {th.admin.start}</Button3D>
          </div>
        </div>
      }
    >
      <BlossomPanel title={th.games.info} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-bold text-[#8A4A1A]">{th.packages.name}</span>
          <input value={name} maxLength={40} autoFocus={isNew} onChange={(e) => { setName(e.target.value); touch({ pkg: true }); }} placeholder={th.packages.namePlaceholder} className="pk-name-input" />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 font-bold text-[#5A1A08]">
            <input type="checkbox" checked={shuffle} onChange={(e) => { setShuffle(e.target.checked); touch({ pkg: true }); }} className="size-5 accent-[#B3141C]" />
            {th.games.shuffleOption}
          </label>
          {exists && (
            <button type="button" className={`pk-tool is-danger ${confirm === 'deletePkg' ? 'is-armed' : ''}`} disabled={busy} onClick={() => { sfx.click(); void deletePackage(); }} onBlur={() => setConfirm(null)}>
              {confirm === 'deletePkg' ? th.editor.confirmDelete : th.games.deletePackage}
            </button>
          )}
        </div>
      </BlossomPanel>

      <BlossomPanel title={<><LayersIcon size={22} />{th.games.inPackage(rows.length)}</>} className="space-y-3">
        {rows.length === 0 && <p className="py-4 text-center font-semibold text-[#8A4A1A]">{th.games.noQuestions}</p>}
        <ol className="space-y-2">
          {rows.map((q, i) => {
            const editing = open.has(q.id);
            const bad = dirty.bank && !!def.problem(q);
            return (
              <li key={q.id} className={`pk-row pk-q ${bad ? 'is-bad' : ''}`}>
                <div className="flex items-start gap-2.5">
                  <span className="pk-qnum">{i + 1}</span>
                  <button type="button" className="pk-qtext min-w-0 flex-1 text-left" onClick={() => toggleOpen(q.id)} aria-expanded={editing}>
                    {q.prompt.trim() || <span className="opacity-60">{th.games.noPrompt}</span>}
                  </button>
                </div>
                <div className="pk-qbar">
                  {Thumb && <Thumb q={q} />}
                  <div className="pk-tools">
                    <button type="button" className="pk-tool" aria-label={th.editor.up} title={th.editor.up} disabled={i === 0} onClick={() => move(i, -1)}><Icon d={ICON.up} /></button>
                    <button type="button" className="pk-tool" aria-label={th.editor.down} title={th.editor.down} disabled={i === rows.length - 1} onClick={() => move(i, 1)}><Icon d={ICON.down} /></button>
                    <button type="button" className={`pk-tool ${editing ? 'is-on' : ''}`} aria-label={editing ? th.games.doneEdit : th.games.editQ} title={editing ? th.games.doneEdit : th.games.editQ} aria-expanded={editing} onClick={() => toggleOpen(q.id)}>
                      <Icon d={editing ? ICON.check : ICON.pencil} />
                    </button>
                    <button type="button" className="pk-tool is-danger" aria-label={th.games.removeFromPkg} title={th.games.removeFromPkg} onClick={() => remove(q.id)}>
                      <Icon d={ICON.trash} />
                    </button>
                  </div>
                </div>
                {editing && (
                  <div className="pk-details">
                    <Editor q={q} onChange={(p) => patch(q.id, p)} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="pk-new" disabled={bank.length >= MAX_BANK} onClick={addNew}>{th.games.newQuestion}</button>
          <button type="button" className="pk-new" disabled={others.length === 0} onClick={() => { sfx.click(); setShowSources((v) => !v); setSource(null); }} aria-expanded={showSources}>
            {showSources ? th.games.hideSources : th.games.fromPackage}
          </button>
        </div>
        {showSources && (
          <div className="space-y-2">
            {!src ? (
              <>
                <p className="text-center text-sm font-semibold text-[#8A4A1A]">{th.games.pickSource}</p>
                <ul className="space-y-2">
                  {others.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="pk-row pk-q flex w-full items-center gap-2 text-left" onClick={() => { sfx.click(); setSource(p.id); }}>
                        <span className="pk-qtext min-w-0 flex-1">{p.name}</span>
                        <span className="pk-meta shrink-0"><LayersIcon />{th.games.questionsN(p.questionIds.filter((id) => byId.has(id)).length)}</span>
                        <span aria-hidden className="text-xl">›</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button type="button" className="pk-tool" onClick={() => { sfx.click(); setSource(null); }} aria-label={th.games.back}>‹</button>
                  <span className="min-w-0 flex-1 truncate font-bold text-[#5A1A08]">{src.name}</span>
                  <button type="button" className="pk-use" disabled={srcRows.every((q) => copied.has(q.id))} onClick={() => copyIn(srcRows.map((q) => q.id))}>{th.games.addAll}</button>
                </div>
                <ul className="space-y-2">
                  {srcRows.map((q) => (
                    <li key={q.id} className="pk-row pk-q">
                      <div className="flex items-center gap-2">
                        {Thumb && <Thumb q={q} />}
                        <span className="pk-qtext min-w-0 flex-1">{q.prompt.trim() || <span className="opacity-60">{th.games.noPrompt}</span>}</span>
                        {copied.has(q.id) ? (
                          <span className="pk-chosen">{th.games.added}</span>
                        ) : (
                          <button type="button" className="pk-use" onClick={() => copyIn([q.id])}>{th.games.add}</button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </BlossomPanel>
    </AdminPage>
  );
}

const ICON = {
  up: 'M12 5v14M6 11l6-6 6 6',
  down: 'M12 19V5M6 13l6 6 6-6',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  check: 'M5 12.5l4.5 4.5L19 7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  x: 'M6 6l12 12M18 6 6 18',
};
function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
