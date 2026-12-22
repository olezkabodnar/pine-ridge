import { clamp } from '../core/math';

/** All sounds are generated in code, so there are no audio files to load. */
export class GameAudio {
  muted = false;
  private context: AudioContext | null = null;
  private master!: GainNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private engine: { osc: OscillatorNode; ratio: number }[] = [];
  private skidGain!: GainNode;
  private windGain!: GainNode;
  private nitroGain!: GainNode;
  private noise!: AudioBuffer;

  /** Browsers only allow sound after a key press or click, so this is called from one. */
  start(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    const ctx = new AudioContext();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    for (const [type, ratio, volume] of [['sawtooth', 1, 0.4], ['square', 0.5, 0.3], ['sawtooth', 1.51, 0.14]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      gain.gain.value = volume;
      osc.connect(gain).connect(this.engineFilter);
      osc.start();
      this.engine.push({ osc, ratio });
    }

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.skidGain = this.noiseLoop('bandpass', 1150, 3);
    this.windGain = this.noiseLoop('lowpass', 500, 0.5);
    this.nitroGain = this.noiseLoop('bandpass', 620, 0.8);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.context) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.context.currentTime, 0.03);
    return this.muted;
  }

  update(rpm: number, throttle: number, sliding: number, speed: number, nitro: boolean, active: boolean): void {
    if (!this.context) return;
    const t = this.context.currentTime;
    const frequency = 48 + rpm * 135;
    for (const { osc, ratio } of this.engine) osc.frequency.setTargetAtTime(frequency * ratio, t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(320 + rpm * 900 + throttle * 900, t, 0.05);
    this.engineGain.gain.setTargetAtTime(active ? 0.1 + throttle * 0.1 : 0, t, 0.06);
    this.skidGain.gain.setTargetAtTime(active ? clamp(sliding, 0, 1) * 0.3 : 0, t, 0.05);
    this.nitroGain.gain.setTargetAtTime(active && nitro ? 0.5 : 0, t, 0.05);
    this.windGain.gain.setTargetAtTime(active ? clamp(speed / 62, 0, 1) ** 2 * 0.22 : 0, t, 0.1);
  }

  beep(frequency: number, duration = 0.15, delay = 0): void {
    if (!this.context) return;
    const t = this.context.currentTime + delay;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.35, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration);
  }

  hit(impact: number): void {
    if (!this.context) return;
    const t = this.context.currentTime;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    gain.gain.setValueAtTime(clamp(impact / 12, 0.1, 0.9), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t, Math.random());
    source.stop(t + 0.3);
  }

  private noiseLoop(type: BiquadFilterType, frequency: number, q: number): GainNode {
    const ctx = this.context!;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    return gain;
  }
}
