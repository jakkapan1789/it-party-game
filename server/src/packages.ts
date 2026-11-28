import { packagesSchema, type GamePackage } from '@ng/shared';
import { getDoc, setDoc } from './store/persist';

/** The saved packages (in memory, see store/persist). A missing/old-format value counts as "no packages". */
export function loadPackages(): GamePackage[] {
  const raw = getDoc('packages');
  if (raw === undefined) return [];
  const parsed = packagesSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  console.error('saved packages are not in the current format, ignoring them:', parsed.error.issues[0]);
  return [];
}

export async function savePackages(list: GamePackage[]) {
  await setDoc('packages', list);
}
