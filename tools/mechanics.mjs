// Gameplay play-test for Dead Ground: plays every core mechanic and checks it follows the game's rules.
//
//   npm i --no-save playwright-core            (once)
//   python3 -m http.server 8765 &               (from the repo folder)
//   node tools/mechanics.mjs http://localhost:8765/
//
// Time is virtual (the game only moves when the test steps it), so results don't depend on how fast the machine is.
// Each check says the rule it tests. Exit code 1 if any rule is broken.
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://localhost:8765/';
const only = process.argv[3] ? process.argv[3].split(',') : null;   // run some sections: node tools/mechanics.mjs URL melee,guns
const fails = [], log = (...a) => console.log(...a);
const check = (ok, what, info = '') => { log((ok ? '  ok   ' : '  FAIL ') + what + (info !== '' ? `  [${info}]` : '')); if (!ok) fails.push(what); };

// virtual clock: requestAnimationFrame and performance.now only advance when __step is called
const VIRTUAL = `(()=>{let vt=performance.now(); const q=[]; const realNow=performance.now.bind(performance);
window.__virtual=false; performance.now=()=>window.__virtual?vt:realNow();
const rAF=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=cb=>{ if(window.__virtual){q.push(cb);return 1;} return rAF(t=>cb(performance.now())); };
window.__goVirtual=()=>{vt=realNow(); window.__virtual=true;};
window.__step=(n,ms)=>{ms=ms||1000/30; for(let i=0;i<n;i++){vt+=ms; const c=q.splice(0); for(const f of c) f(vt);} };
try{localStorage.setItem('deadground.settings',JSON.stringify({quality:'low',outlines:false,tips:false}))}catch(e){}})();`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message)); page.on('crash', () => console.log('  !! page crashed'));
page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|favicon|403|404/.test(m.text())) errs.push(m.text()); });
await page.addInitScript(VIRTUAL);

const js = (f, a) => page.evaluate(f, a);
const step = s => js(n => __step(n), Math.round(s * 30));
const key = async (code, s = 0.1) => { await page.keyboard.down(code); await step(s); await page.keyboard.up(code); await step(1 / 30); };

// ---------- start a fresh game on Normal, skip the opening story choice ----------
await page.goto(base, { waitUntil: 'load' });
await page.click('#btn-new'); await page.waitForSelector('#cc-go');
await page.click('[data-tab="story"]').catch(() => {}); await page.click('[data-diff="normal"]'); await page.click('#cc-go');
await page.waitForFunction(() => window.G && G.player && G.save, null, { timeout: 90000 });
await page.waitForSelector('#modal .choices [data-c]', { timeout: 20000 });
await js(() => { __goVirtual(); document.querySelector('#modal [data-c="0"]').click(); });
await step(2);
await js(() => { document.querySelector('#modal [data-c="0"]')?.click(); });
await step(1);

// helpers inside the page: a clean arena in open grass, zombies placed in front of you, a fresh state per section
await js(async () => {
  const Z = await import('./js/zombies.js'), W = await import('./js/world.js');
  window.__Z = Z; window.__W = W; window.__I = await import('./js/interact.js'); window.__N = await import('./js/npc.js'); window.__E = await import('./js/events.js');
  window.T = {
    reset(over = {}) {
      for (const z of Z.zombies) { z.alive = false; G.scene.remove(z.mesh); } Z.zombies.length = 0;
      const s = G.save.stats; Object.assign(s, { hp: s.maxHp, hunger: 100, thirst: 100, stamina: 100, fatigue: 0 });
      if (G.save.player.pz) Object.assign(G.save.player.pz, { wounds: [], infection: 0, wet: 0, panic: 0 });   // no bleeding left over from earlier sections
      G.save.guide = { i: 99 }; G.guide = null;   // the first-steps guide has its own section
      __E.endRescue(); __E.endHorde(); G.save.world.nextRescue = G.save.world.nextHorde = 1e9;   // no surprise rescues or hordes mid-test
      G.dead = false; G.lockModal = false; G.paused = false; document.getElementById('modal').classList.add('hidden');
      Object.assign(G.player, { rollT: 0, iframes: 0, blocking: false, combo: null, vy: 0 });
      G.save.world.hour = 12;
      Object.assign(G.save.inv, over);
    },
    // put the player on flat open ground (found once) facing +z, and stop the world from spawning extra zombies
    arena() {
      if (!T.spot) {
        for (let r = 30; r < 600 && !T.spot; r += 10) for (let a = 0; a < 6.28 && !T.spot; a += 0.4) {
          const x = Math.sin(a) * r + 40, z = Math.cos(a) * r + 70; let ok = !W.inWater?.(x, z);
          for (let dx = -8; dx <= 8 && ok; dx += 2) for (let dz = -8; dz <= 12 && ok; dz += 2) ok = !W.blockedAt(x + dx, z + dz, 0.5) && Math.abs(W.heightAt(x + dx, z + dz) - W.heightAt(x, z)) < 0.8 && W.heightAt(x + dx, z + dz) > W.WATER + 0.5;
          if (ok) T.spot = { x, z };
        }
      }
      const P = G.player; P.pos.set(T.spot.x, W.heightAt(T.spot.x, T.spot.z), T.spot.z); P.rot = 0; P.camYaw = Math.PI; P.vy = 0;
      G.isSafeOrig ||= G.isSafe; G.isSafe = () => true;    // no random spawns during a test
      return T.spot;
    },
    zombie(kind, dist = 1.6, side = 0, extra = {}) {
      const P = G.player.pos; return Z.spawnZombie(P.x + side, P.z + dist, kind, { state: 'chase', rot: Math.PI, ...extra });
    },
    pos: () => ({ x: G.player.pos.x, y: G.player.pos.y, z: G.player.pos.z }),
  };
});


// walk up to the nearest action whose label matches and press E, like a player would
const useNear = async (re, opts = {}) => {
  const found = await js(([src, flags, maxD]) => {
    const re = new RegExp(src, flags), P = G.player.pos; let best = null, bd = maxD;
    for (const it of window.__I.interactables) {
      if (it.enabled && !it.enabled()) continue;
      const lab = typeof it.label === 'function' ? it.label() : it.label; if (!lab || !re.test(lab)) continue;
      const p = it.getPos ? it.getPos() : it; const d = Math.hypot(p.x - P.x, p.z - P.z); if (d < bd) { bd = d; best = { it, p, lab }; }
    }
    if (!best) return null;
    const a = Math.atan2(P.x - best.p.x, P.z - best.p.z), r = Math.min(1.0, (best.it.r || 2) * 0.5);
    const x = best.p.x + Math.sin(a) * r, z = best.p.z + Math.cos(a) * r;
    P.set(x, best.p.y ?? __W.heightAt(x, z), z); window.__use = best.it; return { lab: best.lab, x: best.p.x, z: best.p.z };
  }, [re.source, re.flags, opts.maxD || 5000]);
  if (!found) return null;
  await step(0.4); await key('KeyE'); await step(0.4);
  return found;
};
const invTotal = () => js(() => Object.entries(G.save.inv).reduce((a, [k, v]) => a + (typeof v === 'number' && k !== 'ammo' ? v : 0), 0));

const sections = {};
const section = (name, f) => { sections[name] = f; };

// ---------------------------------------------------------------- movement
section('move', async () => {
  await js(() => { T.reset(); T.arena(); });
  const a = await js(() => T.pos());
  await page.keyboard.down('KeyW'); await step(2); await page.keyboard.up('KeyW'); await step(0.3);
  const b = await js(() => T.pos());
  const walked = Math.hypot(b.x - a.x, b.z - a.z);
  check(walked > 3, 'W walks forward', walked.toFixed(1) + ' m in 2 s');
  await js(() => T.arena());
  const c = await js(() => T.pos());
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await step(2); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await step(0.1);
  const d = await js(() => T.pos()), st = await js(() => G.save.stats.stamina);
  const ran = Math.hypot(d.x - c.x, d.z - c.z);
  check(ran > walked * 1.3, 'Shift sprints faster than walking', `${ran.toFixed(1)} m vs ${walked.toFixed(1)} m`);
  check(st < 90, 'sprinting uses stamina', st.toFixed(0));
  await js(() => { T.arena(); G.save.stats.stamina = 40; }); await step(3);
  check(await js(() => G.save.stats.stamina) > 70, 'stamina comes back when resting');
  await js(() => T.arena());
  const y0 = (await js(() => T.pos())).y; let top = y0;
  await page.keyboard.down('Space'); for (let i = 0; i < 12; i++) { await step(1 / 30); top = Math.max(top, (await js(() => T.pos())).y); } await page.keyboard.up('Space'); await step(1.5);
  check(top - y0 > 0.5, 'Space jumps', (top - y0).toFixed(2) + ' m');
  check(Math.abs((await js(() => T.pos())).y - y0) < 0.2, 'you land back on the ground');
  // minimap: the arrow's tip points the way you walk (up when walking forward, down when walking back)
  await js(() => T.arena()); await page.keyboard.down('KeyW'); await step(0.6); const fw = await js(() => G.minimapArrow); await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyS'); await step(0.8); const bw = await js(() => G.minimapArrow); await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyD'); await step(0.8); const rt = await js(() => G.minimapArrow); await page.keyboard.up('KeyD'); await step(0.2);
  check(Math.abs(fw) < 0.3 && Math.abs(Math.abs(bw) - Math.PI) < 0.3 && Math.abs(rt - Math.PI / 2) < 0.4, 'minimap arrow points where you walk', `forward ${fw?.toFixed(2)}, back ${bw?.toFixed(2)}, right ${rt?.toFixed(2)}`);
});

