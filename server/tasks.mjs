import { facts, sales } from '../public/lib/data.mjs';
import { memo } from '../public/lib/restaurant.mjs';
import { checkAvailability, describeAvailability, reviseRequest } from './restaurant.mjs';
import { inspect } from '../public/lib/dashboard.mjs';
import { check } from './store.mjs';
import { dashboard, generate } from './ai.mjs';
import { shopping, validateShopping } from './shopping.mjs';

const text = (v, n = 600) => typeof v === 'string' && v.length <= n;
const refs = facts.map((f, i) => 'R' + (i + 1) + ' ' + f);
export function validate(kind, b) {
  check(b && text(b.prompt) && b.prompt.trim().length);
  if (kind === 'newGoods' || kind === 'usedGoods') validateShopping(kind, b);
  if (kind === 'edit' || kind === 'build') {
    check(text(b.error || '', 600));
    if (b.code) {
      try {
        inspect(b.code);
      } catch {
        check(false, 400, '기준 코드의 형식을 확인하세요.');
      }
    }
  }
  if (kind === 'chat')
    check(
      ['shop', 'career'].includes(b.role) &&
        text(b.instruction || '', 140) &&
        Array.isArray(b.history) &&
        b.history.length <= 20 &&
        b.history.every((h) => ['user', 'ai'].includes(h?.who) && text(h.text, 1200)),
    );
  if (kind === 'team')
    check(
      Array.isArray(b.roles) &&
        b.roles.length === 4 &&
        b.roles.every(
          (r) =>
            text(r?.instruction, 600) &&
            Array.isArray(r.refs) &&
            r.refs.length <= 4 &&
            r.refs.every((k) => /^R[1-4]$/.test(k)),
        ),
    );
  if (kind === 'compare') check(text(b.original, 3500) && text(b.copy, 3500));
  if (kind === 'revise') check(text(b.text, 3500) && ['intro', 'video'].includes(b.format));
}
async function chat(b, ctx) {
  const shop = b.role === 'shop';
  const user = b.history
    .filter((h) => h.who === 'user')
    .map((h) => h.text)
    .concat(b.prompt);
  const request = shop ? user.reduce(reviseRequest, {}) : null;
  const lookup = shop ? checkAvailability(request) : null;
  const slot = lookup && !lookup.error ? lookup : null;
  const persona = shop
    ? '가족 모임을 돕는 가상 식당 안내원입니다. 토요일 독립실 예약표의 이번 조회 결과만 사용하세요. 조회 오류일 때는 부족한 조건을 물어보세요. 대안은 제안일 뿐입니다. 실제 발신, 예약, 승인, 확정은 하지 마세요. 시간 변경은 수강생이 화면에서 선택합니다.'
    : '경력 인터뷰어입니다. 답변에 따라 구체적인 후속 질문 하나를 하고, 사용자가 말한 내용만 요약하세요. 추정하지 마세요.';
  const output = await generate(
    ctx,
    persona + ' JSON 객체로 answer(응답), summary(발화 근거 번호가 있는 요약)만 작성하세요.',
    JSON.stringify({
      style: b.instruction,
      history: b.history.slice(-6),
      current: b.prompt,
      ...(shop ? { request, lookup } : {}),
    }),
    () => {
      if (shop) return { answer: describeAvailability(lookup), summary: '' };
      return {
        answer: /교육/.test(b.prompt)
          ? '신입 직원에게 어떤 업무를 어떻게 가르치셨나요?'
          : '그 업무를 직접 맡아서 한 사례가 있을까요?',
        summary: user.map((s, i) => '발화 ' + (i + 1) + ' · ' + s).join('\n'),
      };
    },
    { json: true },
  );
  check(text(output.answer, 1200), 502, '대화 응답이 비어 있습니다.');
  const summary = shop ? memo(slot) : String(output.summary || '');
  return {
    result: { answer: output.answer, summary, slot },
    trace: [
      {
        tool: shop ? '독립실 예약표 조회' : '답변 근거 확인',
        input: shop ? request : user,
        output: shop ? lookup : summary,
      },
    ],
  };
}
const intro = '유통업에서 15년간 일하며 매장 4개를 관리했습니다. 재고 관리와 신입 교육을 맡았습니다.';
const application = '유통업에서 15년간 일하며 매장 4개를 관리했습니다. 재고를 관리하고 신입 직원에게 매장 업무를 가르쳤습니다. 멘토로서 예비 점주와 함께 신입 직원에게 재고 확인을 가르치는 순서를 짜 보고 싶습니다.';
const warning =
  '근거 미확인 · 재고 손실률 30% 감소는 R1~R4 어디에도 없습니다. 해당 수치를 빼고 R3 재고 관리 경험만 적으세요.';
