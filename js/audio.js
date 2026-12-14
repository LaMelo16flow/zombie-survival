import { G } from './state.js';

/*
  SOUND (PC): recorded sounds made with ElevenLabs (audio/sfx, audio/music) played through the Web Audio API.
  • Music is rare, like a film score: acoustic cues at story moments (G.music.cue), a low dread bed when the Burned hunt you.
  • Ambience beds: wind in the ruins (day/night), the bunker hum, a camp; muffled indoors.
  • Effects: footsteps per surface, hits per weapon, gunshots with tails, the Burned (idle, alert, attack, death).
  • Voices go through their own bus with a little room reverb, and the music and ambience duck under them.
  • The old synthesised sounds stay as a fallback (and for small UI blips).
  iPhone only allows audio after a tap, so unlock() is called from the first button press.
*/

let ctx = null, master, musicBus, sfxBus, ambBus, voiceBus, ambLP, noiseBuf;
const boost = new Map();   // synthesised sounds were mixed much quieter than the recordings: they get their own gain into each bus
const boostOf = bus => { let b = boost.get(bus); if (!b) { b = ctx.createGain(); b.gain.value = LOUD; b.connect(bus); boost.set(bus, b); } return b; };
const LOUD = 4.5;   // the synthesised sound peaked around -34 dB: far too quiet on laptop speakers. The compressor after it keeps loud hits from clipping
const prefs = (() => { try { return JSON.parse(localStorage.getItem('deadground.audio')) || {}; } catch { return {}; } })();
export const audioPrefs = { music: prefs.music ?? true, sfx: prefs.sfx ?? true, vol: { master: 80, music: 100, sfx: 100, amb: 100, voice: 100, ...(prefs.vol || {}) } };   // volumes 0–100
G.audioVol = audioPrefs.vol;   // the voice player reads the voice and master volume from here
export function savePrefs() { try { localStorage.setItem('deadground.audio', JSON.stringify(audioPrefs)); } catch {} applyPrefs(); }
function applyPrefs() { if (!ctx) return; const v = audioPrefs.vol;
  master.gain.value = v.master / 100; voiceBus && (voiceBus.gain.value = 0.62 * v.voice / 100); musicBus.gain.value = audioPrefs.music ? 0.9 * v.music / 100 : 0; sfxBus.gain.value = audioPrefs.sfx ? 0.8 * v.sfx / 100 : 0; ambBus.gain.value = audioPrefs.sfx ? v.amb / 100 : 0; }

export function unlock() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = audioPrefs.vol.master / 100;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; master.connect(comp); comp.connect(ctx.destination);
  musicBus = ctx.createGain(); sfxBus = ctx.createGain(); ambBus = ctx.createGain(); voiceBus = ctx.createGain();
  musicBus.connect(master); sfxBus.connect(master); voiceBus.connect(master);
  ambLP = ctx.createBiquadFilter(); ambLP.type = 'lowpass'; ambLP.frequency.value = 18000; ambBus.connect(ambLP); ambLP.connect(master);   // indoors the outside is muffled
  // the voices sit in the same space as the game: a short room reverb on a send
  const verb = ctx.createConvolver(); verb.buffer = roomIR(1.1); const wet = ctx.createGain(); wet.gain.value = 0.16; voiceBus.connect(wet); wet.connect(verb); verb.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyPrefs();
  startAmbience(); loadSamples();
  if (pendingCue) { const c = pendingCue; pendingCue = null; cue(c); }   // the title theme, asked for before the first click
}
addEventListener('pointerdown', unlock, { capture: true });
addEventListener('keydown', unlock, { capture: true });

/* ---------- Building blocks ---------- */
const now = () => ctx.currentTime;
function env(g, t, a, peak, dec, sus = 0, rel = 0.05) {
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + dec);
  if (!sus) g.gain.setValueAtTime(0.0001, t + a + dec + rel);
}
function out(bus, pan = 0, raw = false) {
  const to = raw ? bus : boostOf(bus);
  if (!ctx.createStereoPanner || !pan) return to;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(to); return p;
}
// a small room's reverb, made from decaying noise (no file needed)
function roomIR(sec) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < ctx.sampleRate * 0.012 ? 0 : 1); } }
  return b;
}