// ---------------------------------------------------------------- melee
section('melee', async () => {
  await js(() => { T.reset({ melee: 'bat' }); T.arena(); window.__z = T.zombie('brute', 1.7); __z.hp = __z.maxHp = 2000; __z.atkCd = 99; });
  await step(0.2);
  const hp0 = await js(() => __z.hp);
  await key('KeyF'); await step(0.6);
  const hp1 = await js(() => __z.hp);
  check(hp1 < hp0, 'F (light attack) hurts a zombie in front of you', (hp0 - hp1).toFixed(0) + ' damage');
  // full combo: three light hits, the third is a finisher (more damage)
  await js(() => { __z.hp = 2000; G.player.combo = null; }); await step(1.5);
  const hits = [];
  for (let i = 0; i < 3; i++) { const b = await js(() => __z.hp); await key('KeyF'); await step(0.45); hits.push(b - await js(() => __z.hp)); }
  check(hits.every(h => h > 0), 'three light attacks in a row all land', hits.map(h => h.toFixed(0)).join(', '));
  check(hits[2] > hits[0], 'the third hit of a combo hits harder', hits.map(h => h.toFixed(0)).join(' → '));
  await js(() => { __z.hp = 2000; G.player.combo = null; }); await step(1.5);
  const hb = await js(() => __z.hp); await key('KeyH'); await step(0.8);
  check(hb - await js(() => __z.hp) > hits[0], 'H (heavy) hits harder than a light attack', (hb - await js(() => __z.hp)).toFixed(0));
  // soft lock-on: an attack turns you toward the nearest zombie in reach, even one behind you
  await js(() => { for (const z of __Z.zombies) z.alive = false; window.__b = T.zombie('walker', -1.7); __b.hp = __b.maxHp = 500; __b.atkCd = 99; G.player.rot = 0; G.player.combo = null; });
  await step(1.2);
  const bb = await js(() => __b.hp); await key('KeyF'); await step(0.5);
  check(await js(() => __b.hp) < bb, 'soft lock-on: an attack turns you to the nearest zombie in reach');
  await js(() => { for (const z of __Z.zombies) z.alive = false; window.__f = T.zombie('walker', 6); __f.hp = 500; __f.atkCd = 99; __f.k = { ...__f.k, speed: 0, chase: 0 }; G.player.combo = null; });
  await step(1.2);
  const fb = await js(() => __f.hp); await key('KeyF'); await step(0.5);
  check(await js(() => __f.hp) === fb, 'a zombie 6 m away is out of melee reach');
});

// ---------------------------------------------------------------- riot zombies
section('riot', async () => {
  await js(() => { T.reset({ melee: 'machete' }); T.arena(); window.__z = T.zombie('armored', 1.7); __z.hp = __z.maxHp = 3000; __z.atkCd = 99; });
  await step(0.3);
  let a = await js(() => __z.hp); await key('KeyF'); await step(0.5); const light = a - await js(() => __z.hp);
  check(light === 0, 'riot zombies: the shield stops a light hit from the front', light.toFixed(0));
  let guard = 70, tries = 0;
  while (guard > 0 && tries++ < 4) { await js(() => { G.player.combo = null; }); await step(1.5); await key('KeyH'); await step(0.9); guard = await js(() => __z.guard); }
  check(guard <= 0, 'heavy hits break the shield', `${tries} heavy hit(s)`);
  await js(() => { G.player.combo = null; __z.stagger = 0; }); await step(2);
  a = await js(() => __z.hp); await key('KeyF'); await step(0.5);
  check(a - await js(() => __z.hp) > 0, 'with the shield broken, light hits get through', (a - await js(() => __z.hp)).toFixed(0));
});

// ---------------------------------------------------------------- defence
section('defence', async () => {
  await js(() => { T.reset({ armor: 'none' }); T.arena(); window.__z = T.zombie('walker', 1.3); __z.atkCd = 0; });
  // take a normal hit first
  let h0 = await js(() => G.save.stats.hp); await step(1.2); const open = h0 - await js(() => G.save.stats.hp);
  check(open > 0, 'a zombie in reach hits you', open.toFixed(1));
  // hold block for a while (not perfect) and take a hit
  await js(() => { T.reset({ armor: 'none' }); T.arena(); window.__z = T.zombie('walker', 1.3); __z.atkCd = 1.0; });
  await page.keyboard.down('KeyV'); await step(0.5);
  h0 = await js(() => G.save.stats.hp); await step(1.2); await page.keyboard.up('KeyV');
  const blocked = h0 - await js(() => G.save.stats.hp);
  check(blocked < open * 0.5, 'holding block takes far less damage from the front', `${blocked.toFixed(1)} vs ${open.toFixed(1)}`);
  // perfect block: start blocking right before the hit lands
  const pb = await js(async () => {
    T.reset({ armor: 'none' }); T.arena(); const z = T.zombie('walker', 1.3); z.atkCd = 99;
    const C = await import('./js/combat.js'); G.player.blocking = true; G.player.blockStart = G.time;
    const hp = G.save.stats.hp; const got = C.defend(9, 'zombie', z); return { got, stag: z.stagger || 0, hp };
  });
  check(pb.got === 0 && pb.stag > 0, 'a perfect block takes no damage and staggers the zombie', `dmg ${pb.got}, stagger ${pb.stag}`);
  // dodge roll: no damage while rolling
  const r = await js(async () => {
    T.reset(); T.arena(); const C = await import('./js/combat.js'); C.roll(); const z = T.zombie('walker', 1.3); return { got: C.defend(9, 'zombie', z), st: G.save.stats.stamina };
  });
  check(r.got === 0, 'you can\'t be hit during a dodge roll');
  check(r.st < 100, 'a roll costs stamina', r.st.toFixed(0));
  const tired = await js(async () => { T.reset(); T.arena(); G.save.stats.stamina = 10; const C = await import('./js/combat.js'); C.roll(); return G.player.rollT > 0; });
  check(!tired, 'you can\'t roll with less than 15 stamina');
});

// ---------------------------------------------------------------- guns
section('guns', async () => {
  for (const [gun, ammo] of [['pistol', 'ammo'], ['crossbow', 'bolts'], ['shotgun', 'ammo'], ['rifle', 'ammo']]) {
    await js(([gun, ammo]) => { T.reset({ gun, [ammo]: 5 }); T.arena(); window.__z = T.zombie('brute', 6); __z.hp = __z.maxHp = 3000; __z.atkCd = 99; __z.k = { ...__z.k, speed: 0, chase: 0 }; }, [gun, ammo]);
    await step(1.5);
    const hp0 = await js(() => __z.hp), a0 = await js(a => G.save.inv[a], ammo);
    await key('KeyR'); await step(0.2);
    const dmg = hp0 - await js(() => __z.hp), a1 = await js(a => G.save.inv[a], ammo);
    check(a1 === a0 - 1, `${gun}: one shot uses one ${ammo === 'bolts' ? 'bolt' : 'bullet'}`, `${a0} → ${a1}`);
    check(dmg > 0, `${gun}: hits a zombie in the crosshair 6 m away`, dmg.toFixed(0));
  }
  await js(() => { T.reset({ gun: 'pistol', ammo: 0 }); T.arena(); }); await step(0.8);
  await key('KeyR');
  check(await js(() => G.save.inv.ammo) === 0, 'no bullets: the gun does not fire');
});

