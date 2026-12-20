import { by, btn, esc, field, modal, save, number } from '/agent-studio/ui.mjs';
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
const shapes = {
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  tool: '<path d="M5 9v5q0 3 3 3h5M5 11h8"/><rect x="2" y="3" width="6" height="6" rx="1.5"/><rect x="13" y="8" width="7" height="5" rx="1"/><rect x="13" y="15" width="7" height="5" rx="1"/>',
  reset: '<path d="M4 4v6h6M4 10A8 8 0 1 1 5 17"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  heart: '<path d="M12 21 3 12a5.6 5.6 0 0 1 8-8l1 1 1-1a5.6 5.6 0 1 1 8 8Z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M3 16v4h18v-4"/>',
};
function glyph(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
}
let serial = 0;
function productArt(p) {
  const model = Math.max(
    0,
    ['모아 S', '담백 M', '소담 미니', '리듬 A', '온음 B', '소리 라이트'].indexOf(p.name) % 3,
  );
  const cols = [
    ['#d6dcd9', '#f4f7f7', '#acb6bd', '#445161'],
    ['#708d89', '#aec4bc', '#55756e', '#273d3b'],
    ['#efc9a3', '#fae0bf', '#c19770', '#5f4a42'],
  ][model];
  const id = 'm' + ++serial,
    a = 'url(#' + id + ')',
    g = cols[3];
  const h = [0, 2, 18][model];
  return `<svg viewBox="0 0 112 120" aria-hidden="true" class="art"><defs><linearGradient id="${id}"><stop stop-color="${cols[2]}"/><stop offset=".33" stop-color="${cols[1]}"/><stop offset=".74" stop-color="${cols[0]}"/><stop offset="1" stop-color="${cols[2]}"/></linearGradient></defs>
 <ellipse cx="55" cy="106" rx="40" ry="5" fill="#19231c" opacity=".10"/>
 ${
   p.category === 'maker'
     ? `<g transform="translate(0 ${h}) scale(1 ${(100 - h) / 100})">
 <path d="M75 35h8q12 0 11 13l-5 18q-2 9-14 9" fill="none" stroke="${g}" stroke-width="9" stroke-linecap="round"/>
 <path d="M78 36h5q10 0 9 11l-4 18q-2 7-11 7" fill="none" stroke="white" opacity=".18" stroke-width="2"/>
 <rect x="25" y="95" width="52" height="10" rx="5" fill="${g}"/>
 <path d="M21 25h60l-3 69q0 9-9 9H33q-9 0-9-9Z" fill="${a}"/>
 <path d="M21 26 10 22l12 13" fill="${cols[2]}"/>
 ${model === 1 ? `<path d="M21 26h60l-2 40H23Z" fill="#c8ddd9"/><path d="M26 29h48l-2 34H29Z" fill="#e4f2ee"/><path d="M35 31v30" stroke="#fff" stroke-width="5"/><path d="M24 64h55" stroke="${g}" stroke-width="3"/><path d="M60 42h9m-7 6h7m-9 6h9" stroke="#73918d" stroke-width="2"/>` : `<path d="M34 38v23" stroke="#fff" opacity=".36" stroke-width="4" stroke-linecap="round"/><path d="M23 70h56" stroke="${cols[2]}"/>`}
 <path d="M20 27v-7q0-7 8-7h46q8 0 8 7v7Z" fill="${g}"/><rect x="39" y="8" width="25" height="7" rx="3" fill="${g}"/><path d="M21 23h60" stroke="${cols[1]}" opacity=".4"/>
 <rect x="34" y="74" width="34" height="20" rx="9" fill="${g}"/><circle cx="44" cy="84" r="4" fill="none" stroke="white" stroke-width="1.4"/><path d="M54 83h8m-7 3h5" stroke="white" stroke-width="1.5"/>
 </g>`
     : `<path d="M17 75V52a39 39 0 0 1 78 0v23" stroke="${g}" stroke-width="12" fill="none"/><path d="M17 64V52a39 39 0 0 1 78 0v12" stroke="${a}" stroke-width="8" fill="none"/>${[1, -1].map((n) => `<g transform="translate(${56 + n * 30} 79) rotate(${14 * n})"><rect x="-16" y="-24" width="30" height="49" rx="13" fill="${g}"/><rect x="${n > 0 ? -5 : -18}" y="-21" width="23" height="43" rx="10" fill="${a}"/></g>`).join('')}`
 }</svg>`;
}

