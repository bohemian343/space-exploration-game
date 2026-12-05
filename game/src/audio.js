// audio.js — a pocket synthesiser: every sound in Far Chart is two or three
// oscillator notes struck at the moment of the action. No audio files, no
// network, and silence until the captain first interacts (browser rules).

let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, at, dur, type = 'sine', gain = 0.05) {
  const a = ac();
  if (!a || muted) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t0 = a.currentTime + at;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  click() { tone(660, 0, 0.07, 'triangle', 0.04); },
  jump() { tone(180, 0, 0.4, 'sawtooth', 0.03); tone(340, 0.08, 0.35, 'sawtooth', 0.025); tone(620, 0.2, 0.3, 'sine', 0.04); },
  scan() { tone(880, 0, 0.12, 'sine', 0.045); tone(1174, 0.1, 0.14, 'sine', 0.045); tone(1568, 0.2, 0.18, 'sine', 0.04); },
  found() { tone(523, 0, 0.14, 'triangle', 0.05); tone(784, 0.1, 0.2, 'triangle', 0.05); },
  vault() { tone(392, 0, 0.2, 'triangle', 0.06); tone(523, 0.12, 0.2, 'triangle', 0.06); tone(659, 0.24, 0.2, 'triangle', 0.06); tone(784, 0.36, 0.42, 'triangle', 0.07); },
  danger() { tone(196, 0, 0.22, 'square', 0.045); tone(147, 0.14, 0.3, 'square', 0.04); },
  coin() { tone(988, 0, 0.09, 'square', 0.03); tone(1319, 0.07, 0.16, 'square', 0.03); },
  event() { tone(440, 0, 0.16, 'sine', 0.05); tone(415, 0.14, 0.24, 'sine', 0.05); },
};