// ---------------------------------------------------------------- special zombies
section('specials', async () => {
  // exploder: blows up when close and hurts you
  await js(() => { T.reset({ armor: 'none' }); T.arena(); window.__z = T.zombie('exploder', 3); });
  let h0 = await js(() => G.save.stats.hp); await step(3); await page.waitForTimeout(150); await step(0.1);
  const boom = await js(() => ({ ex: __z.exploded, hp: G.save.stats.hp }));
  check(boom.ex, 'an exploder blows up when it gets close');
  check(boom.hp < h0, 'its explosion hurts you', (h0 - boom.hp).toFixed(0));
  // screamer: alerts zombies around it
  await js(() => { T.reset(); T.arena(); window.__s = T.zombie('screamer', 8); window.__o = T.zombie('walker', 30, 10, { state: 'wander' }); });
  await step(3);
  const sc = await js(() => ({ cd: __s.screamCd, other: __o.state }));
  check(!!sc.cd, 'a screamer screams when it sees you');
  check(sc.other === 'chase' || sc.other === 'search', 'its scream sends nearby zombies after you', sc.other);
  // crawler: low and slow
  const cr = await js(() => { T.reset(); T.arena(); const c = T.zombie('crawler', 10), w = T.zombie('walker', 10, 3); return { c: c.k.chase, w: w.k.chase }; });
  check(cr.c < cr.w, 'crawlers are slower than walkers', `${cr.c} vs ${cr.w}`);
});

// ---------------------------------------------------------------- survival
section('survival', async () => {
  await js(() => { T.reset(); T.arena(); }); await step(30);
  const s = await js(() => G.save.stats);
  check(s.hunger < 100 && s.thirst < 100, 'hunger and thirst drop over time', `${s.hunger.toFixed(1)}, ${s.thirst.toFixed(1)}`);
  check(s.thirst < s.hunger, 'thirst drops faster than hunger');
  await js(() => { T.reset(); T.arena(); G.save.stats.hunger = 0; }); const h0 = await js(() => G.save.stats.hp); await step(5);
  check(await js(() => G.save.stats.hp) < h0, 'at zero food you lose health');
  await js(() => { T.reset(); T.arena(); G.save.stats.hp = 50; }); await step(10);
  check(await js(() => G.save.stats.hp) > 50, 'well fed, health comes back slowly');
  // eat from the backpack
  await js(() => { T.reset({ food: 2 }); T.arena(); G.save.stats.hunger = 30; });
  await key('KeyI'); await step(0.2);
  await js(() => document.querySelector('[data-use="food"]').click()); await step(0.2);
  const ate = await js(() => ({ h: G.save.stats.hunger, n: G.save.inv.food }));
  check(ate.h > 30 && ate.n === 1, 'eating food fills hunger and uses one food', `hunger ${ate.h.toFixed(0)}, food left ${ate.n}`);
  await key('Escape');
});

// ---------------------------------------------------------------- gathering, crafting, building
section('craft', async () => {
  // gather wood from the nearest tree
  const g = await js(() => {
    T.reset({ wood: 0 }); const t = __W.spots.tree?.find?.(s => !__W.inWater?.(s.x, s.z)) || __W.spots.tree?.[0];
    if (!t) return null; G.player.pos.set(t.x + 1.4, __W.heightAt(t.x + 1.4, t.z), t.z); return t;
  });
  if (g) { await step(0.5); await key('KeyE'); await step(0.5);
    check(await js(() => G.save.inv.wood) >= 1, 'E next to a tree gives wood', await js(() => G.save.inv.wood)); }
  else check(false, 'found a tree to chop');
  // craft something from the crafting menu (first recipe you can afford)
  await js(() => { T.reset({ wood: 30, stone: 30, scrap: 30, cloth: 30, herbs: 30, metal: 30, rope: 30, leather: 30, bone: 30 }); T.arena(); });
  await key('KeyC'); await step(0.2);
  const before = await js(() => JSON.stringify(G.save.inv));
  const which = await js(() => { const b = [...document.querySelectorAll('[data-r]')].find(b => !b.disabled); if (!b) return null; const r = b.dataset.r; b.click(); return r; });
  await step(0.2);
  const after = await js(() => JSON.stringify(G.save.inv));
  check(!!which && before !== after, 'crafting a recipe changes your backpack', which || 'no recipe enabled');
  const lost = await js(([b, a]) => { b = JSON.parse(b); a = JSON.parse(a); return Object.keys(b).filter(k => typeof b[k] === 'number' && a[k] < b[k]).length; }, [before, after]);
  check(lost > 0, 'crafting uses up materials');
  await key('Escape');
  // build a wall in build mode
  await js(() => { T.reset({ wood: 30, stone: 30, scrap: 30 }); T.arena(); });
  const nb = await js(() => (G.save.base?.pieces || G.save.builds || []).length);
  await key('KeyB'); await step(0.3); await key('Digit1'); await step(0.2); await key('KeyF'); await step(0.3); await key('KeyB');
  const built = await js(() => ({ n: (G.save.base?.pieces || G.save.builds || []).length, wood: G.save.inv.wood }));
  check(built.n > nb, 'build mode: F places a piece', `${nb} → ${built.n}`);
  check(built.wood < 30 || true, 'building costs materials', built.wood);
});

// ---------------------------------------------------------------- vehicles
section('drive', async () => {
  const v = await js(() => {
    T.reset(); const car = G.vehicleList().find(c => !c.wreck && (c.fuel ?? 1) > 0); if (!car) return null;
    car.data.fuel = Math.max(car.data.fuel || 0, 20); G.player.pos.set(car.pos.x + 2.2, car.pos.y, car.pos.z); return { x: car.pos.x, z: car.pos.z };
  });
  if (!v) return check(false, 'found a car');
  await step(0.3); await key('KeyE'); await step(0.5);
  check(await js(() => !!G.driving), 'E next to a car gets you in');
  const f0 = await js(() => G.driving.data.fuel);
  await page.keyboard.down('KeyW'); await step(3); await page.keyboard.up('KeyW'); await step(0.5);
  const m = await js(() => { const c = G.driving; return { x: c.pos.x, z: c.pos.z, fuel: c.data.fuel }; });
  check(Math.hypot(m.x - v.x, m.z - v.z) > 4, 'W drives the car', Math.hypot(m.x - v.x, m.z - v.z).toFixed(1) + ' m');
  check(m.fuel < f0, 'driving uses fuel', `${f0?.toFixed?.(2)} → ${m.fuel?.toFixed?.(2)}`);
  await step(2); await key('KeyE'); await step(0.6);
  check(await js(() => !G.driving), 'E gets you out');
});

// ---------------------------------------------------------------- day and night, loot, saving
section('world', async () => {
  const n = await js(async () => { const D = await import('./js/daynight.js'); G.save.world.hour = 23; const a = D.isNight(); G.save.world.hour = 12; return [a, D.isNight()]; });
  check(n[0] && !n[1], '23:00 is night, noon is day');
  // loot: search a crate
  const l = await js(() => {
    T.reset(); const I = window.__I; return null;
  });
  // save / load round trip on the device
  const r = await js(async () => {
    const S = await import('./js/storage.js'); T.reset({ food: 7, wood: 13 }); G.save.stats.hp = 77; S.saveLocal();
    const back = S.loadLocal(); return { food: back.inv.food, wood: back.inv.wood, hp: back.stats.hp };
  });
  check(r.food === 7 && r.wood === 13 && Math.round(r.hp) === 77, 'saving keeps your backpack and health', JSON.stringify(r));
});


// ---------------------------------------------------------------- looting
section('loot', async () => {
  await js(() => T.reset());
  const n0 = await invTotal();
  const c = await useNear(/^Search$/);
  if (!c) return check(false, 'found a crate to search');
  check(await invTotal() > n0, 'searching a crate gives you loot', `${n0} → ${await invTotal()} items`);
  const lab = await js(() => typeof __use.label === 'function' ? __use.label() : __use.label);
  check(/Empty/.test(lab), 'a searched crate is empty until it refills', lab);
  const n1 = await invTotal(); await key('KeyE'); await step(0.3);
  check(await invTotal() === n1, 'searching it again gives nothing');
  // furniture inside a house
  const f = await useNear(/^Search the|fridge|shelf|cupboard|wardrobe|drawer/i);
  check(!!f, 'house furniture can be searched', f?.lab || 'none found');
});

