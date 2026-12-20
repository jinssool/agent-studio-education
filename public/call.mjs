import { by, btn, clock, esc, field, head, mark, note, save } from '/agent-studio/ui.mjs';
import { startVoice } from '/agent-studio/lib/voice.mjs';
import { memo, roomLabel, timeLabel } from '/agent-studio/lib/restaurant.mjs';
const initial = '인원이 바뀌면 다른 조건을 유지하고 다시 조회해 주세요. 희망 시각이 안 되면 대안을 제시하고 제 결정을 기다려 주세요.';
const interview =
  '답변에서 구체적 경험을 찾아 한 번에 질문을 하나씩 해 주세요. 실제 이름이나 연락처는 묻지 마세요.';
export function create({ control, get, paint, seconds, run, refresh, trace, active, clearTrace }) {
  let shop = true,
    history = [],
    summary = '',
    slot = null,
    before = null,
    handover = '',
    checked = false,
    seq = 0,
    cut = false;
  let instruction = initial,
    message = '',
    device = '',
    volume = 0,
    checking = false,
    monitor,
    live,
    connecting,
    deadline = 0,
    waiting = false,
    generation = 0;
  const role = () => (shop ? 'shop' : 'career');
  const roleLabel = () => (shop ? '식당 섭외' : '경력 인터뷰');
  const canRecord = () => active() && seconds() >= 120 && !!get().voiceAvailable;
  const remaining = () => clock(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const currentStep = () => (!shop ? 5 : handover ? 4 : before || cut ? 3 : history.length || live ? 2 : 1);
  function transcript() {
    let count = 0;
    return `<div class="transcript" id="lines" role="log" aria-label="대화 기록">${
      history.length
        ? history
            .map(
              (h) =>
                `<div class="turn ${h.who}"><b>${h.who === 'ai' ? 'AI' : '발화 ' + ++count}</b><span>${esc(h.text)}</span></div>`,
            )
            .join('')
        : ''
    }</div>`;
  }
  function layout() {
    const talking = !!live || waiting;
    const choice = slot?.available ? slot.hour : slot?.alternative;
    const started = !!(talking || history.length || slot);
    const guide = `<div class="panel briefing"><h3>${shop ? '가족 모임 · 가상 식당' : '가상 지원자 · 매장 운영'}</h3>
      <p>${shop ? '토요일 오후 6시에 6명이 쓸 독립실과 주차 두 대를 문의하세요. 안내 도중 인원을 8명으로 바꿔 보세요.' : '매장에서 재고 관리와 신입 교육을 맡았던 경험을 말해 보세요. 이전 통화의 예약 정보는 전달되지 않습니다.'}</p></div>
      <div class="gap">${field('instruction', shop ? '음성 비서 지침' : '인터뷰 지침', instruction, 3, 140)}</div>
      ${get().practice ? '<p class="gap-small">예시 응답 수업에서는 문자를 보내고 기기의 음성으로 답변을 듣습니다.</p>' : get().demo ? '' : '<p class="gap-small">통화 시 음성과 지침을 Gemini에 전송합니다. 개인정보는 말하지 마세요.</p>'}`;
    const left = `<div class="phone-setup">
      <div class="heading"><h2>${shop ? '모임 식당에 문의해 볼까요?' : '경력 인터뷰를 시작해 볼까요?'}</h2>
      ${shop && !started ? btn('career', '경력 인터뷰', 'link') : ''}</div>
      ${started ? `<details class="brief"><summary>${roleLabel()} · 대화 설정</summary>${guide}</details>` : guide}
      <div class="phone-buttons">
        <strong id="voice-time" ${get().practice ? 'hidden' : ''}>${live ? remaining() : waiting ? '연결 중' : '최대 2분'}</strong>
        ${btn('mic', checking ? '확인 중지' : '마이크 확인', 'secondary', talking)}
        ${get().practice ? btn('speak', '답변 듣기', 'primary', !history.length) : talking ? btn('hang', waiting ? '연결 취소' : '통화 종료', 'danger') : control('call', '통화 시작', role())}
      </div>
      <div id="audio-info" role="status">${esc(device)}</div>
      <meter id="level" class="full" min="0" max="100" value="${volume}" aria-label="마이크 소리 크기" ${checking ? '' : 'hidden'}></meter>
      </div>
      <div class="text-conversation" ${talking ? 'hidden' : ''}>
        <div class="pair"><label class="caption" for="message">문자 대화</label>${btn('example', '예시 입력', 'link', talking)}</div>
        <div class="composer"><textarea id="message" rows="2" maxlength="600" placeholder="문의할 내용을 입력해 주세요."  ${talking ? 'disabled' : ''}>${esc(message)}</textarea>
          ${control('send', '문자 전송', 'chat', 'primary', talking)}</div>
      </div>`;
    const right = `<div class="conversation" ${started ? '' : 'hidden'}>
      ${head(shop ? '섭외 기록' : '인터뷰 기록', talking ? mark(waiting ? '연결 중' : '통화 중', 'on') : mark(history.length ? '대화 기록' : '대기'))}
      ${shop ? `<div class="stock">
        ${before ? `<div><span>변경 전</span><h3><s>${esc(roomLabel(before))}</s></h3></div><b>→</b>` : ''}
        <div><span>희망 조건</span><h3 class="${slot && !slot.available ? 'alert' : 'accent'}">${esc(roomLabel(slot))}</h3></div>
        ${slot?.alternative ? `<div><span>대안</span><h3 class="accent">${timeLabel(slot.alternative)} 가능</h3></div>` : ''}
        </div>
        ${slot ? `<p class="gap-small">토요일 · 독립실 · 주차 ${esc(slot.cars)}대</p>` : ''}` : ''}
      ${transcript()}
      ${cut ? note('말 끊기 감지 · 앞선 안내를 중단했습니다. 최신 조회 결과를 확인하세요.', 'info') : ''}
      </div>
      ${shop ? `<div class="decision" ${!started || talking ? 'hidden' : ''}>
        ${slot ? `<div class="pair"><h3>문의 메모</h3>${mark(handover ? '결정 기록' : '예약 미확정')}</div>
          <div class="actions">
            ${btn('handover', '예약 보류', handover ? 'secondary' : 'primary', talking)}
            ${choice ? btn('approveTime', (choice - 12) + '시 승인 (수업용)', '', talking) : ''}
          </div>` : ''}
        ${handover ? `<p class="panel verbatim gap-small">${esc(handover)}</p>` : ''}
        <div class="actions">
          ${handover ? btn('saveShop', '문의 메모 저장', 'secondary', talking) : ''}
          ${btn('career', '경력 인터뷰', handover ? 'primary' : 'link', talking)}
        </div></div>`
        : `<div class="decision" ${!started || talking ? 'hidden' : ''}><h3>발화에 근거한 경력 요약</h3>
          <textarea id="summary" rows="4" maxlength="3500" class="gap-small" aria-label="경력 요약" ${talking || !history.length ? 'disabled' : ''}>${esc(summary)}</textarea>
          <label class="gap-small"><input type="checkbox" id="quote-review" ${checked ? 'checked' : ''} ${talking || !history.length ? 'disabled' : ''}>실제로 말한 경험만 포함됐는지 확인</label>
          <div class="actions">${btn('saveCareer', '경력 요약 저장', 'primary full', !checked || !summary.trim())}</div></div>`}`;
    return [left, right];
  }
  function after() {
    if (get().practice) window.speechSynthesis?.getVoices();
    by('instruction').disabled = !!live || waiting;
    by('lines').scrollTop = by('lines').scrollHeight;
    updateClock();
  }
  function closeMonitor() {
    checking = false;
    monitor?.stop();
    monitor = null;
    volume = 0;
    if (by('level')) by('level').hidden = true;
  }
  async function checkMic() {
    if (checking) {
      closeMonitor();
      device = '마이크 확인을 중지했습니다.';
      paint();
      return;
    }
    if (!active()) return;
    const stamp = ++generation;
    checking = true;
    device = '마이크 권한을 허용하고 소리를 내 보세요.';
    paint();
    let stream, ctx, raf, timer;
    const stop = () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
    };
    try {
      ctx = new AudioContext();
      monitor = { stop };
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stamp !== generation || !checking) return stop();
      stream.getAudioTracks().forEach((t) =>
        t.addEventListener(
          'ended',
          () => {
            if (stamp !== generation || !checking) return;
            closeMonitor();
            device = '마이크 연결이 해제됐습니다.';
            paint();
          },
          { once: true },
        ),
      );
      const meter = ctx.createAnalyser();
      meter.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(meter);
      const samples = new Uint8Array(meter.fftSize);
      let peak = 0;
      function sample() {
        meter.getByteTimeDomainData(samples);
        volume = Math.min(100, Math.max(...samples.map((x) => Math.abs(x - 128))) * 2);
        peak = Math.max(peak, volume);
        if (by('level')) by('level').value = volume;
        raf = requestAnimationFrame(sample);
      }
      sample();
      timer = setTimeout(() => {
        closeMonitor();
        device =
          peak > 2 ? '마이크 입력을 확인했습니다.' : '소리가 작습니다. 헤드셋 연결과 입력 장치를 확인하세요.';
        paint();
      }, 6000);
    } catch {
      stop();
      if (stamp !== generation) return;
      checking = false;
      device = '마이크를 열 수 없습니다. 권한을 허용하거나 문자로 대화하세요.';
      paint();
    }
  }
  function end(message = '통화를 종료했습니다.') {
    generation++;
    closeMonitor();
    const ack = live?.stop();
    connecting?.abort();
    live = null;
    connecting = null;
    waiting = false;
    device = message;
    const stamp = generation;
    ack?.then((confirmed) => {
      if (stamp !== generation) return;
      trace('통화 종료', roleLabel(), confirmed ? '서버 종료 확인' : '기기 음성 종료 · 서버 응답 미확인');
      refresh();
    });
    paint(currentStep());
    refresh();
  }
  function updateSlot(next) {
    if (!shop) return;
    if (slot && (!next || ['people', 'hour', 'cars'].some((k) => slot[k] !== next[k]))) before = slot;
    slot = next || null;
    handover = '';
  }
  function event(e) {
    if (e.seq != null && e.seq < seq) return;
    if (e.seq != null) seq = e.seq;
    switch (e.type) {
      case 'ai':
      case 'user':
        history.push({ who: e.type, text: e.text });
        if (e.type === 'user') {
          checked = false;
          handover = '';
        }
        break;
      case 'availability':
        if (!shop) return;
        updateSlot(e.slot);
        trace('독립실 예약표 조회', { 순번: seq, 수정: e.revision }, e.slot);
        break;
      case 'invalidated':
        if (!shop) return;
        updateSlot(null);
        trace('이전 조회 무효', { 순번: seq }, e.text);
        break;
      case 'summary':
        summary = e.text;
        checked = false;
        break;
      case 'interrupted':
        cut = true;
        if (shop) updateSlot(null);
        trace('답변 중단', { 순번: seq }, e.text);
        break;
      case 'end':
      case 'error':
        return end(e.text);
      default:
        return;
    }
    paint(currentStep());
  }
  async function open() {
    if (!canRecord() || live || waiting) return;
    closeMonitor();
    const stamp = ++generation;
    waiting = true;
    seq = 0;
    device = '마이크를 연결하고 있습니다.';
    paint();
    try {
      connecting = new AbortController();
      const channel = await startVoice({
        role: role(),
        instruction,
        signal: connecting.signal,
        onEvent: (e) => {
          if (stamp === generation) event(e);
        },
      });
      if (stamp !== generation || !active()) return channel.stop();
      connecting = null;
      live = channel;
      // 새 통화에 이전 대화나 승인 내역을 이월하지 않는다.
      history = [];
      slot = before = null;
      summary = handover = message = '';
      cut = checked = false;
      deadline = Date.now() + 120000;
      waiting = false;
      device = get().demo
        ? '모의 음성 전송 중 · AI 응답 없음'
        : '마이크가 켜졌습니다. 가상 자료로만 말해 주세요.';
      trace('음성 연결', roleLabel(), get().demo ? '모의 전송' : '통화 시작');
      paint(currentStep());
      refresh();
    } catch (err) {
      if (stamp !== generation) return;
      end(
        (err.name === 'NotAllowedError' ? '마이크 접근이 허용되지 않았습니다.' : err.message) +
          ' 문자 대화로 전환할 수 있습니다.',
      );
    }
  }
  function updateClock() {
    const t = by('voice-time');
    if (!t) return;
    if (live) {
      t.textContent = remaining();
      if (deadline <= Date.now()) end('2분 통화 시간이 끝났습니다.');
    }
    const b = by('inputs').querySelector('[data-do=call]');
    const mic = by('inputs').querySelector('[data-do=mic]');
    if (mic && !live && !waiting) mic.disabled = !active();
    if (b && !canRecord()) {
      b.disabled = true;
      if (seconds() < 120)
        by('audio-info').textContent = '수업 종료까지 2분 미만이라 새 통화를 시작할 수 없습니다.';
      else if (!get().voiceAvailable)
        by('audio-info').textContent = '현재 통화를 사용할 수 없습니다. 문자 대화를 이용하세요.';
    }
  }
  async function action(key) {
    switch (key) {
      case 'speak': {
        if (!get().practice || !active() || !history.length) return;
        const synthesis = window.speechSynthesis;
        const voice = synthesis?.getVoices().find(v => v.localService && /^ko/i.test(v.lang));
        if (!voice) {
          by('audio-info').textContent = '기기에 한국어 음성이 없습니다. 아래 대화 기록을 확인하세요.';
          return;
        }
        if (synthesis.speaking || synthesis.pending) {
          synthesis.cancel();
          by('inputs').querySelector('[data-do=speak]').textContent = '답변 듣기';
          return;
        }
        const sentence = new SpeechSynthesisUtterance(history.at(-1).text);
        sentence.voice = voice;
        sentence.lang = voice.lang;
        const control = by('inputs').querySelector('[data-do=speak]');
        control.textContent = '듣기 중지';
        sentence.onend = sentence.onerror = () => { control.textContent = '답변 듣기'; };
        synthesis.speak(sentence);
        return;
      }
      case 'mic':
        return checkMic();
      case 'call':
        return open();
      case 'hang':
        return end();
      case 'example':
        message = shop
          ? slot
            ? '잠깐, 8명으로 바꿔 주세요.'
            : '토요일 오후 6시, 6명 독립실 있나요? 주차는 두 대예요.'
          : '매장 재고를 관리하며 신입 직원 교육을 맡았어요.';
        by('message').value = message;
        by('message').focus();
        return;
      case 'send': {
        if (get().practice) window.speechSynthesis?.cancel();
        if (checking) {
          closeMonitor();
          device = '마이크 확인을 중지했습니다.';
          paint();
        }
        const result = await run('chat', {
          role: role(),
          instruction,
          prompt: message,
          history: history.slice(-12).map((h) => ({ who: h.who, text: h.text.slice(0, 1200) })),
        });
        if (!result) return;
        history.push({ who: 'user', text: message }, { who: 'ai', text: result.answer });
        message = '';
        summary = result.summary || '';
        checked = false;
        updateSlot(result.slot);
        paint(currentStep());
        by('lines').scrollIntoView({block:'nearest'});
        return;
      }
      case 'handover':
      case 'approveTime':
        if (!shop || !slot || live || waiting || !active()) return;
        if (key === 'approveTime' && !slot.available && !slot.alternative) return;
        handover = memo(slot, key === 'handover' ? 'hold' : 'approve');
        trace('식당 문의 메모', slot, handover);
        paint(4);
        by('results').querySelector('.decision').scrollIntoView({block:'nearest'});
        return;
      case 'saveShop':
        if (handover) save('식당섭외-문의메모.txt', handover);
        return;
      case 'career':
        if (get().practice) window.speechSynthesis?.cancel();
        if (live || waiting || !shop) return;
        generation++;
        closeMonitor();
        shop = false;
        slot = null;
        before = null;
        history = [];
        summary = '';
        handover = '';
        checked = false;
        message = '';
        instruction = interview;
        cut = false;
        device = '';
        clearTrace();
        trace('역할 전환', '경력 인터뷰', '새 대화 · 예약 조회 도구 해제');
        paint(5);
        window.scrollTo(0, 0);
        return;
      case 'saveCareer':
        if (checked && summary.trim()) save('경력-인터뷰-요약.txt', summary);
        return;
    }
  }
  return {
    layout,
    after,
    action,
    tick: updateClock,
    field(el) {
      if (el.id === 'instruction') instruction = el.value;
      if (el.id === 'message') message = el.value;
      if (el.id === 'summary') {
        summary = el.value;
        checked = false;
        by('quote-review').checked = false;
      }
      if (el.id === 'quote-review') checked = el.checked;
      if (by('quote-review'))
        by('results').querySelector('[data-do=saveCareer]').disabled = !checked || !summary.trim();
    },
    pause() {
      if (get().practice) window.speechSynthesis?.cancel();
      generation++;
      if (live || waiting) end('수업 상태가 변경되어 통화를 중지했습니다.');
      else if (checking) {
        closeMonitor();
        device = '마이크 확인을 중지했습니다.';
        paint();
      }
    },
  };
}
