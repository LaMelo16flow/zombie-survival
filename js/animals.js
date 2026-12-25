import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { heightAt, collide, WATER, HALF } from './world.js';
import { nearLocation } from './locations.js';
import { addInteractable, removeInteractable } from './interact.js';
import { toon, paint, merge } from './style.js';
import { toast, damageNumber } from './ui.js';
import { burst, impact } from './effects.js';
import { sfx } from './audio.js';
import { isNight } from './daynight.js';
import { quality } from './settings.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { clone as cloneSkinned } from '../lib/SkeletonUtils.js';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';

/*
  HUNTING — deer and foxes run away, stags charge if you get close, wolves hunt in packs at night.
  Kill one, then press E / USE on the body to butcher it for raw meat, hide and bone.
  Cook meat at a campfire, tan hides into leather on a tanning rack, smoke jerky in a smokehouse.
*/
const KINDS = {
  fox:    { name: 'Fox', hp: 20, speed: 2, run: 7, scared: 9, len: 0.8, h: 0.4, color: 0xd2692a, tall: 0.62, loot: { rawmeat: 1, hide: 1 } },
  deer:   { name: 'Deer', hp: 60, speed: 1.6, run: 7.5, scared: 15, len: 1.6, h: 1.0, color: 0xb27a45, tall: 1.7, loot: { rawmeat: 3, hide: 2, bone: 1 } },
  stag:   { name: 'Stag', hp: 110, speed: 1.5, run: 7.5, angry: 10, len: 1.8, h: 1.1, color: 0x8a6a44, dmg: 16, tall: 2.3, loot: { rawmeat: 5, hide: 3, bone: 2 } },
  wolf:   { name: 'Wolf', hp: 50, speed: 1.8, run: 8, hunt: 26, len: 1.3, h: 0.75, color: 0x7d8590, dmg: 11, tall: 1.05, loot: { rawmeat: 1, hide: 1, bone: 1 } }
};
const MAT = toon(0xffffff, { vertexColors: true });
const S = (r, sx, sy, sz, x, y, z, c) => paint(new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).translate(x, y, z), c);
const Bx = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const Cn = (r, h, x, y, z, rx, c) => paint(new THREE.ConeGeometry(r, h, 5).rotateX(rx).translate(x, y, z), c);
const darker = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();

const geoCache = {};
function bodyGeo(kind) {
  if (geoCache[kind]) return geoCache[kind];
  const k = KINDS[kind], c = k.color, L = k.len, H = k.h, g = [], shape = { fox: 'wolf', stag: 'deer' }[kind] || kind;
  g.push(S(0.5, L, H * 0.8, H * 0.8, 0, H * 0.95, 0, c));                         // body
  const hy = H * 1.3, hz = L * 0.55;
  g.push(S(0.5, H * 0.55, H * 0.5, H * 0.75, 0, hy, hz, c));                      // head
  g.push(S(0.08, 1, 1, 1, -H * 0.12, hy + H * 0.08, hz + H * 0.3, 0x15121c), S(0.08, 1, 1, 1, H * 0.12, hy + H * 0.08, hz + H * 0.3, 0x15121c)); // eyes
  if (shape === 'deer') { g.push(S(0.5, 0.25, 0.1, 0.1, 0, H + 0.1, -L * 0.52, 0xffffff));
    for (const s of [-1, 1]) { g.push(Bx(0.05, 0.5, 0.05, s * 0.12, hy + 0.45, hz - 0.05, 0x6b4a2b), Bx(0.05, 0.25, 0.05, s * 0.22, hy + 0.6, hz, 0x6b4a2b).rotateZ(0)); g.push(Cn(0.06, 0.2, s * 0.15, hy + 0.3, hz - 0.1, 0, darker(c, 0.8))); } }
  if (shape === 'wolf') { g.push(Cn(0.08, 0.2, -0.12, hy + 0.25, hz - 0.05, 0, c), Cn(0.08, 0.2, 0.12, hy + 0.25, hz - 0.05, 0, c), S(0.5, 0.2, 0.18, 0.4, 0, hy - 0.05, hz + 0.3, darker(c, 1.2)));
    g.push(S(0.5, 0.18, 0.18, 0.6, 0, H + 0.2, -L * 0.65, c)); }
  return (geoCache[kind] = merge(g));
}
const legCache = {};
function legGeo(kind) { if (legCache[kind]) return legCache[kind]; const H = KINDS[kind].h; return (legCache[kind] = merge([paint(new THREE.CylinderGeometry(H * 0.13, H * 0.09, H * 0.75, 6).translate(0, -H * 0.37, 0), darker(KINDS[kind].color, 0.75))])); }

