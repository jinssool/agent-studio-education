import { by, btn, esc, head, field, modal, save, number } from '/agent-studio/ui.mjs';
import { items } from '/agent-studio/lib/market.mjs';

const categories = { maker: '두유제조기', headphones: '무선 헤드폰' };
const regions = ['전체', '마포구', '서대문구'];
const tools = {
  search_products: '상품 검색',
  read_reviews: '구매 후기 조회',
  calculate_total: '실구매가 계산',
  search_used: '중고 매물 검색',
  inspect_listing: '상태·구성품 확인',
};
const won = (v) => number(v) + '원';
const initial = (category, used, region) =>
  used
    ? `${region === '전체' ? '두 지역' : region}에서 바로 거래할 수 있는 ${categories[category]}${category === 'maker' ? '를' : '을'} 찾고, 빠진 구성품과 판매자에게 물어볼 내용을 알려줘.`
    : category === 'maker'
      ? '두유제조기 중 세척이 편한 제품을 찾아줘. 광고와 구매 후기를 대조해 줘.'
      : '무선 헤드폰 중 이어패드를 교체하기 쉬운 제품을 찾아줘. 배터리 광고와 구매 후기를 대조해 줘.';
const price = (r, member) =>
  `기본가 ${won(r.price)} − 할인 ${won(member ? r.discount : 0)} + 배송비 ${won(r.shipping)} = ${won(r.total)}`;
const summary = ({ used, input }) =>
  [
    used ? '중고' : '새 상품',
    categories[input.category],
    won(input.budget),
    used ? input.region : input.member ? '회원' : '비회원',
  ].join(' · ');
const pick = (record) => record.result.items.find((r) => r.id === record.result.pick && r.eligible);
const label = (r) => `${r.id} ${r.name} · ${won(r.total)}`;
const draft = (record, r) =>
  record.questions[r.id] ?? ((pick(record) === r && record.result.question) || r.question || '');
const options = (values, current) =>
  Object.entries(values)
    .map(
      ([v, title]) => `<option value="${esc(v)}" ${current === v ? 'selected' : ''}>${esc(title)}</option>`,
    )
    .join('');
const detailButton = (r, n) =>
  btn(
    'source',
    '원문',
    'compact',
    false,
    `data-id="${esc(r.id)}" data-index="${n}" aria-label="${esc(r.id + ' ' + r.name)} 원문"`,
  );