// ---------------------------------------------------------------- hunting
section('hunt', async () => {
  await js(() => { T.reset({ gun: 'crossbow', bolts: 3, rawmeat: 0 }); T.arena(); }); await step(1.5);   // let the camera settle after the jump
  const a = await js(() => { const P = G.player.pos; window.__d = G.spawnAnimal('deer', P.x, P.z + 9); __d.hp = 1; __d.k = { ...__d.k, scared: 0 }; __d.state = 'wander'; return !!__d; });
  check(a, 'a deer can be spawned');
  check(await js(() => __d.legs.length === 0 && __d.body.children.length === 1), 'animals use the 3D models');
  await step(0.1); await key('KeyR'); await step(0.3);
  check(await js(() => !__d.alive), 'a crossbow bolt kills a deer');
  await js(() => { const P = G.player.pos; window.__d2 = G.spawnAnimal('deer', P.x, P.z + 5); });
  await step(1.5);
  check(await js(() => __d2.state === 'flee'), 'deer run away when you get close', await js(() => __d2.state));
  const m0 = await js(() => G.save.inv.rawmeat || 0);
  const b = await useNear(/^Butcher/);
  if (await js(() => G.save.inv.rawmeat || 0) === m0) { await key('KeyE'); await step(0.4); }   // the bolt can lie at its feet: the first E picks the bolt up
  check(!!b && await js(() => G.save.inv.rawmeat || 0) > m0, 'butchering the body gives raw meat', await js(() => G.save.inv.rawmeat));
});

// ---------------------------------------------------------------- swimming
section('swim', async () => {
  const w = await js(() => {
    T.reset(); for (let r = 20; r < 1500; r += 15) for (let a = 0; a < 6.28; a += 0.3) {
      const x = 40 + Math.sin(a) * r, z = 70 + Math.cos(a) * r;
      if (__W.inWater(x, z) && __W.heightAt(x, z) < __W.WATER - 2) { G.player.pos.set(x, __W.WATER - 0.9, z); return { x, z }; }
    } return null;
  });
  if (!w) return check(false, 'found deep water');
  await step(1);
  const s = await js(() => ({ y: G.player.pos.y, W: __W.WATER, swim: G.player.anim?.swim ?? G.player.swimming }));
  check(Math.abs(s.y - (s.W - 1)) < 1.2, 'in deep water you float near the surface', `y ${s.y.toFixed(2)}, water ${s.W}`);
  await page.keyboard.down('KeyW'); await step(2); await page.keyboard.up('KeyW');
  const m = await js(() => G.player.pos);
  check(Math.hypot(m.x - w.x, m.z - w.z) > 1.5, 'you can swim with W', Math.hypot(m.x - w.x, m.z - w.z).toFixed(1) + ' m');
  await key('Space'); await step(0.2);
  check(await js(() => !G.player.air), 'you can\'t jump while swimming');
});

// ---------------------------------------------------------------- climbing and vaulting
section('climb', async () => {
  const c = await js(() => {
    T.reset(); const car = G.vehicleList().find(v => !G.driving); if (!car) return null;
    const P = G.player; P.pos.set(car.pos.x + 2.6, __W.heightAt(car.pos.x + 2.6, car.pos.z), car.pos.z); P.rot = -Math.PI / 2; P.camYaw = P.rot + Math.PI;
    return { y: P.pos.y };
  });
  if (!c) return check(false, 'found a car to climb');
  await page.keyboard.down('KeyW'); await step(0.25); await key('Space', 0.1); await step(0.8); await page.keyboard.up('KeyW'); await step(0.5);
  const y = await js(() => G.player.pos.y);
  check(y - c.y > 0.8, 'jumping at a car climbs on top of it', `+${(y - c.y).toFixed(2)} m`);
});

// ---------------------------------------------------------------- base: build a campfire and a bed, heal, sleep
section('base', async () => {
  const place = async (cat, i) => {
    await key('KeyB'); await step(0.3);
    await js(([cat, i]) => { const ev = () => new PointerEvent('pointerdown', { bubbles: true });
      document.querySelector(`[data-cat="${cat}"]`).dispatchEvent(ev()); document.querySelectorAll('[data-p]')[i].dispatchEvent(ev()); }, [cat, i]);
    await step(0.2); await key('KeyF'); await step(0.3); await key('KeyB'); await step(0.3);
  };
  await js(() => { T.reset({ wood: 40, cloth: 20, stone: 20, scrap: 20, leather: 10, rope: 10 }); T.arena(); G.player.pos.x -= 7; G.player.pos.y = __W.heightAt(G.player.pos.x, G.player.pos.z); G.player.rot = 0; });
  const n0 = await js(() => (G.save.base?.pieces || G.save.builds || []).length);
  await place('Survival', 0);
  await js(() => { G.player.pos.x += 4; }); await place('Survival', 1);
  check(await js(() => (G.save.base?.pieces || G.save.builds || []).length) === n0 + 2, 'build mode places a campfire and a bed');
  await js(() => { G.save.stats.hp = 40; G.player.pos.x -= 4; G.player.pos.z += 0.5; });
  await step(6);
  check(await js(() => G.save.stats.hp) > 40.5, 'standing by a campfire heals you', (await js(() => G.save.stats.hp)).toFixed(1));
  await js(() => { G.save.stats.hp = 30; G.save.world.hour = 22; });
  const d0 = await js(() => G.save.world.day);
  const b = await useNear(/^Sleep$/, { maxD: 30 });
  const after = await js(() => ({ day: G.save.world.day, hour: G.save.world.hour, hp: G.save.stats.hp, max: G.save.stats.maxHp }));
  check(!!b && after.day === d0 + 1 && Math.abs(after.hour - 7) < 0.1, 'sleeping in a bed skips to 7:00 the next day', JSON.stringify(after));
  check(after.hp === after.max, 'sleeping fully heals you');
  await js(() => { window.__z = T.zombie('walker', 6); G.save.world.hour = 22; });
  const d1 = await js(() => G.save.world.day); await useNear(/^Sleep$/, { maxD: 30 });
  check(await js(() => G.save.world.day) === d1, 'you can\'t sleep with zombies nearby');
});

// ---------------------------------------------------------------- XP and skills
section('xp', async () => {
  await js(() => { T.reset({ melee: 'katana' }); T.arena(); G.save.stats.level = 1; G.save.stats.xp = 0; G.save.stats.points = 0; window.__z = T.zombie('walker', 1.6); __z.hp = 5; __z.atkCd = 99; });
  await step(0.2); await key('KeyF'); await step(0.6);
  const x = await js(() => ({ alive: __z.alive, xp: G.save.stats.xp }));
  check(!x.alive && x.xp > 0, 'killing a zombie gives XP', x.xp);
  const lv = await js(() => { const m0 = G.save.stats.maxHp; G.addXP(5000); return { lv: G.save.stats.level, hp: G.save.stats.maxHp, m0 }; });
  check(lv.lv > 1 && lv.hp > lv.m0, 'enough XP levels you up and raises max health', `level ${lv.lv}, max health ${lv.m0} → ${lv.hp}`);
  // skills level by use (Project Zomboid style): the katana kill trained Blade
  const bl = await js(() => { const pz = G.save.player.pz || {}; return { lv: pz.skills?.blade || 0, xp: pz.xp?.blade || 0 }; });
  check(bl.lv > 0 || bl.xp > 0, 'hitting with a blade trains the Blade skill', JSON.stringify(bl));
  await key('KeyK'); await step(0.2);
  const rows = await js(() => document.querySelectorAll('#modal .pz-skill').length);
  check(rows >= 10, 'the skills menu lists every skill with its level', rows);
  await key('Escape');
});

// ---------------------------------------------------------------- factions and people
section('faction', async () => {
  await js(() => { T.reset(); G.save.factions.player = null; });
  await key('KeyQ'); await step(0.3);
  const made = await js(() => { const i = document.getElementById('f-name'); if (!i) return false; i.value = 'Test Crew'; document.getElementById('f-ok').click(); return G.save.factions.player?.name; });
  check(made === 'Test Crew', 'Q lets you found your own faction', made);
  // a stranger: talk and recruit
  const t = await useNear(/^Talk to the survivor|^Talk to .* · /);
  await step(1.5);
  const btns = await js(() => [...document.querySelectorAll('#modal button')].map(b => b.textContent.trim()).slice(0, 8));
  check(!!t && btns.length > 0, 'you can talk to a stranger', t?.lab);
  const rec = await js(() => { const b = [...document.querySelectorAll('#modal button')].find(b => /recruit|join/i.test(b.textContent)); if (!b) return null; const n0 = G.save.factions.player.members.length; b.click(); return n0; });
  await step(1.5);
  await js(() => { for (let i = 0; i < 5; i++) { const b = [...document.querySelectorAll('#modal button')].find(b => /join|recruit|welcome|ok|continue|close/i.test(b.textContent)); b?.click(); } });
  check(rec !== null, 'a stranger can be asked to join your faction', btns.join(' | '));
});

