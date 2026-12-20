import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { classroom } from '../server/classroom.mjs';
import { amounts, createStore } from '../server/store.mjs';
const origin = 'http://127.0.0.1:8765';
function client(app) {
  let session = '';
  function request(path, payload, method = payload ? 'POST' : 'GET') {
    return new Request(origin + '/agent-studio/api/' + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie: session, origin },
      body: payload ? JSON.stringify(payload) : undefined,
    });
  }
  async function send(...args) {
    const response = await app.handle(request(...args));
    if (response.headers.get('Set-Cookie')) session = response.headers.get('Set-Cookie').split(';')[0];
    return { status: response.status, data: await response.json() };
  }
  return { send, request };
}
async function create(week = 1, options = {}, extra = {}) {
  let now = Date.now();
  const app = classroom({}, { demo: true, local: true, clock: () => now, ...options }),
    teacher = client(app);
  assert.equal((await teacher.send('login', { password: 'studio-demo' })).status, 200);
  const {
    data: { room },
  } = await teacher.send('classes', { week, budget: amounts[week - 1], minutes: 90, capacity: 10, ...extra });
  const control = (action, value = {}) => teacher.send('classes/' + room.id, { action, ...value }, 'PATCH');
  async function join() {
    const seat = client(app),
      j = await seat.send('join', { code: room.code });
    assert.equal(j.status, 200);
    assert.equal(j.data.status, 'waiting');
    assert.equal((await control('approve', { request: j.data.request })).status, 200);
    return seat;
  }
  return {
    app,
    teacher,
    room,
    join,
    control,
    tick: (n) => {
      now += n;
    },
  };
}
const shopping = (kind = 'newGoods') => ({
  id: randomUUID(),
  kind,
  input: {
    category: 'maker',
    prompt: '세척하기 쉬운 두유제조기',
    budget: 100000,
    member: false,
    region: '전체',
  },
});
test('미설정 서버는 닫힘, 운영 환경에서 모의 서버 기동 차단', async () => {
  const app = classroom({});
  assert.equal((await client(app).send('join')).data.status, 'closed');
  assert.equal((await client(app).send('login', { password: 'studio-demo' })).status, 503);
  assert.throws(() => classroom({ VERCEL: '1' }, { demo: true, local: true }));
});
test('강사 전용 경로, 다른 출처와 승인 전 실행 차단', async () => {
  const { app, room } = await create(),
    c = client(app);
  assert.equal((await c.send('classes')).status, 401);
  const req = c.request('join', { code: room.code });
  req.headers.set('origin', 'https://example.org');
  assert.equal((await app.handle(req)).status, 403);
  await c.send('join', { code: room.code });
  assert.equal((await c.send('runs', shopping())).status, 403);
});
test('10개 독립 세션 동시 실행, 11번째 차단 및 다른 좌석 비공개', async () => {
  const { app, room, join, teacher } = await create();
  const people = await Promise.all(Array.from({ length: 10 }, () => join()));
  assert.equal((await client(app).send('join', { code: room.code })).status, 409);
  const calls = people.map(() => shopping('usedGoods'));
  const responses = await Promise.all(people.map((s, i) => s.send('runs', calls[i])));
  assert.ok(
    responses.every((r) => r.status === 200 && r.data.result.items.length === 4 && r.data.result.pick === 'U2'),
  );
  assert.equal((await people[0].send('runs/' + calls[1].id)).status, 404);
  assert.equal((await people[0].send('runs/' + calls[0].id)).status, 200);
  const status = (await teacher.send('classes')).data.room;
  assert.equal(status.seats.length, 10);
  assert.ok(!JSON.stringify(status).includes('담백 M'));
  assert.equal(status.held, 0);
});
test('중복 요청은 최신 결과 재사용, 잔여 1회 동시 경합은 1건만 실행', async () => {
  const { join } = await create(),
    s = await join(),
    a = shopping(),
    b = shopping();
  assert.equal((await s.send('runs', shopping())).status, 200);
  const results = await Promise.all([s.send('runs', a), s.send('runs', b)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual((await s.send('runs', a)).data, results[0].data);
  assert.equal((await s.send('runs', b)).status, 429);
  assert.equal((await s.send('join')).data.remaining.newGoods, 0);
});
test('잔량 추가, 기기 교체 시 원래 사용량 유지 및 해제된 세션 차단', async () => {
  const { join, control } = await create(),
    s = await join();
  await s.send('runs', shopping());
  await s.send('runs', shopping());
  await control('release', { seat: 1 });
  const t = await join();
  assert.equal((await s.send('runs', shopping())).status, 403);
  assert.equal((await t.send('join')).data.remaining.newGoods, 0);
  await control('extend', { seat: 1, kind: 'newGoods' });
  assert.equal((await t.send('runs', shopping())).status, 200);
});
test('정지와 재개는 만료 시각을 바꾸지 않고 종료 시 좌석 자료 폐기', async () => {
  const { join, control, room, app } = await create(),
    s = await join();
  await control('pause');
  assert.equal((await s.send('runs', shopping())).status, 409);
  assert.equal((await control('resume')).data.room.ends, room.ends);
  const a = shopping();
  await s.send('runs', a);
  await control('end');
  assert.equal((await s.send('runs/' + a.id)).status, 403);
  assert.equal((await s.send('runs', shopping())).status, 403);
  const r = await app.tx((st) => st.room);
  assert.deepEqual(r.seats, []);
  assert.deepEqual(r.pending, []);
  assert.equal(r.code, '');
});
test('90분 만료와 남은 시간 2분 미만 통화 시작 차단', async () => {
  const { join, tick, app } = await create(2),
    s = await join();
  tick(89 * 60000);
  await assert.rejects(app.begin(s.request('voice'), randomUUID(), 'shop', {}, true), { status: 409 });
  tick(60000);
  assert.equal((await s.send('join')).data.status, 'ended');
  assert.equal((await s.send('runs', shopping())).status, 403);
});
test('허용되지 않은 주차, 과도한 입력 및 예산 초과 차단', async () => {
  const { join } = await create(1, {}, { budget: 15 }),
    s = await join();
  assert.equal((await s.send('runs', { ...shopping(), kind: 'team' })).status, 403);
  assert.equal(
    (await s.send('runs', { ...shopping(), input: { ...shopping().input, budget: -1000 } })).status,
    400,
  );
  assert.equal((await s.send('runs', shopping())).status, 429);
  assert.equal((await s.send('join')).data.remaining.newGoods, 2);
});
test('통화 5개 한도, 정지 시 진행 작업 권한 폐기', async () => {
  const { join, control, app } = await create(2);
  const ss = await Promise.all(Array.from({ length: 6 }, join));
  const start = (s) => app.begin(s.request('voice'), randomUUID(), 'shop', {}, true);
  const jobs = await Promise.all(ss.slice(0, 5).map(start));
  await assert.rejects(start(ss[5]), { status: 429 });
  await control('pause');
  await control('resume');
  await assert.rejects(app.assertLive(jobs[0]));
  assert.equal((await start(ss[5])).kind, 'shop');
});
test('다른 서버 인스턴스 사이에서 마지막 예산 동시 확보 방지 · 모의 Redis CAS', async (t) => {
  let value = null;
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const args = JSON.parse(body);
    await new Promise((r) => setTimeout(r, 1));
    if (args[0] === 'GET') return Response.json({ result: value });
    assert.equal(args[0], 'EVAL');
    if (args[4] !== value && !(value === null && args[4] === '')) return Response.json({ result: 0 });
    value = args[5];
    return Response.json({ result: 1 });
  });
  const env = { STUDIO_REDIS_URL: 'https://local.invalid', STUDIO_REDIS_TOKEN: 'test' };
  const left = createStore(env),
    right = createStore(env);
  await left.transaction((s) => {
    s.left = 1;
  });
  const results = await Promise.all(
    [left, right].map((x) => x.transaction((s) => (s.left > 0 ? (s.left--, true) : false))),
  );
  assert.equal(results.filter(Boolean).length, 1);
});

