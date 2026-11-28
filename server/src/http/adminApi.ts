import { randomBytes } from 'node:crypto';
import { rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { pinMatches } from '../auth';
import { questionSchema } from '../games/pickImage';
import { quizQuestionSchema } from '../games/quiz';
import { getDoc, publishUpload, setDoc, uploadUrlPrefix, type DocKey } from '../store/persist';
import { gameModules } from '../games';
import { loadPackages, savePackages } from '../packages';
import { packagesSchema, type GameInfo } from '@ng/shared';
import { buildReport, listReports, loadReport } from '../core/report';
import type { Room } from '../core/types';
import { UPLOADS_DIR } from '../paths';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // generous: uploads are shrunk right after (see shrinkUpload)
const MAX_QUESTIONS = 100;
// SVG is deliberately excluded: user-uploaded SVG served from our origin can carry script.
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

// ── brute-force guard on the PIN header ──
const FAIL_LIMIT = 10;
const FAIL_WINDOW_MS = 5 * 60_000;
const failures = new Map<string, { n: number; resetAt: number }>();

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip ?? 'unknown';
  const f = failures.get(ip);
  if (f && f.resetAt > Date.now() && f.n >= FAIL_LIMIT) return void res.status(429).json({ error: 'too_many_attempts' });
  const pin = req.header('x-admin-pin') ?? '';
  if (!pinMatches(pin)) {
    const cur = f && f.resetAt > Date.now() ? f : { n: 0, resetAt: Date.now() + FAIL_WINDOW_MS };
    cur.n++;
    failures.set(ip, cur);
    return void res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

/** Only images this server handed out: /uploads/… or, in Supabase mode, our own bucket. */
const isOwnImage = (src: string) => {
  const prefix = uploadUrlPrefix();
  return src.startsWith('/uploads/') || (!!prefix && src.startsWith(prefix) && !src.slice(prefix.length).includes('/'));
};

const questionsSchema = z
  .array(
    questionSchema.refine((q) => q.images.every((i) => isOwnImage(i.src)), {
      message: 'image src must be an image uploaded here',
    }),
  )
  .min(1)
  .max(MAX_QUESTIONS)
  .superRefine((qs, ctx) => {
    const seen = new Set<string>();
    qs.forEach((q, i) => {
      if (seen.has(q.id)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: `duplicate question id "${q.id}"` });
      seen.add(q.id);
    });
  });

const quizQuestionsSchema = z
  .array(quizQuestionSchema)
  .min(1)
  .max(MAX_QUESTIONS)
  .superRefine((qs, ctx) => {
    const seen = new Set<string>();
    qs.forEach((q, i) => {
      if (seen.has(q.id)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: `duplicate question id "${q.id}"` });
      seen.add(q.id);
    });
  });

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS_DIR,
    // Never trust the client's filename: random name, extension from the checked mime type.
    filename: (_req, file, cb) => cb(null, `${randomBytes(9).toString('hex')}${EXT_BY_MIME[file.mimetype]}`),
  }),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in EXT_BY_MIME),
}).single('image');

/**
 * Every phone downloads each question image at the same moment, so a 4 MB camera photo
 * becomes hundreds of MB on the venue Wi-Fi. Re-encode uploads as WebP no larger than
 * UPLOAD_MAX_PX (fixing EXIF rotation) and drop the original. GIFs are only checked, not
 * re-encoded (keeps the animation). Returns the served file name, or null when the bytes
 * aren't a decodable image (the file is removed): the mime type is the browser's claim only.
 */
