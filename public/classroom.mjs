import { api, by, btn, esc, clock, modal, error, toast, saveState, readState } from '/agent-studio/ui.mjs';
import { teacherConsole } from '/agent-studio/teacher.mjs';
import { workshop } from '/agent-studio/workspace.mjs';

const faculty = /\/teacher\/?$/.test(location.pathname);
const voicePage = /\/voice\/?$/.test(location.pathname);
const main = by('main');
let state = null,
  lastView,
  serverOffset = 0,
  view,
  writing = false,
  loading = false,
  serial = 0,
  offline = false;
const seconds = () => Math.ceil(((state?.room?.ends ?? state?.ends ?? 0) - Date.now() - serverOffset) / 1000);

function zoom(on) {
  document.documentElement.classList.toggle('large', on);
  by('zoom').setAttribute('aria-pressed', String(on));
  by('zoom-label').textContent = on ? '기본 크기' : '글자 확대';
  by('zoom').setAttribute('aria-label',by('zoom-label').textContent);
  saveState('large', on ? '1' : '0');
}
zoom(readState('large') === '1');
by('zoom').onclick = () => zoom(!document.documentElement.classList.contains('large'));
by('help').onclick = () =>
  modal(
    '이용 안내',
    faculty
      ? `<div class="stack">
  <p>실습 주차, 좌석 수, 수업 시간과 사용 한도를 확인하고 수업을 열어 주세요. 접속 주소와 수업 코드는 수업 중에만 공유해 주세요.</p>
  <p>신청자의 화면과 요청 번호를 대조한 뒤 승인해 주세요. 기기를 바꿀 때는 앞선 좌석을 회수한 후 새 신청을 승인해 주세요.</p>
  <p>일시정지 중에도 수업 시간은 흘러갑니다. 종료하면 모든 좌석에서 AI 호출이 차단됩니다. 수강생이 결과를 저장했는지 먼저 확인해 주세요.</p></div>`
      : `<div class="stack">
  <p>강사가 안내한 코드를 입력해 입장을 요청하세요. 화면의 요청 번호를 강사에게 보여 주면 승인 후 실습실이 열립니다.</p>
  <p>강사의 시연을 본 뒤 각자 지시를 입력하고 실행하세요. 실행 기록에서 입력과 결과를 확인할 수 있습니다. 화면 위의 남은 시간을 누르면 좌석 번호와 실행 횟수가 표시됩니다.</p>
  <p>수업용 가상 자료만 사용하세요. ${state?.practice ? '이 수업은 도구를 실행하고 정해진 규칙으로 답변을 만듭니다. 외부 AI 호출은 없습니다.' : '수업 중 입력한 내용은 이번 주 AI 서비스에 전달됩니다.'} 실제 경력이나 연락처 등 개인정보는 입력하지 마세요.</p>
  ${state?.week === 1 ? '<p>예산과 지역, 회원 할인은 화면에 지정한 조건을 따릅니다. 문의 초안은 파일에만 저장되며 실제로 전송되지 않습니다.</p>' : ''}
  ${state?.week === 2 ? '<p>문자로 대화하고 기기의 한국어 음성으로 답변을 들어 보세요. 대화 역할을 바꾸면 앞선 대화는 지워집니다.</p>' : ''}
  <p>‘함께 보기’에 쓴 글은 이번 수업에서만 공유됩니다. 내 글은 수정하거나 삭제할 수 있습니다.</p>
  <p>파일은 현재 사용 중인 기기에 저장됩니다. 새로고침하면 작업 내용이 지워져도 남은 횟수는 그대로입니다. 창을 닫기 전에 파일을 저장하세요.</p></div>`,
  );

