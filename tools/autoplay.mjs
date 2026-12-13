// Plays THE LAST BREATH from the shelter to the end of Chapter 4 like a player: it follows the objective marker,
// finds a path around walls, fights what attacks it, talks, opens and searches, and picks the first answer in dialogues.
// It notes every objective it cannot reach or finish, with a screenshot.
//   python3 -m http.server 8765 &   then   node tools/autoplay.mjs [url] [screenshot folder] [max real minutes]
import { chromium } from 'playwright-core';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:8765/', OUT = process.argv[3] || '/tmp/autoplay', MAXMIN = +(process.argv[4] || 25);
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), notes = [], timeline = [];
const note = (what, info = '') => { notes.push(what + (info ? `  [${info}]` : '')); console.log('  PROBLEM ' + what + (info ? `  [${info}]` : '')); };
const log = (...a) => console.log('  ' + a.join(' '));
const VIRTUAL = `(()=>{let vt=performance.now(); const q=[]; const realNow=performance.now.bind(performance);
window.__virtual=false; performance.now=()=>window.__virtual?vt:realNow();
const rAF=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=cb=>{ if(window.__virtual){q.push(cb);return 1;} return rAF(t=>cb(performance.now())); };
window.__goVirtual=()=>{vt=realNow(); window.__virtual=true;};
window.__step=(n,ms)=>{ms=ms||1000/30; for(let i=0;i<n;i++){vt+=ms; const c=q.splice(0); for(const f of c){ try{ f(vt); }catch(e){ console.error('FRAME ERROR '+e.message+' | '+String(e.stack).split(String.fromCharCode(10)).slice(1,5).join(' | ')); } } } };
try{localStorage.setItem('deadground.settings',JSON.stringify({quality:'low',outlines:false,tips:false}))}catch(e){}})();`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errs = []; page.on('pageerror', e => errs.push('ERR ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]?.trim())); page.on('console', m => { if (/FRAME ERROR|system error/.test(m.text())) { errs.push(m.text().slice(0, 400)); if (errs.length < 4) console.log('  ' + m.text().slice(0, 400)); } });
await page.addInitScript(VIRTUAL);
const js = (f, a) => page.evaluate(f, a);
let shotN = 0;
const draw = on => js(on => { if (!G.__r) { G.__r = G.renderer.render.bind(G.renderer); G.__o = G.outline.render.bind(G.outline); } G.renderer.render = on ? G.__r : () => {}; G.outline.render = on ? G.__o : () => {}; }, on);
const step = s => js(n => __step(n), Math.max(1, Math.round(s * 30)));
const shot = async name => { await draw(true); await step(3 / 30); await page.screenshot({ path: `${OUT}/${String(shotN++).padStart(2, '0')}_${name.replace(/\W+/g, '_').slice(0, 40)}.jpg`, type: 'jpeg', quality: 70 }); await draw(false); };
const st = () => js(() => ({ step: G.save.lb?.step, ch: G.save.lb?.ch, hp: Math.round(G.save.stats.hp), x: +G.player.pos.x.toFixed(1), z: +G.player.pos.z.toFixed(1),
  modal: !document.getElementById('modal').classList.contains('hidden'), scene: document.body.classList.contains('lb-pro'), dead: !!G.dead,
  goal: (G.guide && (G.guide.title + ': ' + G.guide.text)) || '', t: G.missionTarget ? { x: +G.missionTarget.x.toFixed(1), z: +G.missionTarget.z.toFixed(1), r: G.missionTarget.r || 3 } : null }));
const press = async (code, s = 0.1) => { await page.keyboard.down(code); await step(s); await page.keyboard.up(code); await step(0.15); };
const elapsed = () => (Date.now() - t0) / 60000;

// --- in-page helpers: path finding on the collision map, nearby enemies, interactables ---
await page.addInitScript(() => {
  window.__path = async (sx, sz, tx, tz, cell) => {
    const W = await import('./js/world.js');
    cell = cell || (Math.hypot(tx - sx, tz - sz) < 80 ? 0.5 : 1.5);
    const pad = 60, x0 = Math.min(sx, tx) - pad, z0 = Math.min(sz, tz) - pad, x1 = Math.max(sx, tx) + pad, z1 = Math.max(sz, tz) + pad;
    const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), N = nx * nz;
    const block = new Int8Array(N).fill(-1), g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const idx = (i, j) => j * nx + i, cx = i => x0 + (i + 0.5) * cell, cz = j => z0 + (j + 0.5) * cell;
    const bl = k => { if (block[k] < 0) { const i = k % nx, j = (k / nx) | 0; block[k] = W.blockedAt(cx(i), cz(j), 0.45) ? 1 : 0; } return block[k]; };
    const si = Math.floor((sx - x0) / cell), sj = Math.floor((sz - z0) / cell), ti = Math.floor((tx - x0) / cell), tj = Math.floor((tz - z0) / cell);
    const s = idx(si, sj), t = idx(ti, tj);
    const h = k => { const i = k % nx, j = (k / nx) | 0; return Math.hypot(i - ti, j - tj); };
    const open = [[h(s), s]]; g[s] = 0; let it = 0, found = -1, bestK = s, bestH = h(s);
    const push = (f, k) => { open.push([f, k]); let c = open.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (open[p][0] <= open[c][0]) break; [open[p], open[c]] = [open[c], open[p]]; c = p; } };
    const pop = () => { const top = open[0], last = open.pop(); if (open.length) { open[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === c) break; [open[m], open[c]] = [open[c], open[m]]; c = m; } } return top; };
    while (open.length && it++ < 400000) {
      const [, k] = pop(); if (closed[k]) continue; closed[k] = 1;
      const hk = h(k); if (hk < bestH) { bestH = hk; bestK = k; }
      if (hk * cell < 2) { found = k; break; }
      const i = k % nx, j = (k / nx) | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const nk = idx(ni, nj); if (closed[nk] || bl(nk)) continue;
        if (W.blockedAt((cx(i) + cx(ni)) / 2, (cz(j) + cz(nj)) / 2, 0.45)) continue;   // thin walls between two cells
        if (di && dj && (bl(idx(i + di, j)) || bl(idx(i, j + dj)))) continue;   // no corner cutting
        const ng = g[k] + (di && dj ? 1.414 : 1); if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(ng + h(nk), nk); }
      }
    }
    const end = found >= 0 ? found : bestK; const pts = [];
    for (let k = end; k >= 0; k = from[k]) pts.push({ x: cx(k % nx), z: cz((k / nx) | 0) });
    pts.reverse();
    // keep only the corners: drop points while the straight line stays clear
    const clear = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.5); for (let q = 1; q < n; q++) { const f = q / n; if (W.blockedAt(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, 0.45)) return false; } return true; };
    const out = [pts[0] || { x: sx, z: sz }]; let a = 0;
    while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !clear(pts[a], pts[b])) b--; out.push(pts[b]); a = b; }
    return { ok: found >= 0, pts: out.slice(1), left: found >= 0 ? 0 : +(bestH * cell).toFixed(1) };
  };
  window.__enemy = async r => { const Z = await import('./js/zombies.js'), N = await import('./js/npc.js'); const P = G.player.pos; let best = null, bd = r;
    if (window.__hunt) for (const a of G.animalList?.() || []) { if (!a.alive || a.kind !== window.__hunt) continue; const d = Math.hypot(a.pos.x - P.x, a.pos.z - P.z); if (d < bd) { bd = d; best = { x: a.pos.x, z: a.pos.z, d, kind: a.kind }; } }
    for (const z of Z.zombies) { if (!z.alive) continue; const d = Math.hypot(z.pos.x - P.x, z.pos.z - P.z); if (d < bd) { bd = d; best = { x: z.pos.x, z: z.pos.z, d, kind: z.kind }; } }
    for (const n of N.npcs) { if (!n.alive || !(n.hostile || n.role === 'raider')) continue; const d = Math.hypot(n.pos.x - P.x, n.pos.z - P.z); if (d < bd) { bd = d; best = { x: n.pos.x, z: n.pos.z, d, kind: n.role }; } }
    return best; };
  window.__things = async (x, z, r) => { const I = await import('./js/interact.js'); const out = [];
    for (const it of I.interactables) { if (it.enabled && !it.enabled()) continue; let lab; try { lab = typeof it.label === 'function' ? it.label() : it.label; } catch { continue; } if (!lab) continue;
      const q = it.getPos ? it.getPos() : it; if (!q) continue; const d = Math.hypot(q.x - x, q.z - z); if (d < r) out.push({ x: q.x, z: q.z, lab: String(lab).replace(/<[^>]+>/g, ''), d: +d.toFixed(1) }); }
    return out.sort((a, b) => a.d - b.d); };
});

