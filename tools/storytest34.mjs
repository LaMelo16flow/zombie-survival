// Plays THE LAST BREATH's Chapter 3, the missing convoy and Chapter 4, making choices, and checks every step is reached.
//   python3 -m http.server 8765 &   then   node tools/storytest34.mjs [url] [screenshot folder]
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://localhost:8765/', OUT = process.argv[3] || '/tmp/lastbreath-story34';
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, info = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (info ? `  [${info}]` : '')); if (!ok) fails.push(what); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push('ERR ' + e.message + ' ' + (e.stack || '').split('\n')[1])); p.on('console', m => { if (m.type() === 'error' && !/favicon|404|real model/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await p.addInitScript(() => { try { localStorage.setItem('deadground.settings', JSON.stringify({ quality: 'low', tips: false, people: 'classic' })); } catch {} });
await p.goto(base + '?nosw'); await p.waitForTimeout(3000);
await p.click('#btn-new'); await p.waitForSelector('#cc-go'); await p.waitForTimeout(6000);
await p.click('[data-tab="story"]', { timeout: 4000 }).catch(() => {}); await p.click('[data-diff="story"]', { timeout: 3000 }).catch(() => {}); await p.click('#cc-go');
await p.waitForSelector('#lb-skip', { state: 'visible', timeout: 180000 }); await p.click('#lb-skip');
await p.waitForFunction(() => G.save.lb.step === 'wake', null, { timeout: 90000 });
await p.waitForTimeout(800); await p.evaluate(() => document.getElementById('lb-skip')?.click()); await p.waitForTimeout(1500);
let k = 0; const shot = async n => { await p.screenshot({ path: `${OUT}/s${String(k++).padStart(2, '0')}_${n}.jpg`, type: 'jpeg', quality: 75 }); };
const info = () => p.evaluate(() => ({ step: G.save.lb.step, ch: G.save.lb.ch, modal: !document.getElementById('modal').classList.contains('hidden'), guide: G.guide?.text, scene: document.body.classList.contains('lb-pro') }));
const useLabel = async re => {
  const r = await p.evaluate(async src => { const I = await import('./js/interact.js'); const re = new RegExp(src); const P = G.player.pos; let best = null, bd = 1e9;
    for (const it of I.interactables) { if (it.enabled && !it.enabled()) continue; let lab; try { lab = typeof it.label === 'function' ? it.label() : it.label; } catch { continue; } if (!lab || !re.test(lab)) continue;
      const q = it.getPos ? it.getPos() : it; if (!q) continue; const d = Math.hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; best = { q, lab }; } }
    if (!best) return null; P.x = best.q.x + 0.6; P.z = best.q.z + 0.6; return best.lab; }, re.source);
  await p.waitForTimeout(900); await p.keyboard.press('KeyE'); await p.waitForTimeout(1300); return r; };
const choose = async i => { await p.waitForSelector(`#modal:not(.hidden) [data-c="${i}"]`, { timeout: 20000 }); await p.click(`#modal:not(.hidden) [data-c="${i}"]`); await p.waitForTimeout(1300); };
const chooseText = async re => { await p.waitForSelector('#modal:not(.hidden) [data-c]', { timeout: 20000 }).catch(() => {}); const ok = await p.evaluate(src => { const re = new RegExp(src, 'i'); const b = [...document.querySelectorAll('#modal [data-c]')].find(b => re.test(b.textContent) && !b.disabled); if (b) b.click(); return !!b; }, re.source); await p.waitForTimeout(1300); return ok; };
const skipScene = async () => { for (let i = 0; i < 6; i++) { if (!(await info()).scene) return; await p.evaluate(() => document.getElementById('lb-skip')?.click()); await p.waitForTimeout(1200); } };
const go = (x, z) => p.evaluate(async ([x, z]) => { const W = await import('./js/world.js'); const P = G.player.pos; P.x = x; P.z = z; P.y = W.heightAt(x, z) + 0.2; G.player.vy = 0; }, [x, z]);   // land on the ground (no fall damage)
const L = id => p.evaluate(id => { const l = window.__locs?.find(l => l.id === id); return l; }, id);
await p.evaluate(async () => { window.__locs = (await import('./js/locations.js')).LOCATIONS; });
await p.evaluate(() => { G.voiceMissing = []; });   // story lines that have no recording
await p.evaluate(() => setInterval(() => { const st = G.save.stats; st.hp = st.maxHp; st.air = 100; st.hunger = st.thirst = 90; }, 500));   // the test teleports through toxic air: keep the survivor alive

// jump to the end of Chapter 2 at Greyhaven
await p.evaluate(() => G.lbNext('elias')); await p.waitForTimeout(1000); await skipScene(); await choose(0); await choose(0);   // meet Elias
await p.evaluate(() => { G.save.lb.ch = 2; G.lbNext('gate'); }); await p.waitForTimeout(1500); await skipScene();
await p.evaluate(() => { document.getElementById('modal').classList.add('hidden'); G.paused = false; G.lbNext('end2'); }); await p.waitForTimeout(2500); await skipScene();
const H = await L('haven'); await go(H.x - 30, H.z - 2); await p.waitForTimeout(2000);
await useLabel(/^Talk to Elias$/); await shot('end2'); check(await chooseText(/ready/), 'Elias offers the run to St. Agnes');
await p.waitForTimeout(1500); await shot('ch3-scene'); check((await info()).scene, 'Chapter 3 opens with a cut-scene'); await skipScene();
check((await info()).step === 'run' && (await info()).ch === 3, 'Chapter 3 starts: the run to St. Agnes', JSON.stringify(await info()));
const Ho = await L('hospital'); await go(Ho.x, Ho.z + 40); await p.waitForTimeout(3000); await shot('courtyard-scene');
check((await info()).step === 'courtyard', 'reaching the hospital starts the courtyard fight'); await skipScene(); await p.waitForTimeout(2000);
await p.evaluate(async () => { const Z = await import('./js/zombies.js'); window.__killer = setInterval(() => { for (const z of Z.zombies) if (z.alive) { z.hp = 0; z.alive = false; if (z.mesh) z.mesh.visible = false; } }, 300); });
await p.waitForFunction(() => G.save.lb.step === 'search', null, { timeout: 150000 }).catch(() => {}); await p.evaluate(() => clearInterval(window.__killer)); check((await info()).step === 'search', 'clearing the courtyard lets you search');
await useLabel(/red scarf/i); await shot('scarf'); await choose(0); await useLabel(/IRON ORDER/i); await choose(0);
check(await p.evaluate(() => Object.keys(G.save.lb.clues || {}).length) === 2, 'two clues found (scarf, Order crates)');
await useLabel(/hiding by the oxygen plant/i); await p.waitForTimeout(2500); await shot('nell'); check((await info()).step === 'witnesses', 'two survivors come out');
await choose(0); await shot('dane'); await choose(0); await shot('elias-choice');
check(await chooseText(/Lay out what you found/), 'the truth option is open with 2 clues'); await shot('truth'); await choose(0); await choose(0); await p.waitForTimeout(1200); await shot('regulator');
check(await chooseText(/Take the regulator/), 'the regulator choice'); check(await p.evaluate(() => G.save.lb.flags.truthHospital && G.save.lb.flags.tookRegulator && G.save.lb.flags.nellGreyhaven && G.save.lb.flags.daneGreyhaven), 'choices remembered: truth, regulator, both survivors join');
await go(H.x - 30, H.z); await p.waitForTimeout(3000); check((await info()).scene, 'Chapter 3 ends and Chapter 4 opens with a cut-scene'); await skipScene(); check((await info()).step === 'council' && (await info()).ch === 4, 'back at Greyhaven: Chapter 4 begins', JSON.stringify(await info()));
await p.waitForTimeout(4500); await useLabel(/^Talk to Mara Voss$/); await shot('council'); check(await chooseText(/convoy first/), 'the council: Jun reports the missing convoy');
check(!!(await p.evaluate(() => G.guide?.title)).match(/Convoy/), 'the convoy takes the beacon', await p.evaluate(() => G.guide?.title));
await go(-470, 300); await p.waitForTimeout(3000); await shot('wreck'); check(await p.evaluate(() => G.save.lb.convoy.stage) === 2, 'finding the wrecked truck'); await skipScene();
await go(-540, 230); await p.waitForTimeout(3500); await shot('camp'); await skipScene(); await p.waitForTimeout(1500);
const rook = await useLabel(/^Talk to Rook$/); await shot('rook'); check(!!rook, 'Rook waits at the camp');
check(await chooseText(/Split the cargo/), 'split the convoy with Rook'); await choose(0);
check(await p.evaluate(() => G.save.lb.convoy.outcome) === 'split', 'the convoy outcome is remembered');
for (const [id, re, pick] of [['tower', /^Talk to Commander Viktor Hale$/, /stays free/], ['steel', /^Talk to Rook$/, /trade/], ['lab', /^Talk to Dr\. Silas Venn$/, /Anna/]]) {
  const l = await L(id); await go(l.x + 20, l.z + 20); await p.waitForTimeout(3000); await shot('arrive-' + id); await skipScene(); await p.waitForTimeout(1200);
  const who = await useLabel(re); await shot('meet-' + id); const picked = await chooseText(pick); await p.waitForTimeout(600); await choose(0).catch(() => {});
  check(!!who && picked, `meeting at ${id}`, String(who));
}
check(await p.evaluate(() => Object.keys(G.save.lb.powers).length) === 3 && await p.evaluate(() => G.save.lb.flags.annaAtGlasshouse), 'all three powers met; Silas admits Anna is there');
await go(H.x - 30, H.z); await p.waitForTimeout(2500);
await useLabel(/^Talk to Elias$/); await shot('tell-elias'); await chooseText(/Tell him/); await choose(0).catch(() => {});
await useLabel(/^Talk to Mara Voss$/); await shot('finale'); check(await chooseText(/Alone/), 'Greyhaven chooses its path');
await p.waitForTimeout(2500); await shot('world-moves'); check((await info()).scene, 'the world moves (cut-scene)'); await skipScene(); await p.waitForTimeout(1500);
check((await info()).step === 'end4', 'Chapter 4 ends');
const j = await p.evaluate(() => { G.openJournal(); return document.querySelector('#modal').innerText.slice(0, 400); }); await shot('journal'); check(/Chapter 4/.test(j), 'the journal shows Chapter 4');
const miss = await p.evaluate(() => [...new Set(G.voiceMissing.map(l => l.voice + ': ' + l.text.slice(0, 60)))]);
check(miss.length === 0, 'every spoken line has a recording', miss.slice(0, 6).join(' | '));
check(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '));
console.log(fails.length ? `${fails.length} FAILED` : 'All story checks passed'); await b.close(); process.exit(fails.length ? 1 : 0);
