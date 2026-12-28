class PcmPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._sourceRate = 24000;
    // 30 seconds ring buffer at current AudioContext sampleRate
    this._capacity = Math.max(24000 * 30, Math.ceil(sampleRate * 30));
    this._ring = new Float32Array(this._capacity);
    this._readIdx = 0;
    this._writeIdx = 0;
    this._count = 0;
    this._isPlaying = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === "flush") {
        this._readIdx = 0;
        this._writeIdx = 0;
        this._count = 0;
        if (this._isPlaying) {
          this._isPlaying = false;
          this.port.postMessage({ type: "playback_state", playing: false });
        }
        return;
      }

      if (msg.type === "audio" && msg.samples) {
        const incoming =
          msg.samples instanceof Float32Array
            ? msg.samples
            : new Float32Array(msg.samples);
        this._enqueueResampled(incoming);
      }
    };
  }

  _enqueueResampled(samples) {
    if (!samples || samples.length === 0) return;

    if (sampleRate === this._sourceRate) {
      this._pushSamples(samples);
      return;
    }

    const ratio = this._sourceRate / sampleRate;
    const outLen = Math.max(1, Math.round(samples.length / ratio));
    const resampled = new Float32Array(outLen);
    const maxIdx = samples.length - 1;

    for (let i = 0; i < outLen; i++) {
      const srcPos = i * ratio;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      const s0 = samples[Math.min(idx, maxIdx)];
      const s1 = samples[Math.min(idx + 1, maxIdx)];
      resampled[i] = s0 + (s1 - s0) * frac;
    }

    this._pushSamples(resampled);
  }

  _pushSamples(samples) {
    for (let i = 0; i < samples.length; i++) {
      if (this._count >= this._capacity) {
        // Drop oldest sample to prevent unbounded lag
        this._readIdx = (this._readIdx + 1) % this._capacity;
        this._count--;
      }
      this._ring[this._writeIdx] = samples[i];
      this._writeIdx = (this._writeIdx + 1) % this._capacity;
      this._count++;
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) {
      return true;
    }

    const ch0 = output[0];
    const frames = ch0.length;
    let hadAudio = false;

    for (let i = 0; i < frames; i++) {
      if (this._count > 0) {
        ch0[i] = this._ring[this._readIdx];
        this._readIdx = (this._readIdx + 1) % this._capacity;
        this._count--;
        hadAudio = true;
      } else {
        ch0[i] = 0;
      }
    }

    // Mirror mono playback to additional channels if stereo output
    for (let c = 1; c < output.length; c++) {
      output[c].set(ch0);
    }

    if (hadAudio !== this._isPlaying) {
      this._isPlaying = hadAudio;
      this.port.postMessage({ type: "playback_state", playing: hadAudio });
    }

    return true;
  }
}

registerProcessor("pcm-playback-processor", PcmPlaybackProcessor);
