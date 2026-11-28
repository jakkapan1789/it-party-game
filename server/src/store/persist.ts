import { readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameReport } from '@ng/shared';
import { DATA_DIR, ROOT } from '../paths';

/**
 * Where the editable content lives: question banks, packages, game reports and uploaded images.
 *
 * - No SUPABASE_URL: plain files under DATA_DIR / UPLOADS_DIR (local dev, or a host with a disk).
 * - SUPABASE_URL + SUPABASE_SERVICE_KEY: a `docs` + `reports` table and a public `uploads` bucket
 *   (see server/supabase/schema.sql), so edits survive restarts on hosts with throwaway disks.
 *
 * The documents are read once at boot into memory and written through on save. That keeps every
 * read synchronous and off the network (the game reads them when it starts), which is safe because
 * only one server instance runs and it is the only writer.
 */

export type DocKey = 'game1-questions' | 'game2-questions' | 'packages';
const DOC_KEYS: DocKey[] = ['game1-questions', 'game2-questions', 'packages'];
/** The files that ship in the repo: the starting content when the database is still empty. */
const SEED_DIR = path.join(ROOT, 'server/data');
const BUCKET = 'uploads';

const cache = new Map<DocKey, unknown>();
let db: SupabaseClient | null = null;
let projectUrl = '';

/** Accept what people paste from the dashboard ("…supabase.co/rest/v1/", trailing slash): keep only the origin. */
function supabaseOrigin(raw: string): string {
  try {
    return new URL(raw.trim()).origin;
  } catch {
    throw new Error(`SUPABASE_URL is not a URL: expected https://<project>.supabase.co`);
  }
}

export const storageName = () => (db ? 'supabase' : 'files');

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
};
const atomicWrite = async (file: string, text: string) => {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}-${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, file);
};

/** Pick the backend and load every document. Call once before the server starts listening. */
export async function initStore() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    for (const k of DOC_KEYS) cache.set(k, readJson(path.join(DATA_DIR, `${k}.json`)));
    return;
  }
  projectUrl = supabaseOrigin(url);
  db = createClient(projectUrl, key.trim(), { auth: { persistSession: false, autoRefreshToken: false } });

  // a paused/just-woken project can take a moment: retry before giving up
  let rows: { key: string; value: unknown }[] | null = null;
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await db.from('docs').select('key, value');
    if (!error) {
      rows = data;
      break;
    }
    if (attempt >= 5) {
      throw new Error(
        `Supabase: cannot read table "docs" (${error.message}). Check SUPABASE_URL / SUPABASE_SERVICE_KEY, ` +
          'that the project is not paused, and that server/supabase/schema.sql was run.',
      );
    }
    console.warn(`Supabase not ready (${error.message}), retrying…`);
    await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  const found = new Map(rows!.map((r) => [r.key, r.value]));
  for (const k of DOC_KEYS) {
    if (found.has(k)) cache.set(k, found.get(k));
    else {
      // first boot against an empty database: copy in the content that ships with the repo
      const seed = readJson(path.join(SEED_DIR, `${k}.json`));
      if (seed !== undefined) await setDoc(k, seed);
    }
  }
  const { error } = await db.storage.createBucket(BUCKET, { public: true });
  if (error && !/exist/i.test(error.message)) console.warn(`Supabase: could not create bucket "${BUCKET}": ${error.message}`);
}

/** The current value (undefined when there is none yet). Synchronous: served from memory. */
export function getDoc(key: DocKey): unknown {
  return cache.get(key);
}

/** Persist, then update memory, so a failed write leaves what the game uses unchanged. */
export async function setDoc(key: DocKey, value: unknown) {
  if (db) {
    const { error } = await db.from('docs').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw new Error(`Supabase: ${error.message}`);
  } else {
    await atomicWrite(path.join(DATA_DIR, `${key}.json`), JSON.stringify(value, null, 2));
  }
  cache.set(key, value);
}

// ── reports ──

const REPORTS_DIR = path.join(DATA_DIR, 'reports');

export async function putReport(report: GameReport) {
  if (db) {
    const { error } = await db.from('reports').upsert({ id: report.id, started_at: report.startedAt, data: report, updated_at: new Date().toISOString() });
    if (error) throw new Error(`Supabase: ${error.message}`);
  } else {
    await atomicWrite(path.join(REPORTS_DIR, `${report.id}.json`), JSON.stringify(report));
  }
}

/** `id` must already be validated by the caller (it is also a file name). */
export async function getReport(id: string): Promise<GameReport | undefined> {
  if (db) {
    const { data, error } = await db.from('reports').select('data').eq('id', id).maybeSingle();
    if (error) throw new Error(`Supabase: ${error.message}`);
    return (data?.data as GameReport | undefined) ?? undefined;
  }
  try {
    return JSON.parse(await readFile(path.join(REPORTS_DIR, `${id}.json`), 'utf8')) as GameReport;
  } catch {
    return undefined;
  }
}

export async function allReports(): Promise<GameReport[]> {
  if (db) {
    const { data, error } = await db.from('reports').select('data').order('started_at', { ascending: false }).limit(500);
    if (error) throw new Error(`Supabase: ${error.message}`);
    return (data ?? []).map((r) => r.data as GameReport);
  }
  let files: string[];
  try {
    files = await readdir(REPORTS_DIR);
  } catch {
    return [];
  }
  const out: GameReport[] = [];
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    try {
      out.push(JSON.parse(await readFile(path.join(REPORTS_DIR, f), 'utf8')) as GameReport);
    } catch {
      /* half-written or foreign file: skip */
    }
  }
  return out;
}

// ── uploaded images ──

/** Public URL prefix uploads get in Supabase mode (null when uploads are served from /uploads/). */
export function uploadUrlPrefix(): string | null {
  return db ? `${projectUrl}/storage/v1/object/public/${BUCKET}/` : null;
}

/**
 * Make a finished upload (already in UPLOADS_DIR under its random name) public and return its `src`.
 * Supabase mode moves it to the bucket (cached for a year: names are never reused) and deletes the local copy.
 */
export async function publishUpload(file: string, contentType: string): Promise<string> {
  const name = path.basename(file);
  if (!db) return `/uploads/${name}`;
  const body = await readFile(file);
  const { error } = await db.storage.from(BUCKET).upload(name, body, { contentType, cacheControl: '31536000', upsert: false });
  await unlink(file).catch(() => {});
  if (error) throw new Error(`Supabase storage: ${error.message}`);
  return `${uploadUrlPrefix()}${name}`;
}
