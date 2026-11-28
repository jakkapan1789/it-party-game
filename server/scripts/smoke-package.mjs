// A saved package plays its own questions in its own order (not the bank's), skipping ids gone from the bank.
// Usage: PORT=3000 ADMIN_PIN=1234 node scripts/smoke-package.mjs   (needs a running server; restores packages.json)
import { io } from 'socket.io-client';

const url = `http://localhost:${process.env.PORT ?? 3000}`;
const PIN = process.env.ADMIN_PIN ?? '123456';
const H = { 'x-admin-pin': PIN, 'content-type': 'application/json' };
const once = (s, ev, ms = 6000) =>
  new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timeout waiting for ${ev}`)), ms);
    s.once(ev, (v) => (clearTimeout(t), res(v)));
  });
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!ok) fails++;
};

const bank = await (await fetch(`${url}/api/admin/questions`, { headers: H })).json();
const original = await (await fetch(`${url}/api/admin/packages`, { headers: H })).json();
const ids = bank.map((q) => q.id);
if (ids.length < 2) {
  console.log('SKIP  need at least 2 pickImage questions in the bank');
  process.exit(0);
}
const wanted = [ids[ids.length - 1], 'gone-from-bank', ids[0]]; // reversed ends + a stale id
const pkg = { id: 'smokepkg', name: 'smoke order', moduleId: 'pickImage', questionIds: wanted, shuffle: false };
const put = (list) => fetch(`${url}/api/admin/packages`, { method: 'PUT', headers: H, body: JSON.stringify(list) });

const admin = io(url, { transports: ['websocket'] });
try {
  check('package saved', (await put([...original, pkg])).status === 200);
  if (!admin.connected) await once(admin, 'connect'); // may already be up: the save above can take a while (Supabase)
  admin.emit('admin:auth', { pin: PIN });
  await once(admin, 'admin:authed');
  admin.emit('admin:createRoom');
  const { roomCode } = await once(admin, 'room:state');
  admin.on('error', (e) => console.log('      host error:', e.code, e.message ?? ''));
  const player = io(url, { transports: ['websocket'] }); // a game needs someone to play
  await once(player, 'connect');
  player.emit('player:join', { roomCode, nickname: 'ลำดับ', avatarId: 0 });
  await once(player, 'room:state');
  const q1 = once(admin, 'game:question');
  admin.emit('admin:start', { packageId: pkg.id });
  const q = await q1;
  check('first question is the package\'s first (not the bank\'s)', q.questionId === wanted[0], `${q.questionId}`);
  check('stale id skipped: total = 2', q.total === 2, `total=${q.total}`);
  admin.emit('admin:end');
  player.close();
} finally {
  check('packages restored', (await put(original)).status === 200);
  admin.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
