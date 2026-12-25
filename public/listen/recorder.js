// hands the microphone to the page in blocks of about a tenth of a second, each with how far the sound is behind the clock, in ms:
// that grows, and stays, when the device was too busy and some of the sound was lost
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.ceil(sampleRate / 10 / 128) * 128; this.b = new Float32Array(this.size); this.n = 0; this.all = 0; }
  process([[x]]) {
    if (x) {
      this.b.set(x, this.n); this.n += x.length; this.all += x.length;
      if (this.n >= this.size) { this.port.postMessage({ x: this.b, lag: Date.now() - this.all / sampleRate * 1000 }, [this.b.buffer]); this.b = new Float32Array(this.size); this.n = 0; }
    }
    return true;
  }
});