const face = (x, z) => js(([x, z]) => { const P = G.player; P.camYaw = Math.atan2(-(x - P.pos.x), -(z - P.pos.z)); }, [x, z]);
let deaths = 0, fights = 0;
async function handleModalOrScene(s) {
  if (s.scene) { await js(() => document.getElementById('lb-skip')?.click()); await step(0.6); return true; }
  if (s.dead) { deaths++; note('died', `step ${s.step}, at ${s.x},${s.z}`); await shot('death_' + s.step);
    await js(() => { for (const id of ['d-up']) { const b = document.getElementById(id); if (b) { b.click(); return; } } }); await step(2); return true; }
  if (s.modal) {
    const picked = await js(() => { const bs = [...document.querySelectorAll('#modal:not(.hidden) [data-c]')].filter(b => !b.disabled);
      const pref = bs.find(b => !/not now|leave|later|walk away|no\b|refuse|attack|rob/i.test(b.textContent)) || bs[0];
      if (pref) { pref.click(); return pref.textContent.trim().slice(0, 50); }
      const p = document.querySelector('#modal:not(.hidden) button.primary') || document.querySelector('#modal:not(.hidden) button'); if (p) { p.click(); return 'button: ' + p.textContent.trim().slice(0, 30); } return null; });
    if (!picked) await press('Escape'); await step(0.6); return true;
  }
  return false;
}
async function fight(maxS = 20) {
  let time = 0, swung = 0;
  while (time < maxS) {
    const e = await js(() => __enemy(14)); if (!e) break;
    const s = await st(); if (s.modal || s.scene || s.dead) { await handleModalOrScene(s); continue; }
    await face(e.x, e.z);
    if (e.d > 2.2) { await page.keyboard.down('KeyW'); await step(0.3); await page.keyboard.up('KeyW'); time += 0.3; }
    else { await press('KeyF', 0.05); swung++; time += 0.25; }
  }
  if (swung) fights++;
  return swung;
}
// walk along a path; fight when something comes close
async function walkTo(x, z, near = 1.8, label = 'target') {
  for (let attempt = 0; attempt < 3; attempt++) {
    const s0 = await st();
    if (Math.hypot(s0.x - x, s0.z - z) < near) return { ok: true };
    const path = await js(([a, b, c, d]) => __path(a, b, c, d), [s0.x, s0.z, x, z]);
    if (!path.ok && attempt === 0) note(`no path to ${label}`, `from ${s0.x},${s0.z} to ${x.toFixed(1)},${z.toFixed(1)}; closest ${path.left} m`);
    const pts = path.pts.length ? path.pts : [{ x, z }];
    let stuck = false;
    for (const p of pts) {
      let best = 1e9, still = 0, time = 0;
      const legNear = p === pts[pts.length - 1] ? near : 1.2;
      await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft');
      while (time < 120) {
        await face(p.x, p.z); await step(0.4); time += 0.4;
        const s = await st();
        if (s.modal || s.scene || s.dead) { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await handleModalOrScene(s); return { ok: false, why: 'interrupted' }; }
        if ((time % 2) < 0.4) { const e = await js(() => __enemy(5)); if (e) { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await fight(); await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); } }
        const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < legNear) break;
        if (d < best - 0.3) { best = d; still = 0; } else if ((still += 0.4) > 6) { stuck = true; break; }
      }
      await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
      if (stuck) break;
    }
    const s1 = await st(); if (Math.hypot(s1.x - x, s1.z - z) < near + 0.5) return { ok: true };
    if (attempt === 2) { note(`stuck walking to ${label}`, `at ${s1.x},${s1.z}, ${Math.hypot(s1.x - x, s1.z - z).toFixed(1)} m left`); await shot('stuck_' + label); }
  }
  return { ok: false, why: 'stuck' };
}
const words = t => new Set(String(t).toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !['the', 'and', 'for', 'with', 'you', 'your', 'from', 'into', 'out'].includes(w)));
async function interactNear(goal, x, z) {
  const list = await js(([x, z]) => __things(x, z, 14), [x, z]); if (!list.length) return null;
  const gw = words(goal);
  const ignore = /^(search|sleep|eat|drink|pick up|gather|chop|mine|read the|loot)/i;
  const scored = list.map(t => { let s = 0; for (const w of words(t.lab)) if (gw.has(w)) s += 3; if (/talk|open|use|radio|door|take|help|enter|repair|fix|signal|free|climb|start/i.test(t.lab)) s += 1; if (ignore.test(t.lab) && s < 3) s -= 2; return { ...t, s: s - t.d * 0.05 }; }).sort((a, b) => b.s - a.s);
  const atMarker = list.filter(t => t.d < 3.2 && !/^board up|^sleep|^eat|^drink/i.test(t.lab));   // the thing the marker points at comes first
  const t = atMarker[0] || scored[0]; if (!atMarker[0] && t.s < 0) return null;
  await walkTo(t.x, t.z, 1.5, t.lab);
  await face(t.x, t.z); await press('KeyE'); await step(0.8);
  return t.lab;
}

