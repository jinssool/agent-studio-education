import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTask, validate } from '../server/tasks.mjs';
import { amounts, quotas, reserve } from '../server/store.mjs';

const newInput = {
  prompt: '광고와 후기를 대조해 세척이 쉬운 두유제조기를 찾아줘.',
  budget: 100000,
  category: 'maker',
  region: '전체',
  member: false,
};
const usedInput = {
  ...newInput,
  prompt: '마포구에서 바로 거래할 수 있는 매물과 누락품을 알려줘.',
  budget: 60000,
  region: '마포구',
};
function context(demo = true) {
  return {
    demo,
    env: {},
    usage: [],
    signal: new AbortController().signal,
    reserved: 0,
    async before(ceiling) {
      this.reserved += ceiling;
    },
  };
}
test('새 상품 · 광고와 후기 대조, 회원 전환 전후 총액, 예산 제한', async () => {
  const a = await runTask('newGoods', newInput, context());
  const b = await runTask('newGoods', { ...newInput, member: true }, context());
  assert.deepEqual(a.result.tools, ['search_products', 'read_reviews', 'calculate_total']);
  assert.deepEqual(
    a.result.items.map((i) => i.total),
    [112000, 95000, 70500],
  );
  assert.equal(a.result.items[0].reason, '예산 초과');
  assert.equal(a.result.items[0].reviews.filter((t) => t.includes('칼날')).length, 2);
  assert.equal(b.result.items[0].total, 92000);
  assert.equal(b.result.items[0].eligible, true);
  assert.equal(a.result.pick, 'N2');
  assert.equal(b.result.pick, 'N2');
  const ratings = await runTask(
    'newGoods',
    { ...newInput, member: true, prompt: '평점이 높은 제품을 찾아줘' },
    context(),
  );
  assert.equal(ratings.result.pick, 'N1');
  const low = await runTask('newGoods', { ...newInput, budget: 70000 }, context());
  assert.equal(low.result.pick, null);
  assert.ok(low.result.items.every((r) => !r.eligible));
});

test('중고 · 판매 상태, 지역, 누락품, 판매자 확인과 후보가 없을 때 상세 조회 생략', async () => {
  const { result, trace } = await runTask('usedGoods', usedInput, context());
  assert.equal(result.pick, 'U2');
  assert.deepEqual(
    result.items.map((r) => r.reason),
    ['예약중', '', '지역 불일치', '판매완료'],
  );
  assert.deepEqual(trace[1].input.ids, ['U2']);
  assert.equal(result.items[1].missing, '계량컵');
  assert.match(result.question, /계량컵/);
  assert.equal(result.items[0].condition, '');
  assert.equal(result.items[3].question, '');
  const { result: hold } = await runTask('usedGoods', { ...usedInput, budget: 40000 }, context());
  assert.equal(hold.pick, null);
  assert.equal(hold.question, '');
  assert.deepEqual(hold.tools, ['search_used']);
  assert.ok(hold.items.every((row) => !row.condition && !row.missing));
  const { result: complete } = await runTask(
    'usedGoods',
    { ...usedInput, prompt: '빠진 구성품이 없는 것만' },
    context(),
  );
  assert.equal(complete.pick, null);
  const { result: alternate } = await runTask(
    'usedGoods',
    { ...usedInput, budget: 40000, region: '전체' },
    context(),
  );
  assert.equal(alternate.pick, 'U3');
});
test('새 상품 및 중고 · 헤드폰, 품목 변경과 추가 선호 반영', async () => {
  const head = { ...newInput, category: 'headphones', prompt: '이어패드를 교체할 수 있는 제품은?' };
  assert.equal((await runTask('newGoods', head, context())).result.pick, 'N5');
  assert.equal((await runTask('usedGoods', head, context())).result.pick, 'U6');
  const cheapest = { ...head, prompt: '가장 저렴한 제품' };
  assert.equal((await runTask('newGoods', cheapest, context())).result.pick, 'N6');
});
test('입력 제한과 좌석별 예약 상한 · 10명, 4회씩', async () => {
  for (const patch of [
    { prompt: '' },
    { prompt: '가'.repeat(601) },
    { budget: 0 },
    { budget: 1.1 },
    { budget: 10000001 },
    { region: '마포구' },
    { member: 'true' },
    { category: 'other' },
  ]) {
    assert.throws(() => validate('newGoods', { ...newInput, ...patch }), { status: 400 });
  }
  assert.deepEqual(quotas[0], { newGoods: 2, usedGoods: 2 });
  assert.equal(
    Object.entries(quotas[0]).reduce((n, [kind, count]) => n + 10 * count * reserve[kind], 0),
    amounts[0],
  );
  const c = context();
  await runTask('newGoods', { ...newInput, prompt: '각'.repeat(600) }, c);
  assert.ok(c.reserved > 0 && c.reserved <= reserve.newGoods);
  assert.ok(c.usage.length <= 4 && c.usage.every((x) => x.cost === 0));
});

