/*
  VOICE — recorded voice acting (ElevenLabs), played when people speak.
  Every line is stored as audio/voice/<voice>/<hash>.mp3, where the hash is taken from the
  line's plain text. So any text shown in a dialogue box can be voiced: if a recording exists
  for that exact text, it plays; if not, the box simply stays silent.
  audio/voice/manifest.json lists which recordings exist, so the game never asks for missing files.
*/
import { G } from './state.js';
import { LINES } from './lines.js';

// Who voices whom: survivors by personality and voice (f/m), faction leaders, and the narrator.
export const CAST = {
  kind: { f: 'kind_f', m: 'kind_m' }, greedy: { f: 'greedy_f', m: 'greedy_m' }, cheerful: { f: 'cheerful_f', m: 'cheerful_m' },
  grim: { f: 'grim_f', m: 'grim_m' }, quiet: { f: 'quiet_f', m: 'quiet_m' }
};
export const LEADER_VOICE = { haven: 'mara', wolves: 'kane', order: 'lb_hale' };   // THE LAST BREATH: Hale's voice (the old cult leader's is gone)

export const norm = t => String(t).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
export function hash(t) { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }

let manifest = {}, cur = null;
fetch('audio/voice/manifest.json').then(r => r.ok ? r.json() : {}).then(m => { manifest = m || {}; }).catch(() => {});

export function has(voice, text) { return !!manifest[voice]?.includes(hash(norm(text))); }
export function speakText(voice, text, { who = null, volume = 1 } = {}) {
  if (G.settings?.voices === false || !voice || !text) return null;
  const h = hash(norm(text)); if (!manifest[voice]?.includes(h)) return null;
  stop();
  const a = new Audio(`audio/voice/${voice}/${h}.mp3`);
  const V = G.audioVol || { master: 80, voice: 100 };
  a.volume = Math.max(0, Math.min(1, 0.85 * volume));   // the voice and master sliders act on the voice bus (audio.js)
  G.routeVoice?.(a); a.play().catch(() => {});
  cur = { a, who };
  return a;
}
export function stop() { if (cur) { cur.a.pause(); cur.a.onended = null; cur = null; } }
export const speaking = who => !!cur && !cur.a.paused && !cur.a.ended && (!who || cur.who === who);
export const voiceOf = p => CAST[p.heart]?.[p.sex || 'm'];

export function initVoice() {
  G.voice = {
    // a survivor says one of their lines; quieter with distance, silent far away
    speak(p, key, n) {
      let vol = 1;
      if (n && !G.paused) { const d = Math.hypot(n.pos.x - G.player.pos.x, n.pos.z - G.player.pos.z); if (d > 28) return null; vol = Math.max(0.25, 1 - d / 30); }
      if (!G.paused && speaking()) return null;          // don't talk over a conversation
      return speakText(voiceOf(p), LINES[p.heart]?.[key], { who: p.id, volume: vol });
    },
    leader: (f, text) => speakText(LEADER_VOICE[f], text, { who: 'leader:' + f }),
    narrate: text => speakText('narrator', text, { who: 'narrator' }),
    lines: (who, html) => speakSeq(dialogueLines(who, html)), say: (voice, text) => speakText(voice, text, { who: voice }), stopSeq, lineLength,
    speakText, stop, speaking, has
  };
}

/* ---------- THE LAST BREATH: story dialogue, cut-scene narration and tutorial tips ----------
  A story dialogue box can hold several people's lines: each <i>"…"</i> is spoken by the box's speaker, or by
  whoever is named just before it ("Ted, from the stores: <i>"…"</i>"). tools/voices.py lists the same lines for recording. */
const LABELS = [[/^Ted\b/, 'ted'], [/^Dr\. Okoye/, 'imani'], [/^Elias\b/, 'elias'], [/^Mara\b/, 'mara'], [/^Jun\b/, 'jun'], [/^Sol\b/, 'sol'], [/^A woman\b/, 'mara'], [/^Then another\b/, 'warner']];
export function dialogueLines(who, html) {
  const out = [], re = /<i>"([\s\S]+?)"<\/i>/g; let m;
  while ((m = re.exec(html))) {
    const lab = html.slice(Math.max(0, m.index - 160), m.index).match(/(?:^|<br>|\n|\.\s)\s*([A-Z][^<>:\n]{1,48}):\s*$/);
    const id = lab ? (LABELS.find(([r]) => r.test(lab[1]))?.[1] ?? who) : who;
    if (id) out.push({ voice: 'lb_' + id, text: m[1] });
  }
  return out;
}
// play lines one after another (a new call, or closing the dialogue, stops the rest)
let seq = 0;
export function speakSeq(lines, { onEach } = {}) {
  const my = ++seq; const list = lines.filter(l => has(l.voice, l.text)); if (G.settings?.voices === false) return;
  const next = i => { if (my !== seq || i >= list.length) return; onEach?.(list[i]); const a = speakText(list[i].voice, list[i].text, { who: list[i].voice }); if (!a) return next(i + 1); a.onended = () => setTimeout(() => next(i + 1), 250); };
  next(0);
  if (G.voiceMissing) for (const l of lines) if (!has(l.voice, l.text)) G.voiceMissing.push(l);   // the tests collect lines with no recording
}
export const stopSeq = () => { seq++; stop(); };
// how long a recording runs (for cut-scene timing); resolves to 0 if there is none
export function lineLength(voice, text) {
  if (G.settings?.voices === false || !has(voice, text)) return Promise.resolve(0);
  return new Promise(res => { const a = new Audio(`audio/voice/${voice}/${hash(norm(text))}.mp3`); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration || 0); a.onerror = () => res(0); });
}