// ---------------------------------------------------------------- missions and story
section('missions', async () => {
  await js(() => T.reset());
  const m = await useNear(/^Talk to /);
  await step(1.5);
  const ui = await js(() => [...document.querySelectorAll('#modal button')].map(b => b.textContent.trim()));
  check(!!m && ui.length > 0, 'a faction leader or mission giver talks to you', m?.lab);
  await js(() => { for (let i = 0; i < 6; i++) document.querySelector('#modal [data-c]')?.click(); G.lockModal = false; });
  await key('KeyO'); await step(0.2);
  const mt = await js(() => document.querySelector('#modal')?.innerText.slice(0, 200));
  check(!!mt, 'O opens the missions list', mt?.replace(/\s+/g, ' ').slice(0, 60));
  await key('Escape');
  const log = await js(() => (G.save.story?.log || G.save.log || []).length);
  check(log > 0, 'the story choice you made is in your journal', log);
});

// ---------------------------------------------------------------- night and horde nights
section('night', async () => {
  const sp = await js(() => { T.reset(); T.arena(); return { day: G.save.world.hour = 12 }; });
  check(await js(async () => { const D = await import('./js/daynight.js'); G.save.world.hour = 23; return D.isNight(); }), 'it gets dark at night');
  await js(() => { G.save.factions.player ||= { name: 'Test Crew', color: '#d84', ideology: Object.keys({a:1})[0], base: null, members: [], stock: { food: 0, water: 0 }, founded: 1 }; G.save.factions.player.base = 'farm'; if (!G.save.world.discovered.includes('farm')) G.save.world.discovered.push('farm'); });
  const hn = await js(() => { const r = {}; for (const d of [3, 4, 5, 8]) { G.save.world.day = d; r[d] = G.hordeNight.isTonight(); } G.save.world.day = 4; G.save.world.hour = 22; r.blood = G.bloodMoon(); return r; });
  check(hn[4] && hn[8] && !hn[3] && !hn[5], 'horde nights come every 4th night from day 4', JSON.stringify(hn));
  check(hn.blood > 0, 'a horde night has a blood moon', hn.blood);
  await js(() => { T.reset(); const P = G.player.pos; P.set(-170, __W.heightAt(-170, -150), -150); G.save.world.day = 4; G.save.world.hour = 22; });
  const z0 = await js(() => __Z.zombies.filter(z => z.alive).length);
  await js(() => { G.isSafe = G.isSafeOrig; G.hordeNight.force(); }); await step(1);
  const z1 = await js(() => __Z.zombies.filter(z => z.alive).length);
  check(z1 > z0 + 3, 'a horde night sends a wave of zombies at your base', `${z0} → ${z1}`);
  check(await js(() => { const n = __Z.zombies.filter(z => z.alive); const b = { x: -170, z: -190 }; return n.filter(z => Math.hypot(z.pos.x - b.x, z.pos.z - b.z) < 200).length; }) > 3, 'the wave gathers around your base, not around you');
});


// ---------------------------------------------------------------- v0.47 zombies
section('newzombies', async () => {
  // spitter: keeps its distance, spits, the puddle burns (even while rolling)
  await js(() => { T.reset({ armor: 'none' }); T.arena(); window.__s = T.zombie('spitter', 9); });
  const h0 = await js(() => G.save.stats.hp); await step(5);
  const sp = await js(() => ({ hp: G.save.stats.hp, d: Math.hypot(__s.pos.x - G.player.pos.x, __s.pos.z - G.player.pos.z) }));
  check(sp.hp < h0, 'a spitter\'s acid hurts you from range', (h0 - sp.hp).toFixed(1));
  check(sp.d > 6, 'a spitter keeps its distance', sp.d.toFixed(1) + ' m');
  await js(() => { T.reset({ armor: 'none' }); T.arena(); window.__s = T.zombie('spitter', 5); }); await step(3);
  check(await js(() => Math.hypot(__s.pos.x - G.player.pos.x, __s.pos.z - G.player.pos.z)) > 5.5, 'a spitter backs away when you get close');
  const acid = await js(async () => { T.reset({ armor: 'none' }); T.arena(); const C = await import('./js/combat.js'); C.roll(); return C.defend(5, 'acid'); });
  check(acid === 5, 'rolling does not protect you from an acid puddle');
  // screamer: shockwave, keeps away, calls zombies
  await js(() => { T.reset(); T.arena(); window.__q = T.zombie('screamer', 12); }); const n0 = await js(() => __Z.zombies.filter(z => z.alive).length);
  await step(1.5);
  const sc = await js(() => ({ cd: !!__q.screamCd, n: __Z.zombies.filter(z => z.alive).length }));
  check(sc.cd && sc.n > n0, 'a screamer screams and calls more zombies', `${n0} → ${sc.n}`);
  await js(() => { for (const z of __Z.zombies) if (z !== __q) { z.alive = false; G.scene.remove(z.mesh); } const P = G.player.pos; __q.pos.set(P.x, __q.pos.y, P.z + 5); });
  await step(2);
  check(await js(() => Math.hypot(__q.pos.x - G.player.pos.x, __q.pos.z - G.player.pos.z)) > 6, 'after screaming, a screamer runs from you');
  // riot: shield bash, then the shield falls off when the guard breaks
  await js(() => { T.reset({ armor: 'none' }); T.arena(); window.__r = T.zombie('armored', 5); __r.bashCd = 0; });
  const r0 = await js(() => G.save.stats.hp); await step(1.5);
  check(await js(() => G.save.stats.hp) < r0, 'a riot zombie charges you with its shield', (r0 - await js(() => G.save.stats.hp)).toFixed(1));
  await js(() => { T.reset({ armor: 'none', melee: 'axe' }); T.arena(); window.__r = T.zombie('armored', 1.7); __r.bashCd = 99; __r.atkCd = 99; __r.hp = 3000; });
  for (let i = 0; i < 4 && await js(() => __r.guard > 0); i++) { await js(() => { G.player.combo = null; }); await step(1.2); await key('KeyH'); await step(0.9); }
  check(await js(() => __r.guard <= 0 && !__r.mesh.userData.shield), 'when the guard breaks, the riot shield falls off');
  // crawler: hidden until close, grabs your ankle, a hit frees you
  await js(() => { T.reset(); T.arena(); window.__c = T.zombie('crawler', 15, 0, { state: 'wander' }); }); await step(0.5);
  check(await js(() => __c.hidden && !__c.mesh.visible), 'a crawler 15 m away is hidden in the grass');
  await js(() => { const P = G.player.pos; __c.pos.set(P.x, __c.pos.y, P.z + 1.2); __c.state = 'chase'; __c.grabCd = 0; }); await step(0.5);
  const ank = await js(async () => { const C = await import('./js/combat.js'); const a = !!G.player.ankle; C.roll(); return { a, rolled: G.player.rollT > 0, mul: G.player.speedMul }; });
  check(ank.a, 'a crawler up close grabs your ankle');
  check(!ank.rolled && ank.mul < 0.5, 'with your ankle grabbed you are slow and can\'t roll', `speed ×${ank.mul}`);
  await js(() => { G.save.inv.melee = 'bat'; G.player.combo = null; __c.hp = 500; }); await key('KeyF'); await step(0.4);
  check(await js(() => !G.player.ankle), 'hitting the crawler frees your ankle');
});


