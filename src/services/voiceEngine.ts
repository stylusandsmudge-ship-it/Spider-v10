// Procedural Web Audio chime + real Gemini TTS audio analyzer + microphone capture

class SpiderAudioEngine {
  private ctx: AudioContext | null = null;
  private playbackSource: AudioBufferSourceNode | null = null;
  private playbackGain: GainNode | null = null;
  private playbackAnalyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private dataArray: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private speaking = false;
  private onSpeakingChange: ((speaking: boolean) => void) | null = null;

  public setSpeakingListener(cb: (speaking: boolean) => void) {
    this.onSpeakingChange = cb;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public playActivationChime(volume = 0.25): void {
    try {
      const ctx = this.ensureContext();
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(Math.max(0.01, Math.min(0.4, volume * 0.22)), now);
      master.connect(ctx.destination);

      const freqs = [330, 523.25, 659.25];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.055);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
        gain.gain.exponentialRampToValueAtTime(0.5 / (idx + 1), now + idx * 0.055 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.34);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.36);
      });
    } catch {
      // audio blocked before gesture
    }
  }

  public stopSpeaking(): void {
    if (this.playbackSource) {
      try {
        this.playbackSource.stop();
      } catch {
        // already stopped
      }
      this.playbackSource.disconnect();
      this.playbackSource = null;
    }
    if (this.speaking) {
      this.speaking = false;
      this.onSpeakingChange?.(false);
    }
  }

  public async playWavBase64(
    base64: string,
    opts: { volume?: number; speed?: number } = {}
  ): Promise<void> {
    this.stopSpeaking();
    const ctx = this.ensureContext();

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Math.max(0.75, Math.min(1.5, opts.speed ?? 1.0));

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1.2, opts.volume ?? 0.9));

    source.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);

    this.playbackSource = source;
    this.playbackAnalyser = analyser;
    this.playbackGain = gain;
    this.speaking = true;
    this.onSpeakingChange?.(true);

    return new Promise((resolve) => {
      source.onended = () => {
        if (this.playbackSource === source) {
          this.playbackSource = null;
          this.speaking = false;
          this.onSpeakingChange?.(false);
        }
        resolve();
      };
      source.start(0);
    });
  }

  public setVolume(volume: number) {
    if (this.playbackGain) {
      this.playbackGain.gain.value = Math.max(0, Math.min(1.2, volume));
    }
  }

  public async enableMic(): Promise<boolean> {
    if (this.micStream) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const ctx = this.ensureContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);

      this.micStream = stream;
      this.micSource = source;
      this.micAnalyser = analyser;
      return true;
    } catch {
      return false;
    }
  }

  public disableMic(): void {
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    this.micAnalyser = null;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public getAmplitude(): number {
    const active = this.speaking ? this.playbackAnalyser : this.micAnalyser;
    if (!active) return 0;
    if (this.dataArray.length !== active.frequencyBinCount) {
      this.dataArray = new Uint8Array(new ArrayBuffer(active.frequencyBinCount));
    }
    active.getByteFrequencyData(this.dataArray);
    let sum = 0;
    for (let i = 0; i < this.dataArray.length; i++) {
      sum += this.dataArray[i];
    }
    return Math.min(1, sum / (this.dataArray.length * 140));
  }

  public getFrequencyBars(count: number): number[] {
    const active = this.speaking ? this.playbackAnalyser : this.micAnalyser;
    const out = new Array<number>(count).fill(0);
    if (!active) return out;
    if (this.dataArray.length !== active.frequencyBinCount) {
      this.dataArray = new Uint8Array(new ArrayBuffer(active.frequencyBinCount));
    }
    active.getByteFrequencyData(this.dataArray);
    const step = Math.max(1, Math.floor(this.dataArray.length / count));
    for (let i = 0; i < count; i++) {
      let peak = 0;
      for (let j = 0; j < step; j++) {
        const val = this.dataArray[i * step + j] ?? 0;
        if (val > peak) peak = val;
      }
      out[i] = peak / 255;
    }
    return out;
  }

  public getMicStream(): MediaStream | null {
    return this.micStream;
  }
}

export const spiderAudio = new SpiderAudioEngine();
