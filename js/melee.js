import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { pressed, down, addTouchButton, isTouch } from './input.js';
import { sfx } from './audio.js';
import { burst, impact, shake, shockwave } from './effects.js';
import { MELEE, upgDmg } from './items.js';
import { zombies, hitZombie } from './zombies.js';
import { collide } from './world.js';

/*
  MELEE (v0.43): combos, weapon move sets, special moves
  • Light (HIT / F / left click): up to 4 moves in a chain; the last one is a finisher.
  • Heavy (HEAVY / H / middle click): slow, hits hard, breaks shields and guards.
    Light → light → heavy = the weapon's special (spin, dash slash, ground slam…).
  • Attack while blocking = shove. Attack in the air = plunge into a ground slam.
    Attack right after a dodge roll = counter (critical hit).
  • A finisher or heavy that kills a staggered enemy (or the last one near you) plays in slow motion.
  Each move: wind-up → strike (hits land at `hit`) → recover. Pressing during the second half of a move
  queues the next one, so combos flow without mashing in time.
*/
const mv = (pose, dur, hit, dmg, o = {}) => ({ pose, dur, hit, dmg, arc: o.arc ?? 1.6, range: o.range ?? 1, knock: o.knock ?? 4, lunge: o.lunge ?? 0.35,
  heavy: !!o.heavy, spin: !!o.spin, fin: !!o.fin, two: !!o.two, aoe: o.aoe || 0, name: o.name || '', quake: !!o.quake });
const SETS = {
  fists: { light: [mv('jab', 0.3, 0.4, 1), mv('cross', 0.3, 0.4, 1.1), mv('hook', 0.38, 0.45, 1.3, { arc: 2 }), mv('uppercut', 0.55, 0.45, 2.3, { knock: 9, fin: 1, name: 'Uppercut' })],
           heavy: mv('kick', 0.62, 0.46, 2.4, { knock: 12, heavy: 1, lunge: 0.25, name: 'Kick' }), special: mv('spin', 0.7, 0.5, 1.8, { spin: 1, knock: 9, name: 'Spin kick', range: 1.15 }) },
  blunt: { light: [mv('slashR', 0.42, 0.45, 1, { two: 1 }), mv('slashL', 0.42, 0.45, 1.05, { two: 1 }), mv('slashR', 0.42, 0.45, 1.15, { two: 1 }), mv('overhead', 0.62, 0.5, 2.1, { two: 1, knock: 10, fin: 1, name: 'Home run' })],
           heavy: mv('overhead', 0.78, 0.55, 2.6, { two: 1, heavy: 1, knock: 11, arc: 1.2, name: 'Smash' }), special: mv('spin', 0.8, 0.5, 2, { two: 1, spin: 1, knock: 10, name: 'Whirlwind' }) },
  blade: { light: [mv('slashR', 0.36, 0.42, 1), mv('slashL', 0.36, 0.42, 1.05), mv('thrust', 0.38, 0.45, 1.25, { arc: 0.9, range: 1.15 }), mv('spin', 0.6, 0.5, 1.9, { spin: 1, fin: 1, knock: 8, name: 'Whirlwind' })],
           heavy: mv('overhead', 0.66, 0.52, 2.4, { heavy: 1, knock: 8, arc: 1.2, name: 'Cleave' }), special: mv('iai', 0.62, 0.42, 2.6, { lunge: 3.2, arc: 1.4, knock: 6, name: 'Dash slash' }) },
  heavy: { light: [mv('slashR', 0.55, 0.5, 1, { two: 1 }), mv('slashL', 0.55, 0.5, 1.1, { two: 1 }), mv('overhead', 0.75, 0.55, 2.2, { two: 1, fin: 1, knock: 10, name: 'Splitter' })],
           heavy: mv('slam', 0.9, 0.58, 2.8, { two: 1, heavy: 1, aoe: 3, knock: 12, name: 'Ground slam' }), special: mv('spin', 0.9, 0.5, 2.2, { two: 1, spin: 1, knock: 11, name: 'Whirlwind' }) },
  katana: { light: [mv('slashR', 0.32, 0.4, 1), mv('slashL', 0.32, 0.4, 1), mv('slashR', 0.32, 0.4, 1.1), mv('thrust', 0.36, 0.45, 1.3, { arc: 0.9, range: 1.15 }), mv('spin', 0.55, 0.5, 2, { spin: 1, fin: 1, knock: 8, name: 'Crescent' })],
            heavy: mv('overhead', 0.6, 0.5, 2.5, { heavy: 1, knock: 8, arc: 1.2, name: 'Cleave' }), special: mv('iai', 0.6, 0.4, 3, { lunge: 4.2, arc: 1.5, knock: 6, name: 'Iaijutsu' }) },
  sledge: { light: [mv('slashR', 0.6, 0.52, 1, { two: 1, arc: 2.2, knock: 9 }), mv('slashL', 0.6, 0.52, 1.1, { two: 1, arc: 2.2, knock: 9 }), mv('overhead', 0.8, 0.58, 2.3, { two: 1, fin: 1, knock: 13, name: 'Hammer down' })],
            heavy: mv('slam', 0.95, 0.6, 2.8, { two: 1, heavy: 1, aoe: 3.5, knock: 14, name: 'Earthshaker', quake: 1 }), special: mv('spin', 1, 0.52, 2.2, { two: 1, spin: 1, knock: 14, name: 'Wrecking ball' }) },
  spear: { light: [mv('thrust', 0.38, 0.45, 1, { arc: 0.8, range: 1.2, knock: 8 }), mv('thrust', 0.38, 0.45, 1.05, { arc: 0.8, range: 1.2, knock: 8 }), mv('slashR', 0.5, 0.48, 1.2, { two: 1, arc: 2.4 }), mv('thrust', 0.55, 0.5, 2.2, { arc: 0.9, range: 1.35, lunge: 1.2, fin: 1, knock: 10, name: 'Impale' })],
           heavy: mv('spin', 0.75, 0.5, 2, { spin: 1, two: 1, knock: 10, range: 1.1, name: 'Sweep' }), special: mv('thrust', 0.6, 0.45, 2.8, { lunge: 3, arc: 0.9, range: 1.3, knock: 12, name: 'Charge' }) }
};
const CLASS = { fists: 'fists', bat: 'blunt', spear: 'spear', machete: 'blade', axe: 'heavy', katana: 'katana', sledge: 'sledge' };
const SHOVE = mv('shove', 0.45, 0.4, 0.4, { arc: 2.2, knock: 10, lunge: 0.2, name: 'Shove' });
const COUNTER = mv('thrust', 0.34, 0.38, 2.2, { arc: 1.4, lunge: 0.8, knock: 6, name: 'Counter' });
const SLAM = mv('slam', 0.5, 0.15, 2, { aoe: 3.2, knock: 11, heavy: 1, name: 'Plunge' });
// v0.50: attack while sprinting = leap strike; attack next to a zombie on the ground (crawling, legless, staggered and nearly dead) = execution
const LEAP = mv('leap', 0.62, 0.5, 2.3, { lunge: 3.4, arc: 1.5, knock: 11, heavy: 1, name: 'Leap strike' });
const EXECUTE = mv('stab', 0.7, 0.55, 8, { arc: 1.4, range: 1.05, lunge: 0.6, knock: 0, fin: 1, name: 'Execution' });
const downed = z => z.alive && !z.boss && !z.k.scale && (z.k.crawl || z.lostLimb === 'leg' || ((z.stagger || 0) > 0.4 && z.hp < z.maxHp * 0.3));