test('후기는 같은 수업에서만 읽히고 좌석 양도와 수업 종료 시 삭제된다', async () => {
  const { app, teacher, join, control } = await create();
  const a = await join(), b = await join(), blank = client(app);
  assert.equal((await blank.send('board')).status,403);
  assert.equal((await a.send('teacher/board')).status,401);
  const {room} = (await a.send('board')).data;
  assert.equal((await a.send('board',{room,text:'   '})).status,400);
  assert.equal((await a.send('board',{room,text:'010-0000-0000'})).status,400);
  assert.equal((await a.send('board',{room,text:'가격보다 상태'})).status,200);
  const n = (await b.send('board')).data.notes[0];
  assert.deepEqual(Object.keys(n).sort(),['id','label','mine','text']);
  assert.equal(n.mine,false);
  assert.equal((await b.send('board',{room,id:n.id},'PATCH')).status,403);
  assert.equal((await a.send('board',{room,text:'제품 상태'})).data.notes.length,1);
  assert.equal((await teacher.send('teacher/board')).data.notes[0].text,'제품 상태');
  await control('pause');
  assert.equal((await a.send('board')).status,409);
  await control('resume');
  assert.equal((await teacher.send('teacher/board',{room,id:n.id},'PATCH')).data.notes.length,0);
  await a.send('board',{room,text:'삭제 확인'});
  await control('release',{seat:1});
  assert.equal((await b.send('board')).data.notes.length,0);
  assert.equal((await a.send('board')).status,403);
  await b.send('board',{room,text:'종료 확인'});
  await control('end');
  assert.equal((await b.send('board')).status,403);
  assert.equal(await app.tx(st=>st.room.notes),undefined);
});
test('예시 응답 수업은 운영용 암호를 확인하고 외부 호출을 차단한다', async () => {
  const pass = randomUUID();
  const app=classroom({VERCEL:'1',STUDIO_PRACTICE_ENABLED:'1',STUDIO_ENABLE_AI:'1',STUDIO_TEACHER_PASSWORD:pass},{local:true});
  const t=client(app),s=client(app);
  assert.equal((await t.send('login',{password:'studio-demo'})).status,401);
  const success=(await t.send('login',{password:pass})).data;
  assert.equal(success.demo,false);assert.equal(success.practice,true);
  const {room}=(await t.send('classes',{week:1,budget:2000,minutes:90,capacity:1})).data;
  const {request}=(await s.send('join',{code:room.code})).data;
  await t.send('classes/'+room.id,{action:'approve',request},'PATCH');
  assert.equal((await s.send('runs',shopping())).status,200);
  const state=(await t.send('classes')).data.room;
  assert.equal(state.spent,0);assert.equal(state.held,0);
  assert.equal(state.seats[0].remaining.newGoods,1);
  await assert.rejects(app.begin(s.request('voice'),randomUUID(),'shop',{},true),/음성/);
});
test('서로 다른 수강생의 동시 등록과 중복 클릭은 좌석마다 한 줄만 남긴다',async()=>{
  const {join,teacher}=await create();
  const users=await Promise.all([join(),join(),join()]);
  const {room}=(await users[0].send('board')).data;
  await Promise.all(users.flatMap((s,i)=>[1,2].map(()=>s.send('board',{room,text:'선택 '+i}))));
  assert.equal((await teacher.send('teacher/board')).data.notes.length,3);
  assert.equal((await users[0].send('board',{room:'other',text:'다른 교실'})).status,403);
});
