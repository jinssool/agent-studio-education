import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';
import { models, cost, Failure } from './store.mjs';
import { method, checkAvailability, reviseRequest } from './restaurant.mjs';
const experience = {
  name: 'recordExperience',
  description: '바로 앞 경력 답변에서 직접 확인된 경험 한 문장을 발화 근거와 함께 기록합니다.',
  parameters: {
    type: 'OBJECT',
    required: ['summary', 'quote'],
    properties: { summary: { type: 'STRING' }, quote: { type: 'STRING' } },
  },
};
export function setup(role, instruction) {
  const text =
    (role === 'shop'
      ? '가족 모임을 위한 수업용 가상 식당 안내원입니다. 토요일 오후 6시와 7시 독립실만 조회합니다. ' +
        '인원, 희망 시각, 주차 대수가 빠지면 짧게 물어보세요. 세 조건이 갖춰지면 checkAvailability를 호출한 뒤에만 답하세요. ' +
        '정정한 항목만 바꾸고 이전 조건을 유지해 매번 다시 조회하세요. 6명에서 8명으로 바꿔도 희망 시각은 유지합니다. ' +
        '제안 시각은 희망 시각이 아닙니다. 변경 여부를 묻고 기다리세요. 실제 발신·예약은 없으며 승인과 보류는 통화 뒤 화면에서만 가능합니다.'
      : '경력 인터뷰어입니다. 구체적인 경험을 들으면 recordExperience로 발화의 짧은 원문 인용과 한 문장 요약을 남기세요. 사용자의 답변에 근거해 경험에 대한 후속 질문을 한 번에 하나씩 하세요. 실명과 연락처를 묻지 마세요.') +
    ' 한국어로 짧게 대화하세요. 수강생의 표현 방식 요청은 역할 범위에서만 적용하세요. ' +
    instruction;
  return {
    setup: {
      model: 'models/' + models.live,
      generationConfig: { responseModalities: ['AUDIO'] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      systemInstruction: { parts: [{ text }] },
      tools: [{ functionDeclarations: [role === 'shop' ? method : experience] }],
    },
  };
}
export function relay(
  socket,
  req,
  app,
  connect = (key) =>
    new WebSocket(
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' +
        encodeURIComponent(key),
      { maxPayload: 2000000, handshakeTimeout: 9000 },
    ),
) {
  let upstream,
    job,
    role,
    opened = false,
    started = false,
    ended = false,
    interval,
    seq = 0,
    bytes = 0,
    outputBytes = 0,
    startedAt = app.clock(),
    meta = null,
    checking = false,
    revision = 0,
    spoken = {},
    currentSlot = null,
    latestId = null;
  const handled = new Set();
  const lines = { user: '', ai: '' },
    answers = [],
    summaries = [],
    cancelled = new Set();
  const compact = (s) => s.replace(/[\s.,!?]/g, '');
  function careerSummary() {
    send({
      type: 'summary',
      text: answers.map((s, i) => '발화 ' + (i + 1) + ' · ' + (summaries[i] || s)).join('\n'),
    });
  }
  const send = (o) => {
    if (socket.readyState === 1) socket.send(JSON.stringify(o));
  };
  const reply = (o) => {
    if (upstream?.readyState === 1) upstream.send(JSON.stringify(o));
  };
  let timer = setTimeout(() => stop('연결 시간이 초과됐습니다.'), 12000);
  const differs = (slot) => ['day', 'people', 'hour', 'cars'].some(
    (key) => spoken[key] != null && (slot[key] ?? (key === 'day' ? '토요일' : null)) !== spoken[key],
  );
  const invalidate = (text) => {
    if (!currentSlot) return;
    currentSlot = null;
    latestId = null;
    send({ type: 'invalidated', text, seq: ++seq });
  };
  const flush = (who) => {
    const text = lines[who].trim();
    lines[who] = '';
    if (!text) return;
    send({ type: who, text });
    if (role === 'shop' && who === 'user') {
      // 대안 시각이 다음 희망 시각으로 섞이지 않게 사용자 발화만 반영한다.
      spoken = reviseRequest(spoken, text);
      if (currentSlot && differs(currentSlot)) invalidate('조건 변경 · 이전 조회 결과 해제');
    }
    if (role === 'career' && who === 'user') {
      answers.push(text);
      careerSummary();
    }
  };
  async function stop(reason = '') {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    clearInterval(interval);
    const live = upstream;
    if (live && live.readyState < 2) {
      live.close(1000);
      const ok = await new Promise((resolve) => {
        const wait = setTimeout(() => {
          live.terminate();
          resolve(false);
        }, 900);
        live.once('close', () => {
          clearTimeout(wait);
          resolve(true);
        });
      });
      if (!ok && !reason) reason = '음성 종료 응답이 지연되어 연결을 해제했습니다.';
    }
    flush('user');
    flush('ai');
    if (job) {
      const input = Number(meta?.promptTokenCount) || 0;
      const output = Math.max(
        Number(meta?.responseTokenCount || meta?.candidatesTokenCount) || 0,
        (Number(meta?.totalTokenCount) || 0) - input,
      );
      const row = {
        model: models.live,
        input,
        output,
        cost: app.demo ? 0 : cost(models.live, input, output),
        seconds: Math.ceil((app.clock() - startedAt) / 1000),
      };
      try {
        await app.finish(
          job,
          reason ? null : { result: { ended: true }, trace: [] },
          [row],
          !app.demo && (!meta || Boolean(reason)),
        );
      } catch {
        reason ||= '수업 또는 통화 시간이 종료됐습니다.';
      }
    }
    send({ type: reason ? 'error' : 'end', text: reason || '통화 종료', closed: true });
    socket.close(1000);
  }
  const ready = () => {
    opened = true;
    send({ type: 'ready', ends: job.deadline });
  };
  function receive(raw) {
    if (ended) return;
    try {
      const ev = JSON.parse(raw.toString());
      if (ev.error || ev.goAway) return void stop('음성 모델의 연결이 종료됐습니다. 문자로 전환하세요.');
      if (ev.setupComplete) ready();
      if (ev.usageMetadata) {
        meta = ev.usageMetadata;
        if (
          cost(
            models.live,
            meta.promptTokenCount || 0,
            Math.max(0, (meta.totalTokenCount || 0) - (meta.promptTokenCount || 0)),
          ) >=
          job.hold - 10
        )
          return void stop('통화 예산에 도달했습니다.');
      }
      const msg = ev.serverContent;
      if (msg?.interrupted) {
        seq++;
        lines.ai = '';
        currentSlot = null;
        latestId = null;
        send({ type: 'interrupted', text: '이전 응답 중단', seq });
      }
      if (msg?.inputTranscription?.text) lines.user += msg.inputTranscription.text;
      if (msg?.inputTranscription?.finished) flush('user');
      if (msg?.outputTranscription?.text) {
        flush('user');
        lines.ai += msg.outputTranscription.text;
      }
      if (msg?.outputTranscription?.finished) flush('ai');
      for (const p of msg?.modelTurn?.parts || []) {
        if (!p.inlineData?.data) continue;
        outputBytes += p.inlineData.data.length;
        if (outputBytes > 8000000) return void stop('응답 한도를 초과했습니다.');
        send({ type: 'audio', data: p.inlineData.data, seq });
      }
      if (msg?.turnComplete) {
        flush('user');
        flush('ai');
      }
      for (const id of ev.toolCallCancellation?.ids || []) {
        cancelled.add(id);
        if (id && id === latestId) invalidate('이전 조회 요청 취소');
      }
      for (const call of ev.toolCall?.functionCalls || []) {
        if (call.id && (cancelled.has(call.id) || handled.has(call.id))) continue;
        if (call.id) handled.add(call.id);
        let response = { error: '현재 역할에서 허용되지 않은 도구입니다.' };
        if (role === 'shop' && call.name === method.name) {
          flush('user');
          const args = call.args || {};
          if (differs(args)) {
            response = { error: '최근 발화와 다른 조회입니다. 정정한 조건으로 다시 조회하세요.', request: spoken };
          } else {
            response = checkAvailability(args);
            if (response.error) invalidate(response.error);
            else {
              latestId = call.id;
              currentSlot = response;
              send({ type: 'availability', slot: currentSlot, seq: ++seq, revision: ++revision });
            }
          }
        }
        if (role === 'career' && call.name === experience.name) {
          flush('user');
          const quote = compact(String(call.args?.quote || '')),
            sentence = String(call.args?.summary || '').trim();
          const i = quote.length >= 2 ? answers.findLastIndex((t) => compact(t).includes(quote)) : -1;
          if (i >= 0 && sentence && sentence.length < 300) {
            summaries[i] = sentence;
            careerSummary();
            response = { saved: true, turn: i + 1 };
          } else response = { saved: false, reason: '발화 원문 대조 필요' };
        }
        reply({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response }] } });
      }
    } catch {
      void stop('음성 응답을 읽지 못했습니다.');
    }
  }
  socket.on('error', () => void stop('음성 연결 오류'));
  socket.on('close', () => void stop());
  socket.on('message', async (raw, binary) => {
    if (ended) return;
    try {
      if (binary) {
        if (!opened) return;
        bytes += raw.length;
        if (
          raw.length > 16384 ||
          raw.length % 2 ||
          bytes > Math.min(3900000, 32000 * ((app.clock() - startedAt) / 1000 + 2))
        )
          return void stop('음성 입력 한도를 초과했습니다.');
        reply({
          realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: raw.toString('base64') } },
        });
        return;
      }
      const data = JSON.parse(raw.toString());
      if (data.type === 'stop') return void stop();
      if (started || data.type !== 'start' || !['shop', 'career'].includes(data.role))
        return void stop('통화 역할을 확인하세요.');
      started = true;
      role = data.role;
      job = await app.begin(req, randomUUID(), role, {}, true);
      if (ended) {
        await app.finish(job, null, [], false);
        return;
      }
      startedAt = app.clock();
      clearTimeout(timer);
      timer = setTimeout(() => void stop(), Math.max(0, job.deadline - app.clock() - 1200));
      interval = setInterval(async () => {
        if (checking || ended) return;
        checking = true;
        try {
          await app.assertLive(job);
          if (!opened && app.clock() - startedAt > 11000) void stop('연결 지연 · 문자로 전환하세요.');
        } catch {
          void stop('수업이 중단되었습니다.');
        } finally {
          checking = false;
        }
      }, 800);
      if (app.demo) {
        ready();
        return;
      }
      upstream = connect(app.env.GEMINI_API_KEY);
      upstream.on('error', () => void stop('음성 서비스 연결 실패 · 문자 대화로 전환하세요.'));
      upstream.on('close', () => void stop('음성 연결 종료'));
      upstream.on('message', receive);
      upstream.on('open', () => reply(setup(role, String(data.instruction || '').slice(0, 140))));
    } catch (e) {
      void stop(e instanceof Failure ? e.message : '통화 연결에 실패했습니다.');
    }
  });
}
