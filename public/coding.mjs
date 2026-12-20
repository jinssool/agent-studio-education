import { btn, by, esc, field, head, modal, note, number, save, toast, error } from '/agent-studio/ui.mjs';
import { sales } from '/agent-studio/lib/data.mjs';
import { html, inspect, exportHtml, faulty } from '/agent-studio/lib/dashboard.mjs';

const base =
  '월별 매출과 원가, 기타 비용, 잔액을 표로 만들고 잔액은 그래프로도 보여 줘. 잔액은 매출에서 원가와 기타 비용을 뺀 금액이야.';
const add = '월을 선택하면 표와 그래프가 함께 바뀌게 해 줘. 전체 목록은 잔액 내림차순으로 정렬해 줘.';
const issue =
  '3월 매출 1,100만 원에서 원가 600만 원과 기타 비용 250만 원을 빼면 잔액은 250만 원이야. 500만 원으로 표시되는 오류를 고치고 월 선택과 잔액 내림차순 정렬은 유지해 줘.';
const personal = '월 선택 기능을 유지하고 잔액 그래프를 녹색 세로 막대로 바꿔 줘.';
const truth = sales.map((r) => (r.cost == null || r.other == null ? null : r.sales - r.cost - r.other));
const table = `<div class="scroller"><table class="sales"><thead><tr><th>월</th><th>매출</th><th>원가</th><th>기타 비용</th><th>잔액</th></tr></thead>
  <tbody>${sales.map((r, i) => `<tr><td>${r.month}월</td><td>${number(r.sales)}</td><td>${number(r.cost)}</td><td>${number(r.other)}</td><td><b class="accent">${number(truth[i])}</b></td></tr>`).join('')}</tbody></table></div>`;