/* ---------- Recorded sounds (audio/sfx: <group>_<n>.ogg, counted in index.json) ---------- */
const SAMP = {}, lastPick = {};
async function loadSamples() {
  let idx; try { idx = await (await fetch('audio/sfx/index.json')).json(); } catch { return; }
  for (const [g, n] of Object.entries(idx)) { SAMP[g] = new Array(n).fill(null);
    for (let i = 0; i < n; i++) fetch(`audio/sfx/${g}_${i + 1}.ogg`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => { SAMP[g][i] = buf; if (g.startsWith('amb_') || g.startsWith('mask_')) startLoop(g, buf); }).catch(() => {}); }
}
function pick(g) {
  const a = SAMP[g]; if (!a) return null; const ok = []; a.forEach((b, i) => b && ok.push(i)); if (!ok.length) return null;
  let i = ok[Math.floor(Math.random() * ok.length)]; if (ok.length > 1 && i === lastPick[g]) i = ok[(ok.indexOf(i) + 1) % ok.length];
  lastPick[g] = i; return a[i];
}
// play one take of a group; x/z place it in the world (quiet far away, near-silent at the edge of maxD, like the Burned in the film)
export function play(g, { bus, gain = 1, rate = 1, jitter = 0.05, pan = 0, x, z, maxD = 40, delay = 0, curve = 2 } = {}) {
  if (!ctx) return false; const buf = pick(g); if (!buf) return false;
  let vol = gain, pn = pan;
  if (x !== undefined) { const p = place(x, z, maxD); if (p.vol <= 0.005) return true; vol *= Math.pow(p.vol, curve); pn = p.pan; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  const gn = ctx.createGain(); gn.gain.value = vol * (0.9 + Math.random() * 0.2);
  src.connect(gn); gn.connect(out(bus || sfxBus, pn, true)); src.start(now() + delay);
  return true;
}
// looping beds: the ambiences and the mask's breathing (gain set every frame by updateAmbience)
const loops = {};
function startLoop(g, buf) {
  if (loops[g]) return; const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const gn = ctx.createGain(); gn.gain.value = 0; src.connect(gn); gn.connect(g.startsWith('amb_') ? ambBus : sfxBus); src.start(now(), Math.random() * buf.duration);
  loops[g] = { src, gn, v: 0 };
}
function loopTo(g, target, dt, speed = 1.2) { const L = loops[g]; if (!L) return; L.v += (target - L.v) * Math.min(1, dt * speed); L.gn.gain.value = L.v; }

/* ---------- Music cues (audio/music): rare and quiet, at story moments; a dread bed under fights ---------- */
const cues = {}; let cur = null, dreadV = 0;
function cueOf(name) {
  if (cues[name]) return cues[name];
  const a = new Audio(`audio/music/${name}.ogg`); a.preload = 'auto'; a.loop = name === 'dread';
  const gn = ctx.createGain(); gn.gain.value = 0; ctx.createMediaElementSource(a).connect(gn); gn.connect(musicBus);
  return (cues[name] = { a, gn });
}
function fadeTo(c, v, sec) { const g = c.gn.gain, t = now(); g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + Math.max(0.05, sec)); }
let pendingCue = null;
export function cue(name, { fade = 2.5, vol = 1 } = {}) {   // a story cue; null fades the current one out
  if (!ctx) { pendingCue = name; return; }
  if (cur && cur.name === name) return;
  if (cur) { const c = cur.c; fadeTo(c, 0, fade); setTimeout(() => { if (cur?.c !== c) c.a.pause(); }, fade * 1000 + 100); cur = null; }
  if (!name) return;
  const c = cueOf(name); c.a.currentTime = 0; c.a.play().catch(() => {}); fadeTo(c, vol, fade);
  cur = { name, c }; c.a.onended = () => { if (cur?.c === c) cur = null; };
}
G.music = { cue, playing: () => cur?.name || null };

/* ---------- Voices: through their own bus (quieter, with room), and everything else ducks under them ---------- */
let ducking = 0;
export function routeVoice(a) {
  if (!ctx) return; try { const src = ctx.createMediaElementSource(a), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; src.connect(hp); hp.connect(voiceBus); } catch {}
}
G.routeVoice = routeVoice;
function noise(dur, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, a = 0.005, bus = sfxBus, pan = 0, sweep = 0, t = now() } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
  const g = ctx.createGain(); env(g, t, a, gain, dur);
  src.connect(f); f.connect(g); g.connect(out(bus, pan));
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.1);
}
function tone(freq, dur, { type = 'sine', gain = 0.3, a = 0.005, bus = sfxBus, pan = 0, slide = 0, t = now() } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  const g = ctx.createGain(); env(g, t, a, gain, dur);
  o.connect(g); g.connect(out(bus, pan)); o.start(t); o.stop(t + dur + 0.1);
}