function ads(category, used) {
  const list = items.filter((i) => i.category === category && i.market === (used ? 'used' : 'new'));
  modal(
    used ? '중고 판매글' : '상품 광고',
    `<div class="shop-detail"><b>수업용 가상 자료</b>
  ${list
    .map(
      (p) => `<div class="shop-item">${productArt(p)}<div>
    <h3>${esc(p.name)} · ${won(p.price - p.discount)}${p.discount ? '부터' : ''}</h3>
    <p>${esc(p.ad)}</p><p>${used ? esc(p.region + ' · ' + p.status) : '평점 ' + esc(p.rating) + ' / 5'}</p></div></div>`,
    )
    .join('')}</div>`,
    btn('close', '확인', 'primary'),
  );
}

function results(record, n, before) {
  const { used, input, result } = record;
  const best = pick(record);
  const source = (r, text, cls = '', hint = '') =>
    btn(
      'source',
      text,
      cls,
      false,
      `data-id="${esc(r.id)}" data-index="${n}" ${hint ? `aria-label="${esc(hint)}"` : ''}`,
    );
  const list = result.items
    .map((r) => {
      const old = before?.result.items.find((p) => p.id === r.id);
      const prior = old && old.total !== r.total ? `<del>${won(old.total)}</del>` : '';
      const reason = r.reason || (r === best ? '추천 후보' : '조건 충족');
      return source(
        r,
        `<span class="thumb">${productArt(r)}</span>
      <span class="b-info"><b>${esc(r.name)}</b><span class="${r === best ? 'best' : ''}">${esc(reason)}</span></span>
      <span class="b-price">${prior}<strong>${won(r.total)}</strong><span>원문 ${glyph('next', 16)}</span></span>`,
        '',
        `${r.name} ${won(r.total)} ${reason} 원문`,
      );
    })
    .join('');
  const description = used ? input.region : input.member ? '회원 할인 적용' : '비회원';
  const candidate = used ? '확인 후 거래 후보' : '추천 후보';
  return `<div class="shopping-b Bres">
    <div class="pair-head">
      ${btn('edit', glyph('back') + '조건 변경', 'text-btn')}
      ${btn('tools', glyph('tool') + '도구 호출 보기', 'tool-link')}
    </div>
    <h2 id="analysis" tabindex="-1">${esc(categories[input.category])} ${result.items.length}${used ? '건' : '개'}를 비교했어요</h2>
    <p class="condition">${used ? '중고 매물' : '새 상품'} · ${won(input.budget)} 이하 · ${esc(description)}</p>
    <div class="feature">
      ${best ? productArt(best) : glyph('search', 48)}
      <div><b>${best ? candidate : '추천 보류'}</b>
        ${best ? `<div class="b-label">${esc(best.name)} <span>${won(best.total)}</span></div>` : ''}
        <p>${esc(result.note)}</p>
        ${used && best?.missing && !result.note.includes(best.missing) ? `<p>빠진 구성품　${esc(best.missing)}</p>` : ''}
      </div>
    </div>
    <div class="line"><h3>${used ? '중고 매물' : '광고와 후기'}</h3>
      ${used && best ? source(best, '문의 초안 확인', 'outline') : ''}
    </div>
    <div class="Blist">${list}</div>
    <div class="sticky">${btn(used ? 'new' : 'used', used ? '새 상품' : '중고 매물', 'muted')}
      ${btn('compare', '후보 비교' + glyph('arrow'), 'primary')}</div>
  </div>`;
}