// Preserve provider signatures and call IDs across rounds without sending a real request.
function provider(t, responses) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.match(url, /generateContent$/);
    requests.push(JSON.parse(body));
    const calls = responses[requests.length - 1];
    return Response.json({
      candidates: [
        {
          content: {
            role: 'model',
            parts: calls.map(([name, args], index) => ({
              functionCall: { name, args, id: 'fn' + index },
              ...(index ? {} : { thoughtSignature: 'test-placeholder' }),
            })),
          },
        },
      ],
      usageMetadata: { promptTokenCount: 310, totalTokenCount: 425 },
    });
  });
  return requests;
}
const search = [['search_products', { category: 'maker' }]];
const evidence = [
  ['calculate_total', { member: false }],
  ['read_reviews', { ids: ['N1', 'N2'] }],
];
test('공급자 대역 · 실제 조회 결과 재전달, 병렬 도구 응답 순서와 모델 지시 보존', async (t) => {
  const requests = provider(t, [
    search,
    evidence,
    [['submit_decision', { pick: 'N2', note: '분리 세척이 편하다는 후기가 있습니다.' }]],
  ]);
  const c = context(false);
  const { result, trace } = await runTask('newGoods', newInput, c);
  assert.equal(result.pick, 'N2');
  assert.match(result.note, /분리 세척/);
  assert.deepEqual(result.items[2].reviews, []);
  assert.deepEqual(result.tools, ['search_products', 'calculate_total', 'read_reviews']);
  assert.equal(requests.length, 3);
  assert.equal(requests[1].contents[1].parts[0].thoughtSignature, 'test-placeholder');
  assert.equal(requests[1].contents[2].parts[0].functionResponse.response.output[0].name, '모아 S');
  const outputs = requests[2].contents.at(-1).parts.map((x) => x.functionResponse);
  assert.deepEqual(
    outputs.map((r) => r.id),
    ['fn0', 'fn1'],
  );
  assert.equal(outputs[0].response.output[0].total, 112000);
  assert.match(outputs[1].response.output[0].reviews[0], /칼날/);
  assert.equal(JSON.stringify(trace).includes('test-placeholder'), false);
  assert.deepEqual(
    c.usage.map((u) => u.output),
    [115, 115, 115],
  );
});
test('공급자 대역 · 예산 초과 상품은 모델이 골라도 추천 보류', async (t) => {
  provider(t, [search, evidence, [['submit_decision', { pick: 'N1', note: '추천합니다.' }]]]);
  const { result } = await runTask('newGoods', newInput, context(false));
  assert.equal(result.pick, null);
  assert.doesNotMatch(result.note, /추천합니다/);
});
test('공급자 대역 · 중고 매물의 실제 상세 조회와 거래 조건 일치', async (t) => {
  const requests = provider(t, [
    [['search_used', { category: 'maker', region: '마포구' }]],
    [['inspect_listing', { ids: ['U2'] }]],
    [
      [
        'submit_decision',
        { pick: 'U2', note: '계량컵은 빠졌습니다.', question: '거래 전 작동을 확인해 볼 수 있나요?' },
      ],
    ],
  ]);
  const { result } = await runTask('usedGoods', usedInput, context(false));
  assert.equal(result.pick, 'U2');
  assert.match(result.question, /거래 전 작동/);
  assert.equal(requests[2].contents.at(-1).parts[0].functionResponse.response.output[0].missing, '계량컵');
});
test('공급자 대역 · 허용되지 않은 동작 거부', async (t) => {
  provider(t, [search, [['send_message', { message: '주문' }]]]);
  await assert.rejects(runTask('newGoods', newInput, context(false)), { status: 502 });
});
test('공급자 대역 · 재요청 전 수업 상태 및 예산 재확인', async (t) => {
  const requests = provider(t, [search, evidence]);
  const c = context(false);
  c.before = async () => {
    if (c.usage.length) throw Error('수업 정지');
  };
  await assert.rejects(runTask('newGoods', newInput, c), /수업 정지/);
  assert.equal(requests.length, 1);
});
