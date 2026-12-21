import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { isIso, aimYaw, usesMouse } from './iso.js';
import { pressed, down, addTouchButton } from './input.js';
import { heightAt, collide, HALF, blockedAt, WATER, solidAt, wallBetween } from './world.js';
import { makeHuman, animateHuman, giveWeapon } from './characters.js';
import { wear, isReal, ZOMBIES } from './vrm.js';
import { isNight } from './daynight.js';
import { toast, damageNumber } from './ui.js';
import { burst, impact, shockwave, decal, puff, wallDecal } from './effects.js';
import { sfx } from './audio.js';
import { MELEE, GUNS, upgLevel, upgDmg } from './items.js';
import { settleY } from './interiors.js';
import { diff } from './difficulty.js';
import { addInteractable, removeInteractable } from './interact.js';

// Zombie kinds. Multipliers can be changed by story decisions (G.save.world.mods).
const KINDS = {
  walker: { hp: 40, speed: 1.6, chase: 3.4, dmg: 9, shirts: [0x5a6b8a, 0x8a5a4a, 0x6b7a4a, 0x7a6a8a], skin: 0x9aab8a },
  runner: { hp: 28, speed: 2.2, chase: 6.6, dmg: 7, shirts: [0x8a3b3b, 0xb0a070, 0x4a6a8a, 0x5a5a5a], skin: 0xa3b392, thin: true },
  brute:  { hp: 140, speed: 1.2, chase: 2.9, dmg: 22, shirts: [0x3a3a3a, 0x4a3a2a, 0x2a3a4a, 0x553333], skin: 0x7d8f6a, scale: 1.35 },
  // special zombies
  screamer: { hp: 30, speed: 1.4, chase: 3.2, dmg: 4, shirts: [0xe8e4e0, 0xd8d2c4, 0xc4bfb4, 0xe0dccf], skin: 0xc9d4c0, thin: true, look: { hairStyle: 'long', hair: 0xf0f0f0 }, special: 'scream' },
  exploder: { hp: 50, speed: 1.0, chase: 2.7, dmg: 0, shirts: [0x6b8a3a, 0x7a9a3a, 0x5a7a2a, 0x6a8a4a], skin: 0x8fbf5a, fat: true, look: { hairStyle: 'buzz' }, special: 'explode' },
  armored:  { hp: 120, speed: 1.3, chase: 3.0, dmg: 14, shirts: [0x2a3550, 0x252f45, 0x2a3550, 0x303a55], skin: 0x8a9a7a, look: { hairStyle: 'buzz', outfit: 'vest', headwear: 'helmet', hatColor: 0x2a3040, vest: 0x2a3550 }, armored: true },
  frozen:   { hp: 70, speed: 1.1, chase: 2.8, dmg: 12, shirts: [0xdfe9f4, 0xb8c8d8, 0xc4d4e0, 0xa8bccc], skin: 0xb8d4e8, look: { hairStyle: 'short', hair: 0xf4f8fc } },
  drowned:  { hp: 45, speed: 1.5, chase: 3.6, dmg: 10, shirts: [0x3a5a4a, 0x2a4a5a, 0x4a5a3a, 0x3a4a4a], skin: 0x6a9a8a, look: { hairStyle: 'long', hair: 0x2a3a2a } },
  inmate:   { hp: 45, speed: 1.6, chase: 3.5, dmg: 10, shirts: [0xe0702a, 0xd8662a, 0xe87a30, 0xcf6228], skin: 0x9aab8a, look: { pants: 0xe0702a, outfit: 'tee', hairStyle: 'buzz' } },
  spitter:  { hp: 35, speed: 1.2, chase: 2.6, dmg: 6, shirts: [0x8a8a3a, 0x6a7a2a, 0x9a8a4a, 0x7a6a3a], skin: 0xb5c95a, thin: true, look: { hairStyle: 'buzz', hair: 0x3a3a1a }, special: 'spit' },
  // THE LAST BREATH: Watchers stand off and follow you, then strike when you're hurt or busy fighting
  watcher:  { hp: 60, speed: 1.4, chase: 6.4, dmg: 14, shirts: [0x2a2622, 0x3a3430, 0x2e2a28, 0x24201e], skin: 0x5a4030, thin: true, special: 'watch' },
  crawler:  { hp: 25, speed: 0.9, chase: 2.4, dmg: 8, shirts: [0x5a4a3a, 0x4a4a4a, 0x6a5a4a, 0x3a3a3a], skin: 0x8a9a7a, crawl: true }
};
export { KINDS };

export const zombies = [];
const tmpV = new THREE.Vector3();
const SHIELD_MAT = new THREE.MeshToonMaterial({ color: 0x3a4250 }), SHIELD_WIN = new THREE.MeshToonMaterial({ color: 0x9fc4dc });
const SAC_MAT = new THREE.MeshBasicMaterial({ color: 0xb6ff3a }), SPIT_MAT = new THREE.MeshBasicMaterial({ color: 0x9cff2a });
let flashLight;

export function nearbyZombies(x, z, r) { return zombies.filter(zb => zb.alive && Math.hypot(zb.pos.x - x, zb.pos.z - z) < r); }

export function spawnZombie(x, z, kind, extra = {}) {
  const k = extra.k || KINDS[kind];
  const v = Math.floor(Math.random() * 4);   // 4 looks per kind, geometry shared between same looks
  const mesh = makeHuman({ zombie: true, skin: k.skin, shirt: k.shirts[v], pants: [0x3a3530, 0x2f3a4a, 0x4a4035, 0x302a35][v],
    hair: [0x2a2622, 0x5a4a3a, 0x8a8a7a, 0x3a2a20][v], hairStyle: ['short', 'long', 'buzz', 'spiky'][v], outfit: ['tee', 'jacket', 'hoodie', 'coat'][v], build: v === 1 ? 'f' : 'm', ...(k.look || {}), cacheKey: extra.k ? null : kind + v });
  if (isReal()) wear(mesh, ZOMBIES[v], 'burned').catch(e => console.warn('real model', e));
  if (k.armored) {   // riot shield on the left arm: blocks light hits from the front
    const sh = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.06), SHIELD_MAT), win = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.07), SHIELD_WIN);
    win.position.y = 0.26; sh.add(body, win); sh.position.set(0.02, -0.2, 0.12); sh.rotation.x = -Math.PI / 2 + 0.25; mesh.userData.parts.foreL.add(sh); mesh.userData.shield = sh;
  }
  if (k.special === 'spit') {   // a swollen, glowing throat sac
    const sac = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), SAC_MAT); sac.scale.set(1.2, 0.9, 1); sac.position.set(0, -0.2, 0.12); mesh.userData.parts.head.add(sac); mesh.userData.sac = sac;
  }
  if (k.scale) mesh.scale.setScalar(k.scale);
  if (k.thin) mesh.scale.set(0.88, 1.02, 0.88);
  if (k.fat) mesh.scale.set(1.45, 1.05, 1.45);
  mesh.position.set(x, heightAt(x, z), z);
  G.scene.add(mesh);
  const mods = G.save.world.mods;
  const zb = { mesh, pos: mesh.position, kind, k, hp: k.hp * (mods.zHp || 1) * diff('zHp'), maxHp: k.hp * diff('zHp'), alive: true, state: 'wander',
    rot: Math.random() * 6.28, wanderT: 0, atkCd: 0, atkAnim: 0, hitFlash: 0, deadT: 0, kx: 0, kz: 0, guard: k.armored ? 70 : 0 };
  Object.assign(zb, extra);
  zombies.push(zb);
  return zb;
}