const labels = {
  title: '제목',
  formula: '잔액 계산식',
  filter: '월 선택',
  chart: '그래프',
  color: '색상',
  showCosts: '비용 표시',
  order: '정렬',
};
function diff(a, b) {
  const prev = JSON.parse(a.code),
    next = JSON.parse(b.code);
  const keys = Object.keys(labels).filter((k) => prev[k] !== next[k]);
  return keys.length
    ? `<div class="scroller"><table><thead><tr><th>항목</th><th>${a.label}</th><th>${b.label}</th></tr></thead><tbody>
    ${keys.map((k) => `<tr><td>${labels[k]}</td><td>${esc(prev[k])}</td><td class="accent">${esc(next[k])}</td></tr>`).join('')}</tbody></table></div>`
    : '<p>두 버전의 코드는 동일합니다.</p>';
}
export function create({ paint, path, control, run, trace }) {
  let versions = [],
    idx = -1,
    baseline = -1,
    prompt = base,
    diagnosis = '',
    failed = '',
    confirmed = false,
    loaded = false,
    loadTimer,
    showError = false;
  const current = () => versions[idx];
  function layout() {
    const v = current();
    const sourceTable = `${head('가상 카페 매출표 (만 원)', btn('source', 'CSV 원본', 'link'))}
      ${table}
      ${truth.includes(null) ? note('비용 미입력 월은 검산에서 제외합니다.', 'warn') : ''}`;
    const left = `${
      v
        ? `<details class="source-table"><summary>원본 매출표 확인</summary>${sourceTable}</details>`
        : `<h2 class="task-title">매출 분석 웹앱을 만들어 볼까요?</h2>${sourceTable}`
    }
      <div class="gap">${field('instruction', v ? '수정 요청 내용' : '웹앱 요구사항', prompt, 3)}</div>
      <div class="row gap-small">${v ? btn('filter', '월 선택 예시', 'link') + btn('personal', '화면 변경 예시', 'link') : ''}${btn('rules', '제작 가능 항목', 'link')}</div>
      ${v && showError ? `<div class="gap">${field('diagnosis', '확인한 오류', diagnosis, 2)}</div>` : ''}
      ${failed ? note(esc(failed) + ' 이전에 확인한 버전을 유지합니다.', 'error') : ''}
      <div class="actions build-actions">${v ? btn('fault', '오류 사본', 'secondary', !v.valid) + (!showError ? btn('report', '오류 입력', 'link') : '') + control('edit', '수정 요청', 'edit') : control('build', '웹앱 생성', 'build', 'primary full')}</div>
      ${
        versions.length
          ? `<div class="divide"><div class="pair"><h3>버전 관리</h3>${btn('versions', '버전 복원', 'link')}</div>
        <div class="row gap-small">${versions.map((v, i) => btn('select', v.label + (baseline === i ? ' · 보관' : ''), 'compact ' + (idx === i ? 'chosen' : ''), false, `data-index="${i}" aria-pressed="${i === idx}"`)).join('')}</div>
        ${baseline >= 0 && baseline !== idx ? `<details class="gap"><summary>보관한 버전과 변경 사항 비교</summary>${diff(versions[baseline], v)}</details>` : ''}</div>`
          : ''
      }`;
    if (!v) return [left, ''];
    const right = `${head(
      `실행 화면　<span class="accent small">${v.label}</span>`,
      `<div class="row">${btn('code', '코드 보기', 'link')}${btn('keep', '버전 보관', 'compact', !v.valid)}</div>`,
    )}
      <iframe id="preview" title="생성한 매출 분석 웹앱" sandbox="" referrerpolicy="no-referrer"></iframe>
      <div class="pair gap-small"><b class="${v.valid ? 'good' : 'alert'}">${v.valid ? '원본 검산 일치' : '원본 검산 불일치'}</b>
      <span class="small">${v.balances.map((b, i) => `${i + 1}월 <b class="${truth[i] === b ? '' : 'alert'}">${number(b)}</b>`).join('　')}만 원</span></div>
      ${!v.valid ? note('기타 비용이 빠진 계산식입니다. 표시 금액과 원본 잔액을 대조하고 수정 요청을 보내세요.', 'warn') : ''}
      <div class="save"><div class="pair"><label><input type="checkbox" id="confirm-code" ${confirmed ? 'checked' : ''} ${v.valid ? '' : 'disabled'}>계산값과 화면 동작 확인</label>
        ${btn('html', 'HTML 저장', 'primary', true, 'id="html"')}</div></div>`;
    return [left, right];
  }
  function choose(i) {
    idx = i;
    confirmed = false;
    failed = '';
    const v = current();
    showError = !v.valid;
    diagnosis = showError ? '3월 잔액이 원본 250만 원과 달리 500만 원으로 표시됨' : '';
    prompt = showError ? issue : v.filter ? personal : add;
  }
  function insert(code, spec, isCopy = false) {
    const check = inspect(code);
    const label = isCopy
      ? '오류 사본 ' + (1 + versions.filter((v) => v.copy).length)
      : 'v' + (1 + versions.filter((v) => !v.copy).length);
    versions.push({ label, code, spec, copy: isCopy, ...check });
    choose(versions.length - 1);
    trace(
      isCopy ? '계산 오류 사본 생성' : '웹앱 검산',
      { 버전: label, 기준: truth },
      { 잔액: check.balances, 계산일치: check.valid, 월선택: check.filter },
    );
    paint(isCopy || versions.length > 1 ? 4 : 3);
    window.scrollTo(0, 0);
  }
  function enable() {
    if (by('html')) by('html').disabled = !(loaded && confirmed && current()?.valid);
  }
  function after() {
    by('instruction').addEventListener('focus', () => path(current() ? 4 : 2));
    const f = by('preview'),
      v = current();
    clearTimeout(loadTimer);
    loaded = false;
    if (!f || !v) return;
    f.addEventListener(
      'load',
      () => {
        if (!f.isConnected || current() !== v) return;
        clearTimeout(loadTimer);
        loaded = true;
        enable();
      },
      { once: true },
    );
    f.srcdoc = html(v.code);
    loadTimer = setTimeout(() => {
      if (f.isConnected && !loaded) {
        f.remove();
        error('미리보기 연결 시간이 지났습니다. 버전 복원에서 이전 화면을 선택하세요.');
      }
    }, 7000);
  }
  async function action(key, b) {
    const v = current();
    switch (key) {
      case 'source':
        return modal(
          '가상 카페 매출 자료 · CSV',
          `<pre>${esc(['월,매출,원가,기타 비용', ...sales.map((s) => [s.month, s.sales, s.cost, s.other].join(','))].join('\n'))}</pre><p class="gap">단위는 만 원입니다. 원본에는 잔액 열이 없습니다.</p>`,
        );
      case 'rules':
        return modal(
          '웹앱 제작 범위',
          '<p>제목, 월 선택 메뉴, 그래프 형태와 색상, 비용 열 표시, 잔액 순 정렬을 지정할 수 있습니다.</p><p class="gap">AI가 작성한 프로그램 명세를 검사한 뒤 HTML과 CSS로 변환합니다. 외부 통신이나 임의의 스크립트 실행은 허용하지 않습니다.</p>',
        );
      case 'filter':
      case 'personal':
        prompt = key === 'filter' ? add : personal;
        by('instruction').value = prompt;
        by('instruction').focus();
        path(4);
        return;
      case 'build':
      case 'edit': {
        const input = { prompt };
        if (v) input.code = v.code;
        if (diagnosis.trim()) input.error = diagnosis;
        path(v ? 4 : 2);
        const result = await run(key, input);
        if (!result) return;
        try {
          insert(result.code, prompt);
        } catch {
          failed = '코드를 실행할 수 없습니다.';
          paint();
        }
        return;
      }
      case 'keep':
        if (!v.valid) return;
        baseline = idx;
        paint(5);
        toast(v.label + ' 버전을 비교 기준으로 보관했습니다.');
        return;
      case 'report':
        showError = true;
        paint(4);
        by('diagnosis').focus();
        return;
      case 'fault': {
        if (!v.valid) return;
        baseline = idx;
        insert(faulty(v.code), '기타 비용 항목을 뺀 수업용 오류 사본', true);
        return;
      }
      case 'code':
        return modal(
          v.label + ' · 실행 코드',
          `<p>AI가 작성한 프로그램 명세를 검사해 실행 파일로 변환합니다.</p>
        <pre class="gap">${esc(v.code)}</pre><details class="gap"><summary>변환한 HTML과 CSS 보기</summary><pre>${esc(html(v.code))}</pre></details>`,
          '',
          true,
        );
      case 'versions':
        path(5);
        return modal(
          '버전 복원',
          `<p>현재 창에 보관된 버전 중 하나를 선택하세요.</p>${versions
            .map(
              (
                item,
                i,
              ) => `<div class="divide"><div class="pair"><h3>${item.label}　${item.valid ? '검산 일치' : '검산 불일치'}</h3>
          ${btn('select', idx === i ? '선택됨' : '복원', 'compact', i === idx, `data-index="${i}"`)}</div><p class="gap-small">${esc(item.spec)}</p></div>`,
            )
            .join('')}`,
        );
      case 'select':
        by('overlay').close();
        choose(+b.dataset.index);
        trace('버전 복원', v.label, current().label);
        paint(5);
        window.scrollTo(0, 0);
        return;
      case 'html':
        if (confirmed && loaded && v.valid) {
          path(5);
          save('가상카페-매출분석-' + v.label + '.html', exportHtml(v.code), 'text/html');
        }
        return;
    }
  }
  function restore({ kind, result, trace: log }) {
    if (!['build', 'edit'].includes(kind) || !result.code) return false;
    const input = log?.[0]?.input;
    insert(result.code, input?.prompt || '복원한 웹앱');
    return true;
  }
  return {
    layout,
    action,
    after,
    needsRecovery: () => !current(),
    restore,
    field(el, name) {
      if (el.id === 'instruction') {
        prompt = el.value;
        path(current() ? 4 : 2);
      }
      if (el.id === 'diagnosis') diagnosis = el.value;
      if (el.id === 'confirm-code' && name === 'change') {
        confirmed = el.checked;
        path(5);
        enable();
      }
    },
  };
}