function evidence(record, r) {
  const { used, input } = record;
  const facts = used
    ? `<h3>${esc(r.region)} · ${esc(r.status)}</h3>
    <p>${esc(r.condition || '상세 정보 미조회')}</p>
    ${r.condition ? `<p>빠진 구성품　${esc(r.missing || '판매글에 누락 표시 없음')}</p>` : ''}
    ${r.eligible && r.condition ? field('question', '판매자 문의 초안', draft(record, r), 4) : ''}`
    : `<h3>${input.member ? '회원' : '비회원'} 실구매가</h3>
     <p>${esc(price(r, input.member))}</p>
     <h3>구매 후기 원문</h3>
     ${r.reviews.length ? r.reviews.map((v, i) => `<div class="shop-quote"><b>${esc(r.id)}-${i + 1}</b>${esc(v)}</div>`).join('') : '<p>후기 미조회</p>'}`;
  modal(
    `${r.id} ${r.name} · ${used ? '중고 판매글' : '광고와 후기'}`,
    `<div class="shop-detail"><div class="shop-item">${productArt(r)}
      <div><h3>${esc(r.name)} · ${won(r.total)}</h3>
      <p>${esc(r.ad)}</p>${used ? '' : `<p>평점 ${esc(r.rating)} / 5</p>`}</div>
    </div>${facts}</div>`,
    btn('close', '확인', 'primary'),
  );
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

  function layout() {
    if (inspecting) {
      const i = history.indexOf(inspecting);
      const previous = history
        .slice(0, i)
        .filter((r) => r.used === used && r.input.category === category)
        .at(-1);
      return ['', results(inspecting, i, previous)];
    }
    const external =
      'https://web.joongna.com/search/' +
      encodeURIComponent(category === 'maker' ? '두유 제조기' : '무선 헤드폰');
    const opts = Object.fromEntries(regions.map((v) => [v, v]));
    const markup = `<div class="shopping-b Bform">
      <h2>어떤 상품을 찾고 있나요?</h2>
      <div id="setup">
        <div class="segments" role="group" aria-label="상품 구분">
          ${btn('new', '새 상품', used ? '' : 'on', false, `aria-pressed="${!used}"`)}
          ${btn('used', '중고 매물', used ? 'on' : '', false, `aria-pressed="${used}"`)}
        </div>
        <div class="two">
          <label for="category">품목<select id="category">${options(categories, category)}</select></label>
          <label for="budget">예산 (원)<input id="budget" inputmode="numeric" maxlength="12" autocomplete="off" value="${esc(budgets[kind()])}"></label>
        </div>
        ${
          used
            ? `<label for="region">거래 지역<select id="region">${options(opts, region)}</select></label>`
            : `<label class="member"><input type="checkbox" id="member" ${member ? 'checked' : ''}><span aria-hidden="true" class="tick"></span>회원 할인 적용</label>`
        }
        <div class="instructions">
          <div class="line">
            <label for="instruction">AI에게 요청할 내용</label>
            ${btn('example', glyph('reset', 16) + '예시 복원', 'text-btn')}
          </div>
          <textarea rows="3" maxlength="600" id="instruction">${esc(request())}</textarea>
        </div>
        <div id="market-error" role="alert"></div>
        <p class="alert" role="status" id="shop-quota" ${get().remaining?.[kind()] ? 'hidden' : ''}>실행 횟수를 모두 사용했습니다. ${history.length ? '실행 내역에서 이전 결과를 확인하세요.' : '강사에게 문의하세요.'}</p>
        <div class="runzone">${control(kind(), (used ? '중고 매물 찾기' : '새 상품 분석') + glyph('arrow'), kind(), 'primary run')}</div>
      </div>
      <div class="shop-extras">${btn('ads', used ? '중고 판매글 보기' : '상품 광고 보기', 'text-btn')}
        ${history.length ? btn('compare', `실행 내역 ${history.length}건` + glyph('next', 17), 'text-btn') : ''}
        ${used ? `<a href="${external}" target="_blank" rel="noopener noreferrer">중고나라에서 실제 매물 보기 ↗</a>` : ''}
      </div>
    </div>`;
    return [markup, ''];
  }
  function compare() {
    path(decision ? 5 : 4);
    const rows = history
      .map((r, i) => {
        const item = pick(r);
        return `<div class="shop-review">
        <div><strong>${i + 1}차　${item ? esc(label(item)) : '추천 보류'}</strong>
          <p>${esc(summary(r))}</p></div>
        <div>${btn('revisit', '다시 보기', 'link', false, `data-index="${i}"`)}
          ${item ? btn('star', glyph('heart', 17) + '찜', 'compact', false, `data-index="${i}" aria-label="${i + 1}차 후보 찜"`) : ''}
        </div></div>`;
      })
      .join('');
    modal(
      '후보 비교',
      `<div class="shop-detail">${rows}
      <div class="market-note" role="status" id="decision">${esc(decision || '선택 전')}</div>
    </div>`,
      btn('hold', '구매 보류') +
        btn('download', glyph('download', 18) + '비교 기록 저장', 'primary', !decision),
    );
  }

  function field(el, name) {
    if (el.id === 'question' && editing) {
      editing.record.questions[editing.id] = el.value;
      return;
    }
    if (!el.closest('#setup')) return;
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
  }
  async function action(action, b) {
    const index = +b.dataset.index;
    const record = history[index];
    switch (action) {
      case 'ads':
        return ads(category, used);
      case 'edit':
        inspecting = null;
        paint(used ? 3 : 1);
        by('budget').focus({ preventScroll: true });
        window.scrollTo(0, 0);
        return;
      case 'used':
      case 'new':
        used = action === 'used';
        inspecting = null;
        paint(used ? 3 : 1);
        window.scrollTo(0, 0);
        return by('inputs').querySelector('[aria-pressed="true"]').focus();
      case 'example':
        delete prompts[key()];
        by('instruction').value = request();
        by('market-error').textContent = '';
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
        inspecting = { used, input: params, result, trace: calls, questions: {} };
        history.push(inspecting);
        decision = '';
        paint(used ? 3 : 2);
        window.scrollTo(0, 0);
        by('analysis').focus({ preventScroll: true });
        return;
      }
      case 'tools':
        return showCalls(inspecting);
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
        window.scrollTo(0, 0);
        by('analysis').focus({ preventScroll: true });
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
          save('AI쇼핑-비교기록.txt', '\ufeff' + report(history, decision));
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