// Explosion (exploders, bosses): hurts everyone nearby
export function explode(x, y, z, radius, dmg, color = 0x8fbf5a) {
  burst(x, y + 1, z, color, 26, 7, 0.2); burst(x, y + 0.5, z, 0xffc94a, 14, 5, 0.16); impact(x, y + 1, z, 0xffe680, 2.4);
  sfx.gun('rifle'); G.shake = Math.min(0.6, (G.shake || 0) + 0.4);
  const P = G.player;
  const dp = Math.hypot(P.pos.x - x, P.pos.z - z);
  if (dp < radius && !G.dead) P.hurt(dmg * (1 - dp / radius * 0.6), 'explosion');
  for (const o of zombies) if (o.alive && !o.boss) { const d = Math.hypot(o.pos.x - x, o.pos.z - z); if (d < radius) hitZombie(o, dmg * 1.5, x, z, 8); }
  G.emit('explosion', { x, z, radius, dmg });
}

// Spawn points can be placed by the world (hordes near towns, etc.)
export function spawnGroup(x, z, n, kinds = ['walker']) {
  for (let i = 0; i < n; i++) spawnZombie(x + (Math.random() - 0.5) * 12, z + (Math.random() - 0.5) * 12, kinds[Math.floor(Math.random() * kinds.length)]);
}

function maxZombies() {
  const mods = G.save.world.mods;
  return Math.round((isNight() ? 45 : 24) * (mods.density || 1) * diff('density') * (1 + (G.regionFx?.city || 0) * 0.6) * (G.calmStart?.() ? 0.4 : 1));
}

function pickKind(x = 0, z = 0) {
  const r = Math.random(), d = G.save.world.day, b = G.biomeAt ? G.biomeAt(x, z) : {};
  if (G.calmStart?.()) return r < 0.15 ? 'crawler' : 'walker';   // the first day, before your first fight: only the slow ones
  if (b.snow > 0.5 && r < 0.55) return 'frozen';
  if (b.swamp > 0.5 && r < 0.55) return r < 0.12 && d >= 2 ? 'spitter' : 'drowned';
  if (b.city > 0.5 && r < 0.12 && d >= 3) return Math.random() < 0.5 ? 'screamer' : 'armored';
  if (r > 0.96 - Math.min(0.04, 0.01 * d) * (b.city > 0.5 ? 2 : 1)) return 'watcher';
  if (r < Math.min(0.05, 0.012 * d)) return 'screamer';
  if (r < Math.min(0.1, 0.025 * d)) return 'exploder';
  if (r < Math.min(0.15, 0.03 * d) && d >= 2) return 'armored';
  if (r < Math.min(0.17, 0.15 + 0.008 * d) && d >= 2) return 'spitter';
  if (r < 0.2) return 'crawler';
  if (r < 0.2 + Math.min(0.08, 0.02 * d)) return 'brute';
  if (r < (d <= 2 ? 0.26 : d <= 5 ? 0.32 : 0.38) + (isNight() ? 0.15 : 0)) return 'runner';   // the first days: mostly shamblers
  return 'walker';
}

function setFlash(zb, on) {
  zb.mesh.traverse(o => { if (o.isMesh) { if (on) { o.userData.m = o.userData.m || o.material; o.material = hitMat; } else if (o.userData.m) o.material = o.userData.m; } });
}
const hitMat = new THREE.MeshBasicMaterial({ color: 0xfff3e6 });   // v0.50: a white anime hit flash

function loseLimb(zb, fromX, fromZ) {
  const p = zb.mesh.userData.parts; if (!p) return;
  const leg = Math.random() < 0.5, side = Math.random() < 0.5 ? 'L' : 'R';
  const limb = leg ? p['leg' + side] : p['arm' + side]; if (!limb) return;
  zb.lostLimb = leg ? 'leg' : 'arm'; limb.visible = false;
  const piece = limb.clone(true); piece.visible = true; piece.traverse(o => { if (o.isMesh && o.userData.m) o.material = o.userData.m; }); limb.getWorldPosition(piece.position); piece.position.y = zb.pos.y + (leg ? 0.3 : 0.9);
  piece.rotation.set(Math.PI / 2, Math.random() * 6, 0.3); G.scene.add(piece); setTimeout(() => G.scene.remove(piece), 40000);   // it lies there a while
  burst(zb.pos.x, zb.pos.y + (leg ? 0.5 : 1.2), zb.pos.z, 0x7a0f14, 16, 5); decal(zb.pos.x, zb.pos.z, 1.1);
  if (leg) { zb.k = { ...zb.k, crawl: true, speed: zb.k.speed * 0.4, chase: zb.k.chase * 0.35 }; G.toast?.('Its leg is gone. It drags itself after you.', 1.4); }
  else zb.k = { ...zb.k, dmg: zb.k.dmg * 0.6 };
}