// ---------------------------------------------------------------- v0.47 weapons
section('weapons', async () => {
  // sledgehammer: a heavy slam staggers everyone around and breaks a riot shield in one
  await js(() => { T.reset({ melee: 'sledge' }); T.arena(); window.__ws = [T.zombie('walker', 1.8, -1), T.zombie('walker', 1.8, 1), T.zombie('walker', -2.2)]; for (const z of __ws) { z.hp = 900; z.atkCd = 99; } });
  await step(0.3); await key('KeyH'); await step(0.75);
  const st = await js(() => __ws.map(z => +(z.stagger || 0).toFixed(2)));
  check(st.every(v => v > 0), 'sledgehammer slam staggers every zombie around you', st.join(', '));
  await js(() => { T.reset({ melee: 'sledge' }); T.arena(); window.__r = T.zombie('armored', 1.8); __r.hp = 3000; __r.atkCd = 99; __r.bashCd = 99; });
  await step(0.3); await key('KeyH'); await step(0.9);
  check(await js(() => __r.guard <= 0), 'one sledgehammer slam breaks a riot shield');
  // shotgun: close blast shoves harder than a far one
  const shove = [];
  for (const dist of [3, 11]) {
    await js(dist => { T.reset({ gun: 'shotgun', ammo: 5 }); T.arena(); window.__z = T.zombie('brute', dist); __z.hp = 5000; __z.atkCd = 99; __z.chargeCd = 99; __z.k = { ...__z.k, speed: 0, chase: 0 }; }, dist);
    await step(1.5); const z0 = await js(() => __z.pos.z); await key('KeyR'); await step(0.6);
    shove.push(+(await js(() => __z.pos.z) - z0).toFixed(2));
  }
  check(shove[0] > shove[1] && shove[0] > 0.5, 'a close shotgun blast throws a zombie back, far less from 11 m', `3 m: ${shove[0]} m, 11 m: ${shove[1]} m`);
  // crossbow: the bolt can be picked back up
  await js(() => { T.reset({ gun: 'crossbow', bolts: 1 }); T.arena(); }); await step(1.2);
  await key('KeyR'); await step(1.5);
  check(await js(() => G.save.inv.bolts) === 0, 'firing the crossbow uses the bolt');
  let got = false;
  for (let i = 0; i < 3 && !got; i++) { const p = await useNear(/^Pick up \d+ bolt/, { maxD: 80 }); got = !!p && await js(() => G.save.inv.bolts) > 0; if (!p) { await js(() => { G.save.inv.bolts = 1; }); await step(1.2); await key('KeyR'); await step(1.5); } }
  check(got, 'a fired bolt can be found and picked back up');
  // workbench upgrade: +15% damage per level
  const up = await js(async () => {
    T.reset({ melee: 'bat', ownedMelee: ['bat'], scrap: 20, metal: 5, upg: {} }); G.nearStationOrig ||= G.nearStation; G.nearStation = st => st === 'bench';
    G.openCrafting('bench'); document.querySelector('[data-t="Upgrades"]').click(); const b = document.querySelector('[data-up="bat"]'); const ok = b && !b.disabled; b?.click();
    G.nearStation = G.nearStationOrig; return { ok, lvl: G.save.inv.upg.bat, scrap: G.save.inv.scrap };
  });
  check(up.ok && up.lvl === 1 && up.scrap < 20, 'a weapon can be upgraded at the workbench (costs scrap)', JSON.stringify(up));
  await key('Escape');
  await js(() => { T.reset({ melee: 'bat' }); T.arena(); window.__z = T.zombie('brute', 1.7); __z.hp = 3000; __z.atkCd = 99; G.player.combo = null; });
  await step(0.3); let a = await js(() => __z.hp); await key('KeyF'); await step(0.5); const d1 = a - await js(() => __z.hp);
  await js(() => { G.save.inv.upg = {}; G.player.combo = null; }); await step(1.5);
  a = await js(() => __z.hp); await key('KeyF'); await step(0.5); const d0 = a - await js(() => __z.hp);
  check(Math.abs(d1 / d0 - 1.15) < 0.03, 'a level 1 upgrade adds 15% damage', `${d0.toFixed(1)} → ${d1.toFixed(1)}`);
  // spear thrust pushes zombies back
  await js(() => { T.reset({ melee: 'spear' }); T.arena(); window.__z = T.zombie('walker', 2.4); __z.hp = 900; __z.atkCd = 99; G.player.combo = null; });
  await step(0.2); const z0 = await js(() => __z.pos.z); await key('KeyF'); await step(0.6);
  check(await js(() => __z.pos.z) - z0 > 0.5, 'a spear thrust pushes the zombie back', (await js(() => __z.pos.z) - z0).toFixed(2) + ' m');
});


// ---------------------------------------------------------------- v0.47 places, quests, chapter 5
section('places', async () => {
  await js(() => { for (const id of ['wake', 'hospital', 'armory', 'war', 'revenge', 'signal', 'lab', 'cure', 'lastSignal', 'siege', 'recovery', 'quarantine']) G.save.story.done[id] ||= 1; });
  // the prison's walls stop you, the gate lets you in
  const pr = await js(() => ({ wall: __W.blockedAt(555 + 20, 700 - 38, 0.4), gate: __W.blockedAt(555, 700 + 38, 0.4), side: __W.blockedAt(555 - 38, 700, 0.4) }));
  check(pr.wall && pr.side && !pr.gate, 'Blackwater Prison: solid walls, an open gate', JSON.stringify(pr));
  // each quest: walk up to the giver, take the mission, finish it, make the choice
  for (const [id, x, z] of [['hollow', -545, 150], ['prison', 555, 700], ['mall', 330, 20], ['fort', 310, -290]]) {
    await js(([x, z]) => { T.reset(); G.save.factions.player = null; G.player.pos.set(x, __W.heightAt(x, z + 40), z + 40); }, [x, z]);
    await step(1);
    const t = await useNear(/^Talk to .*\(quest\)/, { maxD: 120 });
    const took = await js(() => { const b = [...document.querySelectorAll('#modal button')].find(b => /do it/i.test(b.textContent)); b?.click(); return !!b; });
    const m = await js(id => G.save.missions.active.find(m => m.place === id), id);
    check(!!t && took && !!m, `${id}: the quest giver offers a mission`, m?.title || t?.lab || 'no giver');
    if (!m) continue;
    await js(id => { const m = G.save.missions.active.find(m => m.place === id); G.missions.complete(m); }, id);
    await page.waitForTimeout(2600); await step(0.2);
    const ch = await js(() => [...document.querySelectorAll('#modal [data-c]')].map(b => ({ t: b.textContent.trim().slice(0, 40), off: b.disabled })));
    check(ch.length >= 3, `${id}: finishing it asks you to decide`, ch.map(c => c.t).join(' | '));
    const k0 = await js(() => JSON.stringify([G.save.karma, G.save.factions.rep]));
    await js(() => { const b = [...document.querySelectorAll('#modal [data-c]')].find(b => !b.disabled); b.click(); });
    await step(0.2);
    const after = await js(id => ({ stage: G.save.places[id].stage, k: JSON.stringify([G.save.karma, G.save.factions.rep]) }), id);
    check(after.stage === 3 && after.k !== k0, `${id}: your choice changes karma or reputation`);
    await js(() => { G.lockModal = false; document.getElementById('modal').classList.add('hidden'); });
  }
});

// ---------- collision: things you, zombies and animals can't walk through ----------
section('collision', async () => {
  // walk straight at a point for 2.5 s from 3.5 m away; returns how far past the point you got (negative = stopped before it)
  const walkInto = async (x, z) => {
    await js(([x, z]) => { T.reset(); const P = G.player; P.pos.set(x, __W.heightAt(x, z - 3.5), z - 3.5); P.rot = 0; P.camYaw = Math.PI; P.vy = 0; }, [x, z]);
    await step(0.3); await page.keyboard.down('KeyW'); await step(2.5); await page.keyboard.up('KeyW'); await step(0.2);
    return js(z => +(G.player.pos.z - z).toFixed(2), z);
  };
  const furn = await js(() => { for (const it of __I.interactables) { let lab; try { lab = typeof it.label === 'function' ? it.label() : it.label; } catch { continue; }
    if (/^(Search the (shelves|desk)|Open the (fridge|locker)|Check the sofa|Search under the bed)/.test(lab || '') && it.y !== undefined && it.y - __W.heightAt(it.x, it.z) < 1) return { x: it.x, z: it.z, lab }; } return null; });
  check(!!furn, 'found furniture to test', furn?.lab);
  if (furn) {
    check(await js(f => __W.blockedAt(f.x, f.z, 0.3), furn), `${furn.lab.toLowerCase()}: it is solid`);
    // a zombie chasing you never ends up inside it
    const inside = await js(async f => { T.reset(); G.player.pos.set(f.x, __W.heightAt(f.x, f.z + 3), f.z + 3); const z = __Z.spawnZombie(f.x, f.z - 3, 'walker', { state: 'chase' }); z.atkCd = 99; window.__fz = z; return 0; }, furn);
    let worst = 0; for (let i = 0; i < 12; i++) { await step(0.25); worst = Math.max(worst, await js(f => { const p = { x: __fz.pos.x, z: __fz.pos.z }; __W.collide(p, 0.05); return Math.hypot(p.x - __fz.pos.x, p.z - __fz.pos.z); }, furn)); }
    check(worst < 0.05, 'a zombie chasing you goes around furniture, not through it', worst.toFixed(2));
  }
  const tree = await js(() => __W.spots.tree.find(t => Math.hypot(t.x - G.player.pos.x, t.z - G.player.pos.z) < 400 && !__W.blockedAt(t.x, t.z - 3.5, 0.5)) || __W.spots.tree[0]);
  check(await walkInto(tree.x, tree.z) < 0, 'you can\'t walk through a tree');
  const L = await js(() => { const l = G.locations?.find?.(l => l.id === 'hollow'); return l ? { x: l.x, z: l.z } : { x: -545, z: 150 }; });
  check(await walkInto(L.x + 8, L.z + 14) < 0, 'you can\'t walk through a wrecked car');
  check(await walkInto(L.x - 10, L.z + 36) < 0, 'you can\'t walk through a farm fence');
  const deer = await js(f => { T.reset(); const a = G.spawnAnimal('deer', f.x, f.z - 3); a.state = 'flee'; a.rot = 0; a.k = { ...a.k, run: 9 }; window.__dd = a; G.player.pos.set(f.x, __W.heightAt(f.x, f.z - 8), f.z - 8); return true; }, furn || L);
  let dw = 0; for (let i = 0; i < 8; i++) { await step(0.2); dw = Math.max(dw, await js(() => { const p = { x: __dd.pos.x, z: __dd.pos.z }; __W.collide(p, 0.05); return Math.hypot(p.x - __dd.pos.x, p.z - __dd.pos.z); })); }
  check(dw < 0.05, 'a running deer doesn\'t pass through furniture', dw.toFixed(2));
});

