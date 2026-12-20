import { sharedStore } from './shared.mjs';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
export const token = () => randomBytes(24).toString('base64url');
export const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
export const same = (a, b) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
export const code = () => String(randomInt(100000, 1000000));
export class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function check(condition, status = 400, message = '입력값을 확인해 주세요.') {
  if (!condition) throw new Failure(status, message);
}
export const models = { text: 'gemini-3.1-flash-lite', live: 'gemini-live-1', code: 'gpt-5.4-mini' };
export const amounts = [2000, 5000, 4000, 4000];
export const quotas = [
  { newGoods: 2, usedGoods: 2 },
  { shop: 1, career: 1, chat: 3 },
  { build: 1, edit: 4 },
  { draft: 1, team: 2, compare: 1, revise: 2 },
];
// 예약 상한. 요율과 환산 기준을 재확인한 뒤에만 실운영을 활성화한다.
export const reserve = {
  newGoods: 50,
  usedGoods: 50,
  shop: 200,
  career: 200,
  chat: 28,
  build: 75,
  edit: 75,
  draft: 20,
  team: 100,
  compare: 75,
  revise: 25,
};
export const cost = (model, input, output) => {
  const [inRate, outRate] = model === models.code ? [0.75, 4.5] : model === models.live ? [3, 12] : [0.25, 1.5];
  return Math.ceil((input * inRate + output * outRate) * 0.0016);
};
const blank = () => ({ room: null, throttle: {}, admins: {} });
function finish(room) {
  room.status = 'ended';
  room.code = '';
  room.pending = [];
  room.seats = [];
  delete room.notes;
  delete room.nextLabel;
  room.epoch++;
  room.uncertain += room.held;
  room.held = 0;
}
export function expire(st, now) {
  const r = st.room;
  if (!r || r.status === 'ended') return;
  if (now >= r.ends) {
    finish(r);
    return;
  }
  r.pending = r.pending.filter((p) => p.until > now);
  for (const s of r.seats) if (s.job && s.job.deadline <= now) cancel(r, s);
}
export function cancel(room, s) {
  if (!s.job) return;
  room.held -= s.job.hold;
  room.uncertain += s.job.hold;
  s.status = 'error';
  delete s.job;
}
export function end(room) {
  finish(room);
}
export function createStore(env, { local = false, clock = Date.now } = {}) {
  let memory = blank();
  const url = env.STUDIO_REDIS_URL,
    key = env.STUDIO_REDIS_TOKEN;
  const shared = !local && !url && sharedStore(env);
  const configured = local || !!shared || Boolean(url?.startsWith('https://') && key);
  const prefix = 'agent-studio:v2:' + (env.VERCEL_ENV || 'class');
  // One short-lived Redis record. CAS covers admission, seat limits and class
  // budget together. Callbacks run synchronously and perform no external work.
  async function redis(...params) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw Error('store');
    const json = await response.json();
    if (json.error) throw Error('store');
    return json.result;
  }
  const script =
    "if (redis.call('get',KEYS[1]) or '')==ARGV[1] then redis.call('set',KEYS[1],ARGV[2],'PX',ARGV[3]);return 1 end;return 0";
  async function transaction(fn) {
    check(configured, 503, '수업 서버가 준비되지 않았습니다.');
    for (let i = 0; i < 32; i++) {
      const {raw,rev} = shared ? await shared.read() : {raw:local ? JSON.stringify(memory) : await redis('GET', prefix)};
      const state = raw ? JSON.parse(raw) : blank(),
        now = clock();
      expire(state, now);
      const value = fn(state, now);
      const updated = JSON.stringify(state);
      if (local) {
        memory = state;
        return value;
      }
      if ((raw || JSON.stringify(blank())) === updated) return value;
      const ttl = state.room && state.room.status !== 'ended' ? Math.max(100, state.room.ends - now) : 7200000;
      if (shared ? await shared.save(rev, updated, ttl) : await redis('EVAL', script, 1, prefix, raw || '', updated, ttl)) return value;
      await new Promise((resolve) => setTimeout(resolve, 12 + randomInt(45)));
    }
    throw new Failure(503, '다른 요청을 처리하고 있습니다. 잠시 후 확인하세요.');
  }
  return { configured, transaction };
}
export function recordAttempt(st, now, key, limit) {
  for (const [id, obj] of Object.entries(st.throttle)) if (obj.until <= now) delete st.throttle[id];
  const k = hash(key).slice(0, 24);
  if (!st.throttle[k] && Object.keys(st.throttle).length > 512) return false;
  const hit = (st.throttle[k] ??= { n: 0, until: now + 60000 });
  return ++hit.n <= limit;
}