export function hitZombie(zb, dmg, fromX, fromZ, knock = 4, o = {}) {
  if (!zb.alive) return;
  if (G.player?.ankle?.zb === zb) releaseAnkle('You kick it off!');
  // shield: light hits from the front bounce off (sparks, you recoil); heavy hits and shoves wear the guard down
  if (zb.guard > 0 && !(zb.stagger > 0) && o.from !== undefined) {
    let a = Math.atan2(fromX - zb.pos.x, fromZ - zb.pos.z) - zb.rot; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) < 1.2) {
      zb.guard -= o.guardBreak ? dmg * 1.6 : dmg * 0.35;
      const hy = zb.pos.y + 1.2; impact(zb.pos.x, hy, zb.pos.z, 0xffe680, 0.9); burst(zb.pos.x, hy, zb.pos.z, 0xffd060, 8, 5, 0.06); sfx.hit();
      if (zb.guard <= 0) { zb.stagger = 1.4; zb.atkCd = 1.6; damageNumber(zb.pos.x, hy + 0.5, zb.pos.z, 'GUARD BREAK', true); dropShield(zb); G.hitstop = Math.max(G.hitstop || 0, 0.09); }
      else { damageNumber(zb.pos.x, hy + 0.5, zb.pos.z, 'BLOCKED', false); const P = G.player; if (P) P.knock = { x: Math.sin(o.from) * -4, z: Math.cos(o.from) * -4, t: 0.18 }; }
      zb.kx = -Math.sin(a + zb.rot) * 1.5; zb.kz = -Math.cos(a + zb.rot) * 1.5;
      return;
    }
  }
  if (zb.k.armored) dmg *= dmg >= 45 ? 0.85 : 0.4;          // riot gear: only heavy hits get through
  if (zb.boss) { knock *= 0.1; dmg *= zb.boss.dmgMul?.(zb) ?? 1; }
  if (o.from !== undefined || o.kind === 'bullet') zb.byPlayer = o.kind === 'bullet' ? 'gun' : 'melee';   // v0.51 skills by use
  zb.hp -= dmg; zb.hitFlash = 0.07; setFlash(zb, true); sfx.hit(o.kind || 'blunt');
  // v0.49: blood sprays onto a wall right behind the zombie
  { const dx = zb.pos.x - fromX, dz = zb.pos.z - fromZ, l = Math.hypot(dx, dz) || 1, hy0 = zb.pos.y + 1.1, ux = dx / l, uz = dz / l;
    for (let t = 0.5; t <= 1.8; t += 0.1) { const x = zb.pos.x + ux * t, z = zb.pos.z + uz * t; if (!solidAt(x, hy0, z)) continue;
      // which way the wall faces: look for open air on each side of the spot we hit
      const e = 0.2, S = (a, b) => solidAt(a, hy0, b) ? 1 : 0;
      let nx = S(x - e, z) - S(x + e, z), nz = S(x, z - e) - S(x, z + e); if (!nx && !nz) { nx = -ux; nz = -uz; }
      const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      wallDecal(x + nx * 0.12, hy0 + (Math.random() - 0.3) * 0.5, z + nz * 0.12, -nx, -nz); break; } }
  // v0.49: a big blade or axe hit on a hurt zombie can take a limb: an arm drops (weaker bite), or a leg (it crawls)
  if (o.kind === 'blade' && dmg >= 38 && zb.hp > 0 && zb.hp < zb.maxHp * 0.6 && !zb.k.crawl && !zb.boss && !zb.k.scale && !zb.lostLimb && Math.random() < 0.3) loseLimb(zb, fromX, fromZ);
  // hit reaction: a stagger that interrupts their attack (big zombies only flinch from heavy hits)
  const poise = zb.boss ? 120 : zb.k.scale ? 45 : zb.k.armored ? 25 : 0;
  if (dmg > poise) { zb.stagger = Math.max(zb.stagger || 0, Math.min(0.7, 0.2 + dmg / 120)); zb.atkCd = Math.max(zb.atkCd, 0.45); }
  if (dmg >= 45) G.hitstop = Math.max(G.hitstop || 0, 0.05);
  const hy = zb.pos.y + 1.2 * (zb.k.scale || 1);
  burst(zb.pos.x, hy, zb.pos.z, 0x7a0f14, 6, 3.5); damageNumber(zb.pos.x, hy + 0.5, zb.pos.z, dmg, dmg >= 50); impact(zb.pos.x, hy, zb.pos.z, 0xffffff, Math.min(2.2, 0.5 + dmg / 80));   // (a 9999 hit made a star bigger than the screen)
  const dx = zb.pos.x - fromX, dz = zb.pos.z - fromZ, l = Math.hypot(dx, dz) || 1;
  zb.kx = dx / l * knock; zb.kz = dz / l * knock;
  zb.state = 'chase';
  if (zb.hp <= 0) {
    zb.alive = false; zb.deadT = 0; setFlash(zb, false); zb.deadY = zb.pos.y; G.hitstop = Math.max(G.hitstop || 0, 0.045);
    if (zb.k.special === 'explode' && !zb.exploded) { zb.exploded = true; setTimeout(() => explode(zb.pos.x, zb.pos.y, zb.pos.z, 4.5, 30), 50); }
    G.save.stats.kills++; sfx.zdeath?.(zb.pos.x, zb.pos.z); sfx.splat(zb.pos.x, zb.pos.z);
    G.emit?.('zombieKilled', zb);
  }
}

/* ---------- Player combat ---------- */
const WEAPONS = MELEE;
let shootCd = 0;

// (melee attacks moved to melee.js in v0.43: combos, heavies, specials)

function shoot() {
  const P = G.player, inv = G.save.inv;
  if (shootCd > 0) return;
  if (!inv.gun) { toast('You have no ranged weapon yet.', 1.2); shootCd = 0.6; return; }
  const gun = GUNS[inv.gun] || GUNS.pistol, ammoKey = gun.ammo;
  if ((inv[ammoKey] || 0) <= 0) { toast(ammoKey === 'bolts' ? 'Out of bolts!' : 'Out of bullets!', 1.2); sfx.empty(); shootCd = 0.6; return; }
  inv[ammoKey]--; inv.gun === 'crossbow' ? sfx.swing() : sfx.gun(inv.gun); shootCd = gun.cd * (1 - 0.08 * upgLevel(inv, inv.gun));
  // face camera direction
  const dir = new THREE.Vector3(); let origin = G.camera.position;
  if (isIso()) {   // isometric: from your chest toward the mouse, level
    P.rot = usesMouse() ? aimYaw() : P.rot; P.aimT = 0.4;
    dir.set(Math.sin(P.rot), 0, Math.cos(P.rot)); origin = new THREE.Vector3(P.pos.x, P.pos.y + 1.3, P.pos.z);
  } else { P.rot = P.camYaw + Math.PI; P.aimT = 0.4; G.camera.getWorldDirection(dir); }
  const dmg = gun.dmg * (G.save.world.mods.playerDmg || 1) * (G.skillMul?.('ranged') || 1) * upgDmg(inv, inv.gun);
  const targets = [...zombies, ...(G.hostileTargets?.() || []).map(n => ({ alive: true, pos: n.pos, k: {}, npc: n })), ...(G.extraTargets?.() || [])];
  // shotgun: a cone of pellets, each hits the nearest thing along its line
  const assist = aimAssist(targets, origin, dir), near = assist && Math.hypot(assist.pos.x - P.pos.x, assist.pos.z - P.pos.z) < 14;
  for (let p = 0; p < (gun.pellets || 1); p++) {
    const d = dir.clone();
    if (gun.pellets) { d.x += (Math.random() - 0.5) * 0.12; d.y += (Math.random() - 0.5) * 0.08; d.z += (Math.random() - 0.5) * 0.12; d.normalize(); }
    let best = null, bestT = gun.pellets ? 25 : 60;
    for (const zb of targets) {
      if (!zb.alive) continue;
      tmpV.set(zb.pos.x, zb.pos.y + (zb.aimY ?? 1.2 * (zb.k.scale || 1)), zb.pos.z).sub(origin);
      const t = tmpV.dot(d);
      if (t < 0 || t > bestT) continue;
      const perp = tmpV.addScaledVector(d, -t).length();
      if (perp < (zb.hitR ?? 0.7 * (zb.k.scale || 1))) { best = zb; bestT = t; }
    }
    if (!best) best = gun.pellets ? (near && Math.random() < 0.6 ? assist : null) : assist;   // most of a close spread lands on the target
    // shotgun pellets hit harder up close and blow zombies back (each pellet adds to the shove)
    const dist = best ? Math.hypot(best.pos.x - P.pos.x, best.pos.z - P.pos.z) : 0;
    const pd = gun.pellets ? dmg * (dist < 5 ? 1.3 : dist > 12 ? 0.6 : 1) : dmg;
    if (best?.npc) best.npc.hurt(pd); else if (best?.onHit) best.onHit(pd);
    else if (best) {
      const kx = best.kx, kz = best.kz;
      hitZombie(best, pd, P.pos.x, P.pos.z, gun.pellets ? (dist < 6 ? 5 : 2.5) : 3, { kind: 'bullet' });
      if (gun.pellets && best.alive) { best.kx += kx * 0.8; best.kz += kz * 0.8; best.stagger = Math.max(best.stagger || 0, 0.5); }
    }
    if (inv.gun === 'crossbow') fireBolt(origin, d, best);
  }
  impact(P.pos.x + Math.sin(P.rot) * 0.9, P.pos.y + 1.4, P.pos.z + Math.cos(P.rot) * 0.9, 0xffd060, gun.pellets ? 0.9 : inv.gun === 'crossbow' ? 0.15 : 0.45);
  if (gun.pellets) { G.shake = Math.min(0.5, (G.shake || 0) + 0.12); G.fx?.puff(P.pos.x + Math.sin(P.rot) * 1.1, P.pos.y + 1.35, P.pos.z + Math.cos(P.rot) * 1.1, 0xd8d0c0, 5, 0.3, 1.2); }
  flashLight.intensity = 30; flashLight.position.set(P.pos.x + Math.sin(P.rot), P.pos.y + 1.5, P.pos.z + Math.cos(P.rot));
  G.emit?.('noise', { x: P.pos.x, z: P.pos.z, r: gun.noise });
}

