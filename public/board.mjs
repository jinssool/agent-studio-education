import { api, esc } from '/agent-studio/ui.mjs';

const questions = [
  '', '어떤 근거 때문에 선택이 달라졌나요?', 'AI가 다시 확인해야 했던 조건은 무엇인가요?',
  '내가 만든 앱의 계산을 어떻게 검산했나요?', '검토를 거쳐 어떤 표현을 고쳤나요?',
];
const teacher = location.pathname.replace(/\/$/, '').endsWith('/teacher');
const path = teacher ? 'teacher/board' : 'board';
const dialog = document.createElement('dialog');
dialog.id = 'class-board';
dialog.setAttribute('aria-labelledby', 'board-title');
document.body.append(dialog);
let seq = 0, poll, room, writing = false, latest = '';
const at = (id) => dialog.querySelector('#review-' + id);
const status = (m) => { at('status').textContent = m; };
const post = () => at('post');
function update(data) {
  if (room && room !== data.room) return dialog.close();
  room = data.room;
  const items = JSON.stringify(data.notes);
  if (latest === items) return;
  latest = items;
  const notes = data.notes.slice().reverse();
  if (post()) {
    const own = notes.find(n => n.mine);
    post().textContent = own ? '내 후기 수정' : '익명으로 올리기';
    if (own && !at('text').value) at('text').value = own.text;
  }
  at('list').innerHTML = notes.length ? notes.map(n =>
    '<article><div><b>익명 ' + n.label + (n.mine ? ' · 내 글' : '') + '</b>' +
      (n.mine || teacher ? '<button type="button" data-remove="' + esc(n.id) + '">삭제</button>' : '') +
    '</div><p>' + esc(n.text) + '</p></article>').join('') :
    '<p class="board-empty">아직 올라온 후기가 없습니다.</p>';
}
async function request(method, value) {
  if (writing || !dialog.open) return;
  clearTimeout(poll);
  const task = ++seq;
  writing = method !== 'GET';
  if (post()) post().disabled = writing || !room;
  try {
    const data = await api(path, method, value);
    if (!dialog.open || task !== seq) return;
    if (method === 'PATCH' && at('text')) at('text').value = '';
    if (method !== 'GET') status(method === 'POST' ? '후기를 올렸습니다.' : '삭제했습니다.');
    else if (at('status').dataset.network) status('');
    delete at('status').dataset.network;
    update(data);
  } catch (err) {
    if (!dialog.open || task !== seq) return;
    if ([401,403,409].includes(err.status)) return dialog.close();
    if (!err.status || err.status >= 500) at('status').dataset.network = '1';
    status(err.message);
  } finally {
    if (task === seq) {
      writing = false;
      if (post()) post().disabled = !room;
      if (dialog.open) poll = setTimeout(() => request('GET'), document.hidden ? 12000 : 3000);
    }
  }
}
document.addEventListener('click', (event) => {
  const b = event.target.closest('[data-do=board]');
  if (!b || b.disabled || dialog.open) return;
  event.preventDefault();
  const week = Number(b.dataset.week);
  latest = '';
  room = null;
  dialog.innerHTML = '<div class="board-top"><h2 id="board-title">함께 보기</h2>' +
    '<button id="review-close" type="button" aria-label="닫기">닫기</button></div>' +
    '<div class="board-content"><h3>' + esc(questions[week] || '어떤 점이 새로웠나요?') + '</h3>' +
    (teacher ? '' : '<form id="review-form"><label for="review-text">같은 수업에 참여한 분들만 읽을 수 있습니다.</label>' +
      '<textarea id="review-text" maxlength="180" rows="3" required placeholder="개인정보 없이 한 줄 후기를 남겨 주세요."></textarea>' +
      '<div class="board-send"><button id="review-post" type="submit" disabled>익명으로 올리기</button></div></form>') +
    '<p role="status" id="review-status"></p><section id="review-list" aria-label="수업 후기" aria-live="polite"></section></div>';
  at('close').onclick = () => dialog.close();
  if (at('form')) at('form').onsubmit = (ev) => {
    ev.preventDefault();
    if (!at('text').value.trim()) return status('후기를 한 줄로 적어 주세요.');
    request('POST', {room, text:at('text').value.trim()});
  };
  dialog.showModal();
  request('GET');
}, true);
dialog.addEventListener('click', e => {
  const b = e.target.closest('button[data-remove]');
  if (b && !writing && window.confirm('이 후기를 삭제할까요?')) request('PATCH', {room, id:b.dataset.remove});
});
dialog.addEventListener('close', () => {
  clearTimeout(poll);
  seq++;
  latest = '';
  room = null;
  writing = false;
  dialog.replaceChildren();
});
document.addEventListener('visibilitychange', () => {
  if (dialog.open && !document.hidden) request('GET');
});
window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); });
