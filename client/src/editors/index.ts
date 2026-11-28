import { pickImageBank } from './pickImage';
import { quizBank } from './quiz';
import type { BankDef } from './types';

export type { BankDef, BankQuestion } from './types';

/** Question bank (storage + editor) per game id. */
export const BANKS: Record<string, BankDef> = {
  pickImage: pickImageBank as unknown as BankDef,
  quiz: quizBank as unknown as BankDef,
};