/* ---------- System ---------- */
let spawnT = 0;
export const zombieSystem = {
  init() {
    flashLight = new THREE.PointLight(0xffc070, 0, 12); G.scene.add(flashLight);
    G.zombieList = () => zombies;
    addTouchButton('HIT', 'attack');   // light attack (melee.js); HEAVY is added by melee.js
    addTouchButton('SHOOT', 'shoot');
    G.on?.('noise', n => { for (const zb of zombies) if (zb.alive && zb.state !== 'chase' && Math.hypot(zb.pos.x - n.x, zb.pos.z - n.z) < n.r) { zb.state = 'search'; zb.lastSeen = { x: n.x, z: n.z }; zb.searchT = n.soft ? 5 : 12; zb.rot = Math.atan2(n.x - zb.pos.x, n.z - zb.pos.z); } });   // noise turns them and draws them to where it came from   // noise draws them to where it came from
  },
  update(dtF) {
    let dt = dtF;
    const P = G.player;
    shootCd -= dt;
    if (P.aimT > 0) P.aimT -= dt;
    P.aiming = P.aimT > 0;
    if (!G.dead && !G.building && !G.driving) {
      // melee attacks: see melee.js
      if (pressed('shoot') || (down('shoot') && shootCd <= 0)) shoot();
    }
    flashLight.intensity = Math.max(0, flashLight.intensity - dt * 300);
    updateSpecials(dt); updateBolts(dt);
    giveWeaponOnce(); updateCrosshair(dt);

    // Spawning around the player (not in safe zones)
    spawnT -= dt;
    const alive = zombies.filter(z => z.alive).length;
    if (spawnT <= 0 && alive < maxZombies()) {
      spawnT = 0.6;
      const a = Math.random() * 6.28, d = 55 + Math.random() * 45;
      const x = P.pos.x + Math.sin(a) * d, z = P.pos.z + Math.cos(a) * d;
      if (Math.abs(x) < HALF - 20 && Math.abs(z) < HALF - 20 && !(G.isSafe && G.isSafe(x, z))) spawnZombie(x, z, pickKind(x, z));
    }

    const night = isNight();
    const Wt = G.weather || { rain: 0, fog: 0 };
    const sight = (night ? 34 : 24) * (P.sprinting ? 1.5 : P.sneak ? 0.55 : 1) * (G.save.world.mods.stealth || 1) * (G.pzMul?.('stealth') ?? 1) * (1 - Wt.rain * 0.2 - Wt.fog * 0.35);
    for (let i = zombies.length - 1; i >= 0; i--) {
      const zb = zombies[i];
      const dx = P.pos.x - zb.pos.x, dz = P.pos.z - zb.pos.z, d = Math.hypot(dx, dz);
      dt = dtF;
      if (!zb.alive) {
        zb.deadT += dt;
        zb.mesh.rotation.x = Math.max(-Math.PI / 2, -zb.deadT * 5);
        zb.mesh.position.y = (zb.deadY ?? zb.pos.y) + 0.2;
        if (zb.deadT > 8 || d > 150) { G.scene.remove(zb.mesh); zombies.splice(i, 1); }
        continue;
      }
      if (d > 160 && !zb.boss && !zb.drift) { G.scene.remove(zb.mesh); zombies.splice(i, 1); continue; }
      // performance: far-away zombies think 3× less often and aren't drawn past the fog
      zb.hidden = zb.k.crawl && zb.state !== 'chase' && d > 8;   // crawlers lie low in the grass until you're close
      zb.mesh.visible = d < (G.scene.fog?.far ?? 260) + 15 && !zb.hidden;
      const wantShadow = d < 28;   // only nearby zombies cast shadows (saves a lot of drawing)
      if (zb.shadow !== wantShadow) { zb.shadow = wantShadow; zb.mesh.traverse(o => { if (o.isMesh) o.castShadow = wantShadow; }); }
      if (d > 70 && !zb.boss) { zb.tickN = (zb.tickN || 0) + 1; if (zb.tickN % 3) continue; dt = dtF * 3; }
      if (zb.hitFlash > 0) { zb.hitFlash -= dt; if (zb.hitFlash <= 0) setFlash(zb, false); }

      // pick a target: player or the nearest ally/NPC (set up by factions)
      let tx = P.pos.x, tz = P.pos.z, td = G.dead ? 1e9 : d, target = null;
      if (G.targetsForZombies) for (const t of G.targetsForZombies()) {
        const e = Math.hypot(t.pos.x - zb.pos.x, t.pos.z - zb.pos.z);
        if (e < td) { td = e; tx = t.pos.x; tz = t.pos.z; target = t; }
      }
      // they see what's in front of them (a 140° cone), not through walls; up close they hear or feel you anyway. Crawlers only notice you up close.
      let sees = td < (zb.k.crawl ? Math.min(sight, 8) : sight);
      if (sees && !target && zb.state !== 'chase') {
        let a = Math.atan2(dx, dz) - zb.rot; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        const close = d < (P.sneak ? 1.6 : 3.2);
        if (!close && a > 1.22) sees = false;
        else if (!close && d > 5) { if ((zb.losT = (zb.losT || 0) - dt) <= 0) { zb.losT = 0.3; zb.los = !wallBetween(zb.pos.x, zb.pos.z, P.pos.x, P.pos.z, zb.pos.y + 1.4); } sees = zb.los; }
      }
      if (zb.state !== 'chase' && sees) { zb.state = 'chase'; alertPack(zb); if (d < 40) (sfx.zalert ? sfx.zalert(zb.pos.x, zb.pos.z) : sfx.groan(zb.pos.x, zb.pos.z, zb.k.scale ? 0.7 : 1)); }   // called on sfx, so 'this' works
      else if (d < 30 && Math.random() < dt * (zb.state === 'chase' ? 0.12 : 0.03)) sfx.groan(zb.pos.x, zb.pos.z, zb.k.scale ? 0.7 : zb.k.thin ? 1.3 : 1);
      if (zb.state === 'chase') { if (td < sight * 2.2) zb.lastSeen = { x: tx, z: tz }; else { zb.state = zb.lastSeen ? 'search' : 'wander'; zb.searchT = 10; } }

      let speed = 0;
      const mods = G.save.world.mods;
      if (zb.boss) speed = zb.boss.ai(zb, dt, d, dx, dz);
      else if (zb.state === 'chase') {
        // special zombies
        if (zb.k.special === 'scream' && !zb.screamCd) {
          zb.screamCd = 15; zb.atkAnim = 1; zb.screamT = 1.1; sfx.scream?.(zb.pos.x, zb.pos.z);
          shockwave(zb.pos.x, zb.pos.y + 1.5, zb.pos.z, 0xfff3d6, 26, 0.9); shockwave(zb.pos.x, zb.pos.y + 0.3, zb.pos.z, 0xffd0a0, 16, 0.7);
          if (d < 40) G.shake = Math.min(0.5, (G.shake || 0) + 0.3 * (1 - d / 40));
          G.banner?.('SCREAMER!', 'THE HORDE HEARD IT · KILL IT FIRST', 1.8);
          G.emit('noise', { x: zb.pos.x, z: zb.pos.z, r: 70 });
          { const a = Math.atan2(zb.pos.x - P.pos.x, zb.pos.z - P.pos.z) + (Math.random() - 0.5) * 1.2, r = 42 + Math.random() * 10;   // they come running from behind it, out of view
            spawnGroup(P.pos.x + Math.sin(a) * r, P.pos.z + Math.cos(a) * r, 5, ['walker', 'runner']);
            for (const o of zombies.slice(-5)) { o.state = 'chase'; o.lastSeen = { x: P.pos.x, z: P.pos.z }; } }
        }
        const sp = special(zb, dt, td, tx, tz, target, d);
        if (sp === 'skip') continue;
        if (zb.k.special === 'explode' && td < 2.2 && !zb.exploded) { zb.hp = 0; hitZombie(zb, 1, zb.pos.x, zb.pos.z, 0); continue; }   // dying sets off the blast (hitZombie)
        // surround: while still far, each zombie aims for its own side of the target instead of a single file line
        let gx = tx, gz = tz;
        if (td > 4) { const base = Math.atan2(zb.pos.x - tx, zb.pos.z - tz) + (zb.slot ??= (Math.random() - 0.5) * 1.6), rr = Math.min(td * 0.45, 5); gx = tx + Math.sin(base) * rr; gz = tz + Math.cos(base) * rr; }
        steer(zb, Math.atan2(gx - zb.pos.x, gz - zb.pos.z), dt);
        if (!target && G.driving) td = G.carSurfDist(zb.pos.x, zb.pos.z) + 0.9;   // claw at the car you're in
        const reach = 1.3 * (zb.k.scale || 1);
        if (td > reach) speed = zb.k.chase * (mods.zSpeed || 1) * (night ? 1.15 : 1);
        if (sp != null) speed = sp * (mods.zSpeed || 1);   // spitters and screamers keep their distance; riot zombies bash
        if (td > reach && G.clawCheck && G.clawCheck(zb, dt, tx, tz)) { speed = 0; zb.detour = null; }   // a barricade is in the way: break it
        // runners lunge the last few metres
        zb.lungeCd = (zb.lungeCd || 0) - dt;
        if (zb.kind === 'runner' && td < 4 && td > reach && zb.lungeCd <= 0) { zb.lungeCd = 3; zb.lungeT = 0.3; }
        if (zb.lungeT > 0) { zb.lungeT -= dt; speed = 10; }
        zb.atkCd -= dt; zb.grabCd = Math.max(0, (zb.grabCd || 0) - dt);
        // brutes charge from mid range: a roar, then a straight run that smashes whatever it hits
        zb.chargeCd = (zb.chargeCd ?? 4) - dt;
        if (zb.kind === 'brute' && !zb.chargeT && !zb.roarT && zb.chargeCd <= 0 && td > 6 && td < 15) { zb.roarT = 0.65; zb.atkAnim = 1; sfx.groan(zb.pos.x, zb.pos.z, 0.6); }
        if (zb.roarT > 0) { zb.roarT -= dt; speed = 0; if (zb.roarT <= 0) { zb.chargeT = 1.3; zb.chargeDir = Math.atan2(tx - zb.pos.x, tz - zb.pos.z); zb.roarT = 0; } }
        if (zb.chargeT > 0) {
          zb.chargeT -= dt; zb.rot = zb.chargeDir; speed = 9.5; G.fx?.puff(zb.pos.x, zb.pos.y + 0.1, zb.pos.z, 0xcab89a, 1, 0.5, 1);
          if (td < 1.7 && !wallBetween(zb.pos.x, zb.pos.z, (target ? target.pos : P.pos).x, (target ? target.pos : P.pos).z, zb.pos.y + 0.5)) { zb.chargeT = 0; zb.chargeCd = 7; if (target) target.hurt(zb.k.dmg * 1.4, zb); else if (!P.elevated && !(P.iframes > 0)) { P.hurt(zb.k.dmg * 1.4 * (mods.zDmg || 1), 'zombie', zb); P.knock = { x: Math.sin(zb.chargeDir) * 11, z: Math.cos(zb.chargeDir) * 11, t: 0.3 }; G.fx?.puff(P.pos.x, P.pos.y + 0.3, P.pos.z, 0xcab89a, 8, 0.5, 2); } }
          else if (zb.chargeT <= 0) zb.chargeCd = 6;
        }
        // sidestep: runners hop out of the way of a big swing they can see coming
        if (zb.kind === 'runner' && !zb.hopT && P.attackT > 0.55 && td < 3.2 && (G.meleeState?.()?.m?.heavy || G.meleeState?.()?.m?.spin) && Math.random() < 0.35) {
          const sgn = Math.random() < 0.5 ? -1 : 1, a = Math.atan2(dx, dz) + sgn * Math.PI / 2; zb.kx = Math.sin(a) * 9; zb.kz = Math.cos(a) * 9; zb.hopT = 2.5; }
        if (zb.hopT) zb.hopT = Math.max(0, zb.hopT - dt) || 0;
        // attacks are telegraphed: arms go up (wind-up), then the hit lands only if you're still in reach
        const windT = zb.kind === 'runner' ? 0.32 : zb.k.scale ? 0.6 : 0.45;
        const tp = target ? target.pos : P.pos, walled = td <= reach + 0.7 && wallBetween(zb.pos.x, zb.pos.z, tp.x, tp.z, zb.pos.y + 0.5);   // no hitting through walls
        if (!walled && !zb.windT && !zb.chargeT && td <= reach + 0.25 && zb.atkCd <= 0 && Math.abs(tp.y - zb.pos.y) < 1.6) { zb.windT = windT; zb.windTarget = target; }
        if (zb.windT > 0) {
          zb.windT -= dt; speed = 0; zb.atkAnim = Math.min(1, 0.4 + (1 - zb.windT / windT) * 0.6);
          if (zb.windT <= 0) {
            zb.windT = 0; zb.atkCd = 1.15; if (Math.random() < 0.6) sfx.zattack?.(zb.pos.x, zb.pos.z);
            const t2 = zb.windTarget, dd = t2 ? Math.hypot(t2.pos.x - zb.pos.x, t2.pos.z - zb.pos.z) : Math.hypot(P.pos.x - zb.pos.x, P.pos.z - zb.pos.z);
            const tq = t2 ? t2.pos : P.pos;
            if (dd <= reach + 0.7 && !wallBetween(zb.pos.x, zb.pos.z, tq.x, tq.z, zb.pos.y + 0.5)) {
              if (t2) t2.hurt(zb.k.dmg, zb);
              else if (!P.elevated) {
                const grabbed = P.grabbed;
                P.hurt(zb.k.dmg * (mods.zDmg || 1) * (grabbed ? 1.3 : 1), 'zombie', zb);
                // walkers (and the cold and drowned) can grab hold of you; mash to break free
                if (!grabbed && !P.blocking && !(P.iframes > 0) && !zb.grabCd && !(G.grabCd > G.time) && ['walker', 'frozen', 'drowned'].includes(zb.kind) && Math.random() < 0.15) {
                  P.grabbed = { zb, t: 2.2, n: 0, need: 6 }; G.grabCd = G.time + 7; zb.grabbing = true; }
              }
            }
          }
        }
        if (P.grabbed?.zb === zb) { speed = 0; zb.rot = Math.atan2(dx, dz); zb.atkAnim = 0.85; zb.windT = 0; }
      } else if (zb.state === 'search') {
        // go to where they last saw you, then sniff around
        const ls = zb.lastSeen, dl = Math.hypot(ls.x - zb.pos.x, ls.z - zb.pos.z);
        zb.searchT -= dt;
        if (dl > 2) { steer(zb, Math.atan2(ls.x - zb.pos.x, ls.z - zb.pos.z), dt); speed = zb.k.chase * 0.7; }
        else { zb.wanderT -= dt; if (zb.wanderT <= 0) { zb.wanderT = 1 + Math.random() * 2; zb.rot += (Math.random() - 0.5) * 3; } speed = zb.k.speed * 0.6; }
        if (zb.searchT <= 0) { zb.state = 'wander'; zb.lastSeen = null; }
      } else if (zb.drift) {   // v0.49: part of a roaming horde — shuffle along with it
        const dr = zb.drift(), dl = Math.hypot(dr.x - zb.pos.x, dr.z - zb.pos.z);
        if (dl > 3) { steer(zb, Math.atan2(dr.x - zb.pos.x, dr.z - zb.pos.z), dt); speed = Math.min(zb.k.speed, 1.3); } else speed = 0;
      } else {
        zb.wanderT -= dt;
        if (zb.wanderT <= 0) { zb.wanderT = 2 + Math.random() * 5; zb.rot += (Math.random() - 0.5) * 2.5; zb.idle = Math.random() < 0.4; }
        speed = zb.idle ? 0 : zb.k.speed * 0.5;
      }
      if (zb.stagger > 0) { zb.stagger -= dt; speed = 0; }
      if (zb.screamCd) zb.screamCd = Math.max(0, zb.screamCd - dt) || null;
      zb.atkAnim = Math.max(0, zb.atkAnim - dt * 2.5);
      const mvA = zb.detour ? wallFollow(zb) : zb.rot;
      const bx = zb.pos.x, bz = zb.pos.z;
      zb.pos.x += Math.sin(mvA) * speed * dt + zb.kx * dt;
      zb.pos.z += Math.cos(mvA) * speed * dt + zb.kz * dt;
      zb.kx *= Math.pow(0.02, dt); zb.kz *= Math.pow(0.02, dt);
      // keep zombies apart
      if (d < 40) for (const o of zombies) if (o !== zb && o.alive) {
        const ex = zb.pos.x - o.pos.x, ez = zb.pos.z - o.pos.z, e2 = ex * ex + ez * ez;
        if (e2 < 0.8 && e2 > 1e-4) { const e = Math.sqrt(e2), p = (0.9 - e) / e * 0.5; zb.pos.x += ex * p; zb.pos.z += ez * p; }
      }
      collide(zb.pos, 0.4 * (zb.k.scale || 1));
      settleY(zb.pos, dt);
      // stuck on a wall/tree/car? walk around it
      if (zb.detour) { if ((zb.detour.t -= dt) <= 0 || zb.detour.clear) zb.detour = null; }
      else if (speed > 0.5 && zb.state !== 'wander' && d < 70) {
        const moved = Math.hypot(zb.pos.x - bx, zb.pos.z - bz), want = speed * dt;
        zb.stuck = moved < want * 0.35 ? (zb.stuck || 0) + dt : 0;
        if (zb.stuck > 0.35) { zb.stuck = 0; zb.detour = findDetour(zb); }
      }
      zb.mesh.rotation.y = zb.rot;
      if (d < 90 && !zb.boss) animateHuman(zb.mesh, dt, speed / 4, { zombie: true, attack: zb.atkAnim, stagger: zb.stagger > 0 ? zb.stagger : 0 });
      if (zb.k.crawl) { const p = zb.mesh.userData.parts; p.body.rotation.x = 1.35; p.body.position.y = 0.32; p.legL.rotation.x = p.legR.rotation.x = 0.2; p.head.rotation.x = -1.1; }
    }
  }
};


