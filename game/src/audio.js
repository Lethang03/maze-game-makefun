// Procedural WebAudio for Lanterndeep: every sound is synthesised, no audio files.
// The context is created on the first user gesture (browser autoplay rules), and the
// whole module is a quiet no-op until then, so headless renders stay silent and clean.

let ctx = null;
let master = null;
let ambientNodes = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

/** One shaped oscillator note: frequency glide, attack/decay envelope, optional delay. */
function tone({ freq = 440, end = null, type = "sine", dur = 0.18, gain = 0.2, delay = 0 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** A short filtered noise burst: footsteps on stone, wall bumps, warden rustle. */
function noiseBurst({ dur = 0.08, gain = 0.08, freq = 900, delay = 0 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = 0.9;
  const env = ctx.createGain();
  env.gain.value = gain;
  source.connect(filter).connect(env).connect(master);
  source.start(t0);
}

export const sfx = {
  step: () => noiseBurst({ dur: 0.05, gain: 0.035, freq: 420 + Math.random() * 160 }),
  bump: () => noiseBurst({ dur: 0.07, gain: 0.07, freq: 180 }),
  mote: () => tone({ freq: 1180, end: 1560, type: "sine", dur: 0.12, gain: 0.1 }),
  oil: () => { tone({ freq: 520, end: 780, type: "triangle", dur: 0.22, gain: 0.14 }); noiseBurst({ dur: 0.15, gain: 0.04, freq: 1400 }); },
  key: () => [880, 1174.66, 1567.98].forEach((f, i) => tone({ freq: f, type: "triangle", dur: 0.34, gain: 0.16, delay: i * 0.09 })),
  unlock: () => {
    tone({ freq: 196, type: "square", dur: 0.16, gain: 0.08 });
    tone({ freq: 392, type: "triangle", dur: 0.4, gain: 0.16, delay: 0.12 });
    tone({ freq: 587.33, type: "triangle", dur: 0.5, gain: 0.14, delay: 0.24 });
  },
  hurt: () => { tone({ freq: 320, end: 90, type: "sawtooth", dur: 0.32, gain: 0.16 }); noiseBurst({ dur: 0.2, gain: 0.1, freq: 300 }); },
  wardenNear: () => tone({ freq: 156, end: 147, type: "triangle", dur: 0.3, gain: 0.07 }),
  click: () => tone({ freq: 660, end: 520, type: "triangle", dur: 0.07, gain: 0.08 }),
  levelWin: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ freq: f, type: "triangle", dur: 0.45, gain: 0.15, delay: i * 0.11 })),
  gameWin: () => [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone({ freq: f, type: "triangle", dur: 0.6, gain: 0.16, delay: i * 0.13 })),
  gameOver: () => [392, 329.63, 261.63, 196].forEach((f, i) => tone({ freq: f, type: "sine", dur: 0.55, gain: 0.15, delay: i * 0.18 })),
};

/** Low two-oscillator drone under the run; started/stopped with play, never in shots. */
export function setAmbient(on) {
  if (!ctx) return;
  if (on && !ambientNodes) {
    const gain = ctx.createGain();
    gain.gain.value = 0.0;
    gain.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 1.2);
    const a = ctx.createOscillator(); a.type = "sine"; a.frequency.value = 73.42;
    const b = ctx.createOscillator(); b.type = "triangle"; b.frequency.value = 110.3;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    a.connect(gain); b.connect(gain); gain.connect(master);
    a.start(); b.start(); lfo.start();
    ambientNodes = { gain, nodes: [a, b, lfo] };
  } else if (!on && ambientNodes) {
    const { gain, nodes } = ambientNodes;
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }), 500);
    ambientNodes = null;
  }
}