// v0.48: animated 3D models — Quaternius "Ultimate Animated Animal Pack" (CC0, public domain): they walk, gallop,
// eat, attack, flinch and die. Each file holds the GLB as base64 so it loads on any host (no data: or blob: URLs:
// the models use plain colours, no textures). Animals that spawned before their model arrived switch over when it
// does; if a model can't load, the shape-built animals above stay.
const models = {};
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const CLIP = { idle: /^Idle$/, walk: /^Walk$/, run: /^Gallop$/, attack: /^Attack/, death: /^Death$/, hit: /^Idle_HitReact1$/, eat: /^Eating$/ };
async function loadModel(kind) {
  const j = await (await fetch(`assets/models/${kind}.json`)).json();
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(bytes(j.glb).buffer, '', ok, no));
  const root = gltf.scene;
  // one draw call per animal: bake each part's colour into the vertices and merge the parts into one skinned mesh
  const parts = []; root.traverse(o => { if (o.isSkinnedMesh) parts.push(o); });
  if (parts.length > 1) {
    const geos = parts.map(o => { const g = o.geometry.clone(), n = g.attributes.position.count, c = o.material.color, vc = g.attributes.color, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const f = vc ? [vc.getX(i), vc.getY(i), vc.getZ(i)] : [1, 1, 1]; col[i * 3] = c.r * f[0]; col[i * 3 + 1] = c.g * f[1]; col[i * 3 + 2] = c.b * f[2]; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
      for (const k of ['position', 'normal', 'skinWeight']) { const a = g.attributes[k]; if (a && (a.normalized || !(a.array instanceof Float32Array))) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } }
      return g; });
    const merged = new THREE.SkinnedMesh(mergeGeometries(geos), toon(0xffffff, { vertexColors: true, unique: true }));
    merged.bind(parts[0].skeleton, parts[0].bindMatrix); merged.castShadow = true; merged.frustumCulled = false;
    parts[0].parent.add(merged); for (const o of parts) o.parent.remove(o);
  } else root.traverse(o => { if (o.isMesh) { o.material = toon(o.material.color.getHex(), { unique: true }); o.castShadow = true; o.frustumCulled = false; } });
  const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
  const k = KINDS[kind].tall / size.y;
  const clips = {}; for (const [name, re] of Object.entries(CLIP)) clips[name] = gltf.animations.find(c => re.test(c.name));
  models[kind] = { root, scale: k, lift: -box.min.y * k, clips };
  for (const a of animals) if (a.kind === kind && a.legs.length) useModel(a);
}
for (const kind of Object.keys(KINDS)) loadModel(kind).catch(e => console.warn('animal model', kind, e));
function useModel(a) {
  const M = models[a.kind];
  a.g.remove(a.body); for (const l of a.legs) a.g.remove(l);
  const inst = cloneSkinned(M.root); inst.scale.setScalar(M.scale); inst.position.y = M.lift;
  a.body = new THREE.Group(); a.body.add(inst); a.g.add(a.body); a.legs = [];
  a.mixer = new THREE.AnimationMixer(inst); a.acts = {};
  for (const [name, clip] of Object.entries(M.clips)) if (clip) { const act = a.mixer.clipAction(clip); if (name === 'attack' || name === 'death' || name === 'hit') { act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; } a.acts[name] = act; }
  a.act = null; play(a, 'idle');
}
// cross-fade to a clip; one-shot clips (attack, hit, death) restart each time
function play(a, name, speed = 1) {
  const act = a.acts?.[name]; if (!act) return;
  act.timeScale = speed;
  if (a.act === act && !(name === 'attack' || name === 'hit')) return;
  act.reset().play(); if (a.act && a.act !== act) a.act.crossFadeTo(act, name === 'death' ? 0.15 : 0.25, false); a.act = act;
}