let cur = null, queued = null, chain = 0, chainUntil = 0, streak = 0, streakT = 0, comboEl, grabEl, trails = [];
export const meleeState = () => cur;

function weapon() { const id = G.save.inv.melee || 'fists'; return { id, w: MELEE[id] || MELEE.fists, set: SETS[CLASS[id] || 'blunt'] }; }
function targets() { return [...zombies.filter(z => z.alive), ...(G.hostileTargets?.() || [])]; }

function start(m, kind) {
  const P = G.player, { id, w } = weapon();
  const speed = (m === SHOVE || m === COUNTER || m === SLAM || m === LEAP || m === EXECUTE) ? 1 : Math.max(0.75, Math.min(1.35, w.cd / 0.55));
  cur = { m, kind, t: 0, dur: m.dur * speed, hit: false, id, w };
  // soft lock-on: face the nearest enemy within reach (+ a bit more for lunging moves)
  let near = null, nd = w.range + 1.5 + m.lunge;
  for (const t of (m === EXECUTE ? zombies.filter(downed) : targets())) { const d = Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z); if (d < nd) { nd = d; near = t; } }
  if (near) P.rot = Math.atan2(near.pos.x - P.pos.x, near.pos.z - P.pos.z);
  cur.lungeLeft = near ? Math.max(0, Math.min(m.lunge, nd - w.range * 0.6)) : m.lunge * 0.5;
  sfx.swing();
  if (m.heavy || m.spin || m.fin) G.player.chargeFx = 0.25;
  G.emit?.('noise', { x: P.pos.x, z: P.pos.z, r: 12 });
}

