import {
  boardButton,
  by,
  esc,
  api,
  btn,
  titles,
  counts,
  allowances,
  toast,
  error,
  pad,
} from '/agent-studio/ui.mjs';
const steps = [
  [],
  ['구매 조건', '광고·후기', '중고 탐색', '후보 비교', '결과 저장'],
  ['통화 준비', '식당 섭외', '인원 정정', '문의 메모', '경력 인터뷰'],
  ['자료 확인', '제작 요청', '실행 화면', '기능 추가', '버전 관리'],
  ['경력 자료', '역할 설정', '팀 실행', '검수 비교', '확정·저장'],
];
const files = ['', 'shopping', 'call', 'coding', 'team'];
const describe = (x) => esc(typeof x === 'string' ? x : JSON.stringify(x, null, 2));
export function workshop({ main, get, seconds, refresh }) {
  const week = get().week;
  let retrieving = false,
    lab,
    logs = [],
    job = null,
    blocked = false,
    disposed = false,
    step = 1;
  const path = (num) => {
    step = num;
    by('steps').innerHTML = steps[week]
      .map((n, i) => `<li ${num === i + 1 ? 'aria-current="step"' : ''}><span>${pad(i + 1)}</span>${n}</li>`)
      .join('');
  };
  const trace = (tool, input, output) => {
    logs.unshift({ tool, input, output });
    if (logs.length > 80) logs.pop();
    const list = by('trace');
    if (!list) return;
    by('total').textContent = logs.length + '건';
    list.insertAdjacentHTML(
      'afterbegin',
      `<details><summary><small>${new Date().toLocaleTimeString('ko-KR', { hour12: false })}</small>${esc(tool)}</summary>
      <div class="split"><div><h4>입력</h4><pre>${describe(input)}</pre></div><div><h4>반환값</h4><pre>${describe(output)}</pre></div></div></details>`,
    );
    if (list.children.length > 80) list.lastElementChild.remove();
  };
  const control = (key, label, kind, style = 'primary', disabled = false) =>
    btn(key, label, style, disabled, `data-kind="${kind}" data-locked="${disabled ? '1' : '0'}"`);
  // 새로고침으로 작업창이 비었을 때만 자기 좌석의 마지막 결과를 요청한다.
  // 작업 원문과 결과를 브라우저 저장소에 복제하지 않는다.
  function recovery() {
    const kind = week === 3 ? 'build' : 'draft';
    const s = get();
    if (!lab?.needsRecovery?.() || s.remaining?.[kind] !== 0 || blocked || job || s.status !== 'active')
      return '';
    const hasSaved =
      s.lastId && (!s.lastKind || s.lastKind === kind || (week === 3 && s.lastKind === 'edit'));
    const label = week === 3 ? '웹앱 생성' : '초안 작성';
    const tip = hasSaved ? '마지막 실행 결과를 불러오면 횟수가 차감되지 않습니다. 복구할 수 없으면 ' : '';
    return `<div class="note warn pair"><span>${tip}강사에게 ${label} 1회 추가를 요청하세요.</span>${hasSaved ? btn('recover', '마지막 결과 복원', 'compact', retrieving) : ''}</div>`;
  }
  async function recover() {
    const { lastId } = get();
    if (!lastId || !recovery() || retrieving) return;
    retrieving = true;
    error();
    lock();
    try {
      const response = await api('runs/' + encodeURIComponent(lastId));
      if (disposed || blocked || get().status !== 'active' || lastId !== get().lastId) return;
      if (response.id !== lastId || !response.result || !lab.needsRecovery() || !lab.restore(response))
        throw new Error();
      for (const t of response.trace || []) trace(t.tool, t.input, t.output);
      toast('마지막 작업 결과를 복원했습니다.');
    } catch {
      if (!disposed) error('저장된 결과를 불러올 수 없습니다. 강사에게 사용 횟수 추가를 요청하세요.');
    } finally {
      retrieving = false;
      if (!disposed) lock();
    }
  }
  function lock() {
    if (!by('desk')) return;
    const recoveryTip = recovery();
    if (by('recovery').dataset.tip !== recoveryTip) {
      by('recovery').innerHTML = recoveryTip;
      by('recovery').dataset.tip = recoveryTip;
    }
    const lastVideo = get().remaining?.revise === 1;
    if (by('reserve-video')) by('reserve-video').hidden = !lastVideo;
    main.querySelectorAll('[data-kind]').forEach((b) => {
      const empty = !(get().remaining?.[b.dataset.kind] > 0);
      const reserved = lastVideo && b.dataset.do === 'revise';
      b.disabled = !!job || retrieving || blocked || empty || reserved || b.dataset.locked === '1';
      b.title = reserved
        ? '영상 대본 생성용으로 마지막 1회를 남겨 둡니다.'
        : blocked
          ? '지금은 수업을 실행할 수 없습니다.'
          : empty
            ? '남은 횟수가 없습니다. 강사에게 문의해 주세요.'
            : '';
    });
    if (job && !by('desk').inert) by('desk').inert = true;
    if (!job && by('desk').inert) by('desk').inert = false;
  }
  async function cancel() {
    const j = job;
    if (!j || j.cancelled) return;
    j.cancelled = true;
    j.abort.abort();
    const cancelBtn = by('busy')?.querySelector('button');
    if (cancelBtn) cancelBtn.disabled = true;
    try {
      await api('runs/' + j.id + '/stop', 'POST', {});
      toast('작업 중지를 요청했습니다. 사용한 요청은 차감될 수 있습니다.');
    } catch {
      error('중지 응답을 받지 못했습니다. 남은 횟수를 확인하세요.');
    }
  }
  async function run(kind, input, onTrace) {
    if (job || retrieving || blocked || seconds() <= 0 || get().status !== 'active') return;
    if (!get().remaining?.[kind]) return error('사용 횟수가 부족합니다. 강사에게 문의해 주세요.');
    if (input.prompt != null && !input.prompt.trim()) return error('요청할 내용을 입력해 주세요.');
    const j = (job = { id: crypto.randomUUID(), abort: new AbortController() });
    error();
    lock();
    by('busy').innerHTML = `<b>${esc(allowances[kind])} 작업 중</b>${btn('stop', '중지', 'compact end')}`;
    by('busy').hidden = false;
    if (by('busy').getBoundingClientRect().top < 0) by('busy').scrollIntoView({ block: 'start' });
    const deadline = setTimeout(cancel, 150000);
    try {
      const answer = await api('runs', 'POST', { id: j.id, kind, input }, j.abort.signal);
      if (disposed || j.cancelled || blocked) return;
      if (answer.remaining) get().remaining = answer.remaining;
      if (!answer.result) throw new Error('실행 결과가 도착하지 않았습니다. 사용량을 확인해 주세요.');
      for (const t of answer.trace || []) trace(t.tool, t.input, t.output);
      if (!answer.trace?.length) trace(allowances[kind], input, answer.result);
      onTrace?.(answer.trace || []);
      return answer.result;
    } catch (e) {
      if (e.name !== 'AbortError') {
        error(e.message);
        trace(allowances[kind] + ' · 실패', input, e.message);
      }
    } finally {
      clearTimeout(deadline);
      job = null;
      if (!disposed) {
        by('busy').hidden = true;
        lock();
        refresh();
      }
    }
  }
  function paint(num = step) {
    if (disposed || !lab) return;
    path(num);
    const [left, right] = lab.layout();
    by('desk').innerHTML = `<section id="inputs">${left}</section><section id="results">${right}</section>`;
    lab.after?.();
    by('quota').textContent = counts(get().remaining);
    lock();
  }
  function tick(left, inactive) {
    if (inactive && !blocked) {
      if (job) cancel();
      lab?.pause?.();
    }
    blocked = inactive;
    lock();
    lab?.tick?.(left, !inactive);
  }
  function update(s) {
    if (!by('desk')) {
      main.innerHTML = `<div class="lesson-title">
          <h1>${titles[week]}</h1>
          <details class="counter">
            <summary>남은 시간 <b class="time" id="timer"></b></summary>
            <div class="allowance">
              <strong>${week}주차 · 좌석 ${s.seat}번</strong>
              <p>남은 횟수</p><b id="quota"></b>
            </div>
          </details>
          ${boardButton(week)}
        </div>
        <ol class="path" id="steps" aria-label="현재 실습 단계"></ol>
        <div id="recovery"></div>
        <div class="busy" id="busy" role="status" hidden></div>
        <div class="desk lab${week}" id="desk"><p>실습 자료를 불러오고 있습니다.</p></div>
        <details class="log"><summary>도구 실행 기록　<span id="total" class="accent small">0건</span></summary>
          <div id="trace"></div></details>`;
      const counter = main.querySelector('.counter');
      counter.addEventListener('focusout', (e) => {
        if (!counter.contains(e.relatedTarget)) counter.open = false;
      });
      counter.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') counter.open = false;
      });
      path(1);
      import('/agent-studio/' + files[week] + '.mjs')
        .then((m) => {
          if (disposed) return;
          lab = m.create({
            get,
            seconds,
            refresh,
            paint,
            path,
            control,
            run,
            trace,
            clearTrace() {
              logs = [];
              by('trace').replaceChildren();
              by('total').textContent = '0건';
            },
            active: () => !blocked && !job,
          });
          paint();
        })
        .catch(() => error('실습 자료를 불러오지 못했습니다. 페이지를 새로고침해 주세요.'));
    }
    by('quota').textContent = counts(s.remaining);
    lock();
  }
  return {
    update,
    tick,
    action: (key, b) => (key === 'stop' ? cancel() : key === 'recover' ? recover() : lab?.action(key, b)),
    field: (el, name) => lab?.field?.(el, name),
    dispose() {
      disposed = true;
      lab?.pause?.();
      if (job) cancel();
    },
  };
}
