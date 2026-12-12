// Lists every line of THE LAST BREATH that needs a recording: story dialogue (per speaker), cut-scene captions
// and the prologue (narrator / broadcast) and the PC tutorial tips (narrator).
//   node tools/voices.mjs            -> prints what is missing (voice, hash, text) and writes /tmp/voice-todo.json
// Recordings go to audio/voice/<voice>/<hash>.mp3 and are listed in audio/voice/manifest.json (see js/voice.js).
import fs from 'fs';
const src = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const norm = t => String(t).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const hash = t => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
const unq = s => s.replace(/\\'/g, "'").replace(/\\"/g, '"');
const LABELS = [[/^Ted\b/, 'ted'], [/^Dr\. Okoye/, 'imani'], [/^Elias\b/, 'elias'], [/^Mara\b/, 'mara'], [/^Jun\b/, 'jun'], [/^Sol\b/, 'sol'], [/^A woman\b/, 'mara'], [/^Then another\b/, 'warner']];
const lines = [];
const add = (voice, text) => { text = unq(text); if (!text.includes('${')) lines.push({ voice, text }); };

// 1. dialogue: each <i>"…"</i>, spoken by the nearest say('who' / afterMeet('who' before it, or by a named label
for (const f of ['js/breath.js', 'js/chapters.js']) {
  const s = src(f), re = /<i>"([\s\S]+?)"<\/i>/g; let m;
  while ((m = re.exec(s))) {
    const before = s.slice(Math.max(0, m.index - 900), m.index);
    const calls = [...before.matchAll(/(?:say|afterMeet)\((?:'(\w+)'|null|id === 'scarf' \? 'elias')/g)];
    let who = calls.length ? (calls.at(-1)[1] || (calls.at(-1)[0].includes('scarf') ? 'elias' : null)) : null;
    if (/const memo = \{[^}]*$/.test(before)) who = 'rook';                                   // Rook remembers the convoy
    if (/scarf: +\{[^}]*$/.test(before)) who = 'elias';                                       // the scarf clue
    if (/(crates|tape): +\{[^}]*$/.test(before) || /Plant failing/.test(m[1])) who = null;   // written signs and notes
    const lab = s.slice(Math.max(0, m.index - 160), m.index).match(/(?:^|<br>|\n|\.\s)\s*([A-Z][^<>:\n]{1,48}):\s*$/);
    if (lab) who = LABELS.find(([r]) => r.test(lab[1]))?.[1] ?? who;
    if (who) add('lb_' + who, m[1]);
  }
}
// Elias at the vote (the ${word} line in meetMara)
for (const w of ["He told me the truth when lying was easier. I'll vouch for him.", "Says he's from another settlement. He isn't. But he can fight.", "Doesn't talk much. Fights well."]) add('lb_elias', w);
// Hale's greetings (LEADER_LINES.order)
const ll = src('js/lines.js').match(/order: \{ neutral: '([^']*)', friendly: '([^']*)', ally: '([^']*)' \}/); if (ll) for (const t of ll.slice(1)) add('lb_hale', t);

// 2. cut-scene captions and the prologue
for (const f of ['js/breath.js', 'js/chapters.js']) {
  const s = src(f);
  for (const m of s.matchAll(/cap: '((?:[^'\\]|\\.)*)'/g)) add('lb_narrator', m[1]);
  for (const m of s.matchAll(/cap: [^?\n]+\? '((?:[^'\\]|\\.)*)' : '((?:[^'\\]|\\.)*)'/g)) { add('lb_narrator', m[1]); add('lb_narrator', m[2]); }
  for (const m of s.matchAll(/cap: \{ ([^}]*) \}\[/g)) for (const v of m[1].matchAll(/\w+: '((?:[^'\\]|\\.)*)'/g)) add('lb_narrator', v[1]);
  for (const m of s.matchAll(/arrive\('\w+', \w+\(\), '((?:[^'\\]|\\.)*)'/g)) add('lb_narrator', m[1]);
  for (const m of s.matchAll(/S\(\)\.toldElias \? '((?:[^'\\]|\\.)*)' : '((?:[^'\\]|\\.)*)'/g)) { add('lb_narrator', m[1]); add('lb_narrator', m[2]); }
  for (const m of s.matchAll(/A\.has\('truthHospital'\) \? '((?:[^'\\]|\\.)*)' : '((?:[^'\\]|\\.)*)'/g)) { add('lb_narrator', m[1]); add('lb_narrator', m[2]); }
}
// the end of Chapter 3 (who you brought home, and the regulator)
for (const reg of [true, false]) for (const b of [[], ['Nell'], ['Dane'], ['Nell', 'Dane']])
  add('lb_narrator', reg ? `You come back through the gate carrying St. Agnes's regulator${b.length ? `, with ${b.join(' and ')} behind you` : ''}. People stop what they're doing to watch.`
    : `You come back with nothing but what you saw${b.length ? `, and with ${b.join(' and ')}` : ''}. St. Agnes's lights are still on, for strangers.`);
for (const m of src('js/breath.js').matchAll(/\['(EMERGENCY BROADCAST)?', '((?:[^'\\]|\\.)*)'\]/g)) add(m[1] ? 'lb_broadcast' : 'lb_narrator', m[2]);

// 3. tutorial tips (PC wording)
const tsrc = src('js/tutorial.js'), arr = tsrc.slice(tsrc.indexOf('const STEPS = ['), tsrc.indexOf('];', tsrc.indexOf('const STEPS = [')) + 2);
const STEPS = new Function('T', 'G', 'input', arr.replace('const STEPS =', 'return'))(false, {}, {});
for (const s of STEPS) add('lb_narrator', s.text);

// dedupe, hash, compare with the manifest
const seen = new Set(), all = [];
for (const l of lines) { const h = hash(norm(l.text)), k = l.voice + h; if (seen.has(k)) continue; seen.add(k); all.push({ ...l, hash: h, chars: norm(l.text).length }); }
let man = {}; try { man = JSON.parse(src('audio/voice/manifest.json')); } catch {}
const todo = all.filter(l => !man[l.voice]?.includes(l.hash));
const by = {}; for (const l of all) by[l.voice] = (by[l.voice] || 0) + 1;
console.log(`${all.length} lines (${all.reduce((a, l) => a + l.chars, 0)} characters), ${todo.length} still to record`, by);
fs.writeFileSync('/tmp/voice-todo.json', JSON.stringify(todo, null, 1));
if (process.argv.includes('--list')) for (const l of todo) console.log(l.voice.padEnd(13), l.hash, norm(l.text));