/* ---------- v0.47 special zombies ----------
  Spitter: keeps 7–12 m away and lobs acid at where you stand. A direct hit hurts; the puddle burns for 5 s
           (rolling doesn't help in a puddle — get out of it).
  Screamer: backs away to stay 8–14 m from you, screams every 15 s (a shockwave you can see) and calls zombies in.
  Riot: charges with its shield from 3–7 m (block or roll); when its guard breaks the shield falls off.
  Crawler: lies low in the grass, unseen until you're within 8 m; up close it grabs your ankle and slows you
           to a crawl (no sprint, no roll) until you hit it or it lets go. */
const spits = [], puddles = [], drops = [];
function special(zb, dt, td, tx, tz, target, d) {
  const k = zb.k, P = G.player;
  if (k.special === 'watch' && !target) {
    const st = G.save.stats, busy = (P.combo || P.attacking || 0) && zombies.filter(o => o !== zb && o.alive && o.state === 'chase' && Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z) < 6).length > 0;
    if (!zb.pounce && (st.hp < st.maxHp * 0.5 || busy || zb.hp < k.hp)) { zb.pounce = true; zb.atkAnim = 1; (sfx.zattack || sfx.groan)(zb.pos.x, zb.pos.z, 0.8); }
    if (zb.pounce) return null;
    zb.atkCd = Math.max(zb.atkCd, 0.5);                       // it doesn't attack while it's only watching
    return td < 10 ? -1.4 : td > 17 ? k.chase * 0.45 : 0;     // keep 10–17 m away and stare
  }
  if (k.special === 'spit') {
    zb.spitCd = (zb.spitCd ?? 1.5) - dt;
    if (zb.spitCd <= 0 && td < 16 && !target && !G.dead) {
      zb.spitCd = 3.2 + Math.random() * 0.8; zb.atkAnim = 1;
      const lead = 0.35, gx = tx + (P.vel?.x || 0) * lead, gz = tz + (P.vel?.z || 0) * lead;
      const T = 0.75 + td * 0.03, y0 = zb.pos.y + 1.55, gy = heightAt(gx, gz);
      const mesh = new THREE.Mesh(SPIT_GEO, SPIT_MAT); mesh.position.set(zb.pos.x, y0, zb.pos.z); G.scene.add(mesh);
      spits.push({ mesh, x0: zb.pos.x, y0, z0: zb.pos.z, gx, gy, gz, T, t: 0 });
      sfx.spit?.(zb.pos.x, zb.pos.z);
    }
    if (zb.mesh.userData.sac) { const s = 1 + Math.max(0, 1 - zb.spitCd) * 0.5; zb.mesh.userData.sac.scale.set(1.2 * s, 0.9 * s, s); }
    steer(zb, Math.atan2(tx - zb.pos.x, tz - zb.pos.z), dt);
    if (td < 7) return -k.chase * 0.9;   // back away
    if (td < 12) return 0;                                                                         // in range: stand and spit
    return null;
  }
  if (k.special === 'scream') {
    if (td < 8 && zb.screamCd) return -k.chase * 1.05;   // keep away so you have to chase it
    if (td < 14 && zb.screamCd) return 0;
    return null;
  }
  if (k.armored && zb.guard > 0) {
    zb.bashCd = (zb.bashCd ?? 3) - dt;
    if (!zb.bashT && zb.bashCd <= 0 && td > 3 && td < 7 && !target && !zb.stagger) { zb.bashT = 0.7; zb.bashDir = Math.atan2(tx - zb.pos.x, tz - zb.pos.z); zb.atkAnim = 1; }
    if (zb.bashT > 0) {
      zb.bashT -= dt; zb.rot = zb.bashDir; G.fx?.puff(zb.pos.x, zb.pos.y + 0.1, zb.pos.z, 0xcab89a, 1, 0.4, 0.8);
      if (td < 1.5 && !G.dead) {
        zb.bashT = 0; zb.bashCd = 6;
        const before = G.save.stats.hp; P.hurt(10 * (G.save.world.mods.zDmg || 1), 'zombie', zb);
        if (G.save.stats.hp < before) { P.knock = { x: Math.sin(zb.bashDir) * 9, z: Math.cos(zb.bashDir) * 9, t: 0.3 }; G.shake = Math.min(0.5, (G.shake || 0) + 0.25); }
        shockwave(P.pos.x, P.pos.y, P.pos.z, 0xbfe3ff, 2.5, 0.35); sfx.hit();
      } else if (zb.bashT <= 0) zb.bashCd = 5;
      return 8;
    }
    return null;
  }
  if (k.crawl && !zb.grabCd && td < 1.6 && !target && !P.ankle && !P.elevated && !(P.iframes > 0) && !G.dead && !G.driving) {
    P.ankle = { zb, t: 2.4 }; zb.grabCd = 6; zb.atkAnim = 1; P.hurt(5 * (G.save.world.mods.zDmg || 1), 'zombie', zb);
    G.toast?.('A crawler grabbed your ankle! Hit it to break free.', 1.6);
  }
  return null;
}
export function releaseAnkle(msg) { const P = G.player; if (!P?.ankle) return; P.ankle = null; if (msg) G.toast?.(msg, 1); }
function dropShield(zb) {
  const sh = zb.mesh.userData.shield; if (!sh || !sh.parent) return;
  const wp = new THREE.Vector3(), wq = new THREE.Quaternion(); sh.getWorldPosition(wp); sh.getWorldQuaternion(wq);
  G.scene.add(sh); sh.position.copy(wp); sh.quaternion.copy(wq); zb.mesh.userData.shield = null;
  drops.push({ o: sh, vy: 2.5, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, spin: (Math.random() - 0.5) * 8, t: 0 });
}
const SPIT_GEO = new THREE.SphereGeometry(0.16, 8, 6);

