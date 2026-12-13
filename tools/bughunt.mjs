// Plays THE LAST BREATH like a player (real keys and walking, no teleports where it matters) and notes everything odd.
//   python3 -m http.server 8765 &   then   node tools/bughunt.mjs [url] [screenshot folder]
// Time is virtual and the screen is only drawn for screenshots, so it runs fast even on a slow machine.
import { chromium } from 'playwright-core';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:8765/', OUT = process.argv[3] || '/tmp/bughunt';
fs.mkdirSync(OUT, { recursive: true });
const notes = []; const note = (what, info = '') => { notes.push(what + (info ? `  [${info}]` : '')); console.log('  BUG? ' + what + (info ? `  [${info}]` : '')); };
const log = (...a) => console.log('  ' + a.join(' '));
const VIRTUAL = `(()=>{let vt=performance.now(); const q=[]; const realNow=performance.now.bind(performance);
window.__virtual=false; performance.now=()=>window.__virtual?vt:realNow();
const rAF=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=cb=>{ if(window.__virtual){q.push(cb);return 1;} return rAF(t=>cb(performance.now())); };
window.__goVirtual=()=>{vt=realNow(); window.__virtual=true;};
window.__step=(n,ms)=>{ms=ms||1000/30; for(let i=0;i<n;i++){vt+=ms; const c=q.splice(0); for(const f of c) f(vt);} };
try{localStorage.setItem('deadground.settings',JSON.stringify({quality:'low',outlines:false,tips:true}))}catch(e){}})();`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errs = []; page.on('pageerror', e => errs.push('ERR ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]?.trim())); page.on('console', m => { if (m.type() === 'error' && !/favicon|404|403/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await page.addInitScript(VIRTUAL);
const js = (f, a) => page.evaluate(f, a);
let shotN = 0;
const draw = on => js(on => { if (!G.__r) { G.__r = G.renderer.render.bind(G.renderer); G.__o = G.outline.render.bind(G.outline); } G.renderer.render = on ? G.__r : () => {}; G.outline.render = on ? G.__o : () => {}; }, on);
const step = async s => { await js(n => __step(n), Math.max(1, Math.round(s * 30))); };
const shot = async name => { await draw(true); await step(3 / 30); await page.screenshot({ path: `${OUT}/${String(shotN++).padStart(2, '0')}_${name}.jpg`, type: 'jpeg', quality: 70 }); await draw(false); };
const st = () => js(() => ({ step: G.save.lb?.step, ch: G.save.lb?.ch, hp: Math.round(G.save.stats.hp), air: Math.round(G.save.stats.air), x: +G.player.pos.x.toFixed(1), z: +G.player.pos.z.toFixed(1), modal: !document.getElementById('modal').classList.contains('hidden'), scene: document.body.classList.contains('lb-pro'), guide: G.guide?.text }));
const modalText = () => js(() => document.querySelector('#modal:not(.hidden)')?.innerText.replace(/\s+/g, ' ').slice(0, 300) || '');
const choose = async re => { const ok = await js(src => { const r = new RegExp(src, 'i'); const b = [...document.querySelectorAll('#modal:not(.hidden) [data-c]')].find(b => r.test(b.textContent) && !b.disabled); if (b) b.click(); return b ? b.textContent.trim().slice(0, 60) : null; }, re.source); await step(0.6); return ok; };
const skipScenes = async () => { for (let i = 0; i < 10; i++) { if (!(await st()).scene) return; await js(() => document.getElementById('lb-skip')?.click()); await step(0.5); } };
const face = (x, z) => js(([x, z]) => { const P = G.player; P.camYaw = Math.atan2(-(x - P.pos.x), -(z - P.pos.z)); }, [x, z]);
// walk with W (and Shift) toward a point; notes when the survivor gets stuck
async function walkTo(x, z, { name = 'target', near = 2.2, maxS = 240, sprint = true, quiet = false } = {}) {
  const t0 = await st(); let best = Math.hypot(t0.x - x, t0.z - z), stuckT = 0, side = 0, time = 0;
  await page.keyboard.down('KeyW'); if (sprint) await page.keyboard.down('ShiftLeft');
  while (time < maxS) {
    await face(x, z); if (side) await js(s => { G.player.camYaw += s; }, side);
    await step(0.5); time += 0.5;
    const s = await st(); const d = Math.hypot(s.x - x, s.z - z);
    if (s.modal || s.scene) { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); return { ok: false, why: s.scene ? 'cut-scene' : 'dialogue', d }; }
    if (d < near) { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); return { ok: true, d, time }; }
    if (d < best - 0.4) { best = d; stuckT = 0; side = 0; } else { stuckT += 0.5; if (stuckT >= 3) { side = side ? -side : 0.9; if (stuckT >= 12) { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); note(`stuck walking to ${name}`, `at ${s.x},${s.z}, ${d.toFixed(1)} m away`); await shot('stuck_' + name.replace(/\W+/g, '_')); return { ok: false, why: 'stuck', d }; } } }
  }
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); if (!quiet) note(`too slow walking to ${name}`, `${best.toFixed(1)} m left after ${maxS}s`); return { ok: false, why: 'slow', d: best };
}
const press = async (code, s = 0.1) => { await page.keyboard.down(code); await step(s); await page.keyboard.up(code); await step(0.2); };
// the interactable whose label matches, by position
const findI = re => js(async src => { const I = await import('./js/interact.js'); const r = new RegExp(src, 'i'); const P = G.player.pos; let best = null, bd = 1e9;
  for (const it of I.interactables) { if (it.enabled && !it.enabled()) continue; let lab; try { lab = typeof it.label === 'function' ? it.label() : it.label; } catch { continue; } if (!lab || !r.test(lab)) continue; const q = it.getPos ? it.getPos() : it; if (!q) continue; const d = Math.hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; best = { x: q.x, z: q.z, lab, d }; } }
  return best; }, re.source);
