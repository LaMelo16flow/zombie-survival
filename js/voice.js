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
export const LEADER_VOICE = { haven: 'mara', wolves: 'kane', order: 'elias' };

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
  a.volume = Math.max(0, Math.min(1, 0.95 * volume * V.voice / 100 * V.master / 80));   // the voice slider (and master, 80 = as before)
  a.play().catch(() => {});
  cur = { a, who };
  return a;
}
export function stop() { if (cur) { cur.a.pause(); cur = null; } }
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
    speakText, stop, speaking, has
  };
}
