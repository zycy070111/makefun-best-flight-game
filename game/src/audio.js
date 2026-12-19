// Synthesized sound: engine hum tied to throttle, ring chimes, warnings.
// No audio assets; everything is WebAudio oscillators and filtered noise.

let ctx = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
  engineOsc.start();
}

export function setEngine(throttle, flying) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(52 + throttle * 88, t, 0.08);
  engineGain.gain.setTargetAtTime(muted || !flying ? 0 : 0.028 + throttle * 0.05, t, 0.1);
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.12, when = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playEvent(event) {
  if (!ctx || muted) return;
  if (event === 'ring') { tone(880, 0.22); tone(1318, 0.34, 'sine', 0.1, 0.09); }
  else if (event === 'miss') { tone(330, 0.25, 'triangle', 0.1); tone(262, 0.35, 'triangle', 0.1, 0.12); }
  else if (event === 'win') { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'triangle', 0.12, i * 0.14)); }
  else if (event === 'crash') { tone(90, 0.7, 'sawtooth', 0.16); tone(55, 0.9, 'square', 0.1, 0.05); }
  else if (event === 'click') tone(660, 0.08, 'triangle', 0.06);
}
