// AudioWorklet transfers mono signed PCM to the server, 16 kHz, 64 ms/frame.
class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Int16Array(1024);
    this.n = 0;
    this.t = 0;
  }
  process(inputs) {
    const data = inputs[0]?.[0];
    if (data)
      for (const v of data) {
        this.t += 16000;
        if (this.t >= sampleRate) {
          this.t -= sampleRate;
          this.buf[this.n++] = Math.round(32767 * Math.max(-1, Math.min(v, 1)));
          if (this.n === this.buf.length) {
            this.port.postMessage(this.buf.buffer, [this.buf.buffer]);
            this.buf = new Int16Array(1024);
            this.n = 0;
          }
        }
      }
    return true;
  }
}
registerProcessor('studio-recorder', Recorder);
