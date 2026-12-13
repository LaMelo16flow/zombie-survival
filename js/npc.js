import { wear, isReal } from './vrm.js';
import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { heightAt, collide, wallBetween } from './world.js';
import { makeHuman, animateHuman, giveWeapon, setMood } from './characters.js';
import { zombies, hitZombie } from './zombies.js';
import { burst } from './effects.js';
import { settleY, seats } from './interiors.js';
import { act } from './acting.js';

// Human characters that are not the player: faction guards, leaders, wandering survivors, your members.
export const npcs = [];

const FIRST = ['Ada', 'Bram', 'Cleo', 'Dimitri', 'Esi', 'Felix', 'Grace', 'Hugo', 'Ines', 'Jonah', 'Kofi', 'Lena', 'Malik', 'Nadia', 'Omar', 'Paz', 'Quinn', 'Rosa', 'Samuel', 'Tara', 'Uche', 'Vera', 'Wes', 'Yara', 'Zane', 'Amara', 'Boris', 'Chidi', 'Diane', 'Eko'];
export const randomName = () => FIRST[Math.floor(Math.random() * FIRST.length)];
const SKINS = [0x8d5a3b, 0xc68e62, 0x5c3a24, 0xe0b48f, 0x7a4b30, 0xa66f48];
// names that read as a woman's / a man's, so a person's body matches their name (Paz and Quinn go either way)
const SHE = new Set(['Ada', 'Cleo', 'Esi', 'Grace', 'Ines', 'Lena', 'Nadia', 'Rosa', 'Tara', 'Vera', 'Yara', 'Amara', 'Diane']);
const HE = new Set(['Bram', 'Dimitri', 'Felix', 'Hugo', 'Jonah', 'Kofi', 'Malik', 'Omar', 'Samuel', 'Uche', 'Wes', 'Zane', 'Boris', 'Chidi', 'Eko']);
// Realistic people, by group: Greyhaven and wanderers are ordinary survivors in worn clothes, the Ash Walkers wear dark
// scavenged gear, the Iron Order is military. (Cast models: Elias 09, Mara f-04, Ted 13, Imani medical, Jun male-01 are left out.)
const CIV = { m: ['rb-male-adult-02', 'rb-male-adult-04', 'rb-male-adult-05', 'rb-male-adult-06', 'rb-male-adult-07', 'rb-male-adult-12', 'rb-male-adult-17', 'rb-male-adult-20'],
  f: ['rb-female-adult-01', 'rb-female-adult-03', 'rb-female-adult-07', 'rb-female-adult-08', 'rb-female-adult-11', 'rb-female-adult-12', 'rb-female-adult-14', 'rb-female-adult-15', 'rb-female-adult-17'] };
const MIL = { m: ['rb-military-male-01'], f: ['rb-military-female-01'] };
const REAL_LOOK = {
  haven:  { set: CIV, tops: ['#6a6656', '#5a6470', '#7a6a58', '#4e5a4a', '#8a7e6a', null], bottoms: ['#3a3a36', '#4a4436', '#2e3440', null], dirt: [0.3, 0.6] },
  wolves: { set: CIV, tops: ['#1c1a1a', '#2a2220', '#3a1c18', '#24261e', '#2e2a26'], bottoms: ['#161618', '#262420', '#1e1c1a'], shoes: ['#141414', '#2a2018'], dirt: [0.65, 0.95] },
  order:  { set: MIL, dirt: [0.15, 0.35] },
  none:   { set: CIV, tops: ['#7a7060', '#5e6a72', '#6e5e52', '#5a5a4e', null, null], bottoms: ['#3e3c38', '#2e3440', null], dirt: [0.4, 0.8] }
};
function realLook(opts, build) {
  const L = REAL_LOOK[opts.faction] || REAL_LOOK.none, pick = a => a && a[Math.floor(Math.random() * a.length)];
  const colors = {}; for (const k of ['tops', 'bottoms', 'shoes']) { const c = pick(L[k]); if (c) colors[{ tops: 'top', bottoms: 'bottom', shoes: 'shoes' }[k]] = c; }
  return { person: pick(L.set[build]), style: { colors, marks: { dirt: L.dirt[0] + Math.random() * (L.dirt[1] - L.dirt[0]) } } };
}