const revision = (t) => t.replace(/재고 손실률(을)?\s*30%[^.。\n]*[.。]?/g, '').trim();
async function content(kind, b, ctx) {
  const trace = [];
  const start =
    '원자료에 명시된 경력만으로 독자에게 적합한 2~4문장의 소개문을 쓰세요. 과장된 성과나 실명을 만들지 마세요.';
  const single = JSON.stringify({ prompt: b.prompt, refs });
  async function step(label, instruction, input, sample, history) {
    const output = await generate(
      ctx,
      instruction,
      typeof input === 'string' ? input : JSON.stringify(input),
      () => sample,
      { history },
    );
    trace.push({ tool: label, input, output });
    return output;
  }
  if (kind === 'draft') {
    const value = await step('단일 작성', start, single, intro);
    return { result: { text: value }, trace };
  }
  if (kind === 'team') {
    const titles = ['분석가', '기획자', '작가', '검수자'];
    const specs = [
      '근거 번호별로 확인된 사실을 정리하세요.',
      '지정한 독자를 위한 글의 구성과 강조점을 정하세요.',
      '두 전달물과 지정한 원문으로 소개문만 작성하세요.',
      '초안의 주장마다 원문 번호를 대조하고, 근거가 없으면 미확인으로 표시하세요.',
    ];
    function task(i, received) {
      const role = b.roles[i];
      const sources = role.refs.map((n) => refs[Number(n[1]) - 1]);
      const samples = [
        sources.join(' / ') || '원자료 없음',
        '선발 담당자가 볼 순서로 매장 운영 경험, 맡은 업무, 멘토 활동 계획을 배치합니다.',
        received?.analysis || '공유된 경력 없음',
        sources.join(' · ') + ' / 근거 밖 표현 검토 필요',
      ];
      if (i === 2 && refs.every((ref) => received.analysis.includes(ref))) samples[2] = application;
      if (i === 3 && sources.length === 4 && received.article === application)
        samples[3] = '15년은 R1, 매장 4개는 R2와 일치합니다. 재고 관리와 신입 교육은 R3·R4에 근거합니다. 마지막 문장은 앞으로의 계획입니다.';
      return step(
        titles[i],
        specs[i] + ' 원자료와 전달 사항 밖의 사실을 지어내지 마세요.',
        { sources, request: b.prompt, direction: role.instruction, received },
        samples[i],
      );
    }
    const [analysis, plan] = await Promise.all([task(0), task(1)]);
    const article = await task(2, { analysis, plan }),
      review = await task(3, { article });
    return { result: { outputs: [analysis, plan, article, review], text: article }, trace };
  }
  if (kind === 'compare') {
    const instruction =
      '검수자입니다. 사본의 수치와 주장을 주어진 근거 번호와 대조하세요. 자료가 없는 경우 검증 불가라고 쓰고 추정하지 마세요. 수정안을 제시하세요.';
    const input = { copy: b.copy, refs };
    const history = [
      { role: 'user', parts: [{ text: start + '\n' + single }] },
      { role: 'model', parts: [{ text: b.original }] },
    ];
    const result = {};
    for (const [key, label, data, prior] of [
      ['blind', '독립 검수 · 원자료 제외', { copy: b.copy }],
      ['independent', '독립 검수 · 원자료 제공', input],
      ['self', '자체 검수 · 이전 대화 재구성', input, history],
    ]) {
      try {
        result[key] = await step(
          label,
          instruction,
          data,
          key === 'blind'
            ? '자료가 없어 수치의 사실 여부를 확인할 수 없습니다.'
            : b.copy.includes('30%')
              ? warning
              : '제시한 경력을 원자료와 대조하세요.',
          prior,
        );
      } catch (e) {
        if (ctx.signal.aborted || e.status !== 502) throw e;
        result[key] = '미완료 · 검수 응답 없음';
        trace.push({ tool: label, input: data, output: result[key] });
        ctx.incomplete = true;
      }
    }
    return { result, trace };
  }
  const video = b.format === 'video';
  const out = await step(
    video ? '영상 대본 변환' : '소개문 수정',
    video
      ? '승인 문장을 짧은 한국어 영상 대본으로 변환하세요.'
      : '주어진 수정 지시와 원자료를 반영해 소개문만 반환하세요.',
    { text: b.text, prompt: b.prompt, refs },
    video && b.text === application
      ? '[도입] 처음 매장을 맡으면, 직원에게 재고 확인을 어떻게 가르칠지 막막할 수 있습니다.\n[경험] 저는 유통업에서 15년간 일하며 매장 4개를 관리했습니다. 매장 재고 관리와 신입 직원 교육을 맡았습니다.\n[제안] 멘토로서 예비 점주와 함께, 신입 직원이 따라 할 수 있는 재고 확인 순서를 만들어 보고 싶습니다.'
      : (video ? '[도입] 제 경험을 소개합니다.\n[본론] ' : '') + (revision(b.text) || intro),
  );
  return { result: { text: out }, trace };
}
export async function runTask(kind, input, ctx) {
  if (kind === 'newGoods' || kind === 'usedGoods') return shopping(kind, input, ctx);
  if (kind === 'chat') return chat(input, ctx);
  if (kind === 'edit' || kind === 'build') {
    const result = await dashboard(ctx, input);
    return {
      result,
      trace: [
        { tool: '웹앱 코드 작성', input, output: result.code },
        { tool: '월별 잔액 검산', input: sales, output: inspect(result.code) },
      ],
    };
  }
  return content(kind, input, ctx);
}