// ---------- side missions: start each one and play it like a player ----------
async function missionMode() {
  for (let i = 0; i < 20; i++) { const s = await st(); if (!(await handleModalOrScene(s))) break; }   // let the wake-up scene finish first
  await js(() => { G.save.lb.ch = 4; G.lbNext('end4'); G.shelterDoor?.open(); const P = G.player.pos; P.x = 30; P.z = 200; });   // the story is over; start outside the shelter
  await step(2); for (let i = 0; i < 6; i++) { const s = await st(); if (!(await handleModalOrScene(s))) break; }
  const list = await js(() => { const c = G.missions.chains; const out = [];
    c.haven.forEach((m, i) => out.push({ ...m, chain: 'haven', step: i, giver: 'Mara' }));
    c.wolves.forEach((m, i) => out.push({ ...m, chain: 'wolves', step: i, giver: 'Rook' }));
    G.save.world.discovered.push('pine', 'gas', 'school', 'mall'); G.save.inv.cloth = 9;
    for (let k = 0; k < 12 && out.length < 9; k++) { const m = G.missions.side('Ada'); if (!out.some(o => o.type === m.type && !o.chain)) out.push({ ...m, giver: 'Ada' }); }
    return out; });
  const results = [];
  for (const m of list) {
    if (elapsed() > MAXMIN) break;
    const t1 = Date.now();
    await js(m => { if (m.type === 'fetch') for (const [k, v] of Object.entries(m.needs)) G.save.inv[k] = (G.save.inv[k] || 0) + v; if (m.giverHere) m.giverXZ = { x: G.player.pos.x + 3, z: G.player.pos.z }; G.missions.start(m); window.__hunt = m.type === 'hunt' ? m.kind : null; }, m);
    log(`== mission: ${m.title} (${m.type})`);
    let done = false, tries = 0, lastLab = '';
    while (!done && tries++ < 60 && (Date.now() - t1) / 60000 < 6) {
      const s = await st(); if (process.env.DEBUG && tries < 8) log('dbg', JSON.stringify(s), await js(() => document.querySelector('#modal:not(.hidden)')?.innerText.slice(0, 120) || ''));
      if (await handleModalOrScene(s)) { done = await js(t => !G.save.missions.active.some(a => a.title === t), m.title); continue; }
      await fight(25);
      if (!s.t) { if (tries === 1) note(`no marker for mission`, m.title); await step(3); }
      else {
        const d = Math.hypot(s.x - s.t.x, s.z - s.t.z);
        if (d > Math.max(3, s.t.r * 0.6)) await walkTo(s.t.x, s.t.z, Math.max(2, Math.min(8, s.t.r * 0.5)), m.title);
        else { const lab = await interactNear(m.title + ' ' + (m.giver || '') + ' talk', s.t.x, s.t.z); if (!lab) await step(3); lastLab = lab || lastLab; }
      }
      done = await js(t => !G.save.missions.active.some(a => a.title === t), m.title);
    }
    const mins = ((Date.now() - t1) / 60000).toFixed(1), info = await js(t => { const a = G.save.missions.active.find(a => a.title === t); return a ? G.missions.objectiveText(a) : 'done'; }, m.title);
    results.push(`${done ? 'DONE ' : 'STUCK'}  ${m.title} (${m.type})  ${mins} min  — ${info}`); log(results.at(-1));
    if (!done) { note('mission not finished', `${m.title}: ${info}`); await shot('mission_' + m.title); await js(t => { G.save.missions.active = G.save.missions.active.filter(a => a.title !== t); }, m.title); }
    for (let i = 0; i < 4; i++) { const s = await st(); if (!(await handleModalOrScene(s))) break; }
  }
  console.log('\n==== missions ====\n' + results.join('\n'));
  console.log(`\n==== ${notes.length} problems, ${deaths} deaths ====`); for (const n of notes) console.log(' - ' + n);
  for (const e of [...new Set(errs)].slice(0, 10)) console.log(' ! ' + e);
  await browser.close();
}