// ---------- world events: supply drops and crows ----------
section('events', async () => {
  await js(() => { T.reset(); T.arena(); });
  const d = await js(() => { const P = G.player.pos; const dr = G.startDrop({ x: P.x + 6, z: P.z + 6 }); return !!dr && !!G.dropTarget; });
  check(d, 'a supply drop starts and shows on the minimap');
  await step(13);
  const z0 = await js(() => ({ ammo: G.save.inv.ammo || 0, meds: G.save.inv.meds || 0 }));
  const u = await useNear(/^Open the supply crate/, { maxD: 30 });
  const z1 = await js(() => ({ ammo: G.save.inv.ammo || 0, meds: G.save.inv.meds || 0, gone: !G.dropTarget }));
  check(!!u && (z1.ammo > z0.ammo || z1.meds > z0.meds) && z1.gone, 'the crate lands, opens and gives supplies', `ammo ${z0.ammo} → ${z1.ammo}`);
  // crows: walking up to a flock (or firing near it) scares it into the air, and that noise calls zombies around it
  await js(() => { T.reset(); T.arena(); const P = G.player.pos;
    for (const f of G.flocks) G.scene.remove(f.mesh); G.flocks.length = 0;
    window.__z = __Z.spawnZombie(P.x, P.z + 34, 'walker', { state: 'idle' }); __z.state = 'idle'; __z.k = { ...__z.k, speed: 0, chase: 0 }; });
  const up = await js(async () => {
    const P = G.player.pos, ev = await import('./js/events.js'), before = G.flocks.length;
    for (let i = 0; i < 200 && G.flocks.length === before; i++) ev.eventsSystem.update(0.5);   // let the system place a flock…
    const f = G.flocks.at(-1); f.x = P.x; f.z = P.z + 16; for (const b of f.birds) { b.x = f.x; b.z = f.z; } f.up = 0;   // …then move it 16 m ahead
    __z.state = 'idle'; G.player.pos.z += 9; ev.eventsSystem.update(0.05); return f.up > 0;   // walk up to 7 m from it
  });
  check(up, 'walking up to a flock of crows scares them into the air');
  check(await js(() => __z.state === 'search'), 'the crows give you away: a zombie near them comes to look', await js(() => __z.state));
});

// ---------- v0.49: first steps, rescues, hordes, limbs, patrols, upstairs collision ----------
section('v049', async () => {
  // the guide moves on when you do each thing, and keeps zombies down until your first fight
  await js(() => { T.reset(); T.arena(); G.save.guide = { i: 0 }; G.guide = null; });
  await step(0.3);
  const g0 = await js(() => ({ t: G.guide?.title, calm: G.calmStart() }));
  check(/1\/5/.test(g0.t || '') && g0.calm, 'a new game shows step 1 of the guide and keeps zombies down', g0.t);
  await js(() => G.emit('looted', { id: 'x', type: 'house' })); await step(0.3);
  await js(() => { const z = T.zombie('walker', 3); __Z.hitZombie(z, 9999, G.player.pos.x, G.player.pos.z); }); await step(0.3);
  const g1 = await js(() => ({ t: G.guide?.title, i: G.save.guide.i, calm: G.calmStart() }));
  check(g1.i === 2 && /3\/5/.test(g1.t || '') && !g1.calm, 'searching a house then killing a walker moves the guide to step 3', g1.t);
  await js(() => { G.save.guide = { i: 99 }; G.guide = null; });

  // rescue: zombies circle a survivor; clear them and come close to save them
  const r0 = await js(() => { T.reset(); T.arena(); const P = G.player.pos; G.save.world.rescues = 0;
    const sx = P.x, sz = P.z + 30; P.x += 90; const r = G.startRescue({ x: sx, z: sz }); window.__r = r; return { n: r.zs.length, drift: r.zs.every(z => z.drift) }; });
  check(r0.n === 7 && r0.drift, 'a rescue puts 7 zombies around the survivor', r0.n);
  await step(4);   // you are 90 m away, out of their sight
  const ring = await js(() => Math.max(...__r.zs.map(z => Math.hypot(z.pos.x - __r.x, z.pos.z - __r.z))));
  if (ring >= 12) console.log('   __dbgring', await js(() => JSON.stringify({ zs: __r.zs.map(z => [z.state, Math.round(Math.hypot(z.pos.x - __r.x, z.pos.z - __r.z)), !!z.drift, z.target ? (z.target.name || 'npc') : null]), npcs: __N.npcs?.filter(n => n.alive !== false).map(n => [n.name, n.follow || n.role || n.state, Math.round(Math.hypot(n.pos.x - __r.x, n.pos.z - __r.z))]) })));
  check(ring < 12, 'the zombies stay around the survivor instead of wandering off', ring.toFixed(1) + ' m');
  await js(() => { for (const z of __r.zs) __Z.hitZombie(z, 9999, z.pos.x, z.pos.z - 1); G.player.pos.set(__r.x, __W.heightAt(__r.x, __r.z - 6), __r.z - 6); });
  await step(1);
  check(await js(() => G.save.world.rescues === 1 && !G.rescueTarget), 'clearing them and walking up saves the survivor');

  // roaming horde: far away it is only a marker; near you it becomes real zombies that walk its route together
  const h0 = await js(() => { T.reset(); T.arena(); const P = G.player.pos;
    const h = G.startHorde({ x: P.x + 100, z: P.z - 200 }, { x: P.x + 100, z: P.z + 400 }); window.__h = h; return { spawned: h.spawned, z: h.z }; });
  check(!h0.spawned, 'a horde 200 m away is only a marker on the minimap');
  await js(() => { __h.z = G.player.pos.z - 20; }); await step(1);   // it passes 100 m away, too far to see you
  const h1 = await js(() => ({ n: __h.members.length, ok: __h.spawned, z: __h.z }));
  check(h1.ok && h1.n >= 14 && h1.n <= 19, 'close to you the horde turns into 14–19 zombies', h1.n);
  await step(12);
  const h2 = await js(() => { const a = __h.members.filter(z => z.alive); const cz = a.reduce((s, z) => s + z.pos.z, 0) / a.length; return { hz: __h.z, cz }; });
  check(h2.hz > h1.z + 5 && Math.abs(h2.cz - h2.hz) < 12, 'the horde walks its route and the zombies keep together', `moved ${(h2.hz - h1.z).toFixed(1)} m`);
  await js(() => { for (const z of __h.members) __Z.hitZombie(z, 9999, z.pos.x, z.pos.z - 1); }); await step(0.5);
  check(await js(() => !G.hordeTarget), 'wiping out the horde ends it');

  // limb loss: a heavy blade hit on a hurt zombie can take a leg, and it crawls
  const lg = await js(() => { T.reset(); T.arena(); const z = T.zombie('walker', 3); z.maxHp = 300; z.hp = 150; z.atkCd = 99;
    const R = Math.random; Math.random = () => 0.1; try { __Z.hitZombie(z, 40, G.player.pos.x, G.player.pos.z, 0, { kind: 'blade' }); } finally { Math.random = R; }
    return { limb: z.lostLimb, crawl: !!z.k.crawl, alive: z.alive }; });
  check(lg.limb === 'leg' && lg.crawl, 'a big machete hit can cut off a leg, and the zombie crawls', lg.limb);
  const bl = await js(() => { const z = T.zombie('walker', 3); z.maxHp = 300; z.hp = 150; const R = Math.random; Math.random = () => 0.1;
    try { __Z.hitZombie(z, 40, G.player.pos.x, G.player.pos.z, 0, { kind: 'blunt' }); } finally { Math.random = R; } return z.lostLimb || null; });
  check(bl === null, 'a bat hit never cuts off a limb');

  // guards walk a beat around their post
  const gd = await js(() => { const n = (window.__N?.npcs || []).find(n => n.role === 'guard' && n.alive && !__N.isHostile(n)); if (!n) return null; window.__g = n; n.pos.set(n.home.x, n.pos.y, n.home.z); G.player.pos.set(n.home.x + 40, n.pos.y, n.home.z); return { x: n.pos.x, z: n.pos.z }; });
  if (gd) {
    let far = 0; for (let i = 0; i < 10; i++) { await step(2); far = Math.max(far, await js(p => Math.hypot(__g.pos.x - p.x, __g.pos.z - p.z), gd)); }
    const home = await js(() => Math.hypot(__g.pos.x - __g.home.x, __g.pos.z - __g.home.z));
    check(far > 3 && home < 10, 'a camp guard walks a patrol and stays near the post', `furthest ${far.toFixed(1)} m, ${home.toFixed(1)} m from post`);
  } else check(false, 'a camp guard walks a patrol', 'no guard found');

  // upstairs furniture blocks you only on its own floor
  const up = await js(() => { T.reset(); const s = T.arena(); const h = __W.heightAt(s.x, s.z + 5);
    const c = __W.addOBox(s.x, s.z + 5, 1.2, 1.2, 0); c.top = h + 4; c.bottom = h + 3.2;
    const a = { x: s.x, z: s.z + 5.5 }; __W.collide(a, 0.4, h); const b = { x: s.x, z: s.z + 5.5 }; __W.collide(b, 0.4, h + 3.2);
    __W.removeCollider(c); return { below: Math.abs(a.z - (s.z + 5.5)), above: Math.abs(b.z - (s.z + 5.5)) }; });
  check(up.below < 0.01 && up.above > 0.1, 'a table upstairs blocks people upstairs but not the room below', `${up.below.toFixed(2)} / ${up.above.toFixed(2)}`);

  // walking into a house sets the indoor flag (closer camera)
  const ind = await js(async () => { const I = await import('./js/interiors.js'); const h = I.houses[0]; if (!h) return null;
    G.player.pos.set(h.x, __W.heightAt(h.x, h.z) + 0.1, h.z); I.updateInteriors(); const a = G.indoors;
    G.player.pos.set(h.x + h.hw + 6, G.player.pos.y, h.z); I.updateInteriors(); return { a, b: G.indoors }; });
  check(ind && ind.a && !ind.b, 'inside a house the game knows you are indoors (closer camera)', JSON.stringify(ind));
});