const UPLOAD_MAX_PX = 1024;
async function shrinkUpload(file: string): Promise<string | null> {
  const parsed = path.parse(file);
  const tmp = path.join(parsed.dir, `.${parsed.name}.webp.tmp`);
  try {
    if (parsed.ext === '.gif') {
      await sharp(file).metadata();
      return parsed.base;
    }
    await sharp(file)
      .rotate()
      .resize({ width: UPLOAD_MAX_PX, height: UPLOAD_MAX_PX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(tmp);
  } catch {
    await Promise.all([unlink(file), unlink(tmp)].map((p) => p.catch(() => {})));
    return null;
  }
  const out = path.join(parsed.dir, `${parsed.name}.webp`);
  await rename(tmp, out); // replaces the original in place when it was already .webp
  if (out !== file) await unlink(file);
  return `${parsed.name}.webp`;
}

export function adminApi(getRoom: (code: string) => Room | undefined): Router {
  const r = Router();
  r.use('/api/admin', requireAdmin);

  // Question banks: read from memory, saved through the store (files or Supabase).
  const bank = (route: string, key: DocKey, schema: z.ZodTypeAny) => {
    r.get(route, (_req, res) => res.json(getDoc(key) ?? []));
    r.put(route, express.json({ limit: '1mb' }), async (req, res) => {
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return void res.status(400).json({
          error: 'invalid',
          issues: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }
      try {
        await setDoc(key, parsed.data);
        res.json({ ok: true, count: (parsed.data as unknown[]).length });
      } catch (e) {
        console.error(`Saving ${key} failed:`, e);
        res.status(500).json({ error: 'save_failed' });
      }
    });
  };
  bank('/api/admin/questions', 'game1-questions', questionsSchema);
  bank('/api/admin/quiz-questions', 'game2-questions', quizQuestionsSchema);

  // Games the server can run + saved packages (playlists of games) the host picks from before starting.
  r.get('/api/admin/games', (_req, res) => {
    const games: GameInfo[] = [...gameModules.values()].map((m) => ({ id: m.id, title: m.title, questions: m.listQuestions() }));
    res.json(games);
  });

  r.get('/api/admin/packages', (_req, res) => {
    res.json(loadPackages());
  });

  r.put('/api/admin/packages', express.json({ limit: '100kb' }), async (req, res) => {
    const parsed = packagesSchema.safeParse(req.body);
    if (!parsed.success) {
      return void res.status(400).json({ error: 'invalid', issues: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    const unknown = parsed.data.map((p) => p.moduleId).find((id) => !gameModules.has(id));
    if (unknown) return void res.status(400).json({ error: 'invalid', issues: [{ path: 'moduleId', message: `unknown game "${unknown}"` }] });
    try {
      await savePackages(parsed.data);
      res.json({ ok: true, count: parsed.data.length });
    } catch (e) {
      console.error('Saving packages failed:', e);
      res.status(500).json({ error: 'save_failed' });
    }
  });

  // Live report of a room (also works mid-game, covering the questions revealed so far).
  r.get('/api/admin/report/live/:code', (req, res) => {
    const room = getRoom(req.params.code);
    const report = room && buildReport(room);
    if (!report) return void res.status(404).json({ error: 'not_found' });
    res.json(report);
  });

  r.get('/api/admin/reports', async (_req, res) => {
    try {
      res.json(await listReports());
    } catch (e) {
      console.error('Listing reports failed:', e);
      res.status(500).json({ error: 'load_failed' });
    }
  });

  r.get('/api/admin/reports/:id', async (req, res) => {
    try {
      const report = await loadReport(req.params.id);
      if (!report) return void res.status(404).json({ error: 'not_found' });
      res.json(report);
    } catch (e) {
      console.error('Loading report failed:', e);
      res.status(500).json({ error: 'load_failed' });
    }
  });

  r.post('/api/admin/upload', (req, res) => {
    upload(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        return void res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code });
      }
      if (err) return void res.status(500).json({ error: 'upload_failed' });
      if (!req.file) return void res.status(415).json({ error: 'unsupported_type' });
      const file = req.file;
      shrinkUpload(file.path)
        .then(async (name) => {
          if (!name) return void res.status(415).json({ error: 'unsupported_type' });
          const type = name.endsWith('.gif') ? 'image/gif' : 'image/webp';
          res.json({ src: await publishUpload(path.join(path.dirname(file.path), name), type) });
        })
        .catch((e) => {
          console.error('Upload failed:', e);
          res.status(500).json({ error: 'upload_failed' });
        });
    });
  });

  return r;
}