// v0.49: what a hit sounds like (and whether it can take a limb)
const HIT_KIND = { fists: 'fist', bat: 'blunt', spear: 'pierce', machete: 'blade', axe: 'blade', sledge: 'heavy', katana: 'blade' };
function landHits() {
  const P = G.player, { m, w } = cur, fx = Math.sin(P.rot), fz = Math.cos(P.rot);
  const range = w.range * m.range, mult = (G.save.world.mods.playerDmg || 1) * (G.skillMul?.('melee') || 1) * (cur.crit || 1) * upgDmg(G.save.inv, cur.id);
  const dmg = w.dmg * m.dmg * mult;
  let hits = 0, kills = 0, killedStaggered = false;
  const swungAtNothing = !zombies.some(zb => zb.alive && Math.hypot(zb.pos.x - P.pos.x, zb.pos.z - P.pos.z) < range + 0.5);
  if (swungAtNothing && G.hitWorld?.(P.pos.x, P.pos.z, fx, fz, range, dmg)) { shake(0.06); G.emit?.('noise', { x: P.pos.x, z: P.pos.z, r: 14 }); }   // glass, boards, a shut door
  const reachOf = t => range * (t.k?.scale || 1) + (m.aoe || 0);
  for (const zb of zombies) {
    if (!zb.alive) continue;
    const dx = zb.pos.x - P.pos.x, dz = zb.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > reachOf(zb)) continue;
    let a = Math.atan2(dx, dz) - P.rot; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (!(m.spin || m.aoe) && Math.abs(a) > m.arc / 2 + 0.3) continue;
    const wasStag = zb.stagger > 0;
    hitZombie(zb, dmg, P.pos.x, P.pos.z, m.knock, { heavy: m.heavy || m.fin || m === SHOVE, guardBreak: m.heavy || m === SHOVE, from: P.rot, kind: HIT_KIND[cur.id] || 'blunt' });
    if (m.quake && zb.alive) { zb.stagger = Math.max(zb.stagger || 0, 1.0); zb.atkCd = Math.max(zb.atkCd, 1); }   // the slam knocks everyone near off their feet
    hits++; if (!zb.alive) { kills++; if (wasStag) killedStaggered = true; }
  }
  for (const n of G.hostileTargets?.() || []) {
    const dx = n.pos.x - P.pos.x, dz = n.pos.z - P.pos.z;
    if (Math.hypot(dx, dz) > range + (m.aoe || 0)) continue;
    let a = Math.atan2(dx, dz) - P.rot; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (m.spin || m.aoe || Math.abs(a) < m.arc / 2 + 0.3) { n.hurt(dmg); hits++; }
  }
  for (const t of G.meleeTargets?.() || []) {
    const dx = t.pos.x - P.pos.x, dz = t.pos.z - P.pos.z;
    if (Math.hypot(dx, dz) > range + (t.r || 0) * 0.6) continue;
    let a = Math.atan2(dx, dz) - P.rot; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) < m.arc / 2 + 0.4) t.onHit(w.dmg * m.dmg * (G.skillMul?.('melee') || 1));
  }
  if (m.quake) shockwave(P.pos.x + fx * 0.8, P.pos.y, P.pos.z + fz * 0.8, 0xe8d8b8, m.aoe + 1.5, 0.45);
  if (m.aoe) { G.fx?.puff(P.pos.x + fx * 0.8, P.pos.y + 0.1, P.pos.z + fz * 0.8, 0xcab89a, 14, 0.6, 3.5); shake(0.25); G.fx?.decal(P.pos.x + fx * 0.8, P.pos.z + fz * 0.8, 1.6, 0x4a4036, 25); }
  if (hits) {
    streak += hits; streakT = 2.2;
    if (m.heavy || m.fin || m.spin) { G.hitstop = Math.max(G.hitstop || 0, 0.08); shake(0.12); }
    else { G.hitstop = Math.max(G.hitstop || 0, 0.035); shake(0.05); }   // v0.48: light hits land too
    const nearLeft = zombies.filter(z => z.alive && Math.hypot(z.pos.x - P.pos.x, z.pos.z - P.pos.z) < 8).length;
    if (kills && (m.fin || m.heavy || m === COUNTER || m.spin) && (killedStaggered || nearLeft === 0)) finisher(m.name || 'Finisher');
    else if (m.name && (m.fin || m.heavy || m.spin || m === COUNTER)) popText(m.name);
  }
  trail(m);
}