const prompt = () => js(() => document.getElementById('prompt')?.innerText || document.querySelector('.prompt, #use, #interact')?.innerText || '');
async function use(re, what) {   // walk up to it and press E
  const t = await findI(re); if (!t) { note(`can't find "${what}"`); return false; }
  const w = await walkTo(t.x, t.z, { name: what, near: 1.6, sprint: false });
  if (!w.ok && w.why !== 'dialogue') { /* stuck noted */ }
  await step(0.3); await press('KeyE'); await step(0.8); return true;
}

// ---------- 1. new game ----------
await page.goto(base + '?nosw', { waitUntil: 'load' }); await page.waitForTimeout(2500);
await page.click('#btn-new'); await page.waitForSelector('#cc-go'); await page.waitForTimeout(4000);
await page.click('#cc-go');
await page.waitForFunction(() => window.G?.save?.lb, null, { timeout: 120000 });
await js(() => __goVirtual()); await draw(false);
await step(8); await shot('prologue');
const pro = await st(); if (!pro.scene) note('the prologue is not playing at the start');
// does the prologue play by itself to the end?
for (let i = 0; i < 40 && (await st()).step !== 'wake'; i++) await step(1);
if ((await st()).step !== 'wake') note('the prologue never ends by itself', JSON.stringify(await st()));
await step(1); await shot('wake_scene');
await skipScenes(); await step(1); await shot('wake');
let s = await st(); log('after wake:', JSON.stringify(s));
if (s.scene) note('still stuck in a cut-scene after skipping');
// menus open after the intro?
await press('KeyI'); await step(0.5); if (!(await st()).modal) note('the backpack (I) does not open after the intro'); await shot('backpack'); await press('Escape'); await step(0.5);

