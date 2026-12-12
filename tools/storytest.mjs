// Plays THE LAST BREATH's prologue and Chapters 1–2 from a new game, making each choice, and checks every step is reached.
//   python3 -m http.server 8765 &   then   node tools/storytest.mjs [url] [screenshot folder]
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://localhost:8765/', OUT = process.argv[3] || '/tmp/lastbreath-story';
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, info = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (info ? `  [${info}]` : '')); if (!ok) fails.push(what); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push('ERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await p.addInitScript(() => { try { localStorage.setItem('deadground.settings', JSON.stringify({ quality: 'medium', tips: false })); } catch {} });
await p.goto(base + '?nosw'); await p.waitForTimeout(3000);
await p.click('#btn-new'); await p.waitForSelector('#cc-go'); await p.waitForTimeout(8000);
await p.click('[data-tab="story"]'); await p.click('[data-diff="normal"]'); await p.click('#cc-go');
let k = 0; const shot = async n => { await p.screenshot({ path: `${OUT}/s${String(k++).padStart(2, '0')}_${n}.jpg`, type: 'jpeg', quality: 75 }); };
await p.waitForFunction(() => window.G && G.player && G.save?.lb, null, { timeout: 180000 });
await p.waitForTimeout(6000); await shot('prologue1');
await p.waitForTimeout(12000); await shot('prologue2'); await p.click('#lb-skip');
await p.waitForFunction(() => G.save.lb.step === 'wake', null, { timeout: 60000 }); await p.waitForTimeout(2500); await shot('wake-scene');
const skipScene = async () => { for (let i = 0; i < 8; i++) { if (!await p.evaluate(() => document.body.classList.contains('lb-pro'))) return; await p.evaluate(() => document.getElementById('lb-skip')?.click()); await p.waitForTimeout(1200); } };
await skipScene(); await shot('wake');
const info = () => p.evaluate(() => ({ step: G.save.lb.step, air: Math.round(G.save.stats.air), hp: Math.round(G.save.stats.hp), modal: !document.getElementById('modal').classList.contains('hidden'), guide: G.guide?.text }));
const useLabel = async re => { const ok = await p.evaluate(src => { const I = window.__I; return !!I; }, ''); 
  const r = await p.evaluate(async src => { const I = await import('./js/interact.js'); const re = new RegExp(src); const P = G.player.pos; let best = null, bd = 1e9;
    for (const it of I.interactables) { if (it.enabled && !it.enabled()) continue; let lab; try { lab = typeof it.label === 'function' ? it.label() : it.label; } catch { continue; } if (!lab || !re.test(lab)) continue; const q = it.getPos ? it.getPos() : it; const d = Math.hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; best = { it, q, lab }; } }
    if (!best) return null; P.x = best.q.x + 0.6; P.z = best.q.z + 0.6; return best.lab; }, re.source);
  await p.waitForTimeout(800); await p.keyboard.press('KeyE'); await p.waitForTimeout(1200); return r; };
const choose = async i => { await p.click(`#modal [data-c="${i}"]`); await p.waitForTimeout(1200); };
check((await info()).step === 'wake', 'the prologue ends and you wake in Shelter 9');
await useLabel(/locker/i); await shot('locker'); check((await info()).step === 'gear', 'searching the locker finds the mask'); await choose(0); check(await p.evaluate(() => G.save.inv.mask === 1), 'you have a gas mask');
await useLabel(/radio/i); await shot('radio'); check((await info()).step === 'radio', 'the radio plays Greyhaven and the warning voice'); await choose(0); await shot('plant'); check(await p.evaluate(() => G.save.lb.flags.plantTried), 'you can try to restart the air plant'); await choose(0);
await useLabel(/blast door/i); await p.waitForTimeout(2500); await shot('outside'); check((await info()).step === 'outside', 'the blast door opens onto the ruins');
await p.evaluate(() => { const P = G.player.pos; P.z -= 60; }); await p.waitForTimeout(4000); await shot('ambush'); check(['ambush', 'elias'].includes((await info()).step), 'the Burned ambush you in the ruins');
await p.evaluate(() => { const st = G.save.stats; st.hp = Math.min(st.hp, st.maxHp * 0.5); });   // the ambush also ends when you're hurt; software rendering is too slow to wait out its 18 s
await p.waitForFunction(() => G.save.lb.step === 'elias', null, { timeout: 40000 }).catch(() => {}); await p.waitForTimeout(1500); await skipScene(); const met = await p.waitForSelector('#modal .choices [data-c]', { timeout: 20000 }).then(() => true).catch(() => false); await shot('elias'); check(met, 'Elias saves you and asks who you are');
await choose(0); await choose(0); check((await info()).step === 'escort' && await p.evaluate(() => G.save.lb.flags.eliasTruth), 'your answer to Elias is remembered');
await p.evaluate(() => { const P = G.player.pos; P.x = 312; P.z = 90; }); await p.waitForTimeout(5000); await shot('gate-scene'); await skipScene(); await shot('gate'); check((await info()).step === 'gate', 'reaching Greyhaven starts Chapter 2');
check(!!await useLabel(/^Talk to Mara Voss$/), 'Mara meets you at the gate'); await shot('mara'); await choose(0); await shot('vote'); await choose(0); check((await info()).step === 'settle', 'Greyhaven votes you in');
await p.evaluate(() => { G.save.inv.cloth = 3; G.save.inv.water = 3; G.save.inv.scrap = 2; });
await useLabel(/Okoye/); await choose(0); await useLabel(/scrubber/); check((await info()).step === 'anna', 'two jobs earn your air');
await useLabel(/^Talk to Elias$/); await shot('anna'); await choose(0); check((await info()).step === 'ration' && await p.evaluate(() => G.save.lb.flags.promisedAnna), 'Elias tells you about Anna');
await useLabel(/^Talk to Mara Voss$/); await shot('ration'); await choose(0); check(await p.evaluate(() => G.save.lb.flags.backedMara), 'the air ration choice is remembered');
await useLabel(/^Talk to Jun$/); await shot('jun'); await choose(0); await p.waitForTimeout(1500); await shot('end2-scene'); await skipScene(); await shot('end2'); check((await info()).step === 'end2', 'the warning voice choice ends Chapter 2');
await p.keyboard.press('KeyJ'); await p.waitForTimeout(1500); await shot('journal');
check(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '));
await b.close();
console.log(fails.length ? `\n${fails.length} broken` : '\nall story steps work'); process.exit(fails.length ? 1 : 0);