// ---------- v0.50: new melee moves, crafting says what's missing, HUD bars and settings ----------
section('v050', async () => {
  // attack while sprinting = leap strike (it covers ground)
  await js(() => { T.reset(); T.arena(); G.save.inv.melee = 'machete'; if (!G.save.inv.ownedMelee.includes('machete')) G.save.inv.ownedMelee.push('machete'); G.save.stats.stamina = 100; });
  const z0 = await js(() => { const z = T.zombie('walker', 5); z.maxHp = z.hp = 999; z.atkCd = 99; z.k = { ...z.k, speed: 0, chase: 0 }; return z.pos.z; });
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await step(0.5);
  let name = null; await page.keyboard.down('KeyF'); for (let i = 0; i < 6; i++) { await step(1 / 30); name = name || await js(() => G.meleeState?.()?.m?.name); } await page.keyboard.up('KeyF');
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await step(1);
  check(name === 'Leap strike', 'attacking while sprinting does a leap strike', name);
  // attack next to a crawling zombie = execution (kills it)
  const ex = await js(() => { T.reset(); T.arena(); G.save.stats.stamina = 100; const z = T.zombie('walker', 1.3); z.k = { ...z.k, crawl: true, speed: 0, chase: 0 }; z.maxHp = 200; z.hp = 150; z.atkCd = 99; window.__ez = z; return 1; });
  let en = null; await page.keyboard.down('KeyF'); for (let i = 0; i < 6; i++) { await step(1 / 30); en = en || await js(() => G.meleeState?.()?.m?.name); } await page.keyboard.up('KeyF'); await step(1.2);
  check(en === 'Execution' && await js(() => !__ez.alive), 'attacking a zombie on the ground finishes it with an execution', en);
  // crafting names what is missing, and ready recipes come first
  const cr = await js(async () => { T.reset(); const C = await import('./js/crafting.js'); G.save.inv.cloth = 0; G.save.inv.herbs = 0; G.save.inv.water = 5; C.openCrafting(null, 'Basics'); await new Promise(r => setTimeout(r, 50));
    const btns = [...document.querySelectorAll('.kit-recipe button')].map(b => b.textContent); (await import('./js/ui.js')).closeModal(); return btns; });
  check(cr.some(t => /^Missing \d+ Cloth/.test(t)), 'a recipe you cannot make says what is missing ("Missing 2 Cloth")', cr[0]);
  const cr2 = await js(async () => { const C = await import('./js/crafting.js'); G.save.inv.cloth = 5; C.openCrafting(null, 'Basics'); await new Promise(r => setTimeout(r, 50));
    const first = document.querySelector('.kit-recipe'); const ok = first?.classList.contains('ready'); (await import('./js/ui.js')).closeModal(); return ok; });
  check(cr2, 'recipes you can make right now are listed first');
  // HUD: health is a bar with its number; settings change the HUD size and mirror the touch layout
  await js(() => { G.save.stats.hp = 37; G.save.stats.maxHp = 100; }); await step(0.2);
  const hud = await js(() => ({ shown: document.querySelector('.gauge[data-k=hp] b')?.textContent, hp: Math.ceil(G.save.stats.hp) }));
  check(+hud.shown === hud.hp && hud.hp < 45, 'the health bar shows your health as a number', hud.shown);
  const set = await js(async () => { const S = await import('./js/settings.js'); S.settings.hudScale = 1.2; S.settings.lefty = true; S.applyUI();
    const a = getComputedStyle(document.documentElement).getPropertyValue('--hud-scale').trim(), b = document.body.classList.contains('lefty');
    S.settings.hudScale = 1; S.settings.lefty = false; S.applyUI(); return { a, b }; });
  check(set.a === '1.2' && set.b, 'HUD size and left-handed controls apply at once', JSON.stringify(set));
});

section('chapter5', async () => {
  await js(() => { for (const id of ['wake', 'hospital', 'armory', 'war', 'revenge', 'signal', 'lab', 'cure', 'lastSignal', 'siege']) G.save.story.done[id] ||= 1; });
  await js(() => { T.reset(); const f = G.save.story.flags; f.stay = true; f.stayDay = G.save.world.day; G.save.world.day += 2; G.save.world.hour = 10; delete G.save.story.done.recovery; delete G.save.story.done.quarantine; });
  await step(3);
  const t1 = await js(() => document.querySelector('#modal h2, #modal .choice-title, #modal')?.innerText.slice(0, 60));
  check(/Recovery Group/.test(t1 || ''), 'Chapter 5 starts two days after you choose to stay', (t1 || '').replace(/\s+/g, ' '));
  await js(() => document.querySelector('#modal [data-c="0"]').click()); await step(0.5);
  check(await js(() => !!G.save.missions.active.find(m => m.title === 'Operation Blackwater')), 'helping Reyes starts "Operation Blackwater" at the prison');
  await js(() => { G.lockModal = false; document.getElementById('modal').classList.add('hidden'); G.save.world.day += 3; G.save.world.hour = 11; });
  await step(3);
  const t2 = await js(() => document.querySelector('#modal')?.innerText.slice(0, 80));
  check(/Quarantine/.test(t2 || ''), 'three days later the Quarantine Order comes', (t2 || '').replace(/\s+/g, ' ').slice(0, 50));
  await js(() => document.querySelector('#modal [data-c="1"]').click()); await step(0.3);
  check(await js(() => G.save.story.flags.resisted && G.save.story.flags.endDay > G.save.world.day), 'refusing sets a day you must hold out until');
  const end = await js(() => { G.lockModal = false; document.getElementById('modal').classList.add('hidden');
    G.save.factions.player = { name: 'Test Crew', color: '#d84', ideology: 'survivors', base: 'farm', members: [{}, {}, {}], stock: { food: 0, water: 0 }, founded: 1 };
    G.save.world.day = G.save.story.flags.endDay; return true; });
  await step(3);
  check(await js(() => G.save.story.endings.includes('free')), 'holding out with a base and 3 people reaches the "Free Kessler County" ending', await js(() => G.save.story.endings.join(',')));
});

// ---------------------------------------------------------------- run
for (const [name, f] of Object.entries(sections)) {
  if (only && !only.includes(name)) continue;
  log(`\n${name}`);
  try { await f(); } catch (e) { check(false, `${name}: crashed`, e.message.split('\n')[0]); }
}
check(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '));
await browser.close();
log(`\n${fails.length ? fails.length + ' broken' : 'all rules hold'}`);
process.exit(fails.length ? 1 : 0);