/* Crossbow bolts fly (you see them) and stick where they land. Most can be picked back up: walk over and press E. */
const BOLT_GEO = (() => { const g = new THREE.CylinderGeometry(0.014, 0.014, 0.55, 4); g.rotateX(Math.PI / 2); return g; })(), BOLT_MAT = new THREE.MeshBasicMaterial({ color: 0x6a4a2c });
const flying = [], lying = [];
function fireBolt(origin, d, hit) {
  const P = G.player, from = new THREE.Vector3(P.pos.x + Math.sin(P.rot) * 0.6, P.pos.y + 1.4, P.pos.z + Math.cos(P.rot) * 0.6);
  let to;
  if (hit) to = new THREE.Vector3(hit.pos.x, hit.pos.y + 1.1 * (hit.k?.scale || 1), hit.pos.z);
  else { to = origin.clone(); for (let t = 0; t < 60; t += 0.5) { to.copy(origin).addScaledVector(d, t); if (to.y <= heightAt(to.x, to.z) + 0.05 || blockedAt(to.x, to.z, 0.1)) break; } }
  const mesh = new THREE.Mesh(BOLT_GEO, BOLT_MAT); mesh.position.copy(from); mesh.lookAt(to); G.scene.add(mesh);
  flying.push({ mesh, from, to, t: 0, T: Math.max(0.05, from.distanceTo(to) / 70), hit, keep: Math.random() < (hit ? 0.75 : 0.9) });
}
function updateBolts(dt) {
  for (let i = flying.length - 1; i >= 0; i--) {
    const b = flying[i]; b.t += dt; const f = Math.min(1, b.t / b.T);
    b.mesh.position.lerpVectors(b.from, b.to, f);
    if (f < 1) continue;
    flying.splice(i, 1);
    if (!b.keep) { G.scene.remove(b.mesh); continue; }
    // a bolt in a zombie falls to the ground at its feet; a miss sticks in the ground at an angle
    const x = b.hit ? b.hit.pos.x + (Math.random() - 0.5) * 0.6 : b.to.x, z = b.hit ? b.hit.pos.z + (Math.random() - 0.5) * 0.6 : b.to.z;
    b.mesh.position.set(x, heightAt(x, z) + 0.12, z); b.mesh.rotation.x += b.hit ? 1.2 : 0.35;
    const near = lying.find(o => Math.hypot(o.x - x, o.z - z) < 2);
    if (near) { near.n++; G.scene.remove(b.mesh); continue; }
    const o = { x, z, n: 1, mesh: b.mesh, t: 0 };
    o.inter = addInteractable({ getPos: () => o, r: 1.8, label: () => `Pick up ${o.n} bolt${o.n > 1 ? 's' : ''}`, action: () => {
      G.save.inv.bolts = (G.save.inv.bolts || 0) + o.n; toast(`+${o.n} bolt${o.n > 1 ? 's' : ''}`, 1); sfx.pickup(); dropBolts(o); } });
    lying.push(o);
  }
  for (const o of lying) if ((o.t += dt) > 600) dropBolts(o);
}
function dropBolts(o) { G.scene.remove(o.mesh); removeInteractable(o.inter); lying.splice(lying.indexOf(o), 1); }
function updateSpecials(dt) {
  const P = G.player;
  for (let i = spits.length - 1; i >= 0; i--) {
    const o = spits[i]; o.t += dt; const f = Math.min(1, o.t / o.T);
    o.mesh.position.set(o.x0 + (o.gx - o.x0) * f, o.y0 + (o.gy - o.y0) * f + Math.sin(f * Math.PI) * 2.2, o.z0 + (o.gz - o.z0) * f);
    if (Math.random() < 0.5) G.fx?.puff(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z, 0x9cff2a, 1, 0.12, 0.2);
    if (f >= 1) {
      G.scene.remove(o.mesh); spits.splice(i, 1);
      const dp = Math.hypot(P.pos.x - o.gx, P.pos.z - o.gz);
      if (dp < 1.1 && Math.abs(P.pos.y - o.gy) < 2) P.hurt(10 * (G.save.world.mods.zDmg || 1), 'spit');
      if (o.gy > WATER) { puddles.push({ x: o.gx, z: o.gz, y: o.gy, r: 1.7, t: 5 }); decal(o.gx, o.gz, 1.7, 0xf4ff3a, 5.5); }   // bright acid yellow, so it stands out on grass
      burst(o.gx, o.gy + 0.2, o.gz, 0x9cff2a, 10, 3, 0.09); sfx.splat?.(o.gx, o.gz); sfx.hiss?.(o.gx, o.gz);
    }
  }
  for (let i = puddles.length - 1; i >= 0; i--) {
    const u = puddles[i]; u.t -= dt; if (u.t <= 0) { puddles.splice(i, 1); continue; }
    if (Math.random() < dt * 10) G.fx?.puff(u.x + (Math.random() - 0.5) * u.r * 1.4, u.y + 0.05, u.z + (Math.random() - 0.5) * u.r * 1.4, 0xf4ff6a, 1, 0.22, 0.2);
    if (!G.driving && !P.elevated && Math.hypot(P.pos.x - u.x, P.pos.z - u.z) < u.r && Math.abs(P.pos.y - u.y) < 1.2) P.hurt(7 * dt, 'acid');
  }
  for (let i = drops.length - 1; i >= 0; i--) {
    const o = drops[i]; o.t += dt; const g = heightAt(o.o.position.x, o.o.position.z) + 0.05;
    if (o.o.position.y > g || o.vy > 0) { o.vy -= 14 * dt; o.o.position.x += o.vx * dt; o.o.position.y = Math.max(g, o.o.position.y + o.vy * dt); o.o.position.z += o.vz * dt; o.o.rotation.z += o.spin * dt; if (o.o.position.y <= g) o.vy = 0; }
    if (o.t > 10) { G.scene.remove(o.o); drops.splice(i, 1); }
  }
  if (P.ankle) { P.ankle.t -= dt; if (P.ankle.t <= 0 || !P.ankle.zb.alive) releaseAnkle(P.ankle.zb.alive ? 'It lets go.' : null); }
}

