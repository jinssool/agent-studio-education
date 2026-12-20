// 외부 응답과 입력문은 HTML에 삽입하기 전 반드시 이스케이프한다.
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const number = (n) => (Number.isFinite(n) ? n.toLocaleString('ko-KR') : '—');
export const pad = (n) => String(n).padStart(2, '0');
export const clock = (s) => `${pad(Math.floor(Math.max(0, s) / 60))}:${pad(Math.max(0, s) % 60)}`;
export const by = (id) => document.getElementById(id);
export const titles = [
  '',
  'AI 쇼핑 비서',
  '실시간 음성 에이전트',
  '바이브코딩과 매출 대시보드',
  '멀티에이전트와 AI 업무 팀',
];
export const allowances = {
  newGoods: '새 상품',
  usedGoods: '중고',
  shop: '식당 섭외',
  career: '인터뷰',
  chat: '문자',
  build: '생성',
  edit: '수정',
  draft: '초안',
  team: '팀',
  compare: '비교',
  revise: '수정·변환',
};
export const counts = (r) =>
  Object.entries(r || {})
    .map(([k, v]) => `${esc(allowances[k])} ${number(v)}회`)
    .join(' · ');
export const field = (k, title, value, rows = 3, len = 600) =>
  `<label class="caption" for="${k}">${title}</label><textarea id="${k}" rows="${rows}" maxlength="${len}">${esc(value)}</textarea>`;
export const head = (title, extra = '') => `<div class="heading"><h2>${title}</h2>${extra}</div>`;
export const btn = (k, label, style = '', disabled = false, attrs = '') =>
  `<button type="button" data-do="${esc(k)}" class="${style}" ${disabled ? 'disabled' : ''} ${attrs}>${label}</button>`;
export const stat = (key, val) => `<dl><dt>${esc(key)}</dt><dd>${esc(val)}</dd></dl>`;
export const mark = (label, status = '') => `<span class="light ${status}">${label}</span>`;
export const note = (text, style = '') => `<div class="note ${style}">${text}</div>`;
export const icon = (n) => {
  const shapes = [
    '<path d="M5 6h14v12H5zm6 12v3m-3 0h8M9 12h6"/>',
    '<path d="M5 3l2 1.5L9.5 3 12 4.5 14.5 3 17 4.5 19 3v18l-2-1.5-2.5 1.5-2.5-1.5L9.5 21 7 19.5 5 21zM8 9h8M8 12h8M8 15h4"/>',
    '<path d="M5 16a7 7 0 010-8m14 8a7 7 0 000-8M8 19a10 10 0 01-6-3M8 9v6m4-10v14m4-11v8"/>',
    '<path d="M3 4h18v16H3zm0 4h18M7 14v2m5-5v5m5-3v3"/>',
    '<rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="3" width="7" height="6" rx="1"/><rect x="8" y="16" width="8" height="5" rx="1"/><path d="M6.5 9v3.5h11V9M12 13v3"/>',
  ];
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[n]}</svg>`;
};
export const empty = (n, title) => `<div class="empty">${icon(n)}<h3>${title}</h3></div>`;

let timer;
export function toast(msg) {
  by('toast').textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => {
    by('toast').textContent = '';
  }, 3500);
}
export function error(msg = '') {
  by('errors').textContent = msg;
  if (msg && by('errors').getBoundingClientRect().bottom < 0)
    by('errors').scrollIntoView({ block: 'center' });
}
export function modal(title, body, actions = '', wide = false) {
  const d = by('overlay');
  d.innerHTML = `<div class="heading"><h2 id="modalTitle">${esc(title)}</h2>${btn('close', '닫기', 'compact')}</div><div class="dialog-body">${body}</div>${actions ? `<div class="actions">${actions}</div>` : ''}`;
  d.classList.toggle('wide', wide);
  if (!d.open) d.showModal();
}
export function save(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.download = name;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast(name + ' 파일을 내려받습니다.');
}
export async function api(path, method = 'GET', payload, signal) {
  let r;
  try {
    r = await fetch('/agent-studio/api/' + path, {
      method,
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
      ...(payload ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('서버 연결이 끊겼습니다. 연결과 남은 횟수를 확인한 뒤 다시 시도해 주세요.');
  }
  let data;
  try {
    data = await r.json();
  } catch {
    data = {};
  }
  if (!r.ok)
    throw Object.assign(
      new Error(data.error || '요청을 처리하지 못했습니다. 강사에게 수업 상태를 확인해 주세요.'),
      { status: r.status },
    );
  return data;
}
export function saveState(key, value) {
  try {
    sessionStorage.setItem('studio.' + key, value);
  } catch {
    /* 저장 차단 시 현재 탭의 표시만 유지 */
  }
}
export function readState(key) {
  try {
    return sessionStorage.getItem('studio.' + key);
  } catch {
    return null;
  }
}

export function boardButton(week, paused = false) {
  return btn(
    'board',
    '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="3.6"/><path d="M2 20v-1a7 5 0 0 1 14 0v1m0-16a3 3 0 0 1 0 6m2 4c3 1 4 2 4 6"/></svg>함께 보기',
    'board-button',
    paused,
    `id="share-review" data-week="${week}"`,
  );
}