function entrance(s) {
  if (s.status === 'waiting') {
    return `<section class="join-screen" aria-labelledby="join-title">
      <div class="join-icon"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h12m-5-5 5 5-5 5M13 3h7v18h-7"/></svg></div>
    <h1 id="join-title">입장 승인 대기</h1>
      <p>요청 번호를 강사에게 보여 주세요.<br>승인되면 자동으로 입장합니다.</p>
      <div class="request-number">내 요청 번호<strong class="display-code">${esc(s.request)}</strong></div>
      ${btn('refresh', '승인 상태 확인', 'full')}
    </section>`;
  }
  const open = s.status === 'open';
  const hint = open
    ? '강사가 안내한 수업 코드 6자리를 입력하세요.'
    : '강사가 수업을 열면 코드를 입력할 수 있습니다.';
  return `<section class="join-screen" aria-labelledby="join-title">
    <div class="join-icon"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h12m-5-5 5 5-5 5M13 3h7v18h-7"/></svg></div>
    <h1 id="join-title">수업 입장</h1>
    <form id="enter">
      <label for="code">수업 코드</label>
      <input id="code" name="code" aria-label="수업 코드" aria-describedby="join-hint"
        type="text" inputmode="numeric" autocomplete="off" pattern="[0-9]{6}" maxlength="6"
        placeholder="수업 코드 6자리" title="숫자 6자리를 입력하세요." required ${open ? '' : 'disabled'}>
      <button class="primary full" ${open ? '' : 'disabled'}>입장 요청</button>
    </form>
    <p id="join-hint">${hint}</p>
    ${open ? '' : btn('refresh', '수업 상태 다시 확인', 'link')}
  </section>`;
}
function tick() {
  const left = seconds();
  if (by('timer')) by('timer').textContent = clock(left);
  if (!faculty && view) {
    const stopped = ['ended', 'closed', 'open', 'waiting'].includes(state.status) || left <= 0;
    const held = state.status === 'paused';
    by('status').textContent = stopped
      ? '수업 또는 좌석 이용이 종료됐습니다. 현재 창의 결과를 저장한 뒤 입장 화면으로 돌아가세요.'
      : held
        ? '강사가 실습을 일시정지했습니다. 재개되면 다시 실행할 수 있습니다.'
        : left <= 300
          ? '종료까지 5분 이내입니다. 작업 중인 결과를 파일로 저장하세요.'
          : '';
    if (stopped) by('status').innerHTML += ' ' + btn('return', '입장 화면', 'link');
    if (by('share-review')) {
      by('share-review').hidden = stopped;
      by('share-review').disabled = held;
    }
    view.tick(left, stopped || held);
  }
}
function accept(s) {
  const prev = state;
  state = s;
  serverOffset = (s.now || Date.now()) - Date.now();
  by('provider').textContent = s.practice ? (s.seat || faculty ? '예시 응답 수업' : '') : s.demo
    ? '모의 시험 · AI 미연결'
    : !faculty && s.week && s.seat
      ? (s.week === 3 ? 'OpenAI' : 'Gemini') + ' 연결 수업'
      : '';
  if (faculty) {
    if (!view) view = teacherConsole({ main, write });
    view.update(s);
    tick();
    return;
  }
  if (s.status === 'active' || s.status === 'paused') {
    if ((s.week === 2) !== voicePage) {
      location.replace('/agent-studio' + (s.week === 2 ? '/voice' : ''));
      return;
    }
    if (!view || prev?.seat !== s.seat || prev?.week !== s.week) {
      view?.dispose();
      view = workshop({ main, get: () => state, seconds, refresh });
    }
    view.update(s);
  } else if (!view) {
    const key = s.status + '-' + s.request;
    if (key !== lastView) {
      main.innerHTML = entrance(s);
      if (prev?.status === 'waiting') error('입장 요청이 종료됐습니다. 강사에게 다시 확인해 주세요.');
      lastView = key;
    }
  }
  tick();
}
async function refresh(manual = false) {
  if (writing || (loading && !manual)) return;
  const id = ++serial;
  loading = true;
  if (manual) error();
  try {
    const next = await api(faculty ? 'classes' : 'join');
    if (serial !== id) return;
    if (offline) error();
    offline = false;
    accept(next);
    if (manual) toast('수업 상태를 확인했습니다.');
  } catch (e) {
    if (serial !== id) return;
    if (faculty && e.status === 401) accept({ login: true });
    else {
      offline = true;
      error(e.message);
      if (!state) {
        main.innerHTML = `<div class="opening"><h1>수업 상태 확인 대기</h1><p class="gap">네트워크와 서버 연결을 확인한 다음 다시 시도해 주세요.</p><div class="actions">${btn('refresh', '다시 연결', 'primary')}</div></div>`;
      }
    }
  } finally {
    if (serial === id) loading = false;
  }
}
async function write(path, method, data) {
  if (writing) return;
  ++serial;
  writing = true;
  loading = false;
  error();
  const button = document.activeElement;
  if (button?.tagName === 'BUTTON') button.disabled = true;
  try {
    const next = await api(path, method, data);
    by('overlay').close();
    offline = false;
    accept(path === 'logout' ? { login: true } : next);
  } catch (e) {
    by('overlay').close();
    if (e.status === 401 && faculty) accept({ login: true });
    error(e.message);
  } finally {
    writing = false;
    if (button?.isConnected && button.tagName === 'BUTTON') button.disabled = false;
  }
}
if (faculty) {
  document.body.classList.add('faculty');
  by('mode').hidden = false;
  by('mode').textContent = '강사 관리';
  by('other').href = '/agent-studio';
  by('other').textContent = '수강생 입장 화면';
  by('footnote').hidden = false;
  by('footnote').textContent = '수강생의 요청 번호와 화면의 번호를 대조한 후 승인하세요.';
}
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'enter') return write('join', 'POST', { code: by('code').value.trim() });
  view?.submit?.(e.target);
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  const key = b.dataset.do;
  if (key === 'close') return by('overlay').close();
  if (key === 'return') return location.replace('/agent-studio');
  if (key === 'refresh') return refresh(true);
  try {
    await view?.action(key, b);
  } catch (err) {
    by('overlay').close();
    error(err.message);
  }
});
for (const name of ['change', 'input']) document.addEventListener(name, (e) => view?.field?.(e.target, name));
window.addEventListener('pagehide', () => view?.dispose?.());
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
refresh();
setInterval(() => {
  if (!faculty || !state?.login) refresh();
}, 4000);
setInterval(tick, 1000);