// ---------- 2. Chapter 1 in the shelter ----------
await use(/locker/i, 'the locker'); s = await st(); log('locker:', s.step, await modalText());
if (s.step !== 'gear') note('searching the locker does not start the "gear" step', JSON.stringify(s));
await shot('locker'); await choose(/mask/); await step(0.5);
if (!(await js(() => G.save.inv.mask))) note('no mask after the locker');
const SH = await js(async () => { const L = (await import('./js/locations.js')).LOCATIONS.find(l => l.id === 'shelter'); return { x: L.x, z: L.z }; });
await walkTo(SH.x + 0.5, SH.z + 2.6, { name: 'the dorm doorway', near: 1, sprint: false }); await walkTo(SH.x + 1, SH.z + 0.4, { name: 'the corridor', near: 1, sprint: false }); await walkTo(SH.x + 5.5, SH.z + 0.4, { name: 'the corridor east', near: 1, sprint: false }); await walkTo(SH.x + 5.5, SH.z - 3, { name: 'the control room', near: 1, sprint: false });   // round the walls, like a player
await use(/radio/i, 'the radio'); s = await st(); log('radio:', s.step, (await modalText()).slice(0, 120)); await shot('radio');
if (s.step !== 'radio') note('the radio does not start the radio step', JSON.stringify(s));
await choose(/Leave now/); await step(0.5);
await walkTo(SH.x + 5.5, SH.z + 0.4, { name: 'back to the corridor', near: 1, sprint: false }); await walkTo(SH.x, SH.z + 0.4, { name: 'the corridor middle', near: 1, sprint: false }); await walkTo(SH.x, SH.z - 4.5, { name: 'the door room', near: 1, sprint: false });
await use(/blast door/i, 'the blast door'); await step(2); s = await st(); log('door:', s.step);
if (s.step !== 'outside') note('the blast door does not open', JSON.stringify(s));
await shot('outside');
// walk out through the door and up the ramp
const door = await js(() => G.shelterDoor && { x: G.shelterDoor.x, z: G.shelterDoor.z });
let w = await walkTo(door.x, door.z - 10, { name: 'outside the shelter', near: 2 }); log('leave shelter:', JSON.stringify(w));

// ---------- 3. ambush and Elias ----------
const H = await js(async () => { const L = (await import('./js/locations.js')).LOCATIONS.find(l => l.id === 'haven'); return { x: L.x, z: L.z }; });
for (let i = 0; i < 60 && (await st()).step === 'outside'; i++) { const r = await walkTo(H.x, H.z, { name: 'the ruins (ambush)', maxS: 2, near: 1, quiet: true }); }
s = await st(); log('ambush:', JSON.stringify(s)); await shot('ambush');
if (s.step !== 'ambush' && s.step !== 'elias') note('the ambush never starts', JSON.stringify(s));
// fight: face the nearest Burned and swing
let hits = 0; const hp0 = (await st()).hp;
for (let i = 0; i < 50 && (await st()).step === 'ambush'; i++) {
  const z = await js(async () => { const Z = await import('./js/zombies.js'); const P = G.player.pos; let b = null, bd = 1e9; for (const z of Z.zombies) if (z.alive) { const d = Math.hypot(z.pos.x - P.x, z.pos.z - P.z); if (d < bd) { bd = d; b = { x: z.pos.x, z: z.pos.z, d, hp: z.hp }; } } return b; });
  if (!z) break; await face(z.x, z.z);
  if (z.d > 2.2) { await page.keyboard.down('KeyW'); await step(0.3); await page.keyboard.up('KeyW'); }
  await press('KeyF', 0.05); await step(0.35); hits++;
}
s = await st(); log('after fighting:', JSON.stringify(s), 'swings', hits, 'hp lost', hp0 - s.hp); await shot('fight');
for (let i = 0; i < 20 && !(await st()).modal; i++) { await skipScenes(); await step(0.5); }
s = await st(); log('elias:', s.step, (await modalText()).slice(0, 140)); await shot('elias');
if (s.step !== 'elias' || !s.modal) note('Elias does not appear / talk after the ambush', JSON.stringify(s));
await choose(/truth/); await choose(/Follow/); s = await st(); if (s.step !== 'escort') note('the talk with Elias does not move on', JSON.stringify(s));