function advert(category, used) {
  const list = items.filter((i) => i.category === category && i.market === (used ? 'used' : 'new'));
  return `${head(used ? '중고 판매글' : '상품 광고', '<strong class="accent">가상 자료</strong>')}
    <div class="samples">${list
      .map(
        (r) => `<div class="sample">
      <div class="pair"><h3><span class="market-id">${esc(r.id)}</span>${esc(r.name)}</h3>
        <strong>${esc(won(r.price - r.discount))}${r.discount ? '부터' : ''}</strong></div>
      <div class="pair gap-small"><span>${esc(r.ad)}</span>
        <span class="listing-data">${used ? esc(r.region + ' · ' + r.status) : '평점 ' + esc(r.rating) + ' / 5'}</span></div>
    </div>`,
      )
      .join('')}</div>`;
}
function results(record, n, before, changed) {
  const { used, result } = record;
  const best = pick(record);
  const old = (r) => before?.result.items.find((v) => v.id === r.id);
  return `${head(used ? '중고 매물 분석' : '광고·후기 분석', btn('tools', '도구 호출 보기', 'link'))}
    <div class="pair" id="analysis" tabindex="-1"><strong class="accent">${n + 1}차　${esc(summary(record))}</strong>
    <strong class="accent">가상 자료</strong></div>
    <p id="shop-pending" class="note warn" ${changed ? '' : 'hidden'}>입력한 조건이 바뀌었습니다. 아래는 이전 실행 결과입니다.</p>
    <div class="market-note ${best ? '' : 'hold'}">
      <h3>${best ? `${used ? '확인 후 거래 후보' : '추천 후보'}　${esc(label(best))}` : '추천 보류'}</h3>
      <p>${esc(result.note)}</p>
    </div>
    ${
      result.items.length
        ? `<table class="market-table">
      <thead><tr><th>상품명</th><th class="money">${used ? '판매가' : '실구매가'}</th><th>${used ? '지역 · 상태' : '평점'}</th><th>검토 결과</th><th>근거</th></tr></thead>
      <tbody>${result.items
        .map(
          (r) => `<tr ${r === best ? 'class="market-pick"' : ''}>
        <td><span class="market-id">${esc(r.id)}</span><b>${esc(r.name)}</b></td>
        <td class="money">${old(r) && old(r).total !== r.total ? `<div>이전 ${won(old(r).total)}</div>` : ''}<b>${won(r.total)}</b></td>
        <td>${used ? esc(r.region + ' · ' + r.status) : '평점 ' + esc(r.rating)}</td>
        <td class="${r.eligible ? 'good' : ''}">${esc(r.reason || (r === best ? '추천 후보' : '조건 충족'))}</td>
        <td>${detailButton(r, n)}</td>
      </tr>`,
        )
        .join('')}</tbody></table>`
        : ''
    }
    ${used && best ? `<p class="gap-small"><b>${esc(best.id)} 확인 사항</b>　${esc(best.condition || '상세 상태 미조회')}${best.missing ? ' · ' + esc(best.missing) + ' 없음' : ''}</p>` : ''}
    <div class="pair gap">${used && best ? btn('source', '문의 초안 확인', '', false, `data-id="${esc(best.id)}" data-index="${n}"`) : ''}
      ${btn('compare', '후보 비교', 'primary end')}</div>`;
}
function evidence(record, r) {
  const { used, input } = record;
  const body = used
    ? `<div class="panel"><b>${esc(r.region)} · ${esc(r.status)} · ${won(r.price)}</b><p class="gap-small">${esc(r.ad)}</p></div>
      <p class="gap"><b>상품 상태</b>　${esc(r.condition || '상세 정보 미조회')}</p>
      <p class="gap-small"><b>빠진 구성품</b>　${esc(r.condition ? r.missing || '판매글에 누락 표시 없음' : '상세 정보 미조회')}</p>
      ${
        r.eligible && r.condition
          ? `<div class="divide">${field('question', '판매자 문의 초안', draft(record, r), 3)}</div>`
          : ''
      }`
    : `<div class="panel"><b>광고　${esc(r.ad)}</b><p class="gap-small">평점 ${esc(r.rating)} / 5 · ${r.discount ? '회원가 ' + won(r.price - r.discount) : '표시가 ' + won(r.price)}</p></div>
      <h3 class="gap">${input.member ? '회원' : '비회원'} 실구매가</h3>
      <p class="gap-small">${esc(price(r, input.member))}</p>
      <h3 class="divide">구매 후기 원문</h3>
      ${r.reviews.length ? r.reviews.map((v, i) => `<p class="gap-small"><strong class="market-id">${esc(r.id)}-${i + 1}</strong>${esc(v)}</p>`).join('') : '<p>후기 미조회</p>'}`;
  modal(`${r.id} ${r.name} · ${used ? '중고 판매글' : '광고와 후기'}`, body, btn('close', '확인', 'primary'));
}
function showCalls(record) {
  const texts = (value) => esc(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  const calls = record.trace
    .map((c, i) => {
      const name = tools[c.tool] ? tools[c.tool] + ' · ' + c.tool : c.tool;
      return `<details ${!i ? 'open' : ''}><summary>${i + 1}. ${esc(name)}</summary><div class="split">
      <div><h4>입력</h4><pre>${texts(c.input)}</pre></div>
      <div><h4>반환값</h4><pre>${texts(c.output)}</pre></div></div></details>`;
    })
    .join('');
  modal(
    '도구 호출 순서',
    `<div class="panel"><b>${esc(summary(record))}</b><p class="gap-small">${esc(record.input.prompt)}</p></div>${calls || '<p>이번 실행에서 사용한 도구가 없습니다.</p>'}`,
    '',
    true,
  );
}

function report(history, decision) {
  const out = [
    'AI 쇼핑 비서 · 비교 기록',
    '수업용 가상 자료 · 실제 문의나 결제가 이루어지지 않습니다.',
    '내 선택　' + decision,
  ];
  history.forEach((record, n) => {
    const { input, result, used } = record;
    const best = pick(record);
    out.push(
      '',
      `[${n + 1}차] ${summary(record)}`,
      input.prompt,
      '후보　' + (best ? label(best) : '추천 보류'),
      result.note,
      '도구　' + result.tools.join(' → '),
    );
    for (const r of result.items) {
      out.push('', `${label(r)} · ${r.reason || '조건 충족'}`);
      if (used) {
        out.push(`${r.region} · ${r.status} · ${r.ad}`);
        if (r.condition)
          out.push(r.condition + ' · ' + (r.missing ? r.missing + ' 없음' : '판매글에 누락 표시 없음'));
        if (r.eligible && r.condition && draft(record, r).trim()) out.push('문의 초안　' + draft(record, r));
      } else {
        out.push(
          '광고　' + r.ad,
          price(r, input.member),
          ...r.reviews.map((v, i) => `${r.id}-${i + 1}　${v}`),
        );
      }
    }
  });
  return out.join('\r\n');
}
export function create({ paint, path, run, control, get }) {
  let category = 'maker',
    used = false,
    member = false,
    region = '마포구',
    editing = null,
    inspecting = null,
    decision = '';
  const history = [],
    budgets = { newGoods: '100,000', usedGoods: '60,000' },
    prompts = {};
  const kind = () => (used ? 'usedGoods' : 'newGoods');
  const key = () => category + kind();
  const request = () => prompts[key()] ?? initial(category, used, region);
  const input = () => ({
    prompt: request().trim(),
    category,
    budget: /^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(budgets[kind()])
      ? Number(budgets[kind()].replaceAll(',', ''))
      : NaN,
    member: !used && member,
    region: used ? region : '전체',
  });
  const matching = () => history.filter((r) => r.used === used && r.input.category === category);
  const current = () => inspecting || matching().at(-1);
  const stale = (r) => r && JSON.stringify(r.input) !== JSON.stringify(input());
  function layout() {
    const list = matching();
    const previous = current();
    const external =
      'https://web.joongna.com/search/' +
      encodeURIComponent(category === 'maker' ? '두유 제조기' : '무선 헤드폰');
    const left = `${head('구매 조건', history.length ? btn('compare', `실행 내역 ${history.length}건`, 'link') : '')}
      <div class="market-mode" role="group" aria-label="상품 구분">
        ${btn('new', '새 상품', used ? '' : 'chosen', false, `aria-pressed="${!used}"`)}
        ${btn('used', '중고 매물', used ? 'chosen' : '', false, `aria-pressed="${used}"`)}
      </div>
      <div class="split gap">
        <div><label class="caption" for="category">품목</label><select class="full" id="category">${options(categories, category)}</select></div>
        <div><label class="caption" for="budget">예산 (원)</label><input id="budget" inputmode="numeric" maxlength="12" value="${esc(budgets[kind()])}"></div>
      </div>
      <div class="gap">${
        used
          ? `<div class="row"><label for="region" class="caption">거래 지역</label><select id="region">${options(Object.fromEntries(regions.map((v) => [v, v])), region)}</select></div>`
          : `<label class="market-check"><input id="member" type="checkbox" ${member ? 'checked' : ''}>회원 할인 적용</label>`
      }</div>
      <div class="gap"><div class="pair"><label class="caption" for="instruction">AI에게 요청할 내용</label>${btn('example', '예시 복원', 'link small')}</div>
        <textarea class="gap-small" id="instruction" rows="3" maxlength="600">${esc(request())}</textarea></div>
      <div id="market-error" class="alert" role="alert"></div>
      <div class="gap">${control(kind(), used ? '중고 매물 찾기' : '새 상품 분석', kind(), 'primary full')}</div>
      <p class="gap-small alert" role="status" id="shop-quota" ${get().remaining?.[kind()] ? 'hidden' : ''}>실행 횟수 소진</p>
      ${used ? `<p class="gap"><a href="${external}" target="_blank" rel="noopener noreferrer">중고나라에서 실제 매물 보기 ↗</a></p>` : ''}`;
    return [
      left,
      previous
        ? results(previous, history.indexOf(previous), list[list.indexOf(previous) - 1], stale(previous))
        : advert(category, used),
    ];
  }
  function compare() {
    path(decision ? 5 : 4);
    modal(
      '후보 비교',
      `<div>${history
         .map((r, i) => {
           const item = pick(r);
           return `<div class="pair shop-review">
           <div><div>${i + 1}차　${esc(summary(r))}</div>
             <strong>${item ? esc(label(item)) : '추천 보류'}</strong></div>
           <div class="row">${btn('revisit', '다시 보기', 'link', false, `data-index="${i}"`)}
             ${item ? btn('star', '찜', 'compact', false, `data-index="${i}" aria-label="${i + 1}차 후보 찜"`) : ''}</div></div>`;
         })
         .join('')}</div>
       <div class="market-note" role="status" id="decision">${esc(decision || '선택 전')}</div>`,
      btn('hold', '구매 보류') + btn('download', '비교 기록 저장', 'primary', !decision),
      true,
    );
  }
  function field(el, name) {
    if (el.id === 'question') {
      editing.record.questions[editing.id] = el.value;
      return;
    }
    if (el.id === 'category' && name === 'change') {
      category = el.value;
      inspecting = null;
      paint(used ? 3 : 1);
      return by('category').focus();
    }
    if (el.id === 'member') member = el.checked;
    if (el.id === 'region' && name === 'change') {
      region = el.value;
      by('instruction').value = request();
    }
    if (el.id === 'instruction') prompts[key()] = el.value;
    if (el.id === 'budget') {
      budgets[kind()] = el.value.trim();
      if (name === 'change' && Number.isInteger(input().budget) && input().budget > 0)
        el.value = budgets[kind()] = number(input().budget);
    }
    by('market-error').textContent = '';
    if (by('shop-pending')) by('shop-pending').hidden = !stale(current());
  }
  async function action(action, b) {
    const index = +b.dataset.index;
    const record = history[index];
    switch (action) {
      case 'used':
      case 'new':
        used = action === 'used';
        inspecting = null;
        paint(used ? 3 : matching().length ? 2 : 1);
        return by('inputs').querySelector('[aria-pressed="true"]').focus();
      case 'example':
        delete prompts[key()];
        by('instruction').value = request();
        if (by('shop-pending')) by('shop-pending').hidden = !stale(current());
        return by('instruction').focus();
      case 'newGoods':
      case 'usedGoods': {
        const params = input();
        if (!Number.isInteger(params.budget) || params.budget < 1 || params.budget > 10000000) {
          by('market-error').textContent = '예산을 1원부터 10,000,000원까지 숫자로 입력하세요.';
          return by('budget').focus();
        }
        if (!params.prompt) {
          by('market-error').textContent = '요청 내용을 입력하거나 예시를 복원하세요.';
          return by('instruction').focus();
        }
        let calls = [];
        const result = await run(kind(), params, (trace) => (calls = trace));
        if (!result) return;
        inspecting = null;
        history.push({ used, input: params, result, trace: calls, questions: {} });
        decision = '';
        paint(used ? 3 : 2);
        const focus = by('analysis');
        focus.focus({ preventScroll: true });
        if (
          focus.getBoundingClientRect().bottom > window.innerHeight ||
          focus.getBoundingClientRect().top < 0
        )
          by('results').scrollIntoView({ block: 'start' });
        return;
      }
      case 'tools':
        return showCalls(current());
      case 'source': {
        const r = record.result.items.find((v) => v.id === b.dataset.id);
        editing = { record, id: r.id };
        return evidence(record, r);
      }
      case 'compare':
        return compare();
      case 'revisit': {
        by('overlay').close();
        inspecting = record;
        const { input: v } = record;
        used = record.used;
        category = v.category;
        if (used) region = v.region;
        else member = v.member;
        budgets[kind()] = number(v.budget);
        if (v.prompt === initial(category, used, region)) delete prompts[key()];
        else prompts[key()] = v.prompt;
        paint(used ? 3 : 2);
        by('analysis').focus();
        return;
      }
      case 'star':
      case 'hold':
        decision = action === 'hold' ? '구매 보류' : `${index + 1}차 후보 찜 · ${label(pick(record))}`;
        by('decision').textContent = '내 선택　' + decision;
        by('overlay').querySelector('[data-do=download]').disabled = false;
        path(5);
        return;
      case 'download':
        if (decision) {
          save('AI쇼핑-비교기록.txt', report(history, decision));
          by('overlay').close();
        }
    }
  }
  function tick() {
    const notice = by('shop-quota');
    if (notice) notice.hidden = Boolean(get().remaining?.[kind()]);
  }
  return { layout, action, field, tick };
}
