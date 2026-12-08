// Rough phone speed check: a phone-sized touch screen (set THROTTLE=4 to slow the CPU), standing in Pine Hollow with
// zombies, animals and NPCs around. Prints frames per second and the graphics level Auto settled on.
//   node tools/perf.mjs http://localhost:8765/
// The numbers are only good for comparing two versions on the same machine (software rendering here).
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:8765/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => { try { localStorage.setItem('deadground.settings', JSON.stringify({ quality: 'auto', tips: false })); } catch {} });
await p.goto(url, { waitUntil: 'load' });
await p.click('#btn-new'); await p.waitForSelector('#cc-go'); await p.click('#cc-go');
await p.waitForFunction(() => window.G && G.player && G.save, null, { timeout: 120000 });
await p.waitForTimeout(3000);
await p.evaluate(async () => {
  for (const id of ['wake', 'hospital', 'armory', 'war', 'revenge', 'signal', 'lab', 'cure', 'lastSignal', 'siege', 'recovery', 'quarantine']) G.save.story.done[id] ||= 1;
  for (let i = 0; i < 5 && !document.getElementById('modal').classList.contains('hidden'); i++) document.querySelector('#modal button')?.click();
  G.isSafe = () => true; G.save.world.hour = 12;
  const W = await import('./js/world.js'), Z = await import('./js/zombies.js'), P = G.player.pos;
  P.set(40, W.heightAt(40, 70), 70);
  for (let i = 0; i < 12; i++) { const z = Z.spawnZombie(P.x + (i % 4) * 4 - 6, P.z + 14 + Math.floor(i / 4) * 4, 'walker', { state: 'idle' }); z.atkCd = 99; }
  for (const k of ['deer', 'deer', 'stag', 'wolf', 'fox']) G.spawnAnimal(k, P.x + Math.random() * 20 - 10, P.z - 15 - Math.random() * 10);
});
const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.THROTTLE || 1) });
const fps = async () => p.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 6000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
await fps();   // let Auto settle
const r = await fps(), level = await p.evaluate(async () => (await import('./js/settings.js')).quality());
console.log('state', await p.evaluate(() => JSON.stringify({ running: G.running, paused: G.paused, modal: !document.getElementById('modal').classList.contains('hidden') })));
console.log(`${r.toFixed(1)} FPS at "${level}"`, errs.length ? errs.slice(0, 3) : '');
await b.close();
