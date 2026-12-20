import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTask } from '../server/tasks.mjs';
import { reviseRequest, checkAvailability } from '../server/restaurant.mjs';
import { memo } from '../public/lib/restaurant.mjs';
import { setup, relay } from '../server/voice.mjs';
import { EventEmitter, once } from 'node:events';
import { inspect, exportHtml, faulty, html } from '../public/lib/dashboard.mjs';

const ctx = (demo = true) => ({
  demo,
  env: {},
  usage: [],
  before: async () => {},
  signal: new AbortController().signal,
});
test('식당 섭외 · 인원만 정정하고 예약은 보류한 뒤 경력 인터뷰로 전환', async () => {
  const history = [], c = ctx();
  async function ask(prompt) {
    const { result, trace } = await runTask('chat', { role: 'shop', history, prompt }, c);
    history.push({ who: 'user', text: prompt }, { who: 'ai', text: result.answer });
    assert.equal(trace[0].tool, '독립실 예약표 조회');
    return result;
  }
  const first = await ask('토요일 오후 6시, 6명 독립실 있나요? 주차는 두 대예요.');
  assert.equal(first.slot.available, true);
  const second = await ask('잠깐, 8명으로 바꿔 주세요.');
  assert.deepEqual(second.slot, {
    people: 8, hour: 18, cars: 2, day: '토요일', room: '독립실',
    available: false, alternative: 19, confirmed: false,
  });
  assert.match(second.answer, /오후 7시/);
  assert.match(second.summary, /미확정/);
  assert.match(memo(second.slot, 'hold'), /예약 보류 · 미확정/);
  assert.match(memo(second.slot, 'approve'), /수업용 승인 · 오후 7시 선택/);
  assert.equal(second.slot.confirmed, false);
  const { result } = await runTask(
    'chat',
    { role: 'career', history: [], prompt: '매장 재고를 관리하며 신입 직원 교육을 맡았어요.' },
    c,
  );
  assert.match(result.answer, /가르치/);
  assert.match(result.summary, /발화 1/);
  assert.doesNotMatch(JSON.stringify(result), /식당|독립실|주차|예약/);
  assert.equal(c.usage.length, 3);
  assert.equal(setup('career', '').setup.tools[0].functionDeclarations[0].name, 'recordExperience');
  assert.equal(setup('shop', '').setup.tools[0].functionDeclarations[0].name, 'checkAvailability');
});
test('독립실 조회 · 입력 부족, 대안 없음, 발화 정정, 승인 범위', () => {
  const first = reviseRequest({}, '토요일 저녁 여섯 시에 여섯 명으로요. 주차 두 대');
  assert.deepEqual(first, { day: '토요일', hour: 18, people: 6, cars: 2 });
  const eight = reviseRequest(first, '여섯 명이 아니라 여덟 명입니다.');
  assert.equal(eight.people, 8);
  assert.equal(reviseRequest(first, '8인으로 바꿔요.').people, 8);
  assert.deepEqual(reviseRequest(eight, '7시는 일단 보류할게요.'), eight);
  assert.deepEqual(reviseRequest(eight, '일곱 시는 어려워요.'), eight);
  const noOption = checkAvailability(reviseRequest(eight, '주차는 세 대로요.'));
  assert.equal(noOption.available, false);
  assert.equal(noOption.alternative, null);
  assert.doesNotMatch(memo(noOption, 'approve'), /승인/);
  assert.equal(checkAvailability(reviseRequest(eight, '오후 7시로 바꿔요.')).available, true);
  assert.equal(reviseRequest(eight, '차는 없어요.').cars, 0);
  assert.match(checkAvailability({ people: 6 }).error, /주차/);
  assert.match(checkAvailability(reviseRequest(first, '일요일로요.')).error, /토요일/);
  assert.match(checkAvailability(reviseRequest(first, '오후 6시 반')).error, /6시와 7시/);
  assert.match(checkAvailability({ ...first, people: '8' }).error, /인원/);
});
test('웹앱 생성·수정·검산 실패·복원 · 비허용 코드 제외', async () => {
  const c = ctx();
  const original = (await runTask('build', { prompt: '월별 잔액 화면' }, c)).result.code;
  const revised = (await runTask('edit', { code: original, prompt: '월 선택 추가' }, c)).result.code;
  assert.equal(inspect(original).filter, false);
  assert.equal(inspect(revised).filter, true);
  assert.deepEqual(inspect(revised).balances, [300, 330, 250]);
  const broken = faulty(revised);
  assert.equal(inspect(broken).balances[2], 500);
  assert.throws(() => exportHtml(broken));
  assert.throws(() => exportHtml('{"unknown":1}'));
  assert.match(exportHtml(revised), /default-src 'none'/);
  assert.doesNotMatch(html(revised), /<script/i);
  const document = exportHtml(revised);
  const scripts = [...document.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  const hash = createHash('sha256').update(scripts[0][1]).digest('base64');
  assert.ok(document.includes("script-src 'sha256-" + hash + "'"));
  assert.throws(() => exportHtml(JSON.stringify({ ...JSON.parse(revised), title: '<script>' })));
  assert.equal(inspect(original).valid, true);
});
test('Responses API 구조화된 코드 처리 · 공급자 대역', async (t) => {
  const program = {
    title: '잔액 조회',
    formula: 'sales-cost-other',
    filter: true,
    chart: 'bar',
    color: 'blue',
    showCosts: true,
    order: 'month',
  };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const body = JSON.parse(opts.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    return Response.json({
      status: 'completed',
      usage: { input_tokens: 500, output_tokens: 230 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(program) }] }],
    });
  });
  const { result } = await runTask('build', { prompt: '월을 고르기' }, ctx(false));
  assert.deepEqual(JSON.parse(result.code), program);
});
test('4주 팀 2회 + 초안 + 비교 3조건 + 변환 2회 = 14개 모델 작업', async () => {
  const c = ctx(),
    prompt = '예비 점주에게 보낼 소개문',
    roles = Array.from({ length: 4 }, () => ({ instruction: '근거 확인', refs: ['R1', 'R2', 'R3', 'R4'] }));
  const original = (await runTask('draft', { prompt }, c)).result.text;
  for (let n = 0; n < 2; n++) {
    const { result, trace } = await runTask('team', { prompt, roles }, c);
    assert.equal(result.outputs.length, 4);
    assert.equal(trace[2].input.received.analysis, result.outputs[0]);
    assert.equal(trace[3].input.received.article, result.outputs[2]);
  }
  const copy = original + ' 재고 손실률 30% 감소.';
  const { result, trace } = await runTask('compare', { prompt, original, copy }, c);
  assert.equal(trace[0].input.refs, undefined);
  assert.deepEqual(trace[1].input, trace[2].input);
  assert.match(result.independent, /30%/);
  for (const format of ['intro', 'video'])
    assert.doesNotMatch((await runTask('revise', { format, text: copy, prompt }, c)).result.text, /30%/);
  assert.equal(c.usage.length, 14);
});
test('세 검수의 대화 맥락과 근거만 차이 · 공급자 대역', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    requests.push(JSON.parse(body));
    return Response.json({
      candidates: [{ content: { parts: [{ text: '근거 검토' }] } }],
      usageMetadata: { promptTokenCount: 500, totalTokenCount: 538 },
    });
  });
  await runTask(
    'compare',
    { prompt: '소개문', original: '경력 15년', copy: '경력 15년, 재고 손실률 30% 감소' },
    ctx(false),
  );
  assert.deepEqual(
    requests.map((r) => r.contents.length),
    [1, 1, 3],
  );
  assert.deepEqual(requests[1].contents[0], requests[2].contents.at(-1));
  assert.doesNotMatch(requests[0].contents[0].parts[0].text, /R1/);
  assert.match(requests[1].contents[0].parts[0].text, /R1/);
});
class Peer extends EventEmitter {
  readyState = 1;
  sent = [];
  send(m) {
    this.sent.push(JSON.parse(m));
  }
  close() {
    this.readyState = 3;
    queueMicrotask(() => this.emit('close'));
  }
  message(m) {
    this.emit('message', Buffer.from(JSON.stringify(m)), false);
  }
}
test('음성 중계 · 모의 공급자 연결, 발화 중단, 재조회, 종료 응답', async () => {
  const client = new Peer(),
    provider = new Peer();
  let ended = false;
  const app = {
    clock: Date.now,
    env: {},
    begin: async () => ({ deadline: Date.now() + 120000, hold: 200 }),
    assertLive: async () => true,
    finish: async () => {
      ended = true;
    },
  };
  relay(client, {}, app, () => provider);
  client.message({ type: 'start', role: 'shop' });
  await new Promise((r) => setImmediate(r));
  provider.emit('open');
  provider.message({ setupComplete: {} });
  client.emit('message', Buffer.alloc(1024), true);
  assert.equal(provider.sent[1].realtimeInput.audio.mimeType, 'audio/pcm;rate=16000');
  const speak = (text) => provider.message({ serverContent: { inputTranscription: { text, finished: true } } });
  const lookup = (id, people, hour = 18) =>
    provider.message({
      toolCall: { functionCalls: [{ id, name: 'checkAvailability', args: { people, hour, cars: 2 } }] },
    });
  speak('토요일 6시, 6명에 독립실로요. 주차는 두 대예요.');
  lookup('a', 6);
  provider.message({ serverContent: { interrupted: true } });
  speak('잠깐, 여덟 명으로 바꿔요.');
  provider.message({ toolCallCancellation: { ids: ['b'] } });
  lookup('b', 6);
  lookup('c', 8);
  // 제안 시각을 희망 시각으로 바꾸거나 지연된 구버전 결과로 덮어쓸 수 없다.
  lookup('late', 6);
  lookup('d', 8, 19);
  assert.deepEqual(
    client.sent.filter((e) => e.type === 'availability').map((e) => [
      e.revision, e.slot.people, e.slot.hour, e.slot.alternative, e.slot.confirmed,
    ]),
    [[1, 6, 18, null, false], [2, 8, 18, 19, false]],
  );
  assert.match(provider.sent.at(-1).toolResponse.functionResponses[0].response.error, /최근 발화/);
  assert.equal(client.sent.filter((e) => e.type === 'invalidated').length, 0);
  assert.equal(provider.sent.some((m) => m.toolResponse?.functionResponses[0]?.id === 'b'), false);
  assert.ok(client.sent.some((e) => e.type === 'interrupted'));
  const closed = once(client, 'close');
  client.message({ type: 'stop' });
  await closed;
  assert.equal(provider.readyState, 3);
  assert.equal(ended, true);
  assert.equal(client.sent.at(-1).type, 'end');
});
