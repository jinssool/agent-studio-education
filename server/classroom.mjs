import { board } from './board.mjs';
import {
  check,
  token,
  hash,
  code,
  same,
  amounts,
  quotas,
  reserve,
  cancel,
  end,
  recordAttempt,
  Failure,
  createStore,
} from './store.mjs';
import { runTask, validate } from './tasks.mjs';

const json = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    },
  });
const readCookie = (req, name) =>
  req.headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + '='))
    ?.slice(name.length + 1) || '';
const seatHash = (req) => hash(readCookie(req, 'studioSeat'));
const find = (r, key) => r?.seats.find((s) => s.session === key);
function member(r, key, active = true) {
  const s = find(r, key);
  check(s, 403, '좌석 승인이 필요하거나 수업이 끝났습니다.');
  if (active) check(r.status === 'active', 409, '현재 실습을 실행할 수 없습니다.');
  return s;
}
function validId(id) {
  check(typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id));
}
const integer = (n, min, max) => {
  check(Number.isInteger(n) && n >= min && n <= max);
  return n;
};
function clearOld(st, now) {
  for (const [k, end] of Object.entries(st.admins)) if (end <= now) delete st.admins[k];
}
function coach(st, req, now) {
  check(st.admins[hash(readCookie(req, 'studioTeacher'))] > now, 401, '강사 로그인이 필요합니다.');
}
export function classroom(
  env,
  {
    local = false,
    demo = false,
    clock = Date.now,
    perform = runTask,
    store = createStore(env, { local, clock }),
  } = {},
) {
  check(!demo || (local && !env.VERCEL));
  const pass = demo ? 'studio-demo' : env.STUDIO_TEACHER_PASSWORD;
  const usable = store.configured && Boolean(pass?.length >= 16 || demo);
  // Practice uses the same teacher, admission and expiry checks as a paid class.
  const practice = env.STUDIO_PRACTICE_ENABLED === '1' && usable;
  const paid = !practice && env.STUDIO_ENABLE_AI === '1' && usable;
  const ready = ['GEMINI', 'GEMINI', 'OPENAI', 'GEMINI'].map(
    (p) => demo || practice || Boolean(paid && env[p + '_API_KEY']),
  );
  const tx = store.transaction;
  const active = new Map();
  function publicRoom(room, now) {
    if (!room) return { now, demo, practice, ready, room: null };
    const { id, code, week, status, ends, capacity, budget, spent, held, uncertain, pending, seats, usage } =
      room;
    return {
      now,
      demo,
      practice,
      ready,
      room: {
        id,
        code,
        week,
        status,
        ends,
        capacity,
        budget,
        spent,
        held: held + uncertain,
        uncertain,
        usage,
        pending: pending.map(({ request }) => ({ request })),
        seats: seats.map(({ seat, status, remaining }) => ({ seat, status, remaining })),
      },
    };
  }
  function student(room, key, now, hadCookie) {
    const base = { now, demo, practice, status: 'closed' };
    if (!room || room.status === 'ended') return { ...base, status: hadCookie ? 'ended' : 'closed' };
    const { week, ends, status } = room;
    const s = find(room, key);
    if (s)
      return {
        ...base,
        status,
        week,
        ends,
        seat: s.seat,
        remaining: s.remaining,
        lastId: s.last?.id,
        lastKind: s.last?.kind,
        voiceAvailable: !practice && week === 2 && ready[1],
      };
    const p = room.pending.find((p) => p.session === key);
    if (p) return { ...base, status: 'waiting', request: p.request, week, ends };
    return { ...base, status: status === 'active' ? 'open' : 'closed', week };
  }
  async function begin(req, id, kind, input, voice = false) {
    validId(id);
    check(typeof kind === 'string' && Object.hasOwn(reserve, kind));
    check(!(practice && voice), 403, '연습 수업에서는 음성을 전송하지 않습니다.');
    check(voice === (kind === 'shop' || kind === 'career'));
    const key = seatHash(req),
      hold = reserve[kind];
    return tx(({ room: r }, now) => {
      const s = member(r, key);
      check(
        !!r.practice === practice && ready[r.week - 1] && Object.hasOwn(s.remaining, kind),
        403,
        '현재 주차에서 허용되지 않은 작업입니다.',
      );
      if (s.last?.id === id) return { cached: s.last };
      if (s.job?.id === id) return { pending: true };
      check(!s.ids.includes(id), 409, '이미 처리한 작업입니다. 최신 결과를 확인하세요.');
      check(!s.job, 409, '진행 중인 작업이 있습니다.');
      if (!voice) validate(kind, input);
      check(s.remaining[kind] > 0, 429, '좌석 사용량을 모두 썼습니다.');
      check(
        r.spent + r.held + r.uncertain + hold <= r.budget,
        429,
        '수업 예산이 부족합니다. 강사에게 확인해 주세요.',
      );
      check(r.ends - now >= (voice ? 120000 : 2000), 409, '수업 종료까지 남은 시간이 부족합니다.');
      if (voice)
        check(
          r.seats.filter((x) => x.job?.voice).length < 5,
          429,
          '다섯 명이 통화 중입니다. 다음 차례에 연결하세요.',
        );
      s.ids.push(id);
      s.remaining[kind]--;
      r.held += hold;
      s.status = 'busy';
      delete s.last;
      const job = {
        id,
        kind,
        voice,
        hold,
        deadline: Math.min(r.ends, now + (voice ? 120000 : 85000)),
        epoch: r.epoch,
        room: r.id,
      };
      s.job = job;
      return { ...job, key };
    });
  }
  async function assertLive(job) {
    return tx(({ room: r }) => {
      const s = member(r, job.key);
      check(s.job?.id === job.id && r.epoch === job.epoch && job.room === r.id, 409, '작업이 중지됐습니다.');
      return true;
    });
  }
  async function finish(job, payload, usage, unclear = false) {
    return tx(({ room: r }) => {
      const s = member(r, job.key);
      check(s.job?.id === job.id && job.room === r.id && r.epoch === job.epoch, 409, '종료된 작업입니다.');
      const sum = usage.reduce((n, u) => n + u.cost, 0);
      r.held -= job.hold;
      r.spent += sum;
      if (unclear) r.uncertain += Math.max(0, job.hold - sum);
      for (const u of usage) {
        const part = (r.usage[u.model] ??= { calls: 0, input: 0, output: 0, seconds: 0 });
        part.calls++;
        part.input += u.input;
        part.output += u.output;
        part.seconds += u.seconds || 0;
      }
      s.log.push({ id: job.id, kind: job.kind, usage, pending: unclear, failed: !payload });
      delete s.job;
      s.status = payload ? 'done' : 'error';
      if (!payload) return;
      s.last = { id: job.id, kind: job.kind, ...payload, remaining: s.remaining };
      return s.last;
    });
  }
  async function execute(req, body) {
    const { id, kind, input } = body;
    const job = await begin(req, id, kind, input);
    if (job.cached) return json(job.cached);
    if (job.pending) return json({ id, status: 'busy' }, 202);
    const ctrl = new AbortController(),
      usage = [];
    active.set(job.key, ctrl);
    let polling = false;
    const poll = setInterval(async () => {
      if (polling) return;
      polling = true;
      try {
        await assertLive(job);
      } catch {
        ctrl.abort();
      } finally {
        polling = false;
      }
    }, 1200);
    const timer = setTimeout(() => ctrl.abort(), Math.max(1, job.deadline - clock() - 300));
    const signal = AbortSignal.any([req.signal, ctrl.signal]);
    try {
      let projected = 0;
      const ctx = {
        demo: practice || demo,
        env,
        signal,
        usage,
        before: async (ceiling = 0) => {
          await assertLive(job);
          check(!signal.aborted && clock() < job.deadline, 409, '실행이 중단됐습니다.');
          projected += ceiling;
          check(
            projected <= job.hold && usage.reduce((n, u) => n + u.cost, 0) < job.hold,
            429,
            '작업 예산에 도달했습니다.',
          );
        },
      };
      const payload = await perform(kind, input, ctx);
      if (signal.aborted) throw new Failure(409, '실행이 중단됐습니다.');
      return json(await finish(job, payload, usage, Boolean(ctx.incomplete)));
    } catch (error) {
      ctrl.abort();
      await finish(job, null, usage, !(practice || demo)).catch(() => {});
      throw error instanceof Failure
        ? error
        : new Failure(
            502,
            '모델 응답을 확인하지 못했습니다. 자동으로 재요청하지 않습니다. 강사에게 알려 주세요.',
          );
    } finally {
      clearInterval(poll);
      clearTimeout(timer);
      if (active.get(job.key) === ctrl) active.delete(job.key);
    }
  }
  async function handle(req, ip = 'local') {
    try {
      const url = new URL(req.url),
        path = url.pathname.split('/agent-studio/api/')[1];
      const { method } = req;
      const sec = url.protocol === 'https:' || !local ? '; Secure' : '';
      const cookie = (name, value) =>
        name +
        '=' +
        value +
        '; Path=/agent-studio/api; HttpOnly; SameSite=Strict; Max-Age=' +
        (value ? '7200' : '0') +
        sec;
      const session = readCookie(req, 'studioSeat'),
        key = hash(session);
      if (method === 'GET' && path === 'join' && !usable)
        return json({ status: 'closed', demo: false, now: clock() });
      if (method === 'GET' && path === 'classes' && !usable)
        return json({ error: '강사 로그인이 필요합니다.' }, 401);
      check(usable, 503, '강사 전용 운영 설정이 필요합니다.');
      let b = {};
      if (method !== 'GET') {
        check(req.headers.get('origin') === url.origin, 403, '실습실 주소에서 다시 시도하세요.');
        check(req.headers.get('content-type')?.split(';')[0] === 'application/json', 415);
        const raw = await req.text();
        check(raw.length < 24000, 413);
        try {
          b = JSON.parse(raw);
        } catch {
          throw new Failure(400, '요청 형식 오류');
        }
        check(!!b && typeof b === 'object' && !Array.isArray(b));
      }
      if (path === 'board' || path === 'teacher/board') {
        return json(await tx((st, now) => {
          const teacher = path === 'teacher/board';
          if (teacher) coach(st, req, now);
          else member(st.room, key);
          return board(st, now, { teacher, key, method, data: b });
        }));
      }
      if (path === 'login' && method === 'POST') {
        check(
          await tx((st, now) => recordAttempt(st, now, 'login:' + ip, 8)),
          429,
          '잠시 뒤 다시 시도하세요.',
        );
        check(typeof b.password === 'string' && same(pass, b.password), 401, '강사 암호를 확인하세요.');
        const auth = token();
        return json(
          await tx((st, now) => {
            clearOld(st, now);
            st.admins[hash(auth)] = now + 7200000;
            return publicRoom(st.room, now);
          }),
          200,
          cookie('studioTeacher', auth),
        );
      }
      if (path === 'logout' && method === 'POST') {
        await tx((st) => {
          delete st.admins[hash(readCookie(req, 'studioTeacher'))];
        });
        return json({}, 200, cookie('studioTeacher', ''));
      }
      if (path === 'classes' || path?.startsWith('classes/')) {
        const result = await tx((st, now) => {
          coach(st, req, now);
          const r = st.room;
          if (method === 'GET' && path === 'classes') return publicRoom(r, now);
          if (method === 'POST' && path === 'classes') {
            check(!r || r.status === 'ended', 409, '기존 수업을 먼저 종료하세요.');
            const week = integer(b.week, 1, 4);
            check(ready[week - 1], 409, '선택한 모델이 준비되지 않았습니다.');
            st.room = {
              id: token(),
              practice,
              code: code(),
              week,
              capacity: integer(b.capacity, 1, 10),
              ends: now + integer(b.minutes, 1, 90) * 60000,
              epoch: 0,
              status: 'active',
              budget: integer(b.budget, 1, amounts[week - 1] + 5000),
              held: 0,
              spent: 0,
              uncertain: 0,
              seats: [],
              pending: [],
              usage: {},
            };
            return publicRoom(st.room, now);
          }
          check(
            method === 'PATCH' && r && path === 'classes/' + r.id && r.status !== 'ended',
            409,
            '수업 상태를 확인하세요.',
          );
          const s = r.seats.find((x) => x.seat === b.seat);
          switch (b.action) {
            case 'approve':
            case 'reject': {
              const p = r.pending.find((x) => x.request === b.request);
              check(p && r.status === 'active', 409, '대기 요청을 다시 확인하세요.');
              r.pending = r.pending.filter((x) => x !== p);
              if (b.action === 'reject') break;
              const empty = r.seats.find((t) => t.status === 'released');
              if (empty) {
                empty.session = p.session;
                empty.status = 'idle';
              } else {
                check(r.seats.length < r.capacity, 409);
                r.seats.push({
                  seat: r.seats.length + 1,
                  session: p.session,
                  remaining: practice && r.week === 2 ? { chat: quotas[1].chat } : { ...quotas[r.week - 1] },
                  status: 'idle',
                  ids: [],
                  log: [],
                });
              }
              break;
            }
            case 'release':
              check(s);
              cancel(r, s);
              if (r.notes) r.notes = r.notes.filter((note) => note.owner !== s.session);
              s.session = null;
              s.status = 'released';
              delete s.last;
              break;
            case 'extend':
              check(s && Object.hasOwn(s.remaining, b.kind));
              check(
                r.spent + r.uncertain + r.held + reserve[b.kind] <= r.budget,
                429,
                '남은 예산이 부족합니다.',
              );
              s.remaining[b.kind]++;
              break;
            case 'pause':
              r.status = 'paused';
              r.epoch++;
              r.seats.forEach((x) => cancel(r, x));
              break;
            case 'resume':
              r.status = 'active';
              break;
            case 'end':
              end(r);
              break;
            default:
              throw new Failure(400, '지원하지 않는 조작입니다.');
          }
          return publicRoom(r, now);
        });
        if (['pause', 'end'].includes(b.action)) for (const ctrl of active.values()) ctrl.abort();
        return json(result);
      }
      if (path === 'join' && method === 'GET')
        return json(await tx(({ room }, now) => student(room, key, now, Boolean(session))));
      if (path === 'join' && method === 'POST') {
        check(
          await tx((st, now) => recordAttempt(st, now, 'join:' + ip, 45)),
          429,
          '잠시 후 다시 신청하세요.',
        );
        const fresh = token(),
          digest = hash(fresh);
        const state = await tx(({ room: r }, now) => {
          check(r?.status === 'active' && same(r.code, b.code), 403, '수업 코드와 개설 상태를 확인하세요.');
          if (find(r, key) || r.pending.some((p) => p.session === key)) return null;
          check(
            r.pending.length + r.seats.filter((s) => s.session).length < r.capacity,
            409,
            '현재 빈 좌석이 없습니다.',
          );
          let request;
          do request = code().slice(-4);
          while (r.pending.some((p) => p.request === request));
          r.pending.push({ session: digest, request, until: now + 300000 });
          return student(r, digest, now, true);
        });
        return state
          ? json(state, 200, cookie('studioSeat', fresh))
          : json(await tx(({ room }, now) => student(room, key, now, true)));
      }
      if (path === 'runs' && method === 'POST') return await execute(req, b);
      const match = path?.match(/^runs\/([a-zA-Z0-9_-]{8,64})(\/stop)?$/);
      if (match) {
        const data = await tx(({ room: r }) => {
          const s = member(r, key),
            id = match[1];
          if (match[2] && method === 'POST' && s.job?.id === id) {
            cancel(r, s);
            return { stopped: true };
          }
          if (method === 'GET' && !match[2]) {
            if (s.last?.id === id) return s.last;
            if (s.job?.id === id) return { id, status: 'busy' };
          }
          throw new Failure(404, '조회할 작업이 없습니다.');
        });
        if (data.stopped) active.get(key)?.abort();
        return json(data);
      }
      throw new Failure(404, '존재하지 않는 경로입니다.');
    } catch (e) {
      return e instanceof Failure
        ? json({ error: e.message }, e.status)
        : json({ error: '수업 서버에 연결하지 못했습니다.' }, 503);
    }
  }
  return { handle, begin, assertLive, finish, env, demo, clock, usable, tx };
}