/* ---------- Effects ---------- */
// Where is a sound relative to the camera? → {vol, pan}
export function place(x, z, maxD = 40) {
  if (!G.camera) return { vol: 1, pan: 0 };
  const c = G.camera.position, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
  const yaw = G.player ? G.player.camYaw : 0;
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);          // camera right vector
  return { vol: Math.max(0, 1 - d / maxD), pan: d > 0.5 ? (dx * rx + dz * rz) / d * 0.8 : 0 };
}
let heliN = null;   // the story's helicopter: filtered noise chopped by the rotor, its loudness set by distance
export const sfx = {
  heli(on) {
    if (!ctx) return;
    if (on && !heliN) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const chop = ctx.createGain(); chop.gain.value = 0.5; const lfo = ctx.createOscillator(); lfo.frequency.value = 11; const lg = ctx.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(chop.gain);
      const vol = ctx.createGain(); vol.gain.value = 0; src.connect(lp); lp.connect(chop); chop.connect(vol); vol.connect(sfxBus); src.start(); lfo.start();
      heliN = { src, lfo, vol };
    } else if (!on && heliN) { const h = heliN; heliN = null; h.vol.gain.setTargetAtTime(0, now(), 0.5); setTimeout(() => { try { h.src.stop(); h.lfo.stop(); } catch {} }, 2500); }
  },
  heliLevel(v) { if (heliN) heliN.vol.gain.setTargetAtTime(v * v * 1.4, now(), 0.2); },
  swing() { if (!ctx) return; if (play('swing', { gain: 0.45, jitter: 0.08 })) return; noise(0.16, { freq: 1800, q: 0.7, gain: 0.35, sweep: 0.35 }); },
  // v0.49: each kind of weapon sounds different when it lands
  hit(kind = 'blunt') { if (!ctx) return;
    if (play(kind === 'blade' ? 'hit_blade' : kind === 'fist' ? 'punch' : kind === 'bullet' || kind === 'pierce' ? 'punch' : 'hit_blunt', { gain: kind === 'bullet' ? 0.35 : kind === 'heavy' ? 0.95 : 0.75, rate: kind === 'heavy' ? 0.85 : 1 })) return;
    if (kind === 'blade') { noise(0.09, { type: 'bandpass', freq: 3200, q: 1.2, gain: 0.45, sweep: 0.5 }); tone(220, 0.07, { gain: 0.25, slide: 0.6 }); noise(0.12, { type: 'lowpass', freq: 600, gain: 0.25 }); }
    else if (kind === 'heavy') { tone(70, 0.22, { gain: 0.7, slide: 0.45 }); noise(0.18, { type: 'lowpass', freq: 420, gain: 0.55 }); noise(0.05, { type: 'highpass', freq: 2000, gain: 0.2 }); }
    else if (kind === 'pierce') { tone(300, 0.06, { gain: 0.3, slide: 0.5 }); noise(0.07, { type: 'bandpass', freq: 1500, q: 2, gain: 0.35 }); }
    else if (kind === 'bullet') { noise(0.05, { type: 'bandpass', freq: 900, q: 1.5, gain: 0.4 }); tone(160, 0.06, { gain: 0.25, slide: 0.5 }); }
    else if (kind === 'fist') { tone(120, 0.08, { gain: 0.4, slide: 0.6 }); noise(0.04, { type: 'lowpass', freq: 900, gain: 0.3 }); }
    else { tone(140, 0.12, { gain: 0.5, slide: 0.5 }); noise(0.06, { type: 'highpass', freq: 2500, gain: 0.3 }); } },
  splat(x, z) { if (!ctx) return; if (play('body_fall', { x, z, maxD: 35, gain: 0.7, curve: 1.2 })) return; const p = place(x, z); if (!p.vol) return; noise(0.35, { type: 'lowpass', freq: 900, gain: 0.5 * p.vol, pan: p.pan, sweep: 0.3 }); tone(90, 0.25, { gain: 0.3 * p.vol, slide: 0.6, pan: p.pan }); },
  gun(kind) { if (!ctx) return; if (play(kind === 'rifle' || kind === 'hunting' ? 'gun_rifle' : kind === 'shotgun' ? 'gun_shotgun' : 'gun_pistol', { gain: 1, jitter: 0.03 })) return; const big = kind === 'rifle';
    noise(big ? 0.5 : 0.3, { type: 'lowpass', freq: big ? 2400 : 3200, gain: 0.9, sweep: 0.15 });
    tone(big ? 70 : 110, big ? 0.35 : 0.2, { gain: 0.7, slide: 0.4 }); noise(0.03, { type: 'highpass', freq: 4000, gain: 0.5 }); },
  empty() { if (!ctx) return; tone(1800, 0.03, { type: 'square', gain: 0.1 }); },
  // v0.49: footsteps sound like what you walk on (true = water, for old callers)
  step(surface) { if (!ctx) return; const v = Math.random();
    if (surface !== true && surface !== 'water' && play(surface === 'wood' ? 'steps_wood' : surface === 'hard' ? 'steps_concrete' : 'steps_dirt', { gain: 0.32, jitter: 0.07 })) return;
    if (surface === true || surface === 'water') noise(0.18, { freq: 700, q: 1.2, gain: 0.18, sweep: 2 });
    else if (surface === 'wood') { tone(180 + v * 40, 0.06, { type: 'triangle', gain: 0.16, slide: 0.7 }); noise(0.05, { type: 'bandpass', freq: 900, q: 2, gain: 0.14 }); }
    else if (surface === 'hard') noise(0.045, { type: 'highpass', freq: 1800 + v * 600, gain: 0.2 });
    else if (surface === 'snow') noise(0.16, { type: 'bandpass', freq: 2400 + v * 500, q: 0.7, gain: 0.16, sweep: 0.6 });
    else noise(0.07, { type: 'lowpass', freq: 500 + v * 300, gain: 0.22 }); },
  // v0.49: a heartbeat when you're badly hurt
  heart() { if (!ctx) return; const t = now(); tone(55, 0.12, { gain: 0.5, slide: 0.7, t, bus: musicBus }); tone(52, 0.1, { gain: 0.35, slide: 0.7, t: t + 0.22, bus: musicBus }); },
  groan(x, z, pitch = 1) {
    if (!ctx) return; if (play('burned_idle', { x, z, maxD: 38, gain: 0.85, rate: 1 / Math.sqrt(pitch) })) return; const p = place(x, z, 45); if (p.vol < 0.05) return;
    const t = now(), dur = 0.8 + Math.random() * 0.8, f0 = (70 + Math.random() * 40) * pitch;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.2), t + dur);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5 + Math.random() * 4; const lg = ctx.createGain(); lg.gain.value = f0 * 0.06; lfo.connect(lg); lg.connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 450 + Math.random() * 300; f.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.45 * p.vol, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(out(sfxBus, p.pan)); o.start(t); lfo.start(t); o.stop(t + dur); lfo.stop(t + dur);
  },
  creak() { if (!ctx) return; const t = now(); tone(70, 1.1, { type: 'sawtooth', gain: 0.12, slide: 1.6, a: 0.2, t }); noise(0.9, { type: 'bandpass', freq: 500, q: 4, gain: 0.25, a: 0.3, t, sweep: 1.5 }); },
  treefall() { if (!ctx) return; if (play('tree_fall', { gain: 0.9 })) return; const t = now(); noise(1.4, { type: 'lowpass', freq: 300, q: 0.5, gain: 0.9, t, sweep: 0.5 }); tone(48, 0.6, { gain: 0.6, slide: 0.6, t }); noise(0.8, { type: 'highpass', freq: 2500, gain: 0.25, t: t + 0.05 }); },
  hurt() { if (!ctx) return; if (play('player_hurt', { gain: 0.55 })) return; tone(220, 0.18, { type: 'triangle', gain: 0.35, slide: 0.6 }); noise(0.12, { type: 'lowpass', freq: 600, gain: 0.3 }); },
  pickup() { if (!ctx) return; if (play('rummage', { gain: 0.45, jitter: 0.1 })) return; const t = now(); tone(880, 0.12, { type: 'triangle', gain: 0.25, t }); tone(1320, 0.18, { type: 'triangle', gain: 0.22, t: t + 0.08 }); },
  ui() { if (!ctx) return; tone(660, 0.05, { type: 'triangle', gain: 0.12 }); },
  zalert(x, z) { if (!ctx) return; if (!play('burned_alert', { x, z, maxD: 55, gain: 0.95, curve: 1.4 })) this.groan(x, z); },   // it has seen you
  zattack(x, z) { if (!ctx) return; if (!play('burned_attack', { x, z, maxD: 25, gain: 0.9 })) this.groan(x, z, 0.8); },
  zdeath(x, z) { if (!ctx) return; play('burned_death', { x, z, maxD: 30, gain: 0.7 }); },
  door() { if (!ctx) return; play('blast_door', { gain: 0.9 }); },
  chop() { if (!ctx) return; if (!play('chop', { gain: 0.6, jitter: 0.08 })) this.hit('heavy'); },
  reload() { if (!ctx) return; play('reload', { gain: 0.55 }); },
  glass(x, z) { if (!ctx) return; if (!play('glass_break', { x, z, maxD: 45, gain: 0.9, curve: 1.4 })) this.hit(); },   // a window goes in
  doorOpen(x, z) { if (!ctx) return; play('door_open', { x, z, maxD: 20, gain: 0.55 }); },
  doorShut(x, z) { if (!ctx) return; play('door_shut', { x, z, maxD: 25, gain: 0.7 }); },
  hammer(x, z) { if (!ctx) return; if (!play('hammer', { x, z, maxD: 35, gain: 0.75 })) this.hit(); },
  discover() { if (!ctx) return; const t = now(); [523, 659, 784].forEach((f, i) => tone(f, 0.6, { type: 'sine', gain: 0.035, t: t + i * 0.09, bus: musicBus })); },
  night() { if (!ctx) return; const t = now(); [220, 207.6, 196].forEach((f, i) => tone(f, 1.2, { type: 'sine', gain: 0.02, t: t + i * 0.35, a: 0.3, bus: musicBus })); },
  death() { if (!ctx) return; cue('grief', { fade: 1.5 }); return; const t = now(); [392, 349, 311, 262].forEach((f, i) => tone(f, 0.9, { type: 'triangle', gain: 0.2, t: t + i * 0.3, a: 0.05, bus: musicBus })); },
  thunder(delay = 0) { if (!ctx) return; const t = now() + delay; noise(2.8, { type: 'lowpass', freq: 260, q: 0.5, gain: 0.9, a: 0.05, bus: ambBus, t, sweep: 0.4 }); noise(0.4, { type: 'lowpass', freq: 1200, gain: 0.4, t, bus: ambBus }); },
  scream(x, z) { if (!ctx) return; if (play('screamer', { x, z, maxD: 110, gain: 1, curve: 1 })) return; const p = place(x, z, 80); const t = now();
    tone(900, 1.2, { type: 'sawtooth', gain: 0.25 * Math.max(0.3, p.vol), slide: 1.6, pan: p.pan, t }); noise(1.1, { freq: 2500, q: 3, gain: 0.4 * Math.max(0.3, p.vol), sweep: 1.8, pan: p.pan, t }); },
  spit(x, z) { if (!ctx) return; const p = place(x, z, 45); if (!p.vol) return; noise(0.22, { type: 'bandpass', freq: 600, q: 2, gain: 0.5 * p.vol, pan: p.pan, sweep: 2.2 }); tone(260, 0.16, { type: 'triangle', gain: 0.18 * p.vol, slide: 0.4, pan: p.pan }); },
  hiss(x, z) { if (!ctx) return; const p = place(x, z, 30); if (!p.vol) return; noise(0.6, { type: 'highpass', freq: 3200, gain: 0.22 * p.vol, pan: p.pan }); },
  roar() { if (!ctx) return; const t = now(); tone(55, 1.4, { type: 'sawtooth', gain: 0.6, slide: 0.6, t }); noise(1.2, { type: 'lowpass', freq: 400, gain: 0.7, t, sweep: 0.5 }); },
  horn() { if (!ctx) return; tone(392, 0.35, { type: 'square', gain: 0.12 }); tone(494, 0.35, { type: 'square', gain: 0.1 }); },
  // v0.48: a flock of crows taking off (harsh caws plus wing flutter) and a plane passing over
  crows(x, z) { if (!ctx) return; const p = place(x, z, 70); if (!p.vol) return; const t = now();
    for (let i = 0; i < 5; i++) { const ti = t + i * 0.13 + Math.random() * 0.08; tone(560 + Math.random() * 160, 0.16, { type: 'sawtooth', gain: 0.12 * p.vol, slide: 0.7, t: ti, pan: p.pan }); noise(0.12, { type: 'bandpass', freq: 1400, q: 1.5, gain: 0.12 * p.vol, t: ti, pan: p.pan }); }
    noise(0.9, { type: 'bandpass', freq: 500, q: 0.8, gain: 0.2 * p.vol, t, pan: p.pan, sweep: 1.5 }); },
  plane() { if (!ctx) return; const t = now(); tone(92, 6, { type: 'sawtooth', gain: 0.07, a: 1.8, t, slide: 0.92, bus: ambBus }); noise(6, { type: 'lowpass', freq: 380, gain: 0.25, a: 2, t, bus: ambBus }); }
};