// Aim assist: if the shot just missed, take the target closest to the crosshair inside a small cone
// (wider on touch screens, where aiming is harder)
// The cone is measured left-right only: the camera looks down a little by default, so the screen centre is
// below a standing zombie's chest. Up-down is allowed a wide margin (zombies are on the ground).
function aimAssist(targets, origin, dir) {
  const cone = G.view?.device === 'pc' ? 0.06 : 0.16, aimYaw = Math.atan2(dir.x, dir.z), aimPitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
  let best = null, bs = cone;
  for (const zb of targets) {
    if (!zb.alive) continue;
    tmpV.set(zb.pos.x, zb.pos.y + (zb.aimY ?? 1.2 * (zb.k?.scale || 1)), zb.pos.z).sub(origin);
    const dist = tmpV.length(); if (dist > 45 || dist < 1) continue;
    let yaw = Math.atan2(tmpV.x, tmpV.z) - aimYaw; yaw = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)));
    if (Math.abs(Math.asin(tmpV.y / dist) - aimPitch) > 0.5) continue;
    // point blank (within 6 m of you): the camera sits over your shoulder, so judge by where you face instead
    const P = G.player.pos, px = zb.pos.x - P.x, pz = zb.pos.z - P.z, pd = Math.hypot(px, pz);
    if (pd < 6) { let a = Math.atan2(px, pz) - aimYaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (a < 0.35) yaw = Math.min(yaw, a * cone / 0.35); }
    if (yaw < bs) { bs = yaw; best = zb; }
  }
  return best;
}
// Crosshair turns red when a shot would land
let chT = 0;
function updateCrosshair(dt) {
  chT -= dt; if (chT > 0) return; chT = 0.1;
  const el = document.getElementById('crosshair'); if (!el) return;
  if (!G.save.inv.gun) { el.classList.remove('on'); return; }
  const dir = new THREE.Vector3(); G.camera.getWorldDirection(dir);
  el.classList.toggle('on', !!aimAssist(zombies, G.camera.position, dir));
}