// ---------- 4. the walk to Greyhaven ----------
const t0 = Date.now();
w = await walkTo(H.x - 30, H.z, { name: 'Greyhaven', maxS: 300, near: 6 }); log('walk to Greyhaven:', JSON.stringify(w), Math.round((Date.now() - t0) / 1000) + 's real');
const ed = await js(() => { const e = (window.__eli ||= null); return null; });
await step(1); await skipScenes(); s = await st(); log('gate:', JSON.stringify(s)); await shot('gate');
if (s.step !== 'gate') note('reaching Greyhaven does not start Chapter 2', JSON.stringify(s));
const eliasNear = await js(async () => { const N = await import('./js/npc.js'); const e = N.npcs.find(n => n.story === 'elias'); return e ? +Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z).toFixed(1) : -1; });
log('Elias distance at the gate:', eliasNear); if (eliasNear < 0 || eliasNear > 40) note('Elias did not keep up on the way to Greyhaven', 'distance ' + eliasNear);

// ---------- 5. Chapter 2 ----------
await use(/^Talk to Mara Voss$/, 'Mara'); log('mara:', (await modalText()).slice(0, 100)); await shot('mara');
await choose(/stay and work/); await choose(/Thank her/); s = await st(); log('settle:', JSON.stringify(s));
const inv = await js(() => ({ cloth: G.save.inv.cloth || 0, water: G.save.inv.water || 0, scrap: G.save.inv.scrap || 0 }));
log('inventory for the jobs:', JSON.stringify(inv));
const loot = await js(async () => { const I = await import('./js/interact.js'); const P = G.player.pos; let n = 0; for (const it of I.interactables) { let lab; try { lab = typeof it.label === 'function' ? it.label() : it.label; } catch { continue; } if (!/search|open|loot/i.test(lab || '')) continue; if (it.enabled && !it.enabled()) continue; const q = it.getPos ? it.getPos() : it; if (q && Math.hypot(q.x - P.x, q.z - P.z) < 90) n++; } return n; });
log('things to search within 90 m of Greyhaven:', loot);
if (inv.cloth < 2 && inv.water < 2 && inv.scrap < 1 && loot < 3) note('Chapter 2 needs cloth, water or scrap, but there is almost nothing to search near Greyhaven', `${loot} containers`);
// search the nearest few containers like a player would
for (let k = 0; k < 6; k++) { const c = await findI(/search/i); if (!c || c.d > 90) break; await use(/search/i, 'a container'); await step(0.5); if ((await st()).modal) await press('Escape'); }
const inv2 = await js(() => ({ cloth: G.save.inv.cloth || 0, water: G.save.inv.water || 0, scrap: G.save.inv.scrap || 0 }));
log('after searching:', JSON.stringify(inv2)); await shot('searched');

