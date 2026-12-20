import { check, token, recordAttempt } from './store.mjs';

// The board lives on the room, not on the user's device or in the AI log.
// Only opaque keys and self-ownership leave the server. Seat numbers stay private.
export function board(st, now, { teacher, key, method, data }) {
  const r = st.room;
  check(r?.status === 'active', 409, '수업을 진행하는 동안에만 함께 볼 수 있습니다.');
  const notes = r.notes ??= [];
  const owner = (n) => !teacher && n.owner === key;
  if (method === 'POST') {
    check(!teacher && data.room === r.id, 403, '현재 수업에서 다시 열어 주세요.');
    check(typeof data.text === 'string' && data.text.length <= 180);
    const text = data.text.trim().replace(/\s+/gu, ' ');
    check(text && !/[\p{Cc}\p{Cf}]/u.test(text), 400, '후기를 한 줄로 적어 주세요.');
    check(!/\d{2,3}[-. ]?\d{3,4}[-. ]?\d{4}|[^\s@]+@[^\s@]+\./u.test(text), 400,
      '연락처나 이메일은 지우고 올려 주세요.');
    const last = notes.find(owner);
    if (last?.text !== text) {
      check(recordAttempt(st, now, 'board:' + key, 12), 429, '잠시 뒤 다시 올려 주세요.');
      if (last) last.text = text;
      else notes.push({ id: token(), owner: key, label: r.nextLabel = (r.nextLabel || 0) + 1, text });
    }
  } else if (method === 'PATCH') {
    check(data.room === r.id, 409, '수업이 변경되었습니다.');
    const n = notes.find((item) => item.id === data.id);
    check(n && (teacher || owner(n)), 403, '이 글을 지울 수 없습니다.');
    notes.splice(notes.indexOf(n), 1);
  } else check(method === 'GET', 405);
  return { room: r.id, week: r.week, teacher,
    notes: notes.map((n) => ({ id: n.id, label: n.label, text: n.text, mine: owner(n) })) };
}