// Creatures the owner made in My workplace (js/creations.js): a textured GLB with the clips idle, walk, run, slash, hurt.
// like: 'wolf' hunts you, 'deer' walks about and only runs when hurt. Nothing to butcher; a dead one fades from the map.
export function addMadeKind(id, k, gltf) {
  const root = gltf.scene, clip = n => gltf.animations.find(c => c.name === n), box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), s = k.tall / size.y;
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material.envMapIntensity = 0.8; } });
  KINDS[id] = { ...k, made: true, loot: {}, h: k.tall * 0.6, len: Math.max(0.6, Math.min(3, Math.max(size.x, size.z) * s)), color: 0x777777 };
  models[id] = { root, scale: s, lift: -box.min.y * s, clips: { idle: clip('idle'), walk: clip('walk'), run: clip('run'), attack: clip('slash'), hit: clip('hurt') } };
}
export const animals = [];
function spawn(kind, x, z) {
  const k = KINDS[kind], g = new THREE.Group();
  if (models[kind]) {
    g.position.set(x, heightAt(x, z), z); G.scene.add(g);
    const a = add(kind, k, g, [], new THREE.Group()); g.add(a.body); useModel(a); return a;
  }
  const body = new THREE.Mesh(bodyGeo(kind), MAT); body.castShadow = true; g.add(body);
  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const l = new THREE.Mesh(legGeo(kind), MAT); l.position.set(sx * k.h * 0.25, k.h * 0.8, sz * k.len * 0.3); g.add(l); legs.push(l); }
  g.position.set(x, heightAt(x, z), z); G.scene.add(g);
  return add(kind, k, g, legs, body);
}
function add(kind, k, g, legs, body) {
  const a = { kind, k, g, pos: g.position, legs, body, hp: k.hp, alive: true, rot: Math.random() * 6, state: 'wander', t: 0, phase: Math.random() * 6, cd: 0, kx: 0, kz: 0 };
  a.onHit = dmg => hurt(a, dmg); a.aimY = k.h; a.hitR = Math.max(0.6, k.len * 0.6);
  animals.push(a);
  return a;
}
function hurt(a, dmg) {
  if (!a.alive) return;
  const like = a.k.like || a.kind;
  a.hp -= dmg; damageNumber(a.pos.x, a.pos.y + a.k.h + 0.6, a.pos.z, dmg);
  burst(a.pos.x, a.pos.y + a.k.h, a.pos.z, 0x9a1018, 6, 3); impact(a.pos.x, a.pos.y + a.k.h, a.pos.z, 0xffffff, 0.4); sfx.hit();
  a.state = like === 'stag' || like === 'wolf' ? 'attack' : 'flee';
  if (a.hp > dmg && a.mixer && a.kind !== 'deer' && a.kind !== 'fox') { play(a, 'hit', 1.6); a.hitT = 0.35; }
  for (const o of animals) if (o.kind === a.kind && o.alive && Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < 20) o.state = a.state;   // herd reacts
  if (a.hp <= 0) die(a);
}
function die(a) {
  a.alive = false;
  if (a.mixer && a.acts.death) play(a, 'death', 1.3); else { a.g.rotation.z = Math.PI / 2; a.g.position.y += a.k.h * 0.3; }
  if (a.k.made) { a.deadT = 0; return; }
  G.emit('animalKilled', a);
  a.inter = addInteractable({ getPos: () => a.pos, r: 2.4, label: () => `Butcher the ${a.k.name.toLowerCase()}`, action: () => {
    const inv = G.save.inv, got = [], bonus = G.skillMul?.('hunt') || 1;
    for (const [item, n] of Object.entries(a.k.loot)) { const c = Math.max(1, Math.round(n * bonus)); inv[item] = (inv[item] || 0) + c; got.push(`${c} ${item}`); }
    toast('Butchered: ' + got.join(', ')); sfx.pickup(); burst(a.pos.x, a.pos.y + 0.4, a.pos.z, 0x9a1018, 10, 2);
    removeInteractable(a.inter); G.scene.remove(a.g); animals.splice(animals.indexOf(a), 1);
    G.emit('butchered', a);
  } });
  a.deadT = 0;
}