const tracerMat = new THREE.LineBasicMaterial({ color: 0xffd27a });
function tracer(a, b) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, tracerMat); G.scene.add(l);
  setTimeout(() => { G.scene.remove(l); g.dispose(); }, 70);
}

// opts: { name, faction, role: 'guard'|'leader'|'wanderer'|'member', weapon, shirt, x, z, hp, data }
// v0.47: each faction dresses its own way; everyone gets an age, a build, maybe a beard
const FACTION_LOOK = {
  haven:  { shirts: [0x4a7a6a, 0x5a8f5a, 0x3f6f7a, 0x6b8a4a], outfits: ['jacket', 'vest', 'hoodie'], head: () => Math.random() < 0.4 ? 'beanie' : 'none', hatColor: [0x3a6a5a, 0xc0a060] },
  wolves: { shirts: [0x2a2622, 0x3a2a20, 0x222428, 0x4a3426], outfits: ['jacket', 'jacket', 'vest'], head: () => Math.random() < 0.3 ? 'cap' : 'none', hatColor: [0x2a2622], band: 0xc0392b },
  order:  { shirts: [0x4a5040, 0x3e4436, 0x55553e], outfits: ['vest', 'jacket'], head: () => Math.random() < 0.7 ? 'helmet' : 'cap', hatColor: [0x3a3f30, 0x4a4a3a] }   // the Iron Order: soldiers
};
const GREYS = [0xc8c4bc, 0xe8e4e0, 0x9a968e];
export function npcVariety(opts, build) {
  const rp = a => a[Math.floor(Math.random() * a.length)], v = {};
  v.age = opts.age ?? (Math.random() < 0.15 ? 'old' : Math.random() < 0.12 ? 'young' : 'adult');
  v.body = opts.body ?? (Math.random() < 0.18 ? 'heavy' : 'normal');
  v.beard = opts.beard ?? (build === 'm' && v.age !== 'young' && Math.random() < 0.5 ? rp(['stubble', 'stubble', 'full', 'goatee', 'mustache']) : 'none');
  if (v.age === 'old' && opts.hair === undefined) v.hair = rp(GREYS);
  if (!opts.hairStyle) v.hairStyle = build === 'f' ? rp(['long', 'ponytail', 'bun', 'curly', 'short', 'afro', 'braids']) : rp(['short', 'spiky', 'curly', 'buzz', 'afro', 'mohawk', v.age === 'old' ? 'bald' : 'short']);
  return v;
}
// survivors and crew sit down by a fire in the evening when nothing is going on
function sitting(n, dt) {
  const h = G.save.world.hour, evening = h >= 19 || h < 6;
  if (!evening || n.speed > 0.05 || n.attackT > 0 || (n.role !== 'wanderer' && !(n.role === 'member' && n.mode !== 'follow'))) { n.sitT = 0; return false; }
  n.sitT = (n.sitT || 0) + dt;
  return n.sitT > 0.5 && (n.sitsAt ??= Math.random() < 0.6);
}
export function spawnNPC(opts) {
  const rp = a => a[Math.floor(Math.random() * a.length)], r = opts.role;
  const FL = opts.faction && r !== 'member' ? FACTION_LOOK[opts.faction] : null;
  if (FL) { opts = { ...opts, shirt: opts.shirt && r === 'leader' ? opts.shirt : rp(FL.shirts), outfit: opts.outfit ?? (r === 'leader' ? 'coat' : rp(FL.outfits)) };
    if (!opts.headwear && r !== 'leader') { opts.headwear = FL.head(); opts.hatColor = rp(FL.hatColor); } if (FL.band) opts.hat = FL.band; }
  const roleOutfit = r === 'leader' ? 'coat' : (r === 'guard' || r === 'sentry') ? rp(['vest', 'vest', 'jacket']) : r === 'raider' ? rp(['hoodie', 'jacket', 'vest']) : rp(['jacket', 'hoodie', 'tee', 'vest', 'coat']);
  const roleHead = (r === 'guard' || r === 'sentry') && Math.random() < 0.45 ? 'helmet' : r === 'raider' && Math.random() < 0.5 ? rp(['beanie', 'cap']) : 'none';
  const look = { skin: opts.skin ?? SKINS[Math.floor(Math.random() * SKINS.length)], shirt: opts.shirt ?? 0x777766, pants: opts.pants ?? rp([0x2a2c30, 0x2f3e55, 0x4a4035, 0x3a4a3a]), hat: opts.hat,
    outfit: opts.outfit ?? roleOutfit, headwear: opts.headwear ?? (opts.hat ? 'none' : roleHead), build: opts.build ?? (SHE.has(opts.name) ? 'f' : HE.has(opts.name) ? 'm' : Math.random() < 0.4 ? 'f' : 'm'), shoes: opts.shoes ?? rp([0x2a2a30, 0x3a3030, 0x5a4a3a, 0xe8e4e0]) };
  Object.assign(look, npcVariety(opts, look.build));
  if (opts.hatColor !== undefined) look.hatColor = opts.hatColor;
  if (opts.hairStyle) look.hairStyle = opts.hairStyle;
  if (opts.hair !== undefined) look.hair = opts.hair;
  const mesh = makeHuman(look);
  mesh.position.set(opts.x, heightAt(opts.x, opts.z), opts.z);
  G.scene.add(mesh);
  if (opts.weapon) giveWeapon(mesh, opts.weapon);
  if (isReal()) {   // stay hidden until the realistic body has loaded, so nobody pops from the simple body into the real one
    const R = realLook(opts, look.build === 'f' ? 'f' : 'm'); mesh.visible = false; mesh.userData.loading = true;
    const show = () => { mesh.visible = true; mesh.userData.loading = false; };
    wear(mesh, opts.real || R.person, null, opts.realStyle || (opts.real ? null : R.style)).then(show, e => { console.warn('real model', e); show(); }); setTimeout(show, 12000);
  }
  const n = Object.assign({ hp: opts.hp || 80, maxHp: opts.hp || 80, rot: Math.random() * 6, cd: 0, attackT: 0, speed: 0, home: { x: opts.x, z: opts.z }, alive: true, wanderT: 0, stagger: 0, lastHit: -99, healCd: 0 }, opts, { mesh, pos: mesh.position });
  n.hurt = (dmg, from) => {
    if (!n.alive) return;
    // dodge: trained fighters sidestep some hits (members best, wanderers worst)
    const dodge = { member: 0.3, escort: 0.2, guard: 0.25, leader: 0.35, raider: 0.2, wanderer: 0.12 }[n.role] ?? 0.15;
    if (Math.random() < dodge && n.stagger <= 0) {
      const side = (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
      n.slide = { x: Math.sin(n.rot + side) * 5, z: Math.cos(n.rot + side) * 5, t: 0.22 }; n.dodged = (n.dodged || 0) + 1; return;
    }
    n.hp -= dmg; n.lastHit = G.time; n.stagger = 0.18;
    burst(n.pos.x, n.pos.y + 1.2, n.pos.z, 0x9a1018, 4, 3);
    if (n.hp <= 0) { n.alive = false; n.deadT = 0; G.emit('npcDied', n); }
  };
  npcs.push(n);
  return n;
}

export function removeNPC(n) { G.scene.remove(n.mesh); const i = npcs.indexOf(n); if (i >= 0) npcs.splice(i, 1); }

// Is this NPC hostile to the player right now?
export const isHostile = n => n.forceHostile || (n.faction && G.relation && G.relation(n.faction) === 'hostile');

function nearestZombie(n, range) {
  let best = null, bd = range;
  for (const z of zombies) if (z.alive) { const d = Math.hypot(z.pos.x - n.pos.x, z.pos.z - n.pos.z); if (d < bd) { bd = d; best = z; } }
  return best ? { z: best, d: bd } : null;
}

// What is dangerous around this person? Zombies and attacking animals.
function threats(n, range) {
  let near = null, nd = range, count = 0, cx = 0, cz = 0;
  const ign = n.ign || (n.ign = new Map()), now = G.time || 0;
  const add = (t, w = 1) => { const d = Math.hypot(t.pos.x - n.pos.x, t.pos.z - n.pos.z); if (d > range || (ign.get(t) || 0) > now) return; count += w; cx += t.pos.x; cz += t.pos.z; if (d < nd) { nd = d; near = t; } };
  for (const z of zombies) if (z.alive) add(z, z.k.scale ? 2 : 1);
  for (const a of G.animalList?.() || []) if (a.alive && a.state === 'attack') add(a);
  // one behind a wall or a fence can't be reached from here: leave it be for a few seconds (houses and yards in town)
  if (near && nd > 2.2 && wallBetween(n.pos.x, n.pos.z, near.pos.x, near.pos.z, n.pos.y + 0.5)) { ign.set(near, now + 4); return null; }
  return near ? { t: near, d: nd, count, cx: cx / Math.max(1, count), cz: cz / Math.max(1, count) } : null;
}
// Somewhere safe to run to: the player for your people, home for everyone else, a faction camp for wanderers.
function safeSpot(n) {
  if (n.role === 'member' || n.role === 'escort') return G.player.pos;
  if (n.role === 'wanderer' && G.safePlaces) { let best = null, bd = 1e9; for (const p of G.safePlaces()) { const d = Math.hypot(p.x - n.pos.x, p.z - n.pos.z); if (d < bd) { bd = d; best = p; } } if (best && bd < 160) return best; }
  return n.home;
}
const isRanged = n => n.weapon === 'pistol' || n.weapon === 'rifle' || n.weapon === 'shotgun' || n.weapon === 'crossbow';
function flee(n, th, dt, speed = 6.5) {
  // run away from the middle of the danger, leaning toward somewhere safe
  const s = safeSpot(n);
  let ax = n.pos.x - th.cx, az = n.pos.z - th.cz; const al = Math.hypot(ax, az) || 1;
  let bx = s.x - n.pos.x, bz = s.z - n.pos.z; const bl = Math.hypot(bx, bz) || 1;
  const k = bl > 6 && (ax * bx + az * bz) / (al * bl) > -0.2 ? 0.5 : 0;   // only head for safety if it isn't through the danger
  moveToward(n, n.pos.x + ax / al * (1 - k) + bx / bl * k, n.pos.z + az / al * (1 - k) + bz / bl * k, speed, dt);
}

function attack(n, target, d, isPlayer) {
  const ranged = isRanged(n);
  const range = ranged ? (n.range || 18) : 1.9 + (target.k?.scale ? 0.6 : 0);
  if (d > range) return false;
  n.cd -= 0;
  if (n.cd > 0) return true;
  n.cd = ranged ? 1.3 : 0.9; n.attackT = 1;
  const dmg = (ranged ? (n.weapon === 'rifle' ? 34 : 18) : 14) * (n.dmgMul || 1);
  if (ranged) tracer(new THREE.Vector3(n.pos.x, n.pos.y + 1.4, n.pos.z), new THREE.Vector3(target.pos.x, target.pos.y + 1.2, target.pos.z));
  if (isPlayer) G.player.hurt(dmg * 0.6, 'raider', n);
  else if (target.onHit) target.onHit(dmg);                                  // animals (they also carry a .k, so check them first)
  else if (target.k && target.mesh) hitZombie(target, dmg, n.pos.x, n.pos.z, 3);
  else target.hurt?.(dmg);
  return true;
}

function moveToward(n, x, z, speed, dt) {
  const a = Math.atan2(x - n.pos.x, z - n.pos.z);
  let r = a - n.rot; r = Math.atan2(Math.sin(r), Math.cos(r)); n.rot += r * Math.min(1, dt * 8);
  n.pos.x += Math.sin(n.rot) * speed * dt; n.pos.z += Math.cos(n.rot) * speed * dt;
  n.speed = speed / 8;
}

// v0.48: what NPCs do when nothing is going on — stroll around their spot, work (hammer, dig, carry), sit on a
// sofa, bed or bench nearby, or just stand and look around. Leaders mostly stay put; quest givers keep close to home.
function freeSeat(n, r) {
  let best = null, bd = r;
  for (const st of seats) { if (st.by && st.by !== n) continue; const d = Math.hypot(st.x - n.home.x, st.z - n.home.z); if (d < bd) { bd = d; best = st; } }
  return best;
}
// v0.49: guards walk a fixed beat (four points around their post), stopping to look out at each one
function patrol(n, dt) {
  if (!n.beat || Math.hypot(n.home.x - n.beatHome.x, n.home.z - n.beatHome.z) > 1) { n.beatHome = { ...n.home }; const a0 = Math.random() * 6.28; n.beat = [0, 1, 2, 3].map(i => ({ x: n.home.x + Math.sin(a0 + i * 1.57) * 6, z: n.home.z + Math.cos(a0 + i * 1.57) * 6 })); n.beatI = 0; n.wait = 0; }
  if (n.wait > 0) { n.wait -= dt; n.rot += Math.sin(n.wait * 1.3) * dt * 0.8; return; }
  const p = n.beat[n.beatI], d = Math.hypot(p.x - n.pos.x, p.z - n.pos.z);
  if (d > 0.7) moveToward(n, p.x, p.z, 1.5, dt); else { n.beatI = (n.beatI + 1) % 4; n.wait = 2 + Math.random() * 2; }
}
function standUp(n) { if (n.seat) { n.seat.by = null; n.seat = null; } }
function routine(n, dt) {
  if (n.role === 'guard') return patrol(n, dt);
  const T = n.task;
  if (!T || (T.t -= dt) <= 0) {
    standUp(n);
    const leader = n.role === 'leader', roam = n.role === 'escort' ? 4 : n.role === 'guard' ? 12 : 9, r = Math.random();
    const seat = !leader && r < 0.35 ? freeSeat(n, 24) : null;
    if (seat) { n.task = { kind: 'sit', seat, t: 12 + Math.random() * 18 }; }
    else if (!leader && r < 0.55) { const a = Math.random() * 6.28, d = 2 + Math.random() * roam; n.task = { kind: 'walk', x: n.home.x + Math.sin(a) * d, z: n.home.z + Math.cos(a) * d, t: 12 }; }
    else if (!leader && !n.weapon && r < 0.75) n.task = { kind: 'work', t: 6 + Math.random() * 8, rot: Math.random() * 6.28 };
    else n.task = { kind: 'idle', t: 3 + Math.random() * 6 };
    return;
  }
  if (T.kind === 'walk') { const d = Math.hypot(T.x - n.pos.x, T.z - n.pos.z); if (d > 0.6) moveToward(n, T.x, T.z, 1.7, dt); else T.t = Math.min(T.t, 0.5); }
  else if (T.kind === 'work') { n.rot += Math.atan2(Math.sin(T.rot - n.rot), Math.cos(T.rot - n.rot)) * Math.min(1, dt * 4); n.working = true; }
  else if (T.kind === 'sit') {
    const st = T.seat, d = Math.hypot(st.x - n.pos.x, st.z - n.pos.z);
    if (st.by && st.by !== n) { T.t = 0; return; }
    if (d > 1.6 && !n.seat) moveToward(n, st.x + Math.sin(st.rot) * 0.9, st.z + Math.cos(st.rot) * 0.9, 1.8, dt);
    else { st.by = n; n.seat = st; }
  }
}

export const npcSystem = {
  update(dt) {
    const P = G.player;
    for (let i = npcs.length - 1; i >= 0; i--) {
      const n = npcs[i];
      if (!n.alive) {
        n.deadT += dt; n.mesh.rotation.x = Math.max(-Math.PI / 2, -n.deadT * 5);
        if (n.deadT > 10) removeNPC(n);
        continue;
      }
      if (n.cine) { act(n, dt); continue; }   // acting in a cut-scene (js/acting.js)
      const dP = Math.hypot(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
      if (dP > 220 && n.role !== 'member' && !(n.role === 'escort' && n.mode === 'follow')) { n.mesh.visible = false; continue; }   // sleep far away
      n.mesh.visible = true;
      n.cd -= dt; n.attackT = Math.max(0, n.attackT - dt * 3); n.speed = 0; n.stagger -= dt; n.healCd -= dt;
      if (n.slide) { n.pos.x += n.slide.x * dt; n.pos.z += n.slide.z * dt; if ((n.slide.t -= dt) <= 0) n.slide = null; }
      const follower = (n.role === 'member' || n.role === 'escort') && n.mode === 'follow';
      if (n.cornered && dP < 25) n.cornered = false;   // v0.49 rescue: they hold out until you get there
      const th = n.cornered ? null : threats(n, n.role === 'wanderer' ? 14 : 18);
      const hpF = n.hp / n.maxHp;
      // patch themselves up when it's quiet (or a quick bandage in a fight if badly hurt)
      if (hpF < 1 && G.time - n.lastHit > 5 && (!th || th.d > 14)) n.hp = Math.min(n.maxHp, n.hp + dt * 4);
      if (hpF < 0.3 && n.healCd <= 0 && (!th || th.d > 5) && n.role !== 'wanderer') { n.healCd = 25; n.hp = Math.min(n.maxHp, n.hp + n.maxHp * 0.35); burst(n.pos.x, n.pos.y + 1.3, n.pos.z, 0x7ad35a, 6, 2, 0.1); }
      const panic = th && (hpF < (n.nerve ?? 0.35) || th.count >= (isRanged(n) ? 9 : 7) || (n.role === 'wanderer' && (!n.weapon || hpF < 0.7 || th.count > 2)));

      if (n.role === 'sentry') {
        // lookout on a watchtower: stays up there, shoots zombies (and the player, if the faction is hostile)
        const z = threats(n, n.range || 34);
        const enemy = isHostile(n) && dP < 34 && !G.dead ? { t: P, d: dP, isP: true } : z ? { t: z.t, d: z.d } : null;
        if (enemy) { n.rot = Math.atan2(enemy.t.pos.x - n.pos.x, enemy.t.pos.z - n.pos.z); if (n.cd <= 0) attack(n, enemy.t, enemy.d, enemy.isP); }
        else { n.wanderT -= dt; if (n.wanderT < 0) { n.wanderT = 2 + Math.random() * 3; n.lookA = (Math.random() - 0.5) * 2.4; } n.rot += Math.atan2(Math.sin((n.lookA || 0) - n.rot), Math.cos((n.lookA || 0) - n.rot)) * Math.min(1, dt * 2); }
        n.pos.set(n.perch.x, n.perch.y, n.perch.z); n.mesh.rotation.y = n.rot;
        if (dP < 90) setMood(n.mesh, isHostile(n) ? 'angry' : n.hp < n.maxHp * 0.35 ? 'scared' : null);
        if (dP < 90) animateHuman(n.mesh, dt, 0, { aim: !!enemy, weapon: n.weapon, stagger: n.stagger > 0 ? n.stagger : 0, npc: true });
        continue;
      }
      if (n.stagger > 0) { /* flinch: lose a moment */ }
      else if (isHostile(n) && dP < (n.role === 'raider' ? 150 : 26) && !G.dead && !(th && th.d < 3)) {
        if (hpF < 0.25 && n.role !== 'leader') flee(n, { cx: P.pos.x, cz: P.pos.z }, dt, 6);
        else if (!attack(n, P, dP, true)) moveToward(n, P.pos.x, P.pos.z, 4.2, dt);
        else n.rot = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
      } else if (th && panic && n.role !== 'leader') {
        flee(n, th, dt, follower ? 7 : 6.5);                        // too many, too hurt, or unarmed: get out
        if (th.d < 2 && n.weapon && n.cd <= 0) attack(n, th.t, th.d); // cornered: swing on the way out
      } else if (th && (th.d < (n.role === 'wanderer' ? 6 : 16) || follower)) {
        const face = Math.atan2(th.t.pos.x - n.pos.x, th.t.pos.z - n.pos.z);
        if (isRanged(n) && th.d < 5) { flee(n, th, dt, 4.5); if (n.cd <= 0) { n.rot = face; attack(n, th.t, th.d); } }   // keep distance, shoot
        else if (attack(n, th.t, th.d)) { n.rot = face; if (!isRanged(n) && n.cd > 0.6) moveToward(n, n.pos.x - Math.sin(face), n.pos.z - Math.cos(face), 2.5, dt); }   // hit and step back
        else if (follower && dP > 14) moveToward(n, P.pos.x, P.pos.z, 7, dt);                   // don't chase too far from you
        else moveToward(n, th.t.pos.x, th.t.pos.z, 4.5, dt);
      } else if (follower) {
        if (dP > 3.5) moveToward(n, P.pos.x, P.pos.z, dP > 12 ? 8.5 : (P.sprinting ? 8 : 4.6), dt);
      } else if (n.route && n.route.i < n.route.pts.length) {
        // walking a route (story escorts): waits and looks back when you fall behind
        if (n.route.wait?.(n, dP)) { const a = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z); n.rot += Math.atan2(Math.sin(a - n.rot), Math.cos(a - n.rot)) * Math.min(1, dt * 4); }
        else { const w = n.route.pts[n.route.i]; moveToward(n, w.x, w.z, n.route.speed || 4.2, dt); if (Math.hypot(w.x - n.pos.x, w.z - n.pos.z) < 1.2) n.route.i++;
          // caught on a fence post or a car: after a couple of seconds without getting anywhere, find the way again
          const rs = n.rstuck || (n.rstuck = { x: n.pos.x, z: n.pos.z, t: 0 }); rs.t += dt;
          if (rs.t > 2.5) { if (Math.hypot(n.pos.x - rs.x, n.pos.z - rs.z) < 0.8) { n.route = null; n.stuckReroutes = (n.stuckReroutes || 0) + 1; } rs.x = n.pos.x; rs.z = n.pos.z; rs.t = 0; } }
        n.home = { x: n.pos.x, z: n.pos.z };
      } else {
        // idle near home, face player when close
        const dh = Math.hypot(n.home.x - n.pos.x, n.home.z - n.pos.z);
        if (dh > (n.role === 'escort' ? 7 : n.role === 'guard' ? 10 : 16)) { standUp(n); n.task = null; moveToward(n, n.home.x, n.home.z, 3, dt); }
        else if (dP < 6) { const a = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z); n.rot += Math.atan2(Math.sin(a - n.rot), Math.cos(a - n.rot)) * Math.min(1, dt * 4); }
        else routine(n, dt);
      }
      if (follower && dP > 60) { n.pos.x = P.pos.x - 2; n.pos.z = P.pos.z - 2; }   // catch up
      if (n.seat && n.task?.kind === 'sit' && !th && !follower) { n.pos.set(n.seat.x, n.seat.y, n.seat.z); n.rot = n.seat.rot; n.speed = 0; }
      else { if (n.seat) standUp(n); collide(n.pos, 0.4); settleY(n.pos, dt); }
      n.mesh.rotation.y = n.rot;
      if (dP < 90) setMood(n.mesh, isHostile(n) ? 'angry' : (n.hp < n.maxHp * 0.35 || n.fleeing) ? 'scared' : null);
      if (dP < 90) animateHuman(n.mesh, dt, n.speed, { attack: isRanged(n) ? 0 : n.attackT, aim: isRanged(n) && (n.attackT > 0 || n.cd > 0), stagger: n.stagger > 0 ? n.stagger : 0, weapon: n.weapon, npc: true, sit: !!n.seat || sitting(n, dt), work: n.working && n.speed < 0.05 ? 1 : 0 });
      n.working = false;
      if (n.role === 'member') { const m = n.data; m.x = n.pos.x; m.z = n.pos.z; m.hp = n.hp; }
    }
  }
};