// ---------- new game ----------
await page.goto(base + '?nosw', { waitUntil: 'load' }); await page.waitForTimeout(2500);
await page.click('#btn-new'); await page.waitForSelector('#cc-go'); await page.waitForTimeout(4000);
// Story difficulty, so a death means "get back up" (the bot is a clumsy fighter; deaths are still counted)
await page.click('[data-tab="story"]', { timeout: 4000 }).catch(() => {}); await page.click('[data-diff="story"]', { timeout: 3000 }).catch(() => {});
await page.click('#cc-go');
await page.waitForFunction(() => window.G?.save?.lb, null, { timeout: 120000 });
await js(() => __goVirtual()); await draw(false); await step(2);
// survival stats are not what this test is about: keep air, food and water up (health is left alone)
await js(() => setInterval(() => { const s = G.save.stats; s.air = 100; s.hunger = Math.max(s.hunger, 80); s.thirst = Math.max(s.thirst, 80); }, 200));

if (process.env.MISSIONS) { await missionMode(); process.exit(0); }
let lastStep = null, stepT = 0, tries = 0, lastLab = '', sameLab = 0;
const seen = new Set();
for (let i = 0; i < 60 && !(await js(() => G.save.lb.step)); i++) await step(1);   // the prologue plays by itself
let iter = 0;
while (elapsed() < MAXMIN) {
  const s = await st();
  if (process.env.DEBUG && iter++ < 30) log('dbg', JSON.stringify(s));
  if (await handleModalOrScene(s)) continue;
  const key = `${s.ch}:${s.step}:${s.goal.split(':')[0]}`;   // side goals (the convoy) share a story step
  if (key !== lastStep) { timeline.push(`${(elapsed()).toFixed(1)} min  ch${s.ch} ${s.step}  — ${s.goal}`); log(`>> ch${s.ch} ${s.step}: ${s.goal}`); lastStep = key; stepT = 0; tries = 0; sameLab = 0; if (!seen.has(s.step)) { seen.add(s.step); await shot(`ch${s.ch}_${s.step}`); } }
  if (s.step === 'end4' || s.step === 'done' || s.step === 'free') { log('reached the end of the story'); break; }
  if (++tries > (/follow|escort|keep up|stay with/i.test(s.goal) ? 400 : 40)) { note(`can't finish this objective`, `${key} — ${s.goal}`); await shot('cant_' + s.step); break; }
  await fight();
  if (!s.t) { note('no objective marker', `${key} — ${s.goal}`); await step(5); continue; }
  const d = Math.hypot(s.x - s.t.x, s.z - s.t.z);
  if (/follow|keep up|stay with/i.test(s.goal)) { if (tries % 25 === 0) log(`following: me ${s.x},${s.z} target ${s.t.x},${s.t.z} hp ${s.hp}`); if (d > 4) await walkTo(s.t.x, s.t.z, 3.5, 'following'); else await step(2); continue; }
  if (d > Math.max(3, s.t.r * 0.6)) { await walkTo(s.t.x, s.t.z, Math.max(2, Math.min(6, s.t.r * 0.5)), s.goal.slice(0, 40)); await step(1); continue; }
  const lab = await interactNear(s.goal, s.t.x, s.t.z);
  if (lab) { if (lab === lastLab) sameLab++; else sameLab = 0; lastLab = lab; if (sameLab > 5) { note('using the same thing does nothing', `${lab} — ${key}`); await shot('same_' + s.step); sameLab = 0; await step(10); } }
  else await step(4);   // waiting for something to happen (a fight, someone walking up)
}
const end = await st();
console.log('\n==== timeline ====\n' + timeline.join('\n'));
console.log(`\n==== ${notes.length} problems, ${deaths} deaths, ${fights} fights; ended at ch${end.ch} ${end.step} after ${elapsed().toFixed(1)} min ====`);
for (const n of notes) console.log(' - ' + n);
for (const e of [...new Set(errs)].slice(0, 10)) console.log(' ! ' + e);
fs.writeFileSync(OUT + '/report.txt', timeline.join('\n') + '\n\n' + notes.join('\n') + '\n\n' + [...new Set(errs)].join('\n'));
await browser.close();
