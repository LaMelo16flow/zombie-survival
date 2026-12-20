// Story test for The Last Breath: a new game starts at home in Ashford, and the story of Ashford County works from the
// first broadcast to the Army's last transmission. It also fails if words of the old story (air, masks, factions) are on screen.
//
//   npm i --no-save playwright-core            (once)
//   python3 -m http.server 8765 &               (from the repo folder)
//   node tools/storytest.mjs http://localhost:8765/
//
// Exit code 1 if anything below breaks. Chrome: CHROME env var, default /usr/bin/google-chrome.
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://localhost:8765/', fails = [];
const check = (ok, what, info = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (info !== '' ? `  [${info}]` : '')); if (!ok) fails.push(what); };
const OLD = /\b(oxygen|gas masks?|mask filters?|air (is|meter|zone)|ash storm|factions?|the burned|iron order|iron wolves|ash walkers?|greyhaven settlers|ascension|shelter 9|dead ground|iphone)\b/i;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/build\.txt|favicon/.test(m.location().url)) errs.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('deadground.settings', JSON.stringify({ quality: 'low', outlines: false, tips: false })));
const js = (f, a) => page.evaluate(f, a);
const screen = () => js(() => document.body.innerText);
const old = async where => { const m = (await screen()).match(OLD); check(!m, `no old story words: ${where}`, m ? m[0] : ''); };
const modal = () => js(() => { const m = document.getElementById('modal'); return m.classList.contains('hidden') ? '' : m.innerText; });
const close = () => js(async () => (await import('./js/ui.js')).closeModal());

console.log('\nStart');
await page.goto(base, { waitUntil: 'load' }); await page.waitForSelector('#btn-new');
await old('title');
await page.click('#btn-new'); await page.waitForSelector('#cc-go');
// the whole survivor fits in the picture (the head was cut off before)
await page.waitForFunction(() => G.camera.fov >= 40 && document.getElementById('cc-go'));
const frame = await js(async () => { const T = await import('./lib/three.module.min.js'); await new Promise(r => setTimeout(r, 2500));
  const c = G.camera, gy = (await import('./js/world.js')).heightAt(150, 330); c.updateMatrixWorld();
  return [0, 2.1].map(h => +new T.Vector3(150, gy + h, 330).project(c).y.toFixed(2)); });
check(frame[0] > -1 && frame[1] < 1, 'creator: feet and head are in the picture', frame.join(' to '));
for (const t of await js(() => [...document.querySelectorAll('[data-tab]')].map(b => b.dataset.tab))) { await js(t => document.querySelector(`[data-tab="${t}"]`).click(), t); await page.waitForTimeout(150); await old('creator, ' + t); }
await js(() => document.getElementById('cc-go').click());
const card = await (await page.waitForFunction(() => document.getElementById('ab-open')?.textContent)).jsonValue();
check(/Nobody came for Ashford/.test(card), 'the opening card shows');
await page.waitForFunction(() => !document.getElementById('ab-open') && !G.paused);
const s0 = await js(async () => { const t = await import('./js/town.js'), P = G.player.pos, h = G.save.ab.home; return { day: G.save.world.day, hour: G.save.world.hour, d: Math.hypot(P.x - h.x, P.z - h.z), beds: t.beds.length, tvs: t.tvs.length, melee: G.save.inv.melee, radio: G.save.inv.radio }; });
check(s0.day === 1 && s0.hour >= 8 && s0.hour < 9, 'day 1, 8 in the morning', s0.hour.toFixed(2));
check(s0.d < 3 && s0.beds > 0, 'you wake up by a bed at home', `${s0.beds} beds in town`);
check(s0.melee === 'fists' && s0.radio === 1, 'you start with empty hands and a radio');
check(await js(() => { const h = G.save.ab.home, c = G.save.world.cont || {}; return Object.values(c).some(b => b['melee:bat']) && Object.values(c).some(b => b['bag:school']); }), 'home holds a bat and a school bag');

