/**
 * Procedural sound. Everything is synthesised with the Web Audio API at runtime,
 * so there are no audio files. Buses: ui, sfx, ambience, all through one master.
 */
export type Audio = {
  /** Resume the context on the first gesture. */
  unlock(): void;
  muted(): boolean;
  setMuted(m: boolean): void;
  duck(on: boolean): void;
  tap(): void;
  open(): void;
  close(): void;
  stamp(): void;
  pin(): void;
  step(kind: 'stone' | 'wood'): void;
  pop(): void;
  land(impact: number): void;
  coo(): void;
  throwSwish(): void;
  voice(kind: 'meow' | 'purr' | 'woof' | 'chirp' | 'gull' | 'honk' | 'squeak' | 'horn' | 'whoosh'): void;
  grind(on: boolean, speed01?: number): void;
  rain(level01: number): void;
  bounce(v: number): void;
  /** Continuous sounds, driven every frame. */
  board(speed01: number): void;
  props(level01: number): void;
  ambience(level01: number): void;
  dispose(): void;
};

const KEY = 'ps.sound';

export function createAudio(): Audio {
  let ctx: AudioContext | null = null;
  let master: GainNode, ui: GainNode, sfx: GainNode, amb: GainNode;
  let noise: AudioBuffer;
  let muted = (() => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } })();
  let ducked = false;
  let boardG: GainNode | null = null, boardF: BiquadFilterNode | null = null;
  let propG: GainNode | null = null, propO: OscillatorNode | null = null, propN: GainNode | null = null;
  let ambG: GainNode | null = null;
  let grindG: GainNode | null = null, rainG: GainNode | null = null;
  let nextChime = 4;

  const ensure = (): AudioContext | null => {
    if (ctx) return ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    ui = ctx.createGain(); ui.gain.value = 0.45; ui.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 0.6; sfx.connect(master);
    amb = ctx.createGain(); amb.gain.value = 0.55; amb.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  };

  const now = () => ctx!.currentTime;
  /** A short enveloped oscillator blip. */
  const blip = (bus: GainNode, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0) => {
    const c = ensure(); if (!c || c.state === 'suspended') return;
    const t = now() + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  };
  /** A burst of filtered noise. */
  const burst = (bus: GainNode, freq: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', delay = 0) => {
    const c = ensure(); if (!c || c.state === 'suspended') return;
    const t = now() + delay;
    const s = c.createBufferSource(); s.buffer = noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  };

  const loop = (freq: number, type: BiquadFilterType, q: number) => {
    const c = ctx!;
    const s = c.createBufferSource(); s.buffer = noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    s.connect(f); f.connect(g);
    s.start();
    return { g, f };
  };

  const api: Audio = {
    unlock() {
      const c = ensure(); if (!c) return;
      if (c.state === 'suspended') void c.resume();
      document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else if (!muted) void c.resume(); });
    },
    muted: () => muted,
    setMuted(m) {
      muted = m;
      try { localStorage.setItem(KEY, m ? 'off' : 'on'); } catch { /* storage may be blocked */ }
      if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, now(), 0.05);
    },
    duck(on) {
      ducked = on;
      if (!ctx) return;
      sfx.gain.setTargetAtTime(on ? 0.36 : 0.6, now(), 0.25);
      amb.gain.setTargetAtTime(on ? 0.33 : 0.55, now(), 0.25);
    },
    tap() { blip(ui, 760, 520, 0.07, 0.35, 'triangle'); },
    open() { blip(ui, 420, 780, 0.16, 0.35, 'sine'); blip(ui, 630, 1100, 0.16, 0.2, 'sine', 0.04); },
    close() { blip(ui, 700, 380, 0.14, 0.32, 'sine'); },
    stamp() { blip(sfx, 150, 60, 0.18, 0.9, 'sine'); burst(sfx, 900, 1.2, 0.07, 0.5, 'bandpass'); },
    pin() { blip(ui, 988, 988, 0.22, 0.28, 'sine'); blip(ui, 1318, 1318, 0.3, 0.22, 'sine', 0.07); },
    step(kind) {
      if (kind === 'wood') { burst(sfx, 520, 3, 0.07, 0.45, 'bandpass'); blip(sfx, 180, 120, 0.06, 0.18, 'triangle'); }
      else burst(sfx, 1400 + Math.random() * 500, 1.4, 0.05, 0.3, 'bandpass');
    },
    pop() { blip(sfx, 220, 110, 0.09, 0.5, 'triangle'); burst(sfx, 2200, 1, 0.04, 0.25, 'highpass'); },
    land(impact) {
      const v = Math.min(1, impact / 8);
      blip(sfx, 130, 60, 0.12, 0.35 + v * 0.5, 'sine'); burst(sfx, 700, 1, 0.09, 0.25 + v * 0.3, 'lowpass');
    },
    coo() { blip(sfx, 360, 300, 0.12, 0.2, 'sine'); blip(sfx, 330, 270, 0.16, 0.2, 'sine', 0.14); },
    throwSwish() { burst(sfx, 1800, 0.8, 0.14, 0.28, 'bandpass'); },
    voice(kind) {
      switch (kind) {
        case 'meow': blip(sfx, 620, 880, 0.12, 0.22, 'triangle'); blip(sfx, 880, 520, 0.22, 0.2, 'triangle', 0.1); break;
        case 'purr': for (let i = 0; i < 6; i++) burst(sfx, 140, 2, 0.06, 0.18, 'lowpass', i * 0.09); break;
        case 'woof': blip(sfx, 330, 160, 0.12, 0.5, 'sawtooth'); burst(sfx, 900, 1, 0.08, 0.2, 'bandpass'); break;
        case 'chirp': blip(sfx, 2400, 3200, 0.05, 0.14, 'sine'); blip(sfx, 3000, 2200, 0.07, 0.12, 'sine', 0.08); break;
        case 'gull': blip(sfx, 900, 1500, 0.2, 0.12, 'triangle'); blip(sfx, 1500, 800, 0.3, 0.12, 'triangle', 0.2); break;
        case 'honk': blip(sfx, 420, 420, 0.22, 0.3, 'square'); blip(sfx, 530, 530, 0.22, 0.2, 'square'); break;
        case 'squeak': blip(sfx, 1800, 2600, 0.06, 0.14, 'sine'); blip(sfx, 2600, 1800, 0.06, 0.12, 'sine', 0.07); break;
        case 'horn': blip(sfx, 116, 116, 0.9, 0.5, 'sawtooth'); blip(sfx, 138, 138, 0.9, 0.4, 'sawtooth'); break;
        case 'whoosh': burst(sfx, 700, 0.6, 0.35, 0.25, 'bandpass'); break;
      }
    },
    grind(on, speed01 = 1) {
      const c = ensure(); if (!c || c.state === 'suspended') return;
      if (!grindG) { const l = loop(2600, 'bandpass', 2.5); grindG = l.g; l.g.connect(sfx); }
      grindG.gain.setTargetAtTime(on ? 0.35 * Math.min(1, speed01) : 0, now(), 0.04);
    },
    rain(level) {
      const c = ensure(); if (!c || c.state === 'suspended') return;
      if (!rainG) { const l = loop(5000, 'highpass', 0.5); rainG = l.g; l.g.connect(amb); }
      rainG.gain.setTargetAtTime(0.16 * level, now(), 0.6);
    },
    bounce(v) { blip(sfx, 300 + v * 40, 150, 0.08, Math.min(0.4, 0.1 + v * 0.05), 'sine'); },
    board(speed01) {
      const c = ensure(); if (!c || c.state === 'suspended') return;
      if (!boardG) { const l = loop(420, 'bandpass', 0.7); boardG = l.g; boardF = l.f; l.g.connect(sfx); }
      boardG.gain.setTargetAtTime(speed01 > 0.03 ? 0.5 * Math.min(1, speed01) * 0.7 : 0, now(), 0.08);
      boardF!.frequency.setTargetAtTime(300 + 500 * speed01, now(), 0.1);
    },
    props(level) {
      const c = ensure(); if (!c || c.state === 'suspended') return;
      if (!propG) {
        propG = c.createGain(); propG.gain.value = 0; propG.connect(sfx);
        propO = c.createOscillator(); propO.type = 'sawtooth'; propO.frequency.value = 90;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
        propO.connect(lp); lp.connect(propG); propO.start();
        const l = loop(1800, 'bandpass', 0.6); propN = l.g; l.g.connect(propG);
      }
      propG.gain.setTargetAtTime(level > 0.02 ? 0.14 + 0.16 * level : 0, now(), 0.15);
      propO!.frequency.setTargetAtTime(70 + 80 * level, now(), 0.12);
      propN!.gain.setTargetAtTime(0.2 + 0.4 * level, now(), 0.15);
    },
    ambience(level) {
      const c = ensure(); if (!c || c.state === 'suspended') return;
      if (!ambG) { const l = loop(380, 'lowpass', 0.4); ambG = l.g; l.g.connect(amb); }
      ambG.gain.setTargetAtTime(0.1 * level, now(), 0.5);
      // An occasional soft chime, like a distant bell in the wind.
      if (now() > nextChime && level > 0.05) {
        const f = [523.25, 587.33, 659.25, 783.99][Math.floor(Math.random() * 4)];
        blip(amb, f, f * 0.998, 1.6, 0.05 * level + 0.02, 'sine');
        blip(amb, f * 2.01, f * 2.0, 1.1, 0.02, 'sine');
        nextChime = now() + 6 + Math.random() * 9;
      }
    },
    dispose() { void ctx?.close(); },
  };
  void ducked;
  return api;
}
