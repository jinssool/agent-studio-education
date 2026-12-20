export async function startVoice({ role, instruction = '', onEvent, signal }) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode)
    throw Error('마이크 사용이 가능한 보안 연결에서 실행하세요.');
  signal?.throwIfAborted();
  const ctx = new AudioContext(),
    playing = new Set();
  let stream,
    ws,
    processor,
    source,
    done = false,
    ready = false,
    next = 0,
    seq = 0,
    timeout,
    rejectStart,
    closing;

  function cut() {
    for (const s of playing) {
      try {
        s.stop();
      } catch {
        /* already played */
      }
    }
    playing.clear();
    next = 0;
  }
  function play(data) {
    const pcm = new Int16Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
    const audio = ctx.createBuffer(1, pcm.length, 24000),
      dest = audio.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) dest[i] = pcm[i] / 32768;
    const s = ctx.createBufferSource();
    s.buffer = audio;
    s.connect(ctx.destination);
    playing.add(s);
    s.onended = () => playing.delete(s);
    next = Math.max(next, ctx.currentTime);
    s.start(next);
    next += audio.duration;
  }

  // 마이크와 재생은 즉시 중단한다. 연결만 잠깐 유지해 서버 종료 응답을 받는다.
  function stop(request = true) {
    if (done) return closing;
    done = true;
    signal?.removeEventListener('abort', cancel);
    clearTimeout(timeout);
    if (processor) processor.port.onmessage = null;
    processor?.disconnect();
    source?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    cut();
    ctx.close().catch(() => {});
    closing = new Promise((resolve) => {
      if (!request || ws?.readyState !== 1) {
        ws?.close();
        resolve(false);
        return;
      }
      let finished = false;
      const finish = (confirmed) => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        ws.onmessage = ws.onerror = ws.onclose = null;
        ws.close();
        resolve(confirmed);
      };
      timeout = setTimeout(() => finish(false), 1500);
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(e.data);
          if (m.type === 'end' || m.type === 'error') finish(m.type === 'end' && m.closed === true);
        } catch {
          finish(false);
        }
      };
      ws.onclose = ws.onerror = () => finish(false);
      try {
        ws.send(JSON.stringify({ type: 'stop' }));
      } catch {
        finish(false);
      }
    });
    return closing;
  }
  function cancel() {
    stop();
    rejectStart?.(new DOMException('음성 연결을 취소했습니다.', 'AbortError'));
  }
  function failed(text) {
    if (done) return;
    stop();
    if (!ready) rejectStart?.(Error(text));
    else onEvent({ type: 'error', text });
  }
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await ctx.resume();
    signal?.throwIfAborted();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    // 권한 대화상자가 열려 있는 동안 취소되면 뒤늦게 부여된 트랙도 즉시 해제한다.
    if (done) {
      stream.getTracks().forEach((t) => t.stop());
      signal?.throwIfAborted();
    }
    await ctx.audioWorklet.addModule('/agent-studio/lib/mic.mjs');
    signal?.throwIfAborted();
    processor = new AudioWorkletNode(ctx, 'studio-recorder');
    source = ctx.createMediaStreamSource(stream);
    ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/agent-studio/api/voice',
    );
    await new Promise((resolve, reject) => {
      rejectStart = reject;
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => failed('마이크 연결이 해제됐습니다.'), { once: true });
        if (track.readyState === 'ended') return failed('마이크 연결이 해제됐습니다.');
      }
      timeout = setTimeout(() => failed('통화 연결이 지연되고 있습니다.'), 15000);
      ws.onopen = () => {
        if (!done) ws.send(JSON.stringify({ type: 'start', role, instruction }));
      };
      ws.onerror = ws.onclose = () => failed('음성 연결을 확인하세요.');
      ws.onmessage = (e) => {
        if (done) return;
        try {
          const m = JSON.parse(e.data);
          if (m.type === 'ready') {
            clearTimeout(timeout);
            timeout = setTimeout(() => {
              stop();
              onEvent({ type: 'end', text: '통화 시간 종료' });
            }, 120000);
            processor.port.onmessage = (ev) => {
              if (!done && ws.readyState === 1 && ws.bufferedAmount < 64000) ws.send(ev.data);
            };
            source.connect(processor);
            processor.connect(ctx.destination);
            ready = true;
            resolve();
            return;
          }
          if (m.type === 'error') {
            failed(m.text);
            return;
          }
          if (m.type === 'end') {
            if (!ready) return failed(m.text || '음성 연결이 종료됐습니다.');
            stop(false);
            onEvent(m);
            return;
          }
          if (m.seq < seq) return;
          if (m.seq !== undefined) seq = m.seq;
          if (m.type === 'interrupted') cut();
          if (m.type === 'audio') play(m.data);
          else onEvent(m);
        } catch {
          failed('음성 응답을 읽을 수 없습니다.');
        }
      };
    });
    return { stop: () => stop() };
  } catch (e) {
    stop();
    throw e;
  }
}