function pickKind(x, z) {
  const r = Math.random(), b = G.biomeAt ? G.biomeAt(x, z) : {};
  if (b.snow > 0.5) return r < 0.45 ? 'wolf' : r < 0.75 ? 'deer' : 'fox';
  if (b.swamp > 0.5) return r < 0.5 ? 'stag' : r < 0.75 ? 'fox' : 'deer';
  if (isNight() && r < 0.3) return 'wolf';
  if (r < 0.35) return 'fox';
  if (r < 0.7) return 'deer';
  if (r < 0.88) return 'stag';
  return 'wolf';
}

let spawnT = 0;
export const animalSystem = {
  init() {
    G.meleeTargets = () => animals.filter(a => a.alive).map(a => ({ pos: a.pos, onHit: a.onHit, r: a.hitR }));
    G.extraTargets = () => animals.filter(a => a.alive);
    G.animalList = () => animals;
    G.spawnAnimal = spawn;
  },
  update(dt) {
    const P = G.player;
    spawnT -= dt;
    if (spawnT <= 0) {
      spawnT = 2;
      if (animals.filter(a => a.alive).length < 14) {
        const ang = Math.random() * 6.28, d = 70 + Math.random() * 60;
        const x = P.pos.x + Math.sin(ang) * d, z = P.pos.z + Math.cos(ang) * d;
        if (Math.abs(x) < HALF - 30 && Math.abs(z) < HALF - 30 && heightAt(x, z) > WATER + 1 && heightAt(x, z) < 70 && !nearLocation(x, z, 25) && !(G.biomeAt && G.biomeAt(x, z).city > 0.4)) {
          const kind = pickKind(x, z), n = kind === 'wolf' ? 3 : kind === 'deer' ? 2 + Math.floor(Math.random() * 2) : kind === 'fox' ? 1 : 1;
          for (let i = 0; i < n; i++) spawn(kind, x + (Math.random() - 0.5) * 6, z + (Math.random() - 0.5) * 6);
        }
      }
    }
    const loud = P.sprinting ? 1.6 : P.moving ? 1 : 0.6;
    for (let i = animals.length - 1; i >= 0; i--) {
      const a = animals[i], k = a.k;
      const dx = P.pos.x - a.pos.x, dz = P.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 190) { if (a.inter) removeInteractable(a.inter); G.scene.remove(a.g); animals.splice(i, 1); continue; }
      if (!a.alive) { if (a.k.made) { a.deadT += dt; if (a.deadT > 40) { G.scene.remove(a.g); animals.splice(i, 1); } continue; } if (a.mixer && d < 100) a.mixer.update(dt); continue; }
      a.cd -= dt; a.t -= dt;
      let speed = 0, face = null; const kind = k.like || a.kind;
      if (k.made && a.home && a.state === 'wander' && Math.hypot(a.pos.x - a.home.x, a.pos.z - a.home.z) > 9) { a.rot = Math.atan2(a.home.x - a.pos.x, a.home.z - a.pos.z); a.walk = true; }   // stays near its place
      if (kind === 'fox' || kind === 'deer') {
        if (d < (k.scared || 0) * loud * (G.player.elevated ? 0.4 : 1)) a.state = 'flee';
        if (a.state === 'flee') { face = Math.atan2(-dx, -dz); speed = k.run; if (d > (k.scared || 12) * 2.5) a.state = 'wander'; }
      } else {
        const range = kind === 'wolf' ? k.hunt * (isNight() ? 1.4 : 1) : k.angry;
        if (d < range && !G.dead && !G.driving) a.state = 'attack';
        if (a.state === 'attack') {
          if (a.hp < k.hp * 0.3 || d > range * 2.5) { a.state = a.hp < k.hp * 0.3 ? 'flee' : 'wander'; a.warned = false; }
          face = Math.atan2(dx, dz); speed = d > 1.6 ? k.run : 0;
          // v0.48: a warning before the first attack (the stag paws and lowers its antlers, the wolf crouches and growls),
          // then the stag charges faster; every bite or gore is a visible lunge
          if (!a.warned) { a.warned = true; a.windT = kind === 'stag' ? 0.9 : 0.5; if (d < 40) sfx.groan(a.pos.x, a.pos.z, kind === 'stag' ? 1.1 : 2.2); }
          if (a.windT > 0) { a.windT -= dt; speed = 0; }
          else if (kind === 'stag' && d > 2.5) speed = k.run * 1.25;
          if (d < 1.8 && a.cd <= 0 && !G.player.elevated && !(a.windT > 0)) { a.cd = 1.2; a.atkT = a.mixer ? 0.6 : 0.35; P.hurt(k.dmg, kind, a); if (kind === 'stag') { G.player.pos.x += dx / d * 1.5; G.player.pos.z += dz / d * 1.5; } }
        }
        if (a.state === 'flee') { face = Math.atan2(-dx, -dz); speed = k.run; if (d > 60) a.state = 'wander'; }
      }
      if (a.state === 'wander') {
        if (a.t <= 0) { a.t = 2 + Math.random() * 5; a.rot += (Math.random() - 0.5) * 2.5; a.walk = Math.random() < 0.55; a.graze = !a.walk && Math.random() < 0.6; }
        speed = a.walk ? k.speed : 0;
      }
      if (face !== null) { let r = face - a.rot; r = Math.atan2(Math.sin(r), Math.cos(r)); a.rot += r * Math.min(1, dt * 6); }
      a.pos.x += Math.sin(a.rot) * speed * dt; a.pos.z += Math.cos(a.rot) * speed * dt;
      if (heightAt(a.pos.x, a.pos.z) < WATER + 0.3) { a.pos.x -= Math.sin(a.rot) * speed * dt * 2; a.pos.z -= Math.cos(a.rot) * speed * dt * 2; a.rot += 1.5; }
      collide(a.pos, k.len * 0.35);
      a.pos.y = heightAt(a.pos.x, a.pos.z);
      a.g.rotation.y = a.rot;
      const animR = quality() === 'low' ? 55 : 100;   // v0.49: on Low, animals far away stand still (no animation work)
      if (d < animR && a.mixer) {   // v0.48: animated model — pick the clip from what the animal is doing
        if (a.hitT > 0) a.hitT -= dt;
        if (a.atkT > 0) { a.atkT -= dt; if (!a.atkPlayed) { play(a, 'attack', 1.4); a.atkPlayed = true; } }
        else { a.atkPlayed = false;
          if (a.hitT > 0) {}
          else if (speed > k.speed * 1.4) play(a, 'run', Math.max(0.7, speed / (k.run * 0.8)));
          else if (speed > 0.1) play(a, 'walk', Math.max(0.6, speed / k.speed));
          else play(a, a.state === 'wander' && a.graze ? 'eat' : 'idle'); }
        a.tick = (a.tick || 0) + dt; if (d < 35 || (a.frame = !a.frame)) { a.mixer.update(a.tick); a.tick = 0; }   // past 35 m, animate every other frame
      } else if (d < 100 && !a.mixer) {   // shape-built animal: swing the legs
        a.phase += dt * (3 + speed * 2);
        const s = Math.sin(a.phase) * Math.min(1, speed / 2) * 0.7;
        if (a.legs.length) { a.legs[0].rotation.x = s; a.legs[3].rotation.x = s; a.legs[1].rotation.x = -s; a.legs[2].rotation.x = -s; }
        else a.body.rotation.x = Math.sin(a.phase * 2) * 0.07 * Math.min(1, speed / 3);   // models have no leg bones: they rock as they run
        a.body.position.y = Math.abs(Math.cos(a.phase)) * (a.legs.length ? 0.06 : 0.12) * Math.min(1, speed / 3);
        if (a.windT > 0) { a.body.rotation.x = 0.18; a.body.position.y = -0.04; }                       // head down, ready
        if (a.atkT > 0) { a.atkT -= dt; const t = Math.sin((1 - a.atkT / 0.35) * Math.PI);           // lunge: dip, then throw the head forward
          a.body.rotation.x = 0.35 * t; a.body.position.z = 0.35 * t; if (a.kind === 'wolf') a.body.position.y += 0.25 * t; }
        else a.body.position.z = 0;
      }
      if (a.kind === 'wolf' && a.state === 'attack' && Math.random() < dt * 0.15) sfx.groan(a.pos.x, a.pos.z, 2.2);
    }
  }
};