// ---------- 6. systems ----------
for (const k of ['KeyI', 'KeyC', 'KeyB', 'KeyM', 'KeyO', 'KeyJ', 'KeyK', 'KeyU', 'KeyL', 'KeyP']) {
  await press(k); await step(0.4); const o = await st(); if (!o.modal) note(`menu key ${k.slice(3)} does not open anything`); if (k === 'KeyJ' || k === 'KeyM') await shot('menu_' + k.slice(3)); await press('Escape'); await step(0.4);
  if ((await st()).modal) { note(`Escape does not close the ${k.slice(3)} menu`); await js(() => { document.getElementById('modal').classList.add('hidden'); G.paused = false; }); }
}
// eat and drink from the backpack
await js(() => { G.save.stats.hunger = 40; G.save.stats.thirst = 40; G.save.inv.food = Math.max(1, G.save.inv.food || 0); G.save.inv.water = Math.max(1, G.save.inv.water || 0); });
await press('KeyI'); await step(0.4); const ate = await js(() => { const b = [...document.querySelectorAll('#modal button')].find(b => /^Eat$/.test(b.textContent.trim())); b?.click(); return !!b; }); await step(0.4);
const fed = await js(() => G.save.stats.hunger); if (!ate || fed <= 40) note('eating from the backpack does not work', `button ${ate}, hunger ${fed}`); await press('Escape');
// craft something
await js(() => { G.save.inv.cloth = (G.save.inv.cloth || 0) + 4; });
await press('KeyC'); await step(0.4); const crafted = await js(() => { const b = [...document.querySelectorAll('#modal button:not([disabled])')].find(b => /craft|make/i.test(b.textContent)); const before = JSON.stringify(G.save.inv); b?.click(); return { found: !!b, label: b?.textContent.trim().slice(0, 40), changed: before !== JSON.stringify(G.save.inv) }; }); await step(0.4);
log('craft:', JSON.stringify(crafted)); if (!crafted.found || !crafted.changed) note('crafting from the crafting menu did not make anything', JSON.stringify(crafted)); await shot('craft'); await press('Escape');
// the survival wheel
await page.keyboard.down('Tab'); await step(0.6); const wheel = await js(() => !!G.wheelOpen); await shot('wheel'); await page.keyboard.up('Tab'); await step(0.4);
if (!wheel) note('holding Tab does not open the survival wheel');
if ((await st()).modal) await press('Escape');
// build a campfire
await js(() => { G.save.inv.wood = 10; G.save.inv.stone = 10; G.save.inv.scrap = 5; });
await press('KeyB'); await step(0.4); const bm = await modalText(); log('build menu:', bm.slice(0, 120)); await shot('build');
const picked = await js(() => { const b = [...document.querySelectorAll('#modal button:not([disabled])')].find(b => /campfire/i.test(b.textContent)); b?.click(); return !!b; }); await step(0.5);
if (picked) { await page.mouse.click(640, 400); await step(0.5); await press('KeyE'); await step(0.5); }
const builds = await js(() => (G.save.builds || []).length); log('builds:', builds); if (!picked || !builds) note('building a campfire did not work', `picked ${picked}, builds ${builds}`);
await shot('built'); if ((await st()).modal) await press('Escape');
// save, reload and continue
await press('KeyP'); await step(0.4); await js(() => document.getElementById('p-local')?.click()); await step(0.4);
const before = await st();
await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3000);
const cont = await page.$('#title-extra button.primary'); log('continue button:', cont ? await cont.textContent() : 'none');
if (!cont) note('no Continue button after saving and restarting');
else { await cont.click(); await page.waitForFunction(() => window.G?.running, null, { timeout: 120000 }).catch(() => {}); await js(() => __goVirtual()); await draw(false); await step(3); const after = await st(); log('after reload:', JSON.stringify(after)); await shot('reloaded');
  if (after.step !== before.step) note('the story step is not restored after loading', `${before.step} → ${after.step}`);
  if (Math.hypot(after.x - before.x, after.z - before.z) > 15) note('you load in a different place than you saved', `${before.x},${before.z} → ${after.x},${after.z}`);
  const ppl = await js(async () => (await import('./js/npc.js')).npcs.filter(n => n.story).map(n => n.story)); log('story people after loading:', ppl.join(','));
  if (!ppl.includes('mara') || !ppl.includes('elias')) note('Mara or Elias missing after loading', ppl.join(',')); }
// death
await js(() => { G.save.stats.hp = 1; G.player.hurt?.(50, 'zombie'); }); await step(1); await shot('death');
const dead = await js(() => !!G.dead && /died|did not/i.test(document.getElementById('modal').innerText)); if (!dead) note('no death screen when you die');
else { await js(() => [...document.querySelectorAll('#modal button')].find(b => /Get back up/i.test(b.textContent))?.click()); await step(1); const alive = await js(() => !G.dead && G.save.stats.hp > 0); if (!alive) note('"Get back up" does not revive you'); }

for (const e of [...new Set(errs)].slice(0, 12)) note('console error', e);
console.log('\n==== ' + notes.length + ' possible bugs ====\n' + notes.map(n => ' - ' + n).join('\n'));
fs.writeFileSync(OUT + '/notes.txt', notes.join('\n'));
await browser.close();