console.log('\nTV and radio');
const tune = (medium, day, hour) => js(async ([m, d, h]) => { G.save.world.day = d; G.save.world.hour = h; m === 'tv' ? G.watchTV() : G.listenRadio(); return document.getElementById('modal').innerText; }, [medium, day, hour]);
await js(() => { G.hasPowerReal = G.hasPower; G.hasPower = () => true; });
check(/summer flu/.test(await tune('tv', 1, 9)), 'day 1 morning: the news talks about a summer flu'); await close();
check(/Ashford Fever/.test(await tune('tv', 2, 9)), 'day 2: the Army closes the roads'); await close();
check(/Remain indoors/.test(await tune('tv', 7, 9)), 'day 7: only the emergency loop is left'); await close();
await js(() => { G.hasPower = () => false; });
check(/power is out/i.test(await tune('tv', 7, 9)), 'no power: the TV is dead'); await close();
check(/KXAF|Ashford Control/i.test(await tune('radio', 7, 9)), 'no power: the radio still works'); await close();
check(/Static/.test(await tune('radio', 20, 9)), 'day 20: static on every channel'); await close();
const gaps = await js(async () => { const { BROADCASTS } = await import('./js/ashford-text.js'), at = (d, h) => d * 24 + h, out = []; for (let d = 1; d < 11; d++) for (const h of [1, 12, 20]) for (const m of ['tv', 'radio']) if (!BROADCASTS.some(b => b.medium === m && at(d, h) >= at(...b.from) && at(d, h) < at(...b.to))) out.push(`${m} day ${d} ${h}:00`); return out; });
check(!gaps.length, 'days 1 to 10 always have something on TV and radio', gaps.join(', '));

console.log('\nNotes, the trail and the end');
const placed = await js(async () => { const I = (await import('./js/interact.js')).interactables, { NOTES, ORIGIN } = await import('./js/ashford-text.js'); const lab = I.map(i => { try { return typeof i.label === 'function' ? i.label() : i.label; } catch { return ''; } });
  return { notes: NOTES.length, read: lab.filter(l => /^(Read|Listen|Play)/.test(l || '')).length, origin: Object.values(ORIGIN).filter(o => lab.includes(o.label)).length }; });
check(placed.read >= placed.notes, 'every note is placed in the world', `${placed.read} to read, ${placed.notes} notes`);
check(placed.origin === 3, 'the three places of the trail have their document', placed.origin);
await js(() => { G.save.ab.lead = null; });
await tune('radio', 8, 9); await close();
check(await js(() => G.save.ab.lead) === 'hospital' && /St\. Agnes/.test(await js(() => G.guide?.text || '')), 'Ray points you to the hospital');
for (const [id, next] of [['hospital', 'glasshouse'], ['glasshouse', 'rourke'], ['rourke', null]]) {
  await js(async id => { const I = (await import('./js/interact.js')).interactables, { ORIGIN } = await import('./js/ashford-text.js'); I.find(i => { try { return (typeof i.label === 'function' ? i.label() : i.label) === ORIGIN[id].label; } catch { return false; } }).action(); }, id);
  check((await modal()).length > 100, `${id}: the document opens`); await js(() => document.getElementById('ab-close').click());
  if (next) check(await js(() => G.save.ab.lead) === next, `${id} leads to ${next}`);
}
check(/Nobody came for Ashford/.test(await modal()) && await js(() => G.save.ab.ended), 'Camp Rourke ends the trail: nobody is coming');
await js(() => document.getElementById('ab-close').click());
check(!(await modal()) && await js(() => !G.dead && !G.paused), 'you keep playing after the end');
await js(() => G.abHeli()); check(await js(() => !!G.abHeliState()), 'the helicopter flies over');

console.log('\nMenus');
await js(() => { G.save.world.day = 2; G.save.world.hour = 9; });
for (const t of ['bag', 'craft', 'map', 'people', 'skills', 'health', 'journal', 'system']) { await js(async t => (await import('./js/ui.js')).openHub(t), t); await page.waitForTimeout(250); check((await modal()).length > 20, `${t} opens`); await old(t); if (t === 'journal') check(/summer flu/.test(await modal()), 'the journal lists what you heard'); await close(); }
await js(() => G.openGameSettings()); for (const t of ['graphics', 'sound', 'input', 'pad', 'gameplay']) { await js(t => document.querySelector(`[data-stab="${t}"]`)?.click(), t); await page.waitForTimeout(100); await old('settings, ' + t); } await close();
const talk = await js(async () => { const N = (await import('./js/npc.js')).npcs, I = (await import('./js/interact.js')).interactables; const n = N.find(n => n.alive && n.talk); if (!n) return null; n.talk.action(); return document.getElementById('modal').innerText; });
if (talk === null) console.log('  --   no survivor was close enough to talk to'); else { check(/Talk for a while/.test(talk), 'a survivor can be talked to'); await old('survivor'); await close(); }
await js(async () => { (await import('./js/ui.js')).showDeath('zombie'); }); check(/You lasted/.test(await modal()), 'the death screen says how long you lasted'); await old('death screen');

check(!errs.length, 'no script errors', errs.slice(0, 3).join(' | '));
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nAll checks passed');
process.exit(fails.length ? 1 : 0);
