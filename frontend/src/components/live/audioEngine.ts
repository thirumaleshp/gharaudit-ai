function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm16(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export class LiveAudioEngine {
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private playbackNode: AudioWorkletNode | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private silentGain: GainNode | null = null;
  private muted = false;

  async startMic(onPcmChunk: (base64Pcm16k: string) => void): Promise<void> {
    if (this.captureCtx) {
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error("Microphone capture is not supported in this browser.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

    const ctx = new AudioContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    await ctx.audioWorklet.addModule("/worklets/pcm-capture.js");

    const source = ctx.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(ctx, "pcm-capture-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
    });

    // Connect through a zero-gain node so browsers keep the capture graph active without feedback
    const gain = ctx.createGain();
    gain.gain.value = 0;

    worklet.port.onmessage = (event: MessageEvent) => {
      if (this.muted) return;
      if (event.data instanceof ArrayBuffer) {
        onPcmChunk(arrayBufferToBase64(event.data));
      }
    };

    source.connect(worklet);
    worklet.connect(gain);
    gain.connect(ctx.destination);

    this.micStream = stream;
    this.captureCtx = ctx;
    this.micSource = source;
    this.captureNode = worklet;
    this.silentGain = gain;
    this.setMuted(this.muted);
  }

  async startSpeaker(
    onPlaybackStateChange?: (playing: boolean) => void
  ): Promise<void> {
    if (this.playbackCtx) {
      if (this.playbackCtx.state === "suspended") {
        await this.playbackCtx.resume();
      }
      return;
    }

    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ sampleRate: 24000 });
    } catch {
      ctx = new AudioContext();
    }

    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    await ctx.audioWorklet.addModule("/worklets/pcm-playback.js");

    const worklet = new AudioWorkletNode(ctx, "pcm-playback-processor", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });

    worklet.port.onmessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; playing?: boolean } | null;
      if (msg?.type === "playback_state" && onPlaybackStateChange) {
        onPlaybackStateChange(Boolean(msg.playing));
      }
    };

    worklet.connect(ctx.destination);

    this.playbackCtx = ctx;
    this.playbackNode = worklet;
  }

  enqueuePcm24k(base64Pcm24k: string): void {
    if (!this.playbackNode || !base64Pcm24k) return;
    if (this.playbackCtx && this.playbackCtx.state === "suspended") {
      void this.playbackCtx.resume();
    }
    try {
      const samples = base64ToFloat32Pcm16(base64Pcm24k);
      this.playbackNode.port.postMessage(
        { type: "audio", samples },
        [samples.buffer]
      );
    } catch {
      // Ignore malformed audio frames
    }
  }

  flushPlayback(): void {
    if (!this.playbackNode) return;
    this.playbackNode.port.postMessage({ type: "flush" });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.micStream) {
      for (const track of this.micStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (this.captureNode) {
      this.captureNode.port.postMessage({ type: "mute", muted });
    }
  }

  async stop(): Promise<void> {
    try {
      this.flushPlayback();
    } catch {
      // ignore
    }

    if (this.captureNode) {
      this.captureNode.port.onmessage = null;
      try {
        this.captureNode.disconnect();
      } catch {
        // ignore
      }
      this.captureNode = null;
    }

    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }

    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // ignore
      }
      this.silentGain = null;
    }

    if (this.playbackNode) {
      this.playbackNode.port.onmessage = null;
      try {
        this.playbackNode.disconnect();
      } catch {
        // ignore
      }
      this.playbackNode = null;
    }

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    const closers: Promise<void>[] = [];
    if (this.captureCtx) {
      const ctx = this.captureCtx;
      this.captureCtx = null;
      closers.push(ctx.close().catch(() => undefined));
    }
    if (this.playbackCtx) {
      const ctx = this.playbackCtx;
      this.playbackCtx = null;
      closers.push(ctx.close().catch(() => undefined));
    }
    await Promise.all(closers);
  }
}
