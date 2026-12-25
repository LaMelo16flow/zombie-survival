// The owner's own creations, added from My workplace without touching the code (same files as in Primal Bond).
// models/workplace/places.json: where they can stand. models/workplace/list.json: what is in the game.
// kind: 'thing' (stands still, solid), 'friend' (walks about, runs when hurt), 'enemy' (hunts you, about as strong as a wolf; bigger ones are tougher).
import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { G } from './state.js';
import { heightAt, blockedAt, addCircle, inWater, addCullable } from './world.js';
import { addMadeKind, animals } from './animals.js';

const DIR = 'models/workplace/';
export const creations = [];
const read = f => fetch(DIR + f, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// open ground near the place first; every creation tries its own spiral, so they do not stand in each other
function spot(p, n, radius) {
  const at = p.home ? G.save.ab?.home : p; if (!at) return null;
  for (const open of [2, 1, 0.3]) for (let i = 0; i < 90; i++) { const a = (n * 7 + i) * 2.4, d = Math.min(p.r, (p.home ? 9 : 1.5) + radius + (n % 4) * 1.6 + i * 0.3), x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d;
    if (!inWater(x, z) && !blockedAt(x, z, radius + open) && creations.every(c => !c.home || Math.hypot(c.home.x - x, c.home.z - z) > c.r + radius + 0.5)) return { x, z }; }
  return null;
}

async function load() {
  const [P, L] = await Promise.all([read('places.json'), read('list.json')]); if (!P || !Array.isArray(L?.items) || !L.items.length) return;
  const loader = new GLTFLoader();
  const got = await Promise.all(L.items.slice(0, 40).map(async (e, n) => { try {
    const p = P.places.find(q => q.id === e.place); if (!p || !/^[\w-]+\.glb$/.test(e.file || '')) return null;
    const tall = clamp(+e.height || 1.5, 0.2, 12), gltf = await loader.loadAsync(DIR + e.file), id = 'made' + n, size = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()), r = Math.max(size.x, size.z) / size.y * tall / 2;
    const moves = gltf.animations.length > 0 && e.kind !== 'thing';
    if (moves) addMadeKind(id, { name: e.name, like: e.kind === 'enemy' ? 'wolf' : 'deer', tall, hp: Math.round(45 * clamp(tall, 0.7, 4)), speed: 1.1, run: e.kind === 'enemy' ? 5.2 : 6, hunt: 15, dmg: Math.round(9 * clamp(tall / 1.5, 0.7, 2.2)) }, gltf);
    return { e, p, id, r: Math.min(r, 4), n, tall, gltf, moves, t: 0 };
  } catch (err) { console.warn('creation', e?.name, err); return null; } }));
  for (const c of got) { if (!c) continue; const s = spot(c.p, c.n, Math.min(c.r * 0.8, 3)); if (!s) { console.warn('no room for', c.e.name); continue; } c.home = s; creations.push(c);
    if (c.moves) continue;
    const o = c.gltf.scene, box = new THREE.Box3().setFromObject(o), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), k = c.tall / size.y, g = new THREE.Group();
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.material.envMapIntensity = 0.8; } }); o.scale.setScalar(k); o.position.set(-mid.x * k, -box.min.y * k, -mid.z * k);
    g.add(o); g.position.set(s.x, heightAt(s.x, s.z), s.z); g.rotation.y = c.n * 2.1; G.scene.add(g); c.obj = g; addCullable(g, s.x, s.z, c.tall + c.r, 260); addCircle(s.x, s.z, clamp(c.r * 0.8, 0.25, 4)); }
}

export const creationSystem = {
  init() { creations.length = 0; this.ready = false; this.wait = false; },
  update(dt) {
    if (!this.ready) { if (this.wait || !G.save.ab?.home) return; this.wait = true; load().catch(e => console.warn('creations', e)).then(() => { this.ready = true; }); return; }
    const P = G.player.pos;
    for (const c of creations) { if (!c.moves || (window.__try && c.e.kind === 'enemy' && c.e.name !== window.__try.name)) continue;   // trying one creation: other enemies stay away
      if (c.a && !animals.includes(c.a)) { c.t = c.a.alive ? 0 : 90; c.a = null; }   // too far away: it waits at home. Killed: another one comes later
      c.t -= dt; const d = Math.hypot(P.x - c.home.x, P.z - c.home.z);
      if (!c.a && c.t <= 0 && d < 150 && d > (c.e.kind === 'enemy' ? 17 : 4)) { c.a = G.spawnAnimal(c.id, c.home.x, c.home.z); c.a.home = c.home; }
    }
  }
};
