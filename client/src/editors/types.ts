import type { ComponentType } from 'react';

/** The fields every game's bank question has; the rest is game-specific and only its editor touches it. */
export interface BankQuestion {
  id: string;
  prompt: string;
  [k: string]: unknown;
}

export interface EditorProps<Q extends BankQuestion = BankQuestion> {
  q: Q;
  onChange: (patch: Partial<Q>) => void;
}

/** One game's question bank: where it is stored and how one question is made, checked, edited and previewed. */
export interface BankDef<Q extends BankQuestion = BankQuestion> {
  /** GET/PUT endpoint holding the whole bank as a JSON array. */
  api: string;
  /** File name for "download JSON". */
  fileName: string;
  blank: () => Q;
  /** Accepts the documented JSON shape (file import / server data); null for anything unusable. */
  normalize: (raw: unknown) => Q | null;
  /** What is missing before this question can be saved, or null. */
  problem: (q: Q) => string | null;
  Editor: ComponentType<EditorProps<Q>>;
  /** Small preview shown in the question list (optional). */
  Thumb?: ComponentType<{ q: Q }>;
}
