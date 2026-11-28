import { th } from '../i18n/th';
import type { BankDef, EditorProps } from './types';
import { fieldCls } from './pickImage';

interface Choice { id: string; text: string }
export interface QuizQ {
  id: string;
  prompt: string;
  choices: Choice[];
  correctChoiceId: string;
  timeLimitSec: number;
  [k: string]: unknown;
}

const DEFAULT_TIME = 15;
const rid = () => Math.random().toString(36).slice(2, 7);
const LETTERS = ['A', 'B', 'C', 'D'];

function normalize(raw: unknown): QuizQ | null {
  const q = raw as Partial<QuizQ> | null;
  if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 4) return null;
  const choices = q.choices.map((c) => ({ id: String(c?.id ?? '') || rid(), text: String(c?.text ?? '') }));
  if (new Set(choices.map((c) => c.id)).size !== choices.length) return null;
  const t = Number(q.timeLimitSec);
  return {
    id: typeof q.id === 'string' && q.id ? q.id : `z${rid()}`,
    prompt: q.prompt,
    choices,
    correctChoiceId: choices.some((c) => c.id === q.correctChoiceId) ? String(q.correctChoiceId) : choices[0].id,
    timeLimitSec: t > 0 && t <= 120 ? t : DEFAULT_TIME,
  };
}

function Editor({ q, onChange }: EditorProps<QuizQ>) {
  const setChoice = (ci: number, text: string) => onChange({ choices: q.choices.map((c, k) => (k === ci ? { ...c, text } : c)) });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{th.editor.prompt}</span>
          <input value={q.prompt} maxLength={160} onChange={(e) => onChange({ prompt: e.target.value })} placeholder={th.quizEditor.promptPlaceholder} className={fieldCls} />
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
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">{th.quizEditor.choices}</legend>
        {q.choices.map((c, ci) => (
          <div key={c.id} className="flex items-center gap-2">
            <input type="radio" name={`correct-${q.id}`} checked={q.correctChoiceId === c.id} onChange={() => onChange({ correctChoiceId: c.id })} className="size-6 shrink-0 accent-[#2E9B2E]" aria-label={th.editor.isCorrect} title={th.editor.isCorrect} />
            <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-cream font-display">{LETTERS[ci]}</span>
            <input value={c.text} maxLength={60} onChange={(e) => setChoice(ci, e.target.value)} placeholder={th.quizEditor.choicePlaceholder(LETTERS[ci])} className={fieldCls} />
            <button
              type="button"
              aria-label={th.editor.remove}
              disabled={q.choices.length <= 2}
              onClick={() => {
                const choices = q.choices.filter((_, k) => k !== ci);
                onChange({ choices, correctChoiceId: choices.some((x) => x.id === q.correctChoiceId) ? q.correctChoiceId : choices[0].id });
              }}
              className="size-10 shrink-0 rounded-lg border-[3px] border-ink bg-stop font-bold text-white disabled:opacity-40"
            >
              ✕
            </button>
          </div>
        ))}
        <p className="text-xs opacity-70">{th.quizEditor.correctHint}</p>
        <button type="button" disabled={q.choices.length >= 4} onClick={() => onChange({ choices: [...q.choices, { id: rid(), text: '' }] })} className="h-10 rounded-lg border-[3px] border-dashed border-ink/50 px-3 font-semibold disabled:opacity-40">
          {th.quizEditor.addChoice}
        </button>
      </fieldset>
    </div>
  );
}

/** Row preview: the right answer as a small green chip (or a hint that none is filled in yet). */
function Thumb({ q }: { q: QuizQ }) {
  const i = q.choices.findIndex((c) => c.id === q.correctChoiceId);
  const text = q.choices[i]?.text.trim();
  return (
    <span className="quiz-answer-chip" title={th.editor.isCorrect}>
      <b>{LETTERS[i] ?? '?'}</b>
      <span>{text || th.quizEditor.noAnswer}</span>
    </span>
  );
}

export const quizBank: BankDef<QuizQ> = {
  api: '/api/admin/quiz-questions',
  fileName: 'game2-questions.json',
  blank: () => {
    const choices = [0, 1, 2, 3].map(() => ({ id: rid(), text: '' }));
    return { id: `z${rid()}`, prompt: '', choices, correctChoiceId: choices[0].id, timeLimitSec: DEFAULT_TIME };
  },
  normalize,
  problem: (q) => (!q.prompt.trim() || q.choices.some((c) => !c.text.trim()) ? th.quizEditor.fillAll : null),
  Editor,
  Thumb,
};
