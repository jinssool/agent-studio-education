import {
  by,
  boardButton,
  btn,
  titles,
  mark,
  head,
  esc,
  number,
  stat,
  modal,
  counts,
  allowances,
} from '/agent-studio/ui.mjs';
const base = [2000, 5000, 4000, 4000];
const status = { idle: '대기', busy: '실행 중', done: '완료', error: '장애', released: '회수' };
const topics = [
  '광고·후기 분석과 중고 매물 탐색',
  '식당 섭외와 경력 인터뷰',
  '매출 분석 웹앱 제작',
  '멘토 지원 소개문과 대본 검수',
];
const label = [
  '새 상품 2회, 중고 매물 2회',
  '섭외와 인터뷰 각 2분, 장애 시 문자 3회',
  '생성 1회, 수정 4회',
  '초안 1회, 팀 2회, 비교 1회, 수정·변환 2회',
];
const logout = btn('logout', '로그아웃', 'link');
function access() {
  return `<div class="lobby"><section><div class="eyebrow">수업 관리</div><h1>강사 전용 실습실</h1>
    <p>수업 개설과 좌석 승인, 이용 한도 조정, 일시정지와 종료를 관리합니다. 수강생에게는 입장 화면만 안내해 주세요.</p>
    <div class="divide"><a href="/agent-studio">수강생 입장 화면으로 이동</a></div>
    </section><section class="entry"><h2>강사 로그인</h2>
    <form id="signin"><label class="caption" for="password">강사 비밀번호</label>
      <input id="password" type="password" autocomplete="current-password" required maxlength="256">
      <button class="primary full">로그인</button></form>
    <p class="small">개인 API 키나 사이트의 다른 비밀번호는 이곳에 입력하지 마세요.</p></section></div>`;
}
function plan(ready, practice) {
  return `<div class="intro"><h1>수업 개설</h1>${logout}</div>
    <div class="desk staff"><section>${head('수업 설정', '<span class="dim">1개 회차</span>')}
      <form id="open" class="stack">
        <div><label class="caption" for="week">실습 주차</label>
          <select class="full" id="week">${titles
            .slice(1)
            .map((t, i) => `<option value="${i + 1}">${i + 1}주차　${t}</option>`)
            .join('')}</select></div>
        <div class="split"><div><label class="caption" for="capacity">정원 (명)</label><input type="number" id="capacity" min="1" max="10" value="10" required></div>
          <div><label class="caption" for="minutes">수업 시간 (분)</label><input type="number" id="minutes" min="1" max="90" value="90" required></div></div>
        <div ${practice ? 'hidden' : ''}><label class="caption" for="budget">수업 전체 AI 사용 한도 (원)</label><input type="number" id="budget" min="1" value="2000" max="7000" required>
          <div id="reserve" class="fine gap-small"></div></div>
        <p class="fine" id="providerHelp"></p>
        <button id="start" class="primary full">수업 열기</button>
      </form>
    </section>
    <section>${head('주차별 기본 배정', '<span class="fine">최대 10명</span>')}
      <div class="scroller"><table><thead><tr><th>주차</th><th>학습 주제와 좌석당 사용량</th><th class="money">${practice?'비용':'기본 한도'}</th><th>설정</th></tr></thead>
      <tbody>${topics.map((t, i) => `<tr id="setting${i + 1}"><td>${i + 1}주</td><td><b>${t}</b><br><span class="fine">${practice && i === 1 ? '문자 대화 3회, 기기 음성으로 답변 듣기' : label[i]}</span></td><td class="money">${practice?'0':number(base[i])}원</td><td>${ready[i] ? mark('준비', 'on') : mark('미설정')}</td></tr>`).join('')}</tbody></table></div>
      <div class="note" ${practice ? 'hidden' : ''}><strong>운영 전 확인</strong><p class="gap-small">수업 코드와 요청 번호를 강의실 안에서만 공유하세요. 2주차는 헤드셋을 착용하고 5명씩 교대로 통화합니다.</p><p class="gap-small">수업 한도는 신규 요청을 제한하는 기준입니다. 모델별 실제 요금과 계정 한도는 공급자 화면에서 확인하세요.</p></div>
    </section></div>`;
}
function consoleBody(room, practice) {
  const { week, capacity, seats, spent, held, budget, pending, code } = room;
  const ended = room.status === 'ended',
    paused = room.status === 'paused';
  const remaining = Math.max(0, budget - spent - held);
  const current = seats.filter((s) => s.status !== 'released').length;
  const publicLink = location.origin + '/agent-studio';
  return `<div class="intro"><div class="title"><span class="week">${week}주차</span><h1>${titles[week]}</h1></div>
    <div class="row">${ended ? '' : boardButton(week,paused)}${ended ? mark('수업 종료') : paused ? mark('일시정지', 'hold') : mark('수업 중', 'on')} ${logout}</div></div>
    <div class="desk staff">
    <section>${head(ended ? '종료 확인' : '수업 운영', ended ? '' : '<span class="dim">남은 시간　<b id="timer"></b></span>')}
      ${
        ended
          ? `<div class="panel"><h3>이 수업은 종료됐습니다.</h3><p>입장 코드가 폐기됐습니다. 수강생은 현재 창에 남은 결과만 저장할 수 있습니다.</p></div>
        <div class="actions">${btn('new', '새 수업 준비', 'primary')}</div>`
          : `<div class="pair panel">
        <div><b>수업 코드</b><div id="roomCode" class="display-code gap-small">${esc(code)}</div></div>
        ${location.origin === 'https://jinsol.kim' ? '<img width="110" height="110" alt="수강생 입장 QR 코드" src="/agent-studio/lib/join.png">' : ''}</div>
        <div class="fine gap"><a href="${esc(publicLink)}" target="_blank" rel="noopener">${esc(publicLink)}</a></div>
        <div class="actions">${paused ? btn('resume', '재개', 'primary') : btn('pause', '일시정지')}${btn('end', '수업 종료', 'danger')}</div>
        ${paused ? '<div class="note warn">신규 실행을 중지했습니다. 재개해도 종료 시각은 바뀌지 않습니다.</div>' : ''}`
      }
      <div class="divide" ${practice ? 'hidden' : ''}><h3>회차별 사용 한도</h3><div class="ledger gap">${stat('전체 한도', number(budget) + '원')}${stat('사용', number(spent) + '원')}${stat('예약', number(held) + '원')}${stat('잔여', number(remaining) + '원')}</div>

        <p class="fine">예약 금액 중 정산 대기　${number(room.uncertain)}원</p>
        <details class="gap"><summary>회차별 모델 사용량</summary>
          ${
            Object.keys(room.usage || {}).length
              ? `<div class="scroller"><table><thead><tr><th>모델</th><th>호출</th><th>입력 토큰</th><th>출력 토큰</th><th>통화</th></tr></thead>
          <tbody>${Object.entries(room.usage)
            .map(
              ([model, u]) =>
                `<tr><td>${esc(model)}</td><td>${number(u.calls)}회</td><td>${number(u.input)}</td><td>${number(u.output)}</td><td>${number(u.seconds)}초</td></tr>`,
            )
            .join('')}</tbody></table></div>`
              : '<p class="fine">아직 집계된 사용량이 없습니다.</p>'
          }
        </details></div>
    </section><section>${head(ended ? '수업 기록' : '입장 요청', ended ? '' : `<strong class="accent">${pending.length}명 대기</strong>`)}
      ${
        ended
          ? '<p>수업이 끝나 모든 좌석의 이용 권한을 해제했습니다.</p>'
          : `
      ${pending.length ? pending.map((s) => `<div class="pair request"><b>요청 번호　${esc(s.request)}</b><div class="row">${btn('approve', '승인', 'compact primary', paused, `data-request="${esc(s.request)}"`)}${btn('reject', '거절', 'compact', false, `data-request="${esc(s.request)}"`)}</div></div>`).join('') : '<p class="dim">대기 중인 신청이 없습니다. 번호를 확인한 뒤 입장을 승인하세요.</p>'}
      <div class="divide">${head('좌석 현황', `<strong>${current}명 / 정원 ${capacity}명</strong>`)}</div>
      ${
        seats.length
          ? `<div class="scroller"><table class="seats"><thead><tr><th>좌석</th><th>상태</th><th>남은 횟수</th><th>관리</th></tr></thead>
        <tbody>${seats
          .map(
            (
              s,
            ) => `<tr><td>${s.seat}번</td><td>${mark(status[s.status] || '대기', s.status === 'busy' ? 'on' : s.status === 'error' ? 'hold' : '')}</td>
          <td>${counts(s.remaining)}</td><td>${s.status === 'released' ? '재배정 대기' : btn('manage', '관리', 'compact', false, `data-seat="${s.seat}" aria-label="${s.seat}번 좌석 관리"`)}</td></tr>`,
          )
          .join('')}</tbody></table></div>`
          : '<p class="panel">승인한 좌석과 남은 사용량이 여기에 표시됩니다.</p>'
      }
        <p class="fine gap">좌석을 회수해도 사용량은 초기화되지 않습니다. ‘함께 보기’에 직접 올린 후기만 같은 수업 안에서 공유됩니다.</p>`
      }
    </section></div>`;
}
export function teacherConsole({ main, write }) {
  let previous = '',
    state,
    fresh = false;
  const patch = (action, extra = {}) =>
    write('classes/' + encodeURIComponent(state.room.id), 'PATCH', { action, ...extra });
  function setting(reset) {
    const i = +by('week').value - 1;
    if (reset) by('budget').value = base[i];
    by('budget').max = base[i] + 5000;
    by('reserve').textContent =
      `기본 ${number(base[i])}원 · 예비비 추가 배정 ${number(Math.max(0, +by('budget').value - base[i]))}원`;
    base.forEach((_, j) => by('setting' + (j + 1)).classList.toggle('changed', i === j));
    by('providerHelp').textContent = state.practice ? '외부 AI 호출 없이 수업용 도구를 실행합니다. 응답은 예시 규칙에 따라 달라집니다.' : state.ready[i]
      ? state.demo
        ? '모의 시험입니다. 외부 AI 서비스 비용이 발생하지 않습니다.'
        : `${i === 2 ? 'OpenAI' : 'Gemini'} 사용 설정을 확인했습니다. 개설 후 수강생 요청에 요금이 발생할 수 있습니다.`
      : '선택한 주차의 AI 연결 설정을 먼저 확인하세요.';
    by('start').disabled = !state.ready[i];
  }
  function update(s) {
    state = s;
    if (s.room?.status === 'active') fresh = false;
    const setup = !s.login && (!s.room || (fresh && s.room.status === 'ended'));
    const key = s.login ? 'login' : setup ? 'plan' + JSON.stringify(s.ready) : JSON.stringify(s.room);
    if (previous === key) return;
    previous = key;
    if (s.login || setup || s.room?.status === 'ended') by('overlay').close();
    main.innerHTML = s.login ? access() : setup ? plan(s.ready, s.practice) : consoleBody(s.room, s.practice);
    if (setup) setting(true);
  }
  return {
    update,
    field(el, name) {
      if (el.id === 'week' && name === 'change') setting(true);
      if (el.id === 'budget') setting(false);
    },
    submit(form) {
      if (form.id === 'signin') write('login', 'POST', { password: by('password').value });
      if (form.id === 'open') {
        const data = Object.fromEntries(
          ['week', 'capacity', 'minutes', 'budget'].map((k) => [k, Number(by(k).value)]),
        );
        if (data.budget > base[data.week - 1] && !confirm('기본 한도를 넘는 예비비를 배정할까요?')) return;
        write('classes', 'POST', data);
      }
    },
    action(key, b) {
      const seat = +b.dataset.seat;
      switch (key) {
        case 'logout':
          return write('logout', 'POST', {});
        case 'new':
          fresh = true;
          return update(state);
        case 'approve':
        case 'reject':
          return patch(key, { request: b.dataset.request });
        case 'pause':
        case 'resume':
          return patch(key);
        case 'end':
          return modal(
            '수업 종료',
            '<p>입장 코드와 모든 좌석 권한이 해제됩니다. 수강생이 결과를 저장할 시간을 확인한 후 종료해 주세요.</p>',
            btn('close', '취소') + btn('confirm-end', '종료 확정', 'danger'),
          );
        case 'confirm-end':
          return patch('end');
        case 'manage': {
          const s = state.room.seats.find((r) => r.seat === seat);
          const options = Object.entries(s.remaining)
            .map(([k, v]) => `<option value="${esc(k)}">${esc(allowances[k])}　잔여 ${v}회</option>`)
            .join('');
          return modal(
            `${seat}번 좌석 관리`,
            `<p>회차별 공통 잔액이 있어야 추가 실행할 수 있습니다. 항목을 선택하면 해당 작업의 한도만 1회 늘어납니다.</p>
            <div class="row gap"><select id="kind" class="grow" aria-label="추가할 작업">${options}</select>${btn('extend', '1회 추가', 'primary', false, `data-seat="${seat}"`)}</div>
            <div class="divide"><p>기기 교체 시 기존 접속을 끝내고 남은 횟수를 유지합니다.</p></div>`,
            btn('release', '좌석 회수', 'danger', false, `data-seat="${seat}"`),
          );
        }
        case 'extend':
          return patch('extend', { seat, kind: by('kind').value });
        case 'release':
          if (confirm(`${seat}번 좌석의 현재 접속을 해제할까요?`)) return patch('release', { seat });
          break;
      }
    },
  };
}