function finisher(name) {
  G.slowmo = 0.65; G.fovPunch = 1;
  popText(name.toUpperCase() + '!', true); sfx.splat?.(G.player.pos.x, G.player.pos.z);
}

/* ---------- swing trails ---------- */
// crescent: thick in the middle of the swing, tapering to points at both ends (like an anime slash smear)
function crescent(r, arc, thick) {
  const n = 28, pos = [], idx = [];
  for (let i = 0; i <= n; i++) { const u = i / n, a = Math.PI / 2 - arc / 2 + arc * u, w = thick * r * Math.sin(u * Math.PI) ** 0.8;
    pos.push(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * (r - w), Math.sin(a) * (r - w), 0); }
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
const trailMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
function trail(m) {
  const P = G.player; let T = trails.find(t => t.t >= t.max); if (!T) return;
  const vertical = m.pose === 'overhead' || m.pose === 'slam' || m.pose === 'uppercut';
  const arc = m.spin ? Math.PI * 2 : vertical ? 2.0 : Math.min(2.6, m.arc + 0.8);
  T.mesh.geometry.dispose();
  const r = (cur.w.range || 2) * m.range * 0.85;
  T.mesh.geometry = crescent(r, arc, m.heavy || m.fin ? 0.3 : 0.2);   // v0.50: a thin moon-shaped smear at the blade tip, not a disc
  T.mesh.position.set(P.pos.x, P.pos.y + (vertical ? 1.05 : 1.1), P.pos.z);
  // order YZX: lay the crescent flat facing forward (x), roll it for diagonal slashes (z), then turn with the player (y)
  if (vertical) T.mesh.rotation.set(0, P.rot - Math.PI / 2, -Math.PI / 4, 'YZX');
  else T.mesh.rotation.set(Math.PI / 2, P.rot, m.pose === 'slashL' ? -0.4 : m.pose === 'slashR' ? 0.4 : 0, 'YZX');
  const col = { katana: 0xbfe6ff, machete: 0xe8f2ff, axe: 0xffe2b0, bat: 0xfff4d6, spear: 0xe0ecff, sledge: 0xffe8c0, fists: 0xffffff }[cur.id] || 0xffffff;
  T.mesh.material.color.set(m.fin || m.heavy ? 0xffd27a : col);
  T.t = 0; T.mesh.visible = true;
}

/* ---------- UI: combo counter, grab prompt, move names ---------- */
function popText(txt, big) {
  if (!comboEl) return;
  const s = document.createElement('div'); s.className = 'cmb-pop' + (big ? ' big' : ''); s.textContent = txt;
  comboEl.parentNode.appendChild(s); setTimeout(() => s.remove(), big ? 1300 : 900);
}
function ui() {
  const h = document.getElementById('hud') || document.body;
  comboEl = document.createElement('div'); comboEl.id = 'combo'; comboEl.innerHTML = '<b>0</b><span>hits</span>'; h.appendChild(comboEl);
  grabEl = document.createElement('div'); grabEl.id = 'grab'; grabEl.innerHTML = `<div>GRABBED!</div><small>${isTouch ? 'Tap HIT' : 'Mash F / click'} to break free</small><i><em></em></i>`; h.appendChild(grabEl);
}

/* ---------- system ---------- */
export const meleeSystem = {
  init() {
    addTouchButton('HEAVY', 'heavy');
    ui(); G.meleeState = meleeState;
    for (let i = 0; i < 6; i++) { const mesh = new THREE.Mesh(new THREE.RingGeometry(0.5, 1, 4), trailMat()); mesh.visible = false; mesh.renderOrder = 9; mesh.frustumCulled = false; G.scene.add(mesh); trails.push({ mesh, t: 1, max: 0.2 }); }
  },
  update(dt) {
    const P = G.player; if (!P) return;
    const st = G.save.stats;
    // trails fade
    for (const T of trails) { if (T.t >= T.max) { T.mesh.visible = false; continue; } T.t += dt; T.mesh.material.opacity = 0.65 * (1 - T.t / T.max); T.mesh.scale.setScalar(1 + T.t * 0.8); }
    // combo counter
    streakT -= dt; if (streakT <= 0) streak = 0;
    if (comboEl) { comboEl.classList.toggle('on', streak >= 3); comboEl.firstChild.textContent = streak; }
    // grabbed: mash to break free
    const gr = P.grabbed;
    if (grabEl) grabEl.classList.toggle('on', !!gr);
    if (gr) {
      gr.t -= dt;
      if (pressed('attack') || pressed('heavy') || pressed('dodge') || pressed('jump')) { gr.n++; shake(0.04); G.fx?.puff(P.pos.x, P.pos.y + 1, P.pos.z, 0xffffff, 1, 0.2, 0.5); }
      if (grabEl) grabEl.querySelector('em').style.width = Math.min(100, gr.n / gr.need * 100) + '%';
      if (gr.n >= gr.need) { const z = gr.zb; P.grabbed = null; if (z?.alive) { z.stagger = 1.1; z.grabCd = 8; const dx = z.pos.x - P.pos.x, dz = z.pos.z - P.pos.z, l = Math.hypot(dx, dz) || 1; z.kx = dx / l * 9; z.kz = dz / l * 9; }
        popText('BROKE FREE'); burst(P.pos.x, P.pos.y + 1, P.pos.z, 0xffffff, 8, 4, 0.1); shake(0.12); }
      else if (gr.t <= 0 || !gr.zb?.alive) { const z = gr.zb; P.grabbed = null; if (z?.alive) { P.hurt(18, 'bite', z); z.grabCd = 8; z.atkCd = 1.4; } }
      return;
    }
    if (G.dead || G.building || G.driving) { cur = null; return; }
    const { set } = weapon();
    const lightP = pressed('attack') || (down('attack') && !cur && !isTouch && false), heavyP = pressed('heavy');
    const now = G.time;
    // plunge from the air
    if (P.air && lightP && !cur && !P.plunge) { P.plunge = true; P.vy = Math.min(P.vy, -10); }
    if (P.plunge && !P.air) { P.plunge = false; start(SLAM, 'S'); cur.t = cur.dur * SLAM.hit; }
    if (lightP || heavyP) {
      let next;
      if (P.blocking && lightP) next = [SHOVE, 'X'];
      else if (lightP && P.rollEnd && now - P.rollEnd < 0.45) { next = [COUNTER, 'C']; }
      else if (lightP && !cur && zombies.some(z => downed(z) && Math.hypot(z.pos.x - P.pos.x, z.pos.z - P.pos.z) < 2.2)) next = [EXECUTE, 'E'];
      else if (lightP && !cur && P.sprinting && !(now < chainUntil)) next = [LEAP, 'J'];
      else if (lightP) { const i = (now < chainUntil || (cur && cur.kind === 'L')) ? chain : 0; next = [set.light[Math.min(i, set.light.length - 1)], 'L', i]; }
      else { const lightsSoFar = (now < chainUntil || (cur && cur.kind === 'L')) ? chain : 0; next = lightsSoFar >= 2 ? [set.special, 'P'] : [set.heavy, 'H']; }
      if (!cur && !(P.rollT > 0)) begin(next);
      else if (cur && cur.t > cur.dur * 0.35) queued = next;
    }
    if (cur) {
      const m = cur.m; cur.t += dt;
      P.attackT = 1 - cur.t / cur.dur;
      // step / lunge forward during the wind-up and strike
      const ph = cur.t / cur.dur;
      if (cur.lungeLeft > 0 && ph < m.hit + 0.08) { const step = Math.min(cur.lungeLeft, (m.lunge / Math.max(0.05, m.hit * cur.dur)) * dt * (m.lunge > 1.5 ? 1.4 : 1)); cur.lungeLeft -= step;
        const p = { x: P.pos.x + Math.sin(P.rot) * step, z: P.pos.z + Math.cos(P.rot) * step }; collide(p, P.radius || 0.4, P.pos.y); P.pos.x = p.x; P.pos.z = p.z; }
      if (!cur.hit && ph >= m.hit) { cur.hit = true; landHits(); }
      if (cur.t >= cur.dur) {
        const done = cur; cur = null;
        if (done.kind === 'L') { chain = done.chainIdx + 1; if (chain >= set.light.length) chain = 0; chainUntil = now + 0.5; }
        else { chain = 0; chainUntil = 0; }
        if (queued) { const q = queued; queued = null; if (q[1] === 'L') q[2] = chain; begin(q); }
        else P.attackT = 0;
      }
    }
    function begin([m, kind, idx]) {
      if (kind === 'L' && idx !== undefined) m = set.light[Math.min(idx, set.light.length - 1)];
      const cost = m === EXECUTE ? 4 : m.heavy ? 14 : m.spin ? 10 : m === SHOVE ? 6 : 3;
      if (st.stamina < cost * 0.5) { popText('Too tired'); return; }
      st.stamina = Math.max(0, st.stamina - cost);
      if (kind === 'C') cur = null;
      start(m, kind); cur.chainIdx = idx ?? 0; if (kind === 'C') cur.crit = 1.5;
    }
  }
};
export { SETS };
