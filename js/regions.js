import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { biome } from './world.js';
import { SOFT_DOT } from './style.js';
import { buildTown } from './town.js';
import { buildCountry } from './country.js';
import { banner } from './ui.js';
import { ARMOR } from './items.js';

/*
  THE BIGGER WORLD — regions around the original valley:
  • Ashford (the middle): a small town of houses, shops and yards (town.js), lots of zombies and loot.
  • The Frozen North (north): snowy peaks, falling snow, frozen zombies — and the cold: keep warm
    with armour, a campfire or a car, or you start freezing.
  • The Drowned Marsh (south-west): half-flooded bog, thick fog, drowned zombies, herbs and boars.
*/
/* ---------- Falling snow (follows the camera) ---------- */
let snow, snowPos;
const NS = 1200, BOX = 40;
function buildSnow(scene) {
  const geo = new THREE.BufferGeometry(); snowPos = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) snowPos.set([Math.random() * BOX, Math.random() * 24, Math.random() * BOX], i * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snow = new THREE.Points(geo, new THREE.PointsMaterial({ map: SOFT_DOT, color: 0xffffff, size: 4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  snow.frustumCulled = false; scene.add(snow);
}

const NAMES = { city: ['The Ruins of Ashford', 'Toxic air. Full of the Burned — and of what people left behind'], ridge: ['The Scorched Ridge', 'High ground. The Iron Order watches from here'], dust: ['The Dust Flats', 'Open ground. Nowhere to hide from an ash storm'] };
let current = null;

export const regionSystem = {
  init() {
    buildTown(G.scene, buildCountry); buildSnow(G.scene);
    G.regionFx = { fog: 0, snow: 0, city: 0 };
    G.biomeAt = biome;
  },
  update(dt) {
    const P = G.player.pos, b = biome(P.x, P.z), fx = G.regionFx;
    fx.fog += ((b.swamp * 0.75) - fx.fog) * Math.min(1, dt);
    fx.snow += ((b.snow > 0.3 ? b.snow : 0) - fx.snow) * Math.min(1, dt);
    fx.city = b.city;
    // entering a region shows its name once per visit
    const now = b.city > 0.6 ? 'city' : b.ridge > 0.6 ? 'ridge' : b.dust > 0.6 ? 'dust' : null;
    if (now !== current) { current = now; if (now) { banner(NAMES[now][0], NAMES[now][1], 3.5); G.save.world.regions = G.save.world.regions || []; if (!G.save.world.regions.includes(now)) { G.save.world.regions.push(now); G.addXP?.(60); } } }
    // snowfall
    snow.material.opacity = fx.snow * 0.9; snow.visible = fx.snow > 0.03;
    if (snow.visible) {
      for (let i = 0; i < NS; i++) {
        const o = i * 3; snowPos[o + 1] -= dt * (2.2 + (i % 5) * 0.3); snowPos[o] += Math.sin(G.time + i) * dt * 0.6;
        if (snowPos[o + 1] < 0) { snowPos[o + 1] += 24; snowPos[o] = Math.random() * BOX; snowPos[o + 2] = Math.random() * BOX; }
      }
      snow.geometry.attributes.position.needsUpdate = true;
      const c = G.camera.position; snow.position.set(c.x - BOX / 2, c.y - 12, c.z - BOX / 2);
    }
    // the cold
    const st = G.save.stats; if (st.warmth === undefined) st.warmth = 100;
    const night = G.save.world.hour >= 20 || G.save.world.hour < 6;
    const nearFire = G.nearStation?.('fire') || G.driving;
    const armour = (ARMOR[G.save.inv.armor] || ARMOR.none).block;   // jackets keep you warm too
    if (b.snow > 0.5 && !nearFire) st.warmth = Math.max(0, st.warmth - dt * (1.6 + (night ? 1.2 : 0) + (G.weather?.rain || 0)) * (1 - armour * 1.3));
    else st.warmth = Math.min(100, st.warmth + dt * (nearFire ? 8 : 2.5));
    if (st.warmth <= 0) { G.player.hurt(dt * 2, 'cold'); if (!this.warned) { G.toast?.('You are freezing! Find a fire or get in a car.', 3); this.warned = true; } }
    else if (st.warmth > 30) this.warned = false;
  }
};