/* ---------- Engine (one running engine at a time) ---------- */
let eng = null;
export const engine = {
  start() {
    if (!ctx || eng) return;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 20;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(boostOf(sfxBus)); o.start(); o2.start();
    g.gain.linearRampToValueAtTime(0.18, now() + 0.4);
    eng = { o, o2, f, g };
    noise(0.4, { type: 'lowpass', freq: 300, gain: 0.4 });  // ignition
  },
  set(speed, throttle) {
    if (!eng) return;
    const rpm = 40 + Math.abs(speed) * 4 + throttle * 25;
    eng.o.frequency.value = rpm; eng.o2.frequency.value = rpm / 2; eng.f.frequency.value = 300 + rpm * 6;
    eng.g.gain.value = 0.12 + throttle * 0.1;
  },
  stop() { if (!eng) return; const e = eng; eng = null; e.g.gain.linearRampToValueAtTime(0.0001, now() + 0.3); setTimeout(() => { e.o.stop(); e.o2.stop(); }, 400); }
};

/* ---------- Tension (from weather.js): fades the dread bed in when the Burned are hunting you ---------- */
let tension = 0;
export function setTension(v) { tension += (v - tension) * 0.1; }

/* ---------- Ambience: recorded beds (wind in the ruins day/night, the bunker, a camp) + synthesised rain ---------- */
let rain, rainGain;
function loopNoise(type, freq, q) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(boostOf(ambBus)); src.start();
  return { src, f, g };
}
function startAmbience() { rain = loopNoise('highpass', 1800, 0.4); rainGain = rain.g; }
export function updateAmbience(dt) {
  if (!ctx) return;
  if (pendingCue !== null) { const c = pendingCue; pendingCue = null; cue(c); }
  const w = G.weather || { rain: 0, wind: 0.3 };
  rainGain.gain.value += ((w.rain * 0.55) - rainGain.gain.value) * dt * 2;
  if (!G.save || !G.player) return;
  const P = G.player.pos, h = G.save.world.hour, night = h >= 20 || h < 5.5;
  const bunker = !!G.camBox, camp = Math.max(0, ...((G.campSpots?.() || []).map(c => 1 - Math.hypot(c.x - P.x, c.z - P.z) / (c.r + 40))));
  const out = bunker ? 0 : 1 - camp * 0.7, wind = 0.75 + (w.wind || 0) * 0.5;
  loopTo('amb_bunker', bunker ? 0.9 : 0, dt);
  loopTo('amb_camp', bunker ? 0 : camp * 0.8, dt);
  loopTo('amb_ruins_day', out * (night ? 0 : 1) * wind, dt, 0.5);
  loopTo('amb_ruins_night', out * (night ? 1 : 0) * wind, dt, 0.5);
  ambLP.frequency.value += ((G.indoors && !bunker ? 900 : 18000) - ambLP.frequency.value) * Math.min(1, dt * 3);
  // dread under fights; music and ambience step back while someone speaks
  dreadV += ((tension > 0.3 && !(cur && cur.name !== 'dread') ? Math.min(0.7, (tension - 0.3) * 1.6) : 0) - dreadV) * Math.min(1, dt * 0.6);
  if (dreadV > 0.01) { const d = cueOf('dread'); if (d.a.paused) d.a.play().catch(() => {}); d.gn.gain.value = dreadV; } else if (cues.dread && !cues.dread.a.paused) { cues.dread.gn.gain.value = 0; cues.dread.a.pause(); }
  const talking = G.voice?.speaking?.() ? 1 : 0; ducking += (talking - ducking) * Math.min(1, dt * (talking ? 6 : 1.5));
  const v = audioPrefs.vol; musicBus.gain.value = (audioPrefs.music ? 0.9 * v.music / 100 : 0) * (1 - ducking * 0.55);
  ambBus.gain.value = (audioPrefs.sfx ? v.amb / 100 : 0) * (1 - ducking * 0.4);
}
