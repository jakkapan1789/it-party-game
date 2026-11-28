import { useState } from 'react';
import { th } from '../i18n/th';
import { adminHeaders } from '../lib/packages';
import type { BankDef, EditorProps } from './types';

interface Img { id: string; src: string }
export interface PickImageQ {
  id: string;
  prompt: string;
  images: [Img, Img];
  correctImageId: string;
  timeLimitSec: number;
  [k: string]: unknown;
}

const DEFAULT_TIME = 10;
const newId = () => `q${Math.random().toString(36).slice(2, 8)}`;
export const fieldCls = 'h-11 w-full rounded-xl border-[3px] border-ink bg-white px-3 text-lg outline-none focus:ring-4 focus:ring-[#FFE600]';

function normalize(raw: unknown): PickImageQ | null {
  const q = raw as Partial<PickImageQ> | null;
  if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.images) || q.images.length !== 2) return null;
  const imgs = q.images.map((i) => ({ id: String(i?.id ?? ''), src: String(i?.src ?? '') }));
  if (imgs.some((i) => !i.id || !i.src) || imgs[0].id === imgs[1].id) return null;
  const t = Number(q.timeLimitSec);
  return {
    id: typeof q.id === 'string' && q.id ? q.id : newId(),
    prompt: q.prompt,
    images: [imgs[0], imgs[1]],
    correctImageId: imgs.some((i) => i.id === q.correctImageId) ? String(q.correctImageId) : imgs[0].id,
    timeLimitSec: t > 0 && t <= 120 ? t : DEFAULT_TIME,
  };
}

function Editor({ q, onChange }: EditorProps<PickImageQ>) {
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState(false);

  const upload = async (ii: number, file: File) => {
    setBusy(ii);
    setErr(false);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const r = await fetch('/api/admin/upload', { method: 'POST', headers: adminHeaders(), body: fd });
      if (!r.ok) throw new Error(String(r.status));
      const { src } = (await r.json()) as { src: string };
      onChange({ images: q.images.map((im, k) => (k === ii ? { ...im, src } : im)) as [Img, Img] });
    } catch {
      setErr(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{th.editor.prompt}</span>
          <input value={q.prompt} onChange={(e) => onChange({ prompt: e.target.value })} placeholder={th.editor.promptPlaceholder} className={fieldCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{th.editor.timeLimit}</span>
          <input
            type="number"
            min={3}
            max={120}
            value={q.timeLimitSec}
            onChange={(e) => onChange({ timeLimitSec: Math.min(120, Math.max(3, Number(e.target.value) || DEFAULT_TIME)) })}
            className={`${fieldCls} text-center`}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {q.images.map((im, ii) => {
          const correct = q.correctImageId === im.id;
          return (
            <div key={im.id} className="space-y-2">
              <p className="text-sm font-semibold">{ii === 0 ? th.editor.imageA : th.editor.imageB}</p>
              <div className={`grid aspect-square place-items-center overflow-hidden rounded-xl border-[3px] bg-white ${correct ? 'border-go shadow-[0_0_0_3px_var(--color-go)]' : 'border-ink'}`}>
                {im.src ? <img src={im.src} alt="" className="size-full object-cover" /> : <span className="text-sm opacity-60">{th.editor.noImage}</span>}
              </div>
              <label className="block cursor-pointer rounded-lg border-[3px] border-ink bg-alt py-1.5 text-center font-semibold">
                {busy === ii ? th.editor.uploading : th.editor.upload}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  disabled={busy === ii}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void upload(ii, f);
                  }}
                />
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="radio" name={`correct-${q.id}`} checked={correct} onChange={() => onChange({ correctImageId: im.id })} className="size-5 accent-[#6BCB3C]" />
                {th.editor.isCorrect}
              </label>
            </div>
          );
        })}
      </div>
      {err && <p role="alert" className="text-sm font-semibold text-[#B3141C]">{th.editor.uploadFailed}</p>}
    </div>
  );
}

function Thumb({ q }: { q: PickImageQ }) {
  return (
    <span className="flex shrink-0 gap-1" aria-hidden>
      {q.images.map((im) => (
        <span key={im.id} className={`grid size-11 place-items-center overflow-hidden rounded-lg border-2 bg-white ${q.correctImageId === im.id ? 'border-go' : 'border-ink/40'}`}>
          {im.src ? <img src={im.src} alt="" className="size-full object-cover" loading="lazy" /> : <span className="text-xs opacity-50">?</span>}
        </span>
      ))}
    </span>
  );
}

export const pickImageBank: BankDef<PickImageQ> = {
  api: '/api/admin/questions',
  fileName: 'game1-questions.json',
  blank: () => ({ id: newId(), prompt: '', images: [{ id: 'a', src: '' }, { id: 'b', src: '' }], correctImageId: 'a', timeLimitSec: DEFAULT_TIME }),
  normalize,
  problem: (q) => (!q.prompt.trim() ? th.editor.needPrompt : q.images.some((i) => !i.src) ? th.editor.needImages : null),
  Editor,
  Thumb,
};
