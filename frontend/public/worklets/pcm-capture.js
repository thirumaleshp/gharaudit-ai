class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetRate = 16000;
    this._chunkSize = 1600; // ~100ms at 16kHz
    this._buffer = new Int16Array(this._chunkSize);
    this._bufferOffset = 0;
    this._readPos = 0;
    this._muted = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (msg && msg.type === "mute") {
        this._muted = Boolean(msg.muted);
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    if (this._muted) {
      return true;
    }

    const channel = input[0];
    const ratio = sampleRate / this._targetRate;
    let pos = this._readPos;
    const len = channel.length;

    while (pos < len) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = channel[idx] || 0;
      const s1 = idx + 1 < len ? channel[idx + 1] : s0;
      const interpolated = s0 + (s1 - s0) * frac;

      const clamped = Math.max(-1, Math.min(1, interpolated));
      const int16 =
        clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);

      this._buffer[this._bufferOffset++] = int16;

      if (this._bufferOffset >= this._chunkSize) {
        const out = this._buffer.slice(0, this._chunkSize);
        this.port.postMessage(out.buffer, [out.buffer]);
        this._bufferOffset = 0;
      }

      pos += ratio;
    }

    this._readPos = pos - len;
    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