// A zombie that spots you wakes up the ones around it (they spread the alarm a little further)
function alertPack(zb, depth = 0) {
  for (const o of zombies) if (o !== zb && o.alive && o.state !== 'chase' && Math.hypot(o.pos.x - zb.pos.x, o.pos.z - zb.pos.z) < 12) {
    o.state = 'search'; o.lastSeen = { x: G.player.pos.x, z: G.player.pos.z }; o.searchT = 12;
    if (depth < 1) alertPack(o, depth + 1);
  }
}
function steer(zb, a, dt) { let r = a - zb.rot; r = Math.atan2(Math.sin(r), Math.cos(r)); zb.rot += r * Math.min(1, dt * 6); }
// Try directions to the sides until one is free, prefer the side closer to where it wants to go
// Stuck: pick a side and follow the obstacle's edge (like a hand on the wall) until the way to the goal is open.
function findDetour(zb) {
  const goal = zb.rot, rad = 0.45 * (zb.k.scale || 1);
  // try the side that is open soonest
  let side = Math.random() < 0.5 ? 1 : -1;
  for (const off of [0.9, 1.5]) { if (lineFree(zb.pos, goal + off, 1.5, rad)) { side = 1; break; } if (lineFree(zb.pos, goal - off, 1.5, rad)) { side = -1; break; } }
  return { side, goal, t: 7, rad };
}
const lineFree = (P, a, len, rad) => { for (let t = 0.35; t <= len; t += 0.3) if (blockedAt(P.x + Math.sin(a) * t, P.z + Math.cos(a) * t, rad)) return false; return true; };
function wallFollow(zb) {
  const D = zb.detour, goal = zb.rot, P = zb.pos;
  // is the straight way open again (two probes ahead)?
  if (D.t < 6.6 && lineFree(P, goal, 3, D.rad)) { D.clear = true; return goal; }
  for (const off of [0.6, 1.1, 1.6, 2.1, 2.7]) { const a = goal + off * D.side; if (lineFree(P, a, 1.2, D.rad)) return a; }
  D.side = -D.side; return goal + Math.PI;
}

let lastMelee = null;
function giveWeaponOnce() {
  const inv = G.save.inv, P = G.player;
  const want = P.aiming && inv.gun ? inv.gun : inv.melee;
  if (want !== lastMelee) { giveWeapon(P.mesh, want); lastMelee = want; }
}
