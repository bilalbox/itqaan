// hands the microphone to the page in blocks of about a tenth of a second
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.ceil(sampleRate / 10 / 128) * 128; this.b = new Float32Array(this.size); this.n = 0; }
  process([[x]]) { if (x) { this.b.set(x, this.n); this.n += x.length; if (this.n >= this.size) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(this.size); this.n = 0; } } return true; }
});
