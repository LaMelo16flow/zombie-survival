import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { addFlat, heightAt, addBox, addCircle, addCullable, addOBox, addSlab, withTop, removeCollider } from './world.js';
import { addInteractable } from './interact.js';
import { spawnGroup } from './zombies.js';
import { toast, banner } from './ui.js';
import { sfx } from './audio.js';
import { rng } from './util.js';
import { toon, paint, merge, grimy, lightShaft, LOW_GFX } from './style.js';
import { houseInterior, multiStory, updateInteriors, furniture, addSeat, houses, roofs } from './interiors.js';
import { registerDoor } from './defenses.js';
import { addSpinner } from './props.js';
import { scaleCount, diff } from './difficulty.js';
import { MELEE } from './items.js';

// The places to explore. "type" decides buildings and loot.
export const LOCATIONS = [   // THE LAST BREATH map (ids kept so older systems still find their places)
  // the Ruins of Ashford (middle of the map, toxic air)
  { id: 'shelter',  name: 'Shelter 9',            type: 'shelter',  x: 30,   z: 222,  r: 20 },
  { id: 'downtown', name: 'Ashford Centre',        type: 'city',     x: 0,    z: 0,    r: 46 },
  { id: 'offices',  name: 'Meridian Tower',        type: 'offices',  x: 120,  z: -130, r: 24 },
  { id: 'apts',     name: 'Cole Street Apartments', type: 'apartment', x: -150, z: 100, r: 24 },
  { id: 'police',   name: 'Ashford Police HQ',     type: 'police',   x: -130, z: -150, r: 26 },
  { id: 'gunshop',  name: 'Iron & Lead',           type: 'gunshop',  x: 170,  z: 140,  r: 18 },
  { id: 'mall',     name: 'Ashford Galleria',      type: 'mall',     x: -150, z: -20,  r: 40 },
  { id: 'school',   name: 'Ashford High',          type: 'school',   x: -40,  z: 150,  r: 26 },
  { id: 'hospital', name: 'St. Agnes Hospital',    type: 'hospital', x: 200,  z: -220, r: 34 },
  // around the city
  { id: 'haven',    name: 'Greyhaven',             type: 'camp',     x: 345,  z: 90,   r: 34, faction: 'haven' },
  { id: 'pine',     name: 'Ashford Southside',     type: 'town',     x: 60,   z: 380,  r: 45 },
  { id: 'gas',      name: 'Route 4 Gas',           type: 'gas',      x: -330, z: 200,  r: 22 },
  { id: 'farm',     name: 'Kerr Farm',             type: 'farm',     x: -640, z: 320,  r: 32 },
  { id: 'steel',    name: 'The Overpass',          type: 'raider',   x: -560, z: -90,  r: 34, faction: 'wolves' },
  { id: 'tower',    name: 'Station Kilo',          type: 'tower',    x: -40,  z: -620, r: 28, faction: 'order' },
  { id: 'fort',     name: 'The Great Air Plant',   type: 'military', x: -430, z: -520, r: 45 },
  { id: 'lab',      name: 'The Glasshouse',        type: 'lab',      x: -300, z: 640,  r: 30 },
  { id: 'prison',   name: 'Blackmoor Works',       type: 'prison',   x: 380,  z: 620,  r: 48 },
  { id: 'hollow',   name: 'Harrow End',            type: 'village',  x: -420, z: 420,  r: 50 },
  { id: 'mill',     name: 'Old Pump House',        type: 'mill',     x: 600,  z: 330,  r: 26 },
  { id: 'bayou',    name: 'River Shacks',          type: 'bayou',    x: 620,  z: -200, r: 32 },
  { id: 'lodge',    name: 'Burnt Pines Lodge',     type: 'lodge',    x: 260,  z: -560, r: 30 },
  { id: 'radar',    name: 'Eden — the Sealed Gate', type: 'radar',   x: 700,  z: -660, r: 26 }
];

const LOOT = {
  shelter:  { food: [1, 2], water: [1, 2], meds: [0, 1], cloth: [1, 2] },
  town:     { food: [0, 2], water: [0, 2], meds: [0, 1], wood: [0, 2], scrap: [0, 1], ammo: [0, 3], fuel: [0, 1], cloth: [0, 2] },
  gas:      { food: [1, 3], water: [1, 3], scrap: [1, 3], fuel: [1, 2], metal: [0, 1] },
  farm:     { food: [1, 4], water: [0, 2], wood: [2, 5], seeds: [1, 3], veg: [0, 2], rope: [0, 1] },
  hospital: { meds: [1, 3], water: [0, 2], cloth: [1, 3], bandage: [0, 2] },
  military: { ammo: [4, 12], meds: [0, 1], scrap: [1, 2], fuel: [0, 1], metal: [1, 2], gun: 0.25 },
  mall:     { food: [1, 3], water: [1, 3], scrap: [0, 2], cloth: [1, 3], melee: 0.2 },
  lab:      { meds: [1, 2], scrap: [1, 3], metal: [0, 2], herbs: [0, 2] },
  police:   { ammo: [3, 10], meds: [0, 1], scrap: [0, 2], cloth: [0, 1], gun: 0.2, armor: 0.12 },
  apartment:{ food: [0, 2], water: [0, 2], cloth: [0, 2], meds: [0, 1], scrap: [0, 1], herbs: [0, 1] },
  school:   { food: [0, 2], water: [0, 1], cloth: [1, 2], meds: [0, 1], rope: [0, 1], scrap: [0, 1] },
  house_kitchen: { food: [1, 3], water: [1, 2], veg: [0, 1] },
  city:     { food: [0, 2], water: [0, 2], meds: [0, 1], scrap: [1, 3], metal: [0, 2], ammo: [0, 6], cloth: [0, 2] },
  gunshop:  { ammo: [8, 20], bolts: [0, 8], scrap: [0, 2], gun: 0.35, armor: 0.1 },
  offices:  { scrap: [1, 3], metal: [0, 2], meds: [0, 1], cloth: [0, 2], water: [0, 2] },
  lodge:    { food: [1, 3], cloth: [1, 3], leather: [0, 2], meds: [0, 1], fuel: [0, 1] },
  radar:    { metal: [1, 3], scrap: [1, 3], ammo: [2, 8], armor: 0.12 },
  bayou:    { herbs: [1, 3], food: [0, 2], rope: [0, 1], fuel: [0, 1], hide: [0, 1] },
  mill:     { wood: [2, 5], rope: [0, 1], seeds: [1, 3], scrap: [0, 2] },
  prison:   { ammo: [2, 8], meds: [0, 2], cloth: [1, 3], metal: [0, 2], scrap: [1, 2], armor: 0.1 },
  village:  { food: [1, 4], water: [1, 2], seeds: [1, 3], veg: [1, 3], rope: [0, 1], wood: [1, 3], cloth: [0, 2] },
  camp: {}, raider: {}, tower: {},
  // Ashford's houses and shops (town.js): most cupboards are empty two years on
  sofa:      { scrap: [0, 1, 0.3], ammo: [1, 3, 0.15], cloth: [0, 1, 0.3] },
  living:    { cloth: [0, 1, 0.35], scrap: [0, 1, 0.3], ammo: [1, 2, 0.12], meds: [1, 1, 0.06], rope: [1, 1, 0.08] },
  cupboard:  { food: [1, 2, 0.45], water: [1, 1, 0.3] },
  oven:      { food: [1, 1, 0.2], scrap: [1, 1, 0.15] },
  fridge:    { water: [1, 2, 0.35], food: [1, 1, 0.12], veg: [1, 1, 0.05] },
  bed:       { ammo: [1, 4, 0.2], cloth: [1, 1, 0.3], meds: [1, 1, 0.08], bat: 0.04 },
  wardrobe:  { cloth: [1, 2, 0.6], leather: [1, 1, 0.12], bat: 0.06 },
  dresser:   { cloth: [1, 2, 0.45], meds: [1, 1, 0.1], ammo: [1, 2, 0.12] },
  nightstand:{ meds: [1, 1, 0.18], ammo: [1, 3, 0.2], bandage: [1, 1, 0.15], disinfect: [1, 1, 0.08] },
  medicine:  { meds: [1, 1, 0.35], bandage: [1, 2, 0.45], disinfect: [1, 1, 0.35], suture: [1, 1, 0.12], herbs: [1, 1, 0.1] },
  desk:      { scrap: [1, 1, 0.3], ammo: [1, 2, 0.12], cloth: [1, 1, 0.2], meds: [1, 1, 0.06] },
  tools:     { scrap: [1, 2, 0.6], metal: [1, 1, 0.3], rope: [1, 1, 0.3], wood: [1, 2, 0.35], fuel: [1, 1, 0.2], axe: 0.05, sledge: 0.03 },
  trunk:     { fuel: [1, 1, 0.3], scrap: [1, 2, 0.35], water: [1, 1, 0.2], food: [1, 1, 0.15], rope: [1, 1, 0.15] },
  grocery:   { food: [1, 3, 0.55], water: [1, 2, 0.45] },
  pharmacy:  { meds: [1, 2, 0.5], bandage: [1, 2, 0.55], disinfect: [1, 2, 0.5], suture: [1, 2, 0.35], splint: [1, 1, 0.2], herbs: [1, 1, 0.15] },
  hardware:  { scrap: [1, 3, 0.6], metal: [1, 2, 0.4], rope: [1, 1, 0.35], wood: [1, 2, 0.45], fuel: [1, 1, 0.2], axe: 0.06, sledge: 0.04 },
  diner:     { food: [1, 2, 0.45], water: [1, 2, 0.35] },
  bar:       { water: [1, 2, 0.4], food: [1, 1, 0.2], ammo: [1, 3, 0.12], disinfect: [1, 1, 0.3] },
  clothes:   { cloth: [1, 3, 0.65], leather: [1, 1, 0.2], armor: 0.03 },
  pawn:      { ammo: [2, 6, 0.4], scrap: [1, 2, 0.4], gun: 0.06, melee: 0.08 },
  shop:      { scrap: [1, 2, 0.4], cloth: [1, 1, 0.3], food: [1, 1, 0.2], water: [1, 1, 0.2] },
  register:  { scrap: [1, 1, 0.3], ammo: [1, 2, 0.1] },
  storage:   { scrap: [1, 2, 0.45], wood: [1, 2, 0.4], cloth: [1, 2, 0.3], food: [1, 1, 0.2], water: [1, 1, 0.2] },
  warehouse: { scrap: [1, 3, 0.55], metal: [1, 2, 0.35], wood: [1, 3, 0.5], rope: [1, 1, 0.3], fuel: [1, 1, 0.25] },
  church:    { cloth: [1, 2, 0.45], water: [1, 2, 0.35], food: [1, 1, 0.25], meds: [1, 1, 0.15] },
  motel:     { cloth: [1, 1, 0.3], ammo: [1, 2, 0.15], water: [1, 1, 0.2] },
  campsite:  { food: [1, 2, 0.5], water: [1, 2, 0.5], cloth: [1, 1, 0.4], ammo: [1, 3, 0.25], meds: [1, 1, 0.15], rope: [1, 1, 0.3], suture: [1, 1, 0.08] },
  truck:     { food: [1, 3, 0.45], water: [1, 3, 0.45], scrap: [1, 3, 0.5], fuel: [1, 1, 0.3], cloth: [1, 2, 0.3], meds: [1, 1, 0.12] }
};

const mats = {};
const M = c => mats[c] || (mats[c] = toon(c, { see: true }));   // cut away in the isometric view
const GHOST = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
function ghost(o, on) { if (o.userData.ghost === on) return; o.userData.ghost = on; o.traverse(m => { if (!m.isMesh) return; if (on) { m.userData.mat0 = m.material; m.material = GHOST; } else if (m.userData.mat0) m.material = m.userData.mat0; }); }
G.campSpots = () => LOCATIONS.filter(l => l.faction).map(l => ({ x: l.x, z: l.z, r: l.r }));   // where the camp ambience plays
export const buildings = [];   // {x,z,hw,hd,roof} — roofs hide when you walk inside

// Hollow building with a door gap in the front (+z) wall.
const DECO = toon(0xffffff, { vertexColors: true, unique: true });
// style: 'house' | 'farm' (porch, shutters) | 'brick' (cornice, lintels) | 'concrete' (stencils, stains) | 'shop' (awning, display window)
function building(scene, x, z, w, d, h, color, roofColor = 0xc0574a, style = 'house') {
  const y = heightAt(x, z), T = 0.3, door = 2.2;
  const g = new THREE.Group(); g.position.set(x, y, z);
  const wall = (wx, wz, ww, wd) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ww, h, wd), M(color));
    m.position.set(wx, h / 2, wz); m.castShadow = m.receiveShadow = true; g.add(m);
    addBox(x + wx, z + wz, ww, wd, y + h + 0.4);      // the height lets the camera know it can't pass through
  };
  wall(0, -d / 2, w, T);                 // back
  wall(-w / 2, 0, T, d); wall(w / 2, 0, T, d);  // sides
  const side = (w - door) / 2;
  wall(-(door / 2 + side / 2), d / 2, side, T); wall(door / 2 + side / 2, d / 2, side, T); // front with door
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(door, h - 2.4, T), M(color)); lintel.position.set(0, 2.4 + (h - 2.4) / 2, d / 2); g.add(lintel);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), M(0x5b5048)); floor.position.y = 0.05; floor.receiveShadow = true; g.add(floor);
  // ---- v0.42 detail: trims, windows, door frame, step; pitched roofs on homes, parapets on big blocks
  const trimCol = shadeHex(color, 1.12, 0xf4f1ea), baseCol = shadeHex(color, 0.62), rnd = rng(Math.round(x * 31 + z * 17));
  const box = (bw, bh, bd, bx, by, bz, col, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M(col)); m.position.set(bx, by, bz); m.rotation.y = ry; m.castShadow = true; g.add(m); return m; };
  // plinth (skipping the door) and corner posts
  box(w + 0.12, 0.42, T + 0.12, 0, 0.21, -d / 2, baseCol); box(T + 0.12, 0.42, d + 0.12, -w / 2, 0.21, 0, baseCol); box(T + 0.12, 0.42, d + 0.12, w / 2, 0.21, 0, baseCol);
  for (const sx of [-1, 1]) box(side + 0.06, 0.42, T + 0.12, sx * (door / 2 + side / 2), 0.21, d / 2, baseCol);
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) box(0.32, h, 0.32, cx * w / 2, h / 2, cz * d / 2, trimCol);
  // door frame + step
  for (const sx of [-1, 1]) box(0.16, 2.45, T + 0.14, sx * (door / 2 + 0.08), 1.22, d / 2, trimCol);
  box(door + 0.32, 0.18, T + 0.14, 0, 2.48, d / 2, trimCol); box(door + 0.6, 0.18, 0.8, 0, 0.09, d / 2 + 0.45, 0x9a958c);
  // windows: frame, glass with a glint, sill; some boarded up
  const win = (wx, wy, wz, ry) => {
    const W2 = new THREE.Group(); W2.position.set(wx, wy, wz); W2.rotation.y = ry; g.add(W2);
    const add = (bw, bh, bd, px, py, pz, col, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M(col)); m.position.set(px, py, pz); m.rotation.z = rz; W2.add(m); };
    add(1.3, 1.3, 0.1, 0, 0, 0, trimCol); add(1.1, 1.1, 0.12, 0, 0, 0.01, 0x2f4256); add(0.08, 1.1, 0.14, 0, 0, 0.02, trimCol); add(1.1, 0.08, 0.14, 0, 0, 0.02, trimCol);
    add(0.3, 0.5, 0.13, -0.3, 0.2, 0.02, 0x7d9bb5); add(1.5, 0.1, 0.28, 0, -0.68, 0.1, trimCol);
    if (rnd() < 0.42) { add(1.45, 0.2, 0.06, 0, 0.3, 0.1, 0x8a6a44, 0.12); add(1.45, 0.2, 0.06, 0, -0.05, 0.1, 0x7a5a38, -0.08); add(1.45, 0.2, 0.06, 0, -0.38, 0.1, 0x8a6a44, 0.05); }
    else if (rnd() < (style === 'farm' ? 0.9 : 0.35)) { add(0.42, 1.3, 0.06, -0.88, 0, 0.04, shadeHex(roofColor, 0.9)); add(0.42, 1.3, 0.06, 0.88, 0, 0.04, shadeHex(roofColor, 0.9)); }   // shutters
    else if (rnd() < 0.3) { add(1.12, 1.12, 0.13, 0, 0, 0.012, 0x14181c); add(0.5, 0.06, 0.14, 0.22, 0.32, 0.03, 0x7d9bb5, 0.7); }   // smashed: dark, one shard left
  };
  const rows = []; for (let wy = 1.65; wy < h - 0.9; wy += 2.9) rows.push(wy);
  for (const wy of rows) {
    for (let wx = -w / 2 + 2; wx <= w / 2 - 2 + 0.01; wx += Math.max(2.6, (w - 4) / Math.max(1, Math.round((w - 4) / 3.2)))) { win(wx, wy, -d / 2 - T / 2 - 0.04, Math.PI); if (Math.abs(wx) > door / 2 + 1.1) win(wx, wy, d / 2 + T / 2 + 0.04, 0); }
    for (let wz = -d / 2 + 2; wz <= d / 2 - 2 + 0.01; wz += Math.max(2.8, (d - 4) / Math.max(1, Math.round((d - 4) / 3.4)))) { win(-w / 2 - T / 2 - 0.04, wy, wz, -Math.PI / 2); win(w / 2 + T / 2 + 0.04, wy, wz, Math.PI / 2); }
  }
  // ---- v0.47: a style per place and an abandoned look, all merged into one mesh (one draw call per building)
  const deco = [], dbox = (bw, bh, bd, bx, by, bz, col, ry = 0, rz = 0, rx = 0) => { const b = new THREE.BoxGeometry(bw, bh, bd); b.rotateX(rx); b.rotateZ(rz); b.rotateY(ry); b.translate(bx, by, bz); deco.push(paint(b, col)); };
  const dball = (r, bx, by, bz, col, sx = 1, sy = 1, sz = 1) => { const b = new THREE.IcosahedronGeometry(r, 0); b.scale(sx, sy, sz); b.translate(bx, by, bz); deco.push(paint(b, col)); };
  const fz = d / 2 + T / 2 + 0.05;
  if (style === 'farm') {   // a front porch with posts, a rail and its own little roof
    dbox(w * 0.8, 0.22, 2.3, 0, 0.3, d / 2 + 1.25, 0x8a6a44);
    for (const px of [-w * 0.38, -w * 0.13, w * 0.13, w * 0.38]) dbox(0.16, 2.5, 0.16, px, 1.55, d / 2 + 2.25, 0xe8e2d4);
    dbox(w * 0.84, 0.14, 2.7, 0, 2.86, d / 2 + 1.3, roofColor, 0, 0, -0.12);
    for (const sx of [-1, 1]) dbox(w * 0.22, 0.08, 0.08, sx * w * 0.27, 1.05, d / 2 + 2.25, 0xe8e2d4);
  }
  if (style === 'brick') {  // cornice along the top, darker lintels over the windows, a painted ad on one side
    dbox(w + 0.5, 0.35, d + 0.5, 0, h - 0.15, 0, shadeHex(color, 0.78));
    dbox(w * 0.6, 1.6, 0.06, 0, h * 0.55, -d / 2 - T / 2 - 0.06, shadeHex(color, 1.25));
    dbox(w * 0.5, 0.35, 0.07, 0, h * 0.55 + 0.35, -d / 2 - T / 2 - 0.07, 0xf4efe4); dbox(w * 0.35, 0.25, 0.07, 0, h * 0.55 - 0.3, -d / 2 - T / 2 - 0.07, 0xc0392b);
  }
  if (style === 'concrete') {   // stencilled number, rust stains, a sandbag wall at the door
    dbox(1.4, 0.9, 0.06, -w * 0.28, h * 0.62, fz, 0xf4efe4); dbox(0.9, 0.5, 0.07, -w * 0.28, h * 0.62, fz + 0.01, shadeHex(color, 0.55));
    for (let i = 0; i < 3; i++) dbox(0.25, h * 0.5, 0.05, -w / 2 + 1.5 + i * w * 0.35, h * 0.55, -d / 2 - T / 2 - 0.05, 0x6a4a30);
    for (let i = 0; i < 5; i++) dball(0.32, -1.9 + (i % 3) * 0.55 + (i > 2 ? 0.28 : 0), 0.22 + (i > 2 ? 0.34 : 0), d / 2 + 1.1, 0xb8a37a, 1.4, 0.6, 0.9);
  }
  if (style === 'shop') {   // a striped awning over the front and a big display window
    const ac = [0xc0392b, 0xf4efe4]; for (let i = 0; i < 8; i++) dbox(w / 8, 0.1, 1.6, -w / 2 + (i + 0.5) * w / 8, 2.95, d / 2 + 0.75, ac[i % 2], 0, 0, -0.35);
    dbox(Math.min(3.4, w * 0.3), 1.5, 0.1, w * 0.28, 1.35, fz, 0x2f4256); dbox(Math.min(3.4, w * 0.3) + 0.2, 0.12, 0.2, w * 0.28, 0.55, fz + 0.05, 0xe8e2d4);
  }
  // v0.48 abandoned look: less small clutter, bigger damage you can read from a distance
  const soot = 0x221d1b;
  if (rnd() < 0.4) {   // fire damage: a black scorch climbing out of a front-side window area, charred door frame
    const sx = (rnd() < 0.5 ? -1 : 1) * Math.min(w / 2 - 1.6, 2.2);
    dbox(2.2, 2.2, 0.05, sx, h * 0.55, fz + 0.02, soot); dbox(1.4, 1.2, 0.05, sx + 0.2, h * 0.55 + 1.5, fz + 0.03, shadeHex(soot, 1.3));
    dbox(0.7, h * 0.5, 0.05, sx - 0.4, h * 0.75, fz + 0.025, shadeHex(soot, 1.15), 0, 0.15);
  }
  if (rnd() < 0.35) {   // a hole knocked through a side wall, with the broken pieces piled under it
    const sx = (rnd() < 0.5 ? -1 : 1) * (w / 2 + T / 2 + 0.05), hz = (rnd() - 0.5) * (d - 3), hy = 1.0 + rnd() * 0.6;
    dbox(0.06, 1.3, 1.6, sx, hy, hz, 0x0e0c0b, 0.0, 0.0, 0.25); dbox(0.07, 0.4, 1.0, sx, hy + 0.75, hz + 0.3, shadeHex(color, 0.6), 0, 0, -0.4);
    for (let k = 0; k < 4; k++) dbox(0.4 + rnd() * 0.4, 0.22, 0.3 + rnd() * 0.3, sx + Math.sign(sx) * (0.4 + rnd() * 0.6), 0.12, hz + (rnd() - 0.5) * 1.4, k % 2 ? color : shadeHex(color, 0.7), rnd() * 3, rnd() * 0.4);
  }
  if (rnd() < 0.55) {   // the front door is boarded up with two crossed planks
    dbox(door * 0.95, 0.24, 0.07, 0, 1.25, fz + 0.12, 0x8a6a44, 0, 0.55); dbox(door * 0.95, 0.24, 0.07, 0, 1.25, fz + 0.14, 0x7a5a38, 0, -0.55);
  }
  if (rnd() < 0.5) { const cx = (rnd() < 0.5 ? -1 : 1) * w / 2, cz = (rnd() < 0.5 ? -1 : 1) * d / 2; for (let i = 0; i < 4; i++) dball(0.45, cx, 0.5 + i * h / 4.5, cz, i % 2 ? 0x4f7a32 : 0x3f6a2a, 1, 1.3, 1); }   // ivy on one corner
  if (deco.length) { const dm = new THREE.Mesh(merge(deco), DECO); dm.castShadow = true; dm.receiveShadow = true; g.add(dm); }
  const home = h <= 4.2 && Math.max(w, d) <= 14;
  let roof, roofTop = h + 0.6;
  if (home) {   // gable roof along x, with gable ends, overhang and a chimney
    roof = new THREE.Group(); roof.userData.keep = true; roof.position.y = h; g.add(roof);
    const a = 0.52, half = d / 2 + 0.55, rh = Math.tan(a) * (d / 2), len = half / Math.cos(a);
    for (const sz of [-1, 1]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.22, len), M(roofColor)); pl.position.set(0, rh / 2 + 0.05, sz * half / 2); pl.rotation.x = sz * a; pl.castShadow = true; roof.add(pl);
      const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.12, 0.18), M(shadeHex(roofColor, 0.7))); eave.position.set(0, -0.2, sz * (half - 0.05)); roof.add(eave); }
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.2, 0.3), M(shadeHex(roofColor, 0.75))); ridge.position.y = rh + 0.17; roof.add(ridge);
    const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rh); tri.lineTo(-d / 2, 0);
    for (const sx of [-1, 1]) { const ge = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: T, bevelEnabled: false }), M(color)); ge.rotation.y = Math.PI / 2; ge.position.set(sx * w / 2 - T / 2, 0, 0); ge.castShadow = true; roof.add(ge);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.7), M(trimCol)); vent.position.set(sx * (w / 2 + 0.08), rh * 0.45, 0); roof.add(vent); }
    if (rnd() < 0.8) { const ch = new THREE.Mesh(new THREE.BoxGeometry(0.7, rh + 1.1, 0.7), M(0x8a5a48)); ch.position.set(w * 0.25, (rh + 1.1) / 2 + 0.2, -d * 0.18); ch.castShadow = true; roof.add(ch);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.85), M(0x5a4a40)); cap.position.set(w * 0.25, rh + 1.35, -d * 0.18); roof.add(cap); }
    if (rnd() < 0.4) {   // v0.48: a caved-in patch of roof with the rafters showing
      const sz = rnd() < 0.5 ? 1 : -1, hole = new THREE.Group(); hole.position.set((rnd() - 0.5) * w * 0.5, rh / 2 + 0.05, sz * half / 2); hole.rotation.x = sz * a; roof.add(hole);
      const hw = Math.min(2.4, w * 0.3), hl = len * 0.45, dark = new THREE.Mesh(new THREE.BoxGeometry(hw, 0.05, hl), M(0x0e0c0b)); dark.position.y = 0.12; hole.add(dark);
      for (let k = -1; k <= 1; k++) { const rf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, hl + 0.3), M(0x5a4030)); rf.position.set(k * hw * 0.35, 0.18, 0); hole.add(rf); }
      for (let k = 0; k < 3; k++) { const sh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.4), M(shadeHex(roofColor, 0.85))); sh.position.set((rnd() - 0.5) * hw, 0.2, (k - 1) * hl * 0.4); sh.rotation.set(rnd() * 0.5, rnd(), rnd() * 0.5); hole.add(sh); }
    }
    roofTop = h + rh + 0.5;
  } else {      // flat roof with a parapet, vents and an AC box
    roof = new THREE.Group(); roof.userData.keep = true; roof.position.y = h; g.add(roof);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.3, d + 0.4), M(roofColor)); slab.position.y = 0.15; slab.castShadow = true; roof.add(slab);
    for (const [pw, pd, px, pz] of [[w + 0.4, 0.25, 0, -d / 2 - 0.08], [w + 0.4, 0.25, 0, d / 2 + 0.08], [0.25, d + 0.4, -w / 2 - 0.08, 0], [0.25, d + 0.4, w / 2 + 0.08, 0]]) {
      const pa = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.55, pd), M(trimCol)); pa.position.set(px, 0.5, pz); roof.add(pa); }
    if (w > 9) { const ac = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.2), M(0xa9aeb2)); ac.position.set(w * 0.22, 0.75, -d * 0.15); ac.castShadow = true; roof.add(ac);
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 12), M(0x4a4f54)); fan.position.set(w * 0.22, 1.23, -d * 0.15); roof.add(fan);
      for (let i = 0; i < 2; i++) { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.6, 8), M(0x8a9096)); v.position.set(-w * 0.2 + i * 1.4, 0.55, d * 0.2); roof.add(v); } }
  }
  roof.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
  addSlab(x, z, w + 0.9, d + 1.1, y + h - 0.2, y + roofTop);   // the camera stays out of the roof
  buildings.push({ x, z, hw: w / 2, hd: d / 2, roof });
  registerDoor('d' + Math.round(x) + '_' + Math.round(z), x, z + d / 2, door, 0);
  return g;
}

const shadeHex = (hex, k, toward) => { const c = new THREE.Color(hex); if (toward !== undefined) c.lerp(new THREE.Color(toward), Math.max(0, k - 1) * 4); else c.multiplyScalar(k); return c.getHex(); };
function prop(scene, geo, color, x, z, yOff = 0, collR = 0, rotY = 0) {
  const m = new THREE.Mesh(geo, M(color)); m.position.set(x, heightAt(x, z) + yOff, z); m.rotation.y = rotY;
  m.castShadow = true; scene.add(m);
  if (collR) { if (!geo.boundingBox) geo.computeBoundingBox(); withTop(addCircle(x, z, collR), m.position.y + geo.boundingBox.max.y); }
  return m;
}

function car(scene, x, z, rot, color) {
  const g = new THREE.Group(), rr = rng(Math.round(x * 7 + z * 13));
  const B = (bw, bh, bd, px, py, pz, col, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M(col)); m.position.set(px, py, pz); m.rotation.set(rx, 0, rz); g.add(m); return m; };
  const burnt = rr() < 0.22;   // v0.48: some wrecks burnt out: charred paint, no glass, bare rims
  if (burnt) color = [0x2a2522, 0x3a3029, 0x4a3a2e][Math.floor(rr() * 3)];
  const dark = shadeHex(color, 0.7), glass = burnt ? 0x0e0c0b : 0x2b3b4a;
  B(1.9, 0.5, 4.2, 0, 0.62, 0, color);                                   // body
  B(1.84, 0.2, 1.25, 0, 0.94, 1.42, color, -0.1);                         // hood
  B(1.84, 0.24, 0.95, 0, 0.95, -1.62, color, 0.06);                       // trunk
  B(1.66, 0.56, 1.95, 0, 1.18, -0.25, glass);                             // cabin glass
  B(1.6, 0.1, 1.7, 0, 1.5, -0.3, color);                                  // roof
  for (const sx of [-1, 1]) { B(0.1, 0.56, 0.12, sx * 0.8, 1.18, 0.68, color); B(0.1, 0.56, 0.12, sx * 0.8, 1.18, -0.3, color); B(0.1, 0.56, 0.12, sx * 0.8, 1.18, -1.18, color); }
  B(1.92, 0.16, 0.2, 0, 0.42, 2.12, 0x55595c); B(1.92, 0.16, 0.2, 0, 0.42, -2.12, 0x55595c);   // bumpers
  for (const sx of [-1, 1]) { B(0.36, 0.16, 0.06, sx * 0.65, 0.72, 2.11, 0xf2ead2); B(0.34, 0.14, 0.06, sx * 0.68, 0.74, -2.11, 0xc0392b); }
  const flat = Math.floor(rr() * 5);
  for (let i = 0; i < 4; i++) { const sx = i % 2 ? 1 : -1, sz = i < 2 ? 1.35 : -1.35, low = i === flat ? 0.12 : 0;
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(burnt ? 0.3 : 0.38, burnt ? 0.3 : 0.38, burnt ? 0.12 : 0.3, 14), M(burnt ? 0x5a4a40 : 0x1e1e22)); wh.rotation.z = Math.PI / 2; wh.position.set(sx * 0.86, 0.38 - low, sz); g.add(wh);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.32, 10), M(0x8a8f94)); hub.rotation.z = Math.PI / 2; hub.position.set(sx * 0.87, 0.38 - low, sz); g.add(hub); }
  for (let i = 0; i < 3; i++) B(0.3 + rr() * 0.4, 0.04, 0.3 + rr() * 0.4, (rr() - 0.5) * 1.2, 1.06 + (i === 2 ? 0.46 : 0), 1.2 - rr() * 3, 0x6a3a22);   // rust
  // v0.48 detail: grille, plates, mirrors, door lines and handles, seats behind the glass, a cracked or missing windshield
  B(1.2, 0.22, 0.05, 0, 0.72, 2.13, 0x2a2e32); for (let k = -2; k <= 2; k++) B(0.04, 0.18, 0.06, k * 0.22, 0.72, 2.14, 0x6a7076);
  B(0.5, 0.14, 0.03, 0, 0.42, 2.23, 0xf2ead2); B(0.5, 0.14, 0.03, 0, 0.42, -2.23, 0xf2ead2);
  for (const sx of [-1, 1]) { B(0.16, 0.12, 0.08, sx * 1.02, 1.0, 0.75, color); B(0.12, 0.1, 0.02, sx * 1.02, 1.0, 0.8, 0x9fb3c4);
    B(0.02, 0.46, 0.02, sx * 0.955, 0.62, 0.2, dark); B(0.02, 0.46, 0.02, sx * 0.955, 0.62, -0.9, dark); B(0.02, 0.05, 0.16, sx * 0.96, 0.76, 0.0, 0xbfc6cd); B(0.02, 0.05, 0.16, sx * 0.96, 0.76, -1.1, 0xbfc6cd); }
  for (const sz of [0.25, -0.75]) B(1.4, 0.5, 0.18, 0, 1.0, sz, burnt ? 0x15110f : 0x4a3e36);   // seat backs
  const ws = rr();
  if (!burnt && ws < 0.4) for (let k = 0; k < 3; k++) B(0.9 - k * 0.2, 0.025, 0.03, (rr() - 0.5) * 0.4, 1.2 + k * 0.08, 0.72, 0xdfe8ef, 0.5, rr() * 3);   // cracks
  else if (!burnt && ws < 0.6) B(1.5, 0.5, 0.06, 0, 1.18, 0.73, 0x0e0c0b, 0.5);   // windshield gone
  if (burnt) { B(1.94, 0.04, 2.0, 0, 0.88, 1.1, 0x15110f); for (let k = 0; k < 4; k++) B(0.5 + rr() * 0.5, 0.03, 0.4 + rr() * 0.6, (rr() - 0.5) * 1.3, 0.9, (rr() - 0.5) * 3, 0x6a3a22); }
  if (rr() < 0.4) B(0.06, 0.5, 0.9, 0.98, 0.7, 0.2, dark, 0, 0.5);       // a door hanging open
  if (flat < 4) g.rotation.z = (flat % 2 ? 1 : -1) * 0.03;
  g.position.set(x, heightAt(x, z) - (burnt ? 0.08 : 0), z); g.rotation.y = rot;
  g.traverse(o => o.castShadow = true); scene.add(g);
  const top = heightAt(x, z) + 1.8;   // wrecks: you can climb on the roof
  withTop(addOBox(x, z, 2.0, 4.3, rot), top);
}

const crateGeo = new THREE.BoxGeometry(0.9, 0.7, 0.7);
function crate(scene, id, x, z, type) {
  const m = prop(scene, crateGeo, type === 'military' ? 0x4a5a32 : 0x8a6a40, x, z, 0.35, 0.5, Math.random());
  const looted = () => { const t = G.save.world.looted[id]; return t !== undefined && G.save.world.day - t < 3; };
  addInteractable({ x, z, r: 1.8, label: () => looted() ? 'Empty (refills in a few days)' : 'Search', action: () => {
    if (looted()) return;
    G.save.world.looted[id] = G.save.world.day;
    toast(giveLoot(type)); sfx.pickup();
    G.emit('looted', { id, type });
  }});
  return m;
}

export function giveLoot(type) {
  const t = LOOT[type] || LOOT.town, inv = G.save.inv, got = [];
  for (const [k, v] of Object.entries(t)) {
    const own = (list, w) => { inv[list] = inv[list] || []; if (!inv[list].includes(w)) inv[list].push(w); };
    if (k === 'gun') { if (Math.random() < v * diff('loot')) { const g = Math.random() < 0.4 ? 'rifle' : Math.random() < 0.5 ? 'shotgun' : 'pistol'; if (!(inv.ownedGuns || []).includes(g)) { own('ownedGuns', g); inv.gun = inv.gun || g; got.push('a ' + g + '!'); } inv.ammo += scaleCount(6); } continue; }
    if (k === 'armor') { if (Math.random() < v * diff('loot') && !(inv.ownedArmor || []).includes('riot')) { own('ownedArmor', 'riot'); if (!inv.armor || inv.armor === 'none' || inv.armor === 'leather') inv.armor = 'riot'; got.push('riot gear!'); } continue; }
    if (k === 'melee') { if (Math.random() < v * diff('loot') && !(inv.ownedMelee || []).includes('machete')) { own('ownedMelee', 'machete'); inv.melee = 'machete'; got.push('a machete!'); } continue; }
    if (MELEE[k] && typeof v === 'number') { if (Math.random() < v * diff('loot') && !(inv.ownedMelee || []).includes(k)) { own('ownedMelee', k); if (!inv.melee || (MELEE[inv.melee]?.tier || 0) < MELEE[k].tier) inv.melee = k; got.push('a ' + MELEE[k].name.toLowerCase() + '!'); } continue; }
    if (v.length > 2 && Math.random() > v[2]) continue;   // [min, max, chance]: often there's none
    let n = v[0] + Math.floor(Math.random() * (v[1] - v[0] + 1));
    if (G.skillMul && Math.random() < G.skillMul('loot') - 1) n++;   // scavengers find a bit more
    n = scaleCount(n);   // difficulty
    if (n > 0) { inv[k] = (inv[k] || 0) + n; got.push(`${n} ${k}`); }
  }
  return got.length ? 'Found: ' + got.join(', ') : 'Nothing useful.';
}

/* ---------- Layout of each location ---------- */
export function registerFlats() { for (const L of LOCATIONS) addFlat(L.x, L.z, L.r); }
export function nearLocation(x, z, pad = 8) { return LOCATIONS.some(L => Math.hypot(x - L.x, z - L.z) < L.r + pad); }

export function buildLocations(root) {
  const r = rng(42);
  for (const L of LOCATIONS) {
    // each place is its own group so it can be hidden when far away (performance)
    const scene = new THREE.Group(); root.add(scene); addCullable(scene, L.x, L.z, L.r + 30, 360);
    let c = 0;
    const id = () => L.id + ':' + (c++);
    const at = (dx, dz) => [L.x + dx, L.z + dz];
    switch (L.type) {
      case 'town': {
        const spots = [[-22, -18], [0, -20], [22, -18], [-24, 12], [24, 12], [-6, 22], [12, 26]];
        for (const [dx, dz] of spots) {
          const w = 9 + r() * 2.5, d = 8 + r() * 1.5, col = [0xf2d6a2, 0xa8c8e8, 0xe8a598, 0xf4efe4][Math.floor(r() * 4)];
          building(scene, L.x + dx, L.z + dz, w, d, 3.2, col, [0xc0574a, 0x4a6fa5, 0x5a8f5a, 0x8a5a9f][Math.floor(r() * 4)]);
          houseInterior(scene, L.id + dx + '_' + dz, L.x + dx, L.z + dz, w, d, 3.2, col);
        }
        for (let i = 0; i < 4; i++) car(scene, L.x - 30 + i * 18 + r() * 5, L.z - 3 + r() * 4, r() * 6, [0x7a2020, 0x204a7a, 0x777777, 0x2f5a2f][i]);
        townDress(scene, L, r, spots);
        break;
      }
      case 'gas': {
        building(scene, L.x, L.z - 8, 10, 7, 3.4, 0xd8d0c0, 0xc0574a, 'shop');
        const can = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 8), M(0xc0392b)); can.position.set(L.x, heightAt(L.x, L.z) + 4.5, L.z + 5); scene.add(can);
        for (const dx of [-6, 6]) prop(scene, new THREE.CylinderGeometry(0.25, 0.25, 4.5, 6), 0xdddddd, L.x + dx, L.z + 5, 2.25, 0.3);
        prop(scene, new THREE.BoxGeometry(1, 1.6, 0.8), 0x2c3e50, L.x - 2, L.z + 5, 0.8, 0.6);
        prop(scene, new THREE.BoxGeometry(1, 1.6, 0.8), 0x2c3e50, L.x + 2, L.z + 5, 0.8, 0.6);
        crate(scene, id(), L.x - 2, L.z - 9, 'gas'); crate(scene, id(), L.x + 3, L.z - 8, 'gas');
        car(scene, L.x + 9, L.z + 12, 1.2, 0x555555);
        break;
      }
      case 'farm': {
        building(scene, L.x - 10, L.z, 8, 7, 3.2, 0xe8e0cc, 0xc0574a, 'farm');
        building(scene, L.x + 12, L.z - 4, 12, 10, 5.5, 0x8b2a1f, 0x444444);   // barn
        crate(scene, id(), L.x - 10, L.z - 1, 'farm'); crate(scene, id(), L.x + 12, L.z - 6, 'farm'); crate(scene, id(), L.x + 15, L.z - 2, 'farm');
        for (let i = 0; i < 18; i++) prop(scene, new THREE.CylinderGeometry(0.8, 0.8, 1.2, 10), 0xd4b25a, L.x - 18 + (i % 6) * 4, L.z + 14 + Math.floor(i / 6) * 4, 0.6, 0.8, 0).rotation.z = Math.PI / 2;
        break;
      }
      case 'hospital': {
        building(scene, L.x, L.z - 4, 26, 16, 7, 0xe6e9ec, 0x9aa3a8);
        const cross = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 0.2), M(0xc0392b)); cross.position.set(L.x, heightAt(L.x, L.z) + 5.8, L.z + 4.15); scene.add(cross);
        const cross2 = cross.clone(); cross2.scale.set(0.27, 3.75, 1); scene.add(cross2);
        for (let i = 0; i < 5; i++) crate(scene, id(), L.x - 10 + i * 5, L.z - 9 + (i % 2) * 4, 'hospital');
        car(scene, L.x + 8, L.z + 12, 0.2, 0xffffff); car(scene, L.x - 9, L.z + 14, 2.6, 0x7a2020);
        break;
      }
      case 'military': {
        for (const [dx, dz] of [[-15, -15], [15, -15], [-15, 12]]) { building(scene, L.x + dx, L.z + dz, 12, 7, 3.6, 0x5d6b47, 0x3d4630, 'concrete'); crate(scene, id(), L.x + dx - 2, L.z + dz - 1, 'military'); crate(scene, id(), L.x + dx + 3, L.z + dz - 1, 'military'); }
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; if (i === 4) continue; prop(scene, new THREE.BoxGeometry(8, 3, 0.5), 0x707070, L.x + Math.sin(a) * L.r * 0.95, L.z + Math.cos(a) * L.r * 0.95, 1.5, 0, a + Math.PI / 2); }
        prop(scene, new THREE.BoxGeometry(3, 2, 6), 0x3d4a2a, L.x + 14, L.z + 12, 1, 2.2);
        // v0.47: the HQ, a walk-in two-storey block with the armoury upstairs
        multiStory(scene, L, L.x, L.z - 2, 16, 12, { color: 0x6b7a55, roof: 0x3d4630, rooms: [
          { floor: 0, side: 'front', kind: 'desk', loot: 'military', dx: -4 }, { floor: 0, side: 'back', kind: 'locker', loot: 'military', dx: -5, dz: -1.8 },
          { floor: 1, side: 'front', kind: 'locker', loot: 'military', dx: -5 }, { floor: 1, side: 'back', kind: 'locker', loot: 'military', dx: -2, dz: -1.8 },
          { floor: 1, side: 'back', kind: 'crate', loot: 'military', dx: -6 }] });
        break;
      }
      case 'mall': {   // v0.47: walk-in two-storey mall (shops on both floors) with two side stores
        multiStory(scene, L, L.x, L.z - 6, 26, 18, { color: 0xd8cfc0, roof: 0x5a5f6a, rooms: [
          { floor: 0, side: 'front', kind: 'shelf', loot: 'mall', dx: -9 }, { floor: 0, side: 'front', kind: 'shelf', loot: 'mall', dx: -4 },
          { floor: 0, side: 'back', kind: 'fridge', loot: 'house_kitchen', dx: -9, dz: -2.4 }, { floor: 0, side: 'back', kind: 'shelf', loot: 'mall', dx: -4, dz: -2.6 },
          { floor: 1, side: 'front', kind: 'locker', loot: 'mall', dx: -8 }, { floor: 1, side: 'front', kind: 'shelf', loot: 'mall', dx: -3 },
          { floor: 1, side: 'back', kind: 'crate', loot: 'mall', dx: -6 }, { floor: 1, side: 'back', kind: 'desk', loot: 'mall', dx: -2, dz: -2.4 }] });
        for (const [dx, col] of [[-21, 0xa8c8e8], [21, 0xe8a598]]) { building(scene, L.x + dx, L.z - 6, 10, 12, 4, col, 0x4a4f57, 'shop'); crate(scene, id(), L.x + dx, L.z - 9, 'mall'); }
        const ms = new THREE.Mesh(new THREE.BoxGeometry(12, 1.4, 0.2), M(0xc0392b)); ms.position.set(L.x, heightAt(L.x, L.z) + 8.6, L.z + 3.15); scene.add(ms);
        const ms2 = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 0.22), M(0xf4efe4)); ms2.position.set(L.x, heightAt(L.x, L.z) + 8.6, L.z + 3.2); scene.add(ms2);
        for (let i = 0; i < 6; i++) car(scene, L.x - 15 + i * 6, L.z + 16 + (i % 2) * 6, (i % 2) * Math.PI + 0.1, [0x7a2020, 0x204a7a, 0x777777, 0x2f5a2f, 0xb08a20, 0x222222][i]);
        break;
      }
      case 'prison': {   // v0.47: a walled compound — a cell block, guard office, towers; strong walls make it a good base
        const y0 = heightAt(L.x, L.z), S = 38, H = 4.6, gate = 7;
        const wallSeg = (cx, cz, w, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), M(0xa9a59a)); m.position.set(cx, y0 + H / 2, cz); m.castShadow = m.receiveShadow = true; scene.add(m); addBox(cx, cz, w, d, y0 + H + 0.4); };
        wallSeg(L.x, L.z - S, S * 2, 0.8); wallSeg(L.x - S, L.z, 0.8, S * 2); wallSeg(L.x + S, L.z, 0.8, S * 2);
        wallSeg(L.x - (S + gate / 2) / 2, L.z + S, S - gate / 2, 0.8); wallSeg(L.x + (S + gate / 2) / 2, L.z + S, S - gate / 2, 0.8);   // front wall with the gate gap
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {   // guard towers
          prop(scene, new THREE.BoxGeometry(3.2, 9, 3.2), 0x8a867c, L.x + sx * S, L.z + sz * S, 4.5, 1.8);
          prop(scene, new THREE.BoxGeometry(4.2, 0.4, 4.2), 0x4a4f57, L.x + sx * S, L.z + sz * S, 9.2);
        }
        for (let i = 0; i < 26; i++) { const t = i / 26, x = L.x - S + t * S * 2; prop(scene, new THREE.CylinderGeometry(0.05, 0.05, 1.4, 4), 0x9aa3ad, x, L.z - S, H + 0.7); }   // razor wire posts
        multiStory(scene, L, L.x, L.z - 14, 28, 16, { color: 0xb8b4a8, roof: 0x5a5f6a, rooms: [
          { floor: 0, side: 'front', kind: 'bed', loot: 'prison', dx: -10 }, { floor: 0, side: 'front', kind: 'bed', loot: 'prison', dx: -6 },
          { floor: 0, side: 'back', kind: 'locker', loot: 'prison', dx: -9, dz: -2.4 }, { floor: 0, side: 'back', kind: 'bed', loot: 'prison', dx: -4, dz: -1 },
          { floor: 1, side: 'front', kind: 'desk', loot: 'prison', dx: -7 }, { floor: 1, side: 'back', kind: 'locker', loot: 'prison', dx: -9, dz: -2.4 },
          { floor: 1, side: 'back', kind: 'crate', loot: 'prison', dx: -4 }] });
        building(scene, L.x + 22, L.z + 18, 10, 8, 3.4, 0xc9c3b4, 0x4a4f57, 'concrete');   // guard office by the gate
        crate(scene, id(), L.x + 21, L.z + 16, 'prison'); crate(scene, id(), L.x + 24, L.z + 16, 'prison');
        building(scene, L.x - 22, L.z + 16, 12, 9, 3.4, 0xc9c3b4, 0x4a4f57, 'concrete');   // mess hall
        crate(scene, id(), L.x - 22, L.z + 14, 'prison');
        for (let i = 0; i < 4; i++) prop(scene, new THREE.BoxGeometry(2.4, 0.5, 0.6), 0x7a6a5a, L.x - 8 + i * 5, L.z + 10, 0.25, 0.4);   // yard benches
        prop(scene, new THREE.CylinderGeometry(0.08, 0.08, 3.4, 6), 0x555555, L.x + 10, L.z + 2, 1.7, 0.2);
        prop(scene, new THREE.BoxGeometry(1.2, 0.9, 0.08), 0xf4efe4, L.x + 10, L.z + 2.1, 3.3);
        const sign = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 0.2), M(0x2a3550)); sign.position.set(L.x, y0 + 6, L.z + S + 0.5); scene.add(sign);
        for (const dx of [-gate / 2 - 0.6, gate / 2 + 0.6]) prop(scene, new THREE.BoxGeometry(1.2, 6.5, 1.2), 0x8a867c, L.x + dx, L.z + S, 3.25, 0.8);
        prop(scene, new THREE.BoxGeometry(gate + 2.4, 0.8, 1.2), 0x8a867c, L.x, L.z + S, 6.2);   // gate arch
        car(scene, L.x + 12, L.z + S + 10, 1.6, 0xf4efe4); car(scene, L.x - 14, L.z + S + 12, 0.3, 0x2a3550);
        break;
      }
      case 'village': {   // v0.47: Harvest Hollow — farmhouses, two barns, a silo, the general store and fields
        const homes = [[-26, -24], [-6, -30], [16, -26], [-30, 4], [30, 0]];
        for (const [dx, dz] of homes) {
          const w = 9 + r() * 2, d = 8 + r() * 1.5, col = [0xf4efe4, 0xf2d6a2, 0xe8d8c0, 0xdfe6ea][Math.floor(r() * 4)];
          building(scene, L.x + dx, L.z + dz, w, d, 3.2, col, [0x8b2a1f, 0x4a6fa5, 0x5a8f5a, 0x6b5a3a][Math.floor(r() * 4)], 'farm');
          houseInterior(scene, L.id + dx + '_' + dz, L.x + dx, L.z + dz, w, d, 3.2, col);
        }
        building(scene, L.x - 2, L.z + 4, 14, 10, 4, 0xe2c79a, 0x5a3a2a, 'shop');   // general store
        const y0 = heightAt(L.x - 2, L.z + 4) + 0.06;
        for (const [fx, fz, k] of [[-7, 1, 'shelf'], [-3, 1, 'shelf'], [2, 1, 'shelf'], [3.5, 6.5, 'fridge'], [-7, 6, 'desk']]) furniture(scene, k, L.x - 2 + fx, y0, L.z + 4 + fz - 4, 0, 'village', L.id + 'store');
        const st = new THREE.Mesh(new THREE.BoxGeometry(7, 0.9, 0.15), M(0x2f5a2f)); st.position.set(L.x - 2, heightAt(L.x - 2, L.z + 4) + 3.25, L.z + 9.2); scene.add(st);
        for (const [dx, dz] of [[22, 26], [-24, 30]]) { building(scene, L.x + dx, L.z + dz, 13, 10, 5.5, 0x8b2a1f, 0x444444); crate(scene, id(), L.x + dx - 3, L.z + dz - 2, 'village'); crate(scene, id(), L.x + dx + 3, L.z + dz - 2, 'village'); }
        prop(scene, new THREE.CylinderGeometry(3, 3, 13, 14), 0xc9c3b4, L.x + 36, L.z + 24, 6.5, 3);   // silo
        prop(scene, new THREE.SphereGeometry(3.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x9aa3ad, L.x + 36, L.z + 24, 13);
        for (let row = 0; row < 7; row++) {   // fields: furrows with crops
          const fz = L.z + 40 + row * 2.4;
          prop(scene, new THREE.BoxGeometry(34, 0.25, 1.1), 0x6b4f33, L.x - 6, fz, 0.05);
          for (let i = 0; i < 12; i++) prop(scene, new THREE.ConeGeometry(0.35, 0.9, 5), row % 2 ? 0x8fbf3a : 0xd4b25a, L.x - 21 + i * 2.8, fz, 0.6);
        }
        for (let i = 0; i < 14; i++) prop(scene, new THREE.BoxGeometry(3.2, 0.12, 0.12), 0x8a6a44, L.x - 26 + i * 3.6, L.z + 36, 0.8);   // fence rails
        withTop(addOBox(L.x - 26 + 6.5 * 3.6, L.z + 36, 50.4, 0.3, 0), heightAt(L.x, L.z + 36) + 1.1);
        for (let i = 0; i < 4; i++) car(scene, L.x + 8 + i * 6, L.z + 14, 1.5 + (i % 2) * 0.2, [0x8a3b3b, 0x4a6fa5, 0xb0a070, 0x2f5a2f][i]);
        break;
      }
      case 'police': {
        multiStory(scene, L, L.x, L.z - 4, 18, 16, { color: 0x8a9bb5, roof: 0x2a3550, rooms: [
          { floor: 0, side: 'front', kind: 'desk', loot: 'police', dx: -5 }, { floor: 0, side: 'back', kind: 'locker', loot: 'police', dx: -6, dz: -2.5 },
          { floor: 0, side: 'back', kind: 'locker', loot: 'police', dx: -2, dz: -2.5 }, { floor: 1, side: 'front', kind: 'desk', loot: 'police', dx: -4 },
          { floor: 1, side: 'back', kind: 'crate', loot: 'police', dx: -6 }, { floor: 1, side: 'back', kind: 'shelf', loot: 'police', dx: -2, dz: -2.6 }] });
        car(scene, L.x - 8, L.z + 10, 0.3, 0xf4efe4); car(scene, L.x + 6, L.z + 11, 2.8, 0x1c1a22);
        const sign = new THREE.Mesh(new THREE.BoxGeometry(5, 0.8, 0.15), M(0x2a3550)); sign.position.set(L.x, heightAt(L.x, L.z) + 3, L.z + 4.2); scene.add(sign);
        break;
      }
      case 'apartment': {
        multiStory(scene, L, L.x, L.z - 3, 18, 14, { color: 0xe8a598, roof: 0x8a5a9f, rooms: [
          { floor: 0, side: 'front', kind: 'sofa', loot: 'apartment', dx: -5, rot: Math.PI }, { floor: 0, side: 'back', kind: 'fridge', loot: 'house_kitchen', dx: -8, dz: -2 },
          { floor: 0, side: 'back', kind: 'shelf', loot: 'apartment', dx: -3, dz: -2.6 }, { floor: 1, side: 'front', kind: 'bed', loot: 'apartment', dx: -6 },
          { floor: 1, side: 'back', kind: 'bed', loot: 'apartment', dx: -6 }, { floor: 1, side: 'back', kind: 'desk', loot: 'apartment', dx: -2, dz: -2.4 }] });
        for (let i = 0; i < 3; i++) car(scene, L.x - 10 + i * 7, L.z + 12, 0.05, [0xb08a20, 0x4a6fa5, 0x777777][i]);
        break;
      }
      case 'school': {
        multiStory(scene, L, L.x, L.z - 4, 22, 16, { color: 0xf2d6a2, roof: 0xc0574a, rooms: [
          { floor: 0, side: 'front', kind: 'desk2', loot: 'school', dx: -6 }, { floor: 0, side: 'back', kind: 'locker', loot: 'school', dx: -8, dz: -2.5 },
          { floor: 0, side: 'back', kind: 'shelf', loot: 'school', dx: -3, dz: -2.6 }, { floor: 1, side: 'front', kind: 'desk2', loot: 'school', dx: -5 },
          { floor: 1, side: 'back', kind: 'shelf', loot: 'school', dx: -6, dz: -2.6 }, { floor: 1, side: 'back', kind: 'crate', loot: 'school', dx: -2 }] });
        for (let i = 0; i < 6; i++) prop(scene, new THREE.CylinderGeometry(0.05, 0.05, 3, 5), 0x9aa3ad, L.x - 12 + i * 5, L.z + 14, 1.5);
        break;
      }
      case 'city': {   // downtown: a two-storey department store, shops and wrecks
        multiStory(scene, L, L.x, L.z - 8, 22, 16, { color: 0xc9b8a3, roof: 0x4a4f57, rooms: [
          { floor: 0, side: 'front', kind: 'shelf', loot: 'city', dx: -7 }, { floor: 0, side: 'back', kind: 'shelf', loot: 'city', dx: -3, dz: -2.6 },
          { floor: 0, side: 'back', kind: 'fridge', loot: 'house_kitchen', dx: -9, dz: -2 }, { floor: 1, side: 'front', kind: 'desk', loot: 'city', dx: -5 },
          { floor: 1, side: 'back', kind: 'locker', loot: 'city', dx: -7, dz: -2.5 }, { floor: 1, side: 'back', kind: 'crate', loot: 'city', dx: -2 }] });
        for (const [dx, dz] of [[-26, 16], [26, 16], [-26, -22], [26, -22]]) { building(scene, L.x + dx, L.z + dz, 11, 9, 4, [0xa8c8e8, 0xe8a598, 0xf2d6a2, 0x9aa3ad][Math.abs(dx + dz) % 4], 0x4a4f57, 'brick'); crate(scene, id(), L.x + dx - 2, L.z + dz - 1, 'city'); }
        for (let i = 0; i < 7; i++) car(scene, L.x - 35 + i * 11, L.z + 30 + (i % 2) * 5, (i % 3) * 1.3, [0x7a2020, 0x204a7a, 0x777777, 0x2f5a2f, 0xb08a20, 0x222222, 0xe8e4e0][i]);
        break;
      }
      case 'gunshop': {
        building(scene, L.x, L.z, 12, 9, 3.6, 0x5a4a3a, 0x2a2622, 'shop');
        for (let i = 0; i < 3; i++) crate(scene, id(), L.x - 4 + i * 4, L.z - 2, 'gunshop');
        const sign = new THREE.Mesh(new THREE.BoxGeometry(6, 0.9, 0.15), M(0xc0392b)); sign.position.set(L.x, heightAt(L.x, L.z) + 3.2, L.z + 4.6); scene.add(sign);
        break;
      }
      case 'offices': {
        multiStory(scene, L, L.x, L.z - 4, 20, 16, { color: 0x6d8a9a, roof: 0x2a3550, rooms: [
          { floor: 0, side: 'front', kind: 'desk', loot: 'offices', dx: -6 }, { floor: 0, side: 'back', kind: 'shelf', loot: 'offices', dx: -3, dz: -2.6 },
          { floor: 1, side: 'front', kind: 'desk', loot: 'offices', dx: -4 }, { floor: 1, side: 'back', kind: 'locker', loot: 'offices', dx: -7, dz: -2.5 }] });
        break;
      }
      case 'lodge': {
        multiStory(scene, L, L.x, L.z - 4, 20, 14, { color: 0x8a5a3a, roof: 0x3a2a22, rooms: [
          { floor: 0, side: 'front', kind: 'sofa', loot: 'lodge', dx: -5, rot: Math.PI }, { floor: 0, side: 'back', kind: 'fridge', loot: 'house_kitchen', dx: -8, dz: -2 },
          { floor: 1, side: 'front', kind: 'bed', loot: 'lodge', dx: -6 }, { floor: 1, side: 'back', kind: 'locker', loot: 'lodge', dx: -3, dz: -2.4 }] });
        for (let i = 0; i < 5; i++) prop(scene, new THREE.BoxGeometry(0.12, 1.8, 0.12), 0xd1495b, L.x - 14 + i * 7, L.z + 14, 0.9);
        break;
      }
      case 'radar': {
        building(scene, L.x - 6, L.z, 12, 9, 3.4, 0x9aa3ad, 0x5a6068);
        crate(scene, id(), L.x - 8, L.z - 1, 'radar'); crate(scene, id(), L.x - 4, L.z - 1, 'radar');
        prop(scene, new THREE.CylinderGeometry(0.5, 0.8, 10, 8), 0xbfc6cd, L.x + 10, L.z, 5, 1);
        const dish = prop(scene, new THREE.SphereGeometry(4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), 0xf4f8fc, L.x + 10, L.z, 10.5); dish.rotation.order = 'YXZ'; dish.rotation.x = -0.7; addSpinner(dish, 'y', 0.35);
        break;
      }
      case 'bayou': {
        for (const [dx, dz] of [[-12, -8], [10, -10], [-8, 12], [12, 10]]) {
          building(scene, L.x + dx, L.z + dz, 7, 6, 2.8, [0x7a6a4a, 0x6a5a3a, 0x8a7a5a][Math.abs(dx) % 3], 0x4a4f42);
          crate(scene, id(), L.x + dx, L.z + dz - 1, 'bayou');
        }
        car(scene, L.x + 2, L.z + 22, 0.4, 0x5d6b47);
        break;
      }
      case 'mill': {
        building(scene, L.x, L.z, 12, 10, 6, 0x8a6342, 0x4a3320);
        crate(scene, id(), L.x - 3, L.z - 2, 'mill'); crate(scene, id(), L.x + 3, L.z - 2, 'mill');
        const wheel = prop(scene, new THREE.TorusGeometry(3, 0.4, 6, 14), 0x5a4030, L.x - 7.4, L.z, 3.4); wheel.rotation.y = Math.PI / 2;
        for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.25, 0.25), M(0x5a4030)); sp.rotation.z = k * Math.PI / 4; wheel.add(sp); }
        addSpinner(wheel, 'z', 0.7);
        break;
      }
      case 'shelter': {   // THE LAST BREATH: Shelter 9 — the public emergency shelter where you wake up (Chapter 1)
        buildShelter(scene, L, id);
        break;
      }
      case 'lab': {
        building(scene, L.x, L.z, 18, 12, 5, 0xd0d6dc, 0x2c3e50);
        for (let i = 0; i < 3; i++) crate(scene, id(), L.x - 5 + i * 5, L.z - 3, 'lab');
        break;
      }
      case 'camp': {   // Haven — tents and a palisade
        for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + 0.26; tent(scene, L.x + Math.sin(a) * 13, L.z + Math.cos(a) * 13, a + Math.PI, [0x5a7a4a, 0x6a8a5a, 0x8a7a4a][i % 3]); }
        campLife(scene, L);
        palisade(scene, L, 0x6b4f33, L.id === 'haven');
        if (L.id === 'haven') {   // Greyhaven: the old industrial laundry with its air scrubber, the heart of the settlement
          const y0 = heightAt(L.x, L.z - 21), g = [];
          g.push(paint(new THREE.BoxGeometry(24, 6, 9).translate(0, 3, 0), 0x8a8278));
          for (let k = -2; k <= 2; k++) g.push(paint(new THREE.BoxGeometry(4.6, 1.6, 9.2).translate(k * 4.8, 6.6, 0).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0.35, 0)), 0x5a5652));   // sawtooth roof
          for (let k = -4; k <= 4; k++) g.push(paint(new THREE.BoxGeometry(1.6, 1.2, 0.1).translate(k * 2.5, 4.2, 4.56), 0xffd08a));   // lit windows: there is power here
          g.push(paint(new THREE.BoxGeometry(3.4, 3.2, 0.12).translate(0, 1.6, 4.56), 0x3a3e42));                                   // big sliding door
          g.push(paint(new THREE.CylinderGeometry(0.7, 0.8, 12, 10).translate(9, 6, -2), 0x6a6560));                                // chimney
          g.push(paint(new THREE.CylinderGeometry(1.8, 1.8, 3.4, 14).translate(-14.5, 1.7, 0), 0x9aa0a4));                           // the air scrubber
          g.push(paint(new THREE.CylinderGeometry(1.9, 1.9, 0.3, 14).translate(-14.5, 3.5, 0), 0x5a6064));
          const m = new THREE.Mesh(merge(g), BATCH_MAT); m.position.set(L.x, y0, L.z - 21); m.castShadow = m.receiveShadow = true; scene.add(m);
          addBox(L.x, L.z - 21, 24, 9, y0 + 7); addCircle(L.x - 14.5, L.z - 21, 1.9);
          G.havenScrubber = { x: L.x - 14.5, z: L.z - 21 };
        }
        prop(scene, new THREE.CylinderGeometry(0.8, 1, 0.4, 8), 0x333333, L.x, L.z, 0.2, 0.9);
        break;
      }
      case 'raider': {  // Iron Wolves — scrap walls and containers
        for (const [dx, dz, ry] of [[-10, -8, 0], [10, -8, 0], [0, -14, Math.PI / 2], [-12, 8, 1]]) prop(scene, new THREE.BoxGeometry(2.6, 2.6, 7), [0x8a3b2a, 0x2a4a8a, 0x777744, 0x555555][Math.abs(dx) % 4], L.x + dx, L.z + dz, 1.3, 0, ry);
        for (const [dx, dz] of [[-10, -8], [10, -8], [0, -14], [-12, 8]]) addCircle(L.x + dx, L.z + dz, 2.5);
        campLife(scene, L, true);
        palisade(scene, L, 0x5a5550);
        break;
      }
      case 'tower': {  // The Order — radio mast and a chapel
        prop(scene, new THREE.CylinderGeometry(0.3, 1.2, 40, 4), 0x8a8a8a, L.x + 8, L.z - 8, 20, 1.3);
        building(scene, L.x - 6, L.z, 10, 12, 5, 0xf0ece0, 0x5a2e2e);
        palisade(scene, L, 0xdedad0);
        break;
      }
    }
    batchStatic(scene);
  }
}

// Performance: merge every still object of a place (walls, floors, crates, furniture, cars…) into one mesh.
// Roofs and upper floors stay separate because they hide when you walk inside.
const BATCH_MAT = grimy();   // weathered: grime from a concrete photo texture
function batchStatic(group) {
  group.updateMatrixWorld(true);
  const geos = [], remove = [];
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    for (let p = o; p && p !== group; p = p.parent) if (p.userData.keep) return;
    const mat = o.material; if (!mat || !mat.isMeshToonMaterial || mat.transparent) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.color || !mat.vertexColors) g = paint(g, mat.color.getHex());
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(o.matrixWorld); geos.push(g); remove.push(o);
  });
  if (geos.length < 2) return;
  for (const o of remove) o.parent.remove(o);
  const m = new THREE.Mesh(merge(geos), BATCH_MAT); m.castShadow = m.receiveShadow = true; group.add(m);
}

// Street life for towns: lamps, power lines, picket fences, mailboxes, bins, barrels, tyres.
const BULB = new THREE.MeshBasicMaterial({ color: 0xffd98a });
function townDress(scene, L, r, homes) {
  const add = (geo, col, x, y, z, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, M(col)); m.position.set(x, heightAt(x, z) + y, z); m.rotation.set(0, ry, rz); m.castShadow = true; scene.add(m); return m; };
  // street lamps and power poles along the main road (z ≈ L.z)
  const poles = [];
  for (let i = -3; i <= 3; i++) {
    const x = L.x + i * 13, zl = L.z + (i % 2 ? 6.5 : -9.5);
    add(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8), 0x3a3f44, x, 2.2, zl); withTop(addCircle(x, zl, 0.25), heightAt(x, zl) + 4.4);
    add(new THREE.BoxGeometry(0.08, 0.08, 1.2), 0x3a3f44, x, 4.3, zl + (i % 2 ? -0.55 : 0.55));
    add(new THREE.BoxGeometry(0.45, 0.16, 0.6), 0x2a2e32, x, 4.22, zl + (i % 2 ? -1.05 : 1.05));
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.46), BULB); b.position.set(x, heightAt(x, zl) + 4.12, zl + (i % 2 ? -1.05 : 1.05)); scene.add(b);
    const px = L.x + i * 13 + 6.5, pz = L.z - 12.5;
    add(new THREE.CylinderGeometry(0.11, 0.15, 7, 7), 0x6a5038, px, 3.5, pz); add(new THREE.BoxGeometry(1.6, 0.12, 0.12), 0x5a4430, px, 6.6, pz);
    for (const sx of [-0.65, 0, 0.65]) add(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 6), 0xd8d4c8, px + sx, 6.72, pz);
    poles.push([px, pz]);
  }
  for (let i = 0; i + 1 < poles.length; i++) for (const sx of [-0.65, 0, 0.65]) {   // sagging wires
    const [ax, az] = poles[i], [bx, bz] = poles[i + 1], ya = heightAt(ax, az) + 6.72, yb = heightAt(bx, bz) + 6.72;
    const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(ax + (bx - ax) * t + sx, ya + (yb - ya) * t - Math.sin(t * Math.PI) * 0.7, az + (bz - az) * t)); }
    const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.025, 3), M(0x1e2226)); scene.add(wire);
  }
  // in front of each house: a picket fence with a gate gap, a mailbox, a bin
  for (const [dx, dz] of homes) {
    const hx = L.x + dx, fz = L.z + dz + 6.6, fl = 4.6;
    for (const side of [-1, 1]) {
      const cx = hx + side * (1.6 + fl / 2);
      add(new THREE.BoxGeometry(fl, 0.08, 0.06), 0xf2eee4, cx, 0.45, fz); add(new THREE.BoxGeometry(fl, 0.08, 0.06), 0xf2eee4, cx, 0.8, fz);
      for (let k = 0; k <= 11; k++) { const p = add(new THREE.BoxGeometry(0.09, 1.0, 0.05), 0xf6f2e8, cx - fl / 2 + k * fl / 11, 0.5, fz + 0.03); if (r() < 0.08) p.rotation.z = 0.5; }
      withTop(addOBox(cx, fz, fl, 0.3, 0), heightAt(cx, fz) + 1.0);
    }
    add(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), 0x5a4a3a, hx + 2.1, 0.55, fz + 0.6);
    add(new THREE.BoxGeometry(0.28, 0.3, 0.5), [0x2f5f9a, 0x9a2f2f, 0x2f6a3a][Math.floor(r() * 3)], hx + 2.1, 1.2, fz + 0.6);
    addCircle(hx + 2.1, fz + 0.6, 0.2); withTop(addCircle(hx - 3.4, fz - 1.4, 0.36), heightAt(hx - 3.4, fz - 1.4) + 0.95);
    const bin = add(new THREE.CylinderGeometry(0.32, 0.28, 0.95, 10), 0x4a5a48, hx - 3.4, 0.48, fz - 1.4); if (r() < 0.4) { bin.rotation.z = Math.PI / 2; bin.position.y = heightAt(hx - 3.4, fz - 1.4) + 0.3; }
  }
  // barrels and tyres around the street
  for (let i = 0; i < 10; i++) {
    const x = L.x + (r() - 0.5) * L.r * 1.5, z = L.z + (r() - 0.5) * 6;
    if (r() < 0.6) { add(new THREE.CylinderGeometry(0.34, 0.34, 0.95, 12), [0x8a3a22, 0x3a5a7a, 0x6a6a3a][i % 3], x, 0.48, z); withTop(addCircle(x, z, 0.38), heightAt(x, z) + 0.95); }
    else for (let k = 0; k < 2 + Math.floor(r() * 2); k++) add(new THREE.TorusGeometry(0.36, 0.14, 6, 12), 0x222226, x, 0.14 + k * 0.26, z, 0, Math.PI / 2).rotation.x = Math.PI / 2;
  }
}

// A solid wall of posts around a camp, with a gap at +z for the gate (the gate itself is built by the faction).
export const PALISADE_N = 22;
// v0.49: a real ridge tent — two sloped canvas sides, the front flaps tied open, a ridge pole, guy ropes and
// pegs, a bedroll inside. Solid. rot: the way the opening faces.
function tent(scene, x, z, rot, color) {
  const g = [], dk = shadeHex(color, 0.78), W = 2.6, D = 3.2, H = 2.0, a = Math.atan2(W / 2, H), side = Math.hypot(W / 2, H);
  for (const sg of [-1, 1]) g.push(paint(new THREE.BoxGeometry(0.05, side, D).translate(0, side / 2, 0).rotateZ(sg * a).translate(sg * W / 2, 0, 0), sg < 0 ? color : dk));
  const back = new THREE.BufferGeometry(); back.setAttribute('position', new THREE.Float32BufferAttribute([-W / 2, 0, -D / 2, W / 2, 0, -D / 2, 0, H, -D / 2, W / 2, 0, -D / 2, -W / 2, 0, -D / 2, 0, H, -D / 2], 3)); back.computeVertexNormals(); g.push(paint(back, dk));
  for (const sg of [-1, 1]) { const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute([0, H, D / 2, sg * W / 2, 0, D / 2, sg * (W / 2 + 0.5), 0.1, D / 2 + 0.6, sg * W / 2, 0, D / 2, 0, H, D / 2, sg * (W / 2 + 0.5), 0.1, D / 2 + 0.6], 3)); f.computeVertexNormals(); g.push(paint(f, color)); }   // flaps tied open
  g.push(paint(new THREE.CylinderGeometry(0.04, 0.04, D + 0.6, 5).rotateX(Math.PI / 2).translate(0, H + 0.02, 0), 0x6b4f33));
  for (const zz of [-D / 2 - 0.2, D / 2 + 0.2]) g.push(paint(new THREE.CylinderGeometry(0.04, 0.04, H + 0.1, 5).translate(0, (H + 0.1) / 2, zz), 0x6b4f33));
  for (const sg of [-1, 1]) for (const zz of [-D / 2 + 0.3, D / 2 - 0.3]) { g.push(paint(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 3).rotateZ(sg * 0.95).translate(sg * (W / 2 + 0.55), 0.55, zz), 0xd8d0b8)); g.push(paint(new THREE.BoxGeometry(0.06, 0.25, 0.06).translate(sg * (W / 2 + 1.25), 0.08, zz), 0x5a4030)); }
  g.push(paint(new THREE.BoxGeometry(0.8, 0.12, 1.9).translate(-0.3, 0.06, -0.2), [0x8a3a3a, 0x3a5a8a, 0x6a6a3a][Math.floor(Math.random() * 3)]), paint(new THREE.CylinderGeometry(0.16, 0.16, 0.8, 8).rotateZ(Math.PI / 2).translate(-0.3, 0.16, -1.0), 0xe8e0cc));
  const m = new THREE.Mesh(merge(g), BATCH_MAT); m.position.set(x, heightAt(x, z), z); m.rotation.y = rot; m.castShadow = true; scene.add(m);
  withTop(addOBox(x, z, W + 0.4, D, rot), heightAt(x, z) + H);
}
// v0.49: what makes a camp look lived in: a cooking pot over the fire, a washing line with clothes, crates,
// barrels, a water butt, a firewood stack. raider = scrap version (no washing, more barrels).
function campLife(scene, L, raider = false) {
  const y = heightAt(L.x, L.z), g = [], P = (geo, c) => g.push(paint(geo, c));
  const fx = L.x, fz = L.z;   // over the camp fire: stones, tripod, pot
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; P(new THREE.DodecahedronGeometry(0.22, 0).translate(fx + Math.sin(a) * 0.75, 0.12, fz + Math.cos(a) * 0.75), 0x77736c); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.28; P(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 4).rotateX(0.32).rotateY(a).translate(fx + Math.sin(a) * 0.35, 0.9, fz + Math.cos(a) * 0.35), 0x3a3a3a); }
  P(new THREE.CylinderGeometry(0.28, 0.22, 0.35, 10).translate(fx, 0.75, fz), 0x2a2a2a); P(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 10).translate(fx, 0.93, fz), 0x8a6a3a);
  if (!raider) {   // washing line between two posts
    const ax = L.x + 7, az = L.z + 8, len = 6;
    for (const dx of [0, len]) P(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 5).translate(ax + dx, 1.0, az), 0x6b4f33);
    P(new THREE.CylinderGeometry(0.01, 0.01, len, 3).rotateZ(Math.PI / 2).translate(ax + len / 2, 1.85, az), 0xd8d0b8);
    [0xc0392b, 0xf4efe4, 0x3a5a8a, 0xe8c070, 0x5a8f5a].forEach((c, i) => P(new THREE.BoxGeometry(0.7, 0.8 - (i % 2) * 0.25, 0.03).translate(ax + 0.7 + i * 1.1, 1.45 - (i % 2) * 0.12, az), c));
  }
  for (const [dx, dz, c] of raider ? [[4, 5, 0x8a6342], [5.2, 5.6, 0x8a6342], [-5, 3, 0x3d4a2a]] : [[-8, -6, 0x8a6342], [-7, -7.2, 0x8a6342], [9, -5, 0x3d4a2a]]) { P(new THREE.BoxGeometry(1, 0.8, 1).translate(L.x + dx, 0.4, L.z + dz), c); addOBox(L.x + dx, L.z + dz, 1, 1, 0); }
  for (const [dx, dz] of raider ? [[4, -9], [5, -9.6], [-3, 9], [6, 6]] : [[-9, 4], [-9.8, 4.8]]) { P(new THREE.CylinderGeometry(0.4, 0.4, 1.0, 10).translate(L.x + dx, 0.5, L.z + dz), raider ? 0x7a2a1a : 0x2f5a7a); addCircle(L.x + dx, L.z + dz, 0.45); }
  for (let i = 0; i < 6; i++) P(new THREE.CylinderGeometry(0.13, 0.13, 1.3, 6).rotateX(Math.PI / 2).translate(L.x + 10 + (i % 3) * 0.28, 0.14 + Math.floor(i / 3) * 0.25, L.z + 1), 0x7a5532);   // firewood
  addOBox(L.x + 10.3, L.z + 1, 1, 1.4, 0);
  const m = new THREE.Mesh(merge(g), BATCH_MAT); m.position.y = y; m.castShadow = true; scene.add(m);
}

function palisade(scene, L, color, containers = false) {
  const n = PALISADE_N, R = L.r * 0.9, seg = 2 * R * Math.sin(Math.PI / n) + 0.35;
  for (let i = 1; i < n; i++) {
    const a = i / n * Math.PI * 2, x = L.x + Math.sin(a) * R, z = L.z + Math.cos(a) * R;
    if (containers) {   // THE LAST BREATH: Greyhaven's wall is a ring of rusted shipping containers, some stacked two high
      const g = [], C = [0x8a3e28, 0x4a5a6a, 0x6a6a3a, 0x7a4a2a, 0x3e4e44][i % 5], two = i % 3 === 0;
      for (let k = 0; k < (two ? 2 : 1); k++) {
        g.push(paint(new THREE.BoxGeometry(seg, 2.6, 2.4).translate(0, 1.3 + k * 2.6, 0), k ? [0x5a5048, 0x6a3a26][i % 2] : C));
        for (let r = -seg / 2 + 0.3; r < seg / 2; r += 0.45) g.push(paint(new THREE.BoxGeometry(0.08, 2.4, 0.04).translate(r, 1.3 + k * 2.6, 1.22), 0x2a2420));   // ribs
      }
      const m = new THREE.Mesh(merge(g), BATCH_MAT); m.position.set(x, heightAt(x, z), z); m.rotation.y = a; m.castShadow = true; m.receiveShadow = true; scene.add(m);
      withTop(addOBox(x, z, seg, 2.4, a), heightAt(x, z) + (two ? 5.2 : 2.6));
      continue;
    }
    // posts with pointed tops, turned along the wall
    const g = [];
    for (let k = 0; k < 6; k++) { const px = -seg / 2 + (k + 0.5) * seg / 6;
      g.push(paint(new THREE.CylinderGeometry(0.22, 0.25, 2.9, 6).translate(px, 1.45, 0), color));
      g.push(paint(new THREE.ConeGeometry(0.23, 0.5, 6).translate(px, 3.15, 0), color)); }
    g.push(paint(new THREE.BoxGeometry(seg, 0.18, 0.12).translate(0, 2.2, 0.24), 0x5a4030), paint(new THREE.BoxGeometry(seg, 0.18, 0.12).translate(0, 0.8, 0.24), 0x5a4030));
    const m = new THREE.Mesh(merge(g), BATCH_MAT); m.position.set(x, heightAt(x, z), z); m.rotation.y = a; m.castShadow = true; scene.add(m);
    withTop(addOBox(x, z, seg, 0.6, a), heightAt(x, z) + 3.3);
  }
  // v0.48: two benches around the middle of the camp, where people sit when they have nothing to do
  for (const [dx, dz] of [[-5, 3], [7, -3], [-1, -6]]) {
    const x = L.x + dx, z = L.z + dz, rot = Math.atan2(-dx, -dz), g = [];
    g.push(paint(new THREE.BoxGeometry(2.2, 0.12, 0.5).translate(0, 0.45, 0), 0x8a6a44));
    for (const sx of [-0.85, 0.85]) g.push(paint(new THREE.BoxGeometry(0.14, 0.42, 0.42).translate(sx, 0.2, 0), 0x6b4f33));
    const m = new THREE.Mesh(merge(g), BATCH_MAT); m.position.set(x, heightAt(x, z), z); m.rotation.y = rot; m.castShadow = true; scene.add(m);
    withTop(addOBox(x, z, 2.2, 0.5, rot), heightAt(x, z) + 0.51);
    for (const lx of [-0.5, 0.5]) addSeat(x + lx * Math.cos(rot), heightAt(x, z), z - lx * Math.sin(rot), rot);
  }
}

/* ---------- Exploring: discovery, roofs, location hordes ---------- */
export const locationSystem = {
  update(dt) {
    const P = G.player, w = G.save.world;
    for (const L of LOCATIONS) {
      const d = Math.hypot(P.pos.x - L.x, P.pos.z - L.z);
      if (d < L.r + 10 && !w.discovered.includes(L.id)) {
        w.discovered.push(L.id);
        banner(L.name, 'DISCOVERED'); sfx.discover();
        G.emit('discover', L);
      }
      // A horde waits in dangerous places when you arrive
      if (d < L.r + 60 && d > L.r + 30 && !L.faction && !L._spawned) {
        L._spawned = true;
        const n = { prison: 14, village: 3, military: 10, hospital: 10, mall: 12, lab: 6, town: 6, police: 10, apartment: 6, school: 7, city: 14, gunshop: 8, offices: 8, lodge: 6, radar: 8, bayou: 6, mill: 5 }[L.type] || 3;
        const K = { police: ['walker', 'runner', 'armored', 'armored'], military: ['walker', 'runner', 'brute', 'armored', 'armored'], prison: ['inmate', 'inmate', 'inmate', 'runner', 'brute'], village: ['walker', 'crawler'], mall: ['walker', 'walker', 'runner', 'screamer'] }[L.type] || ['walker', 'walker', 'runner'];
        spawnGroup(L.x, L.z, n, K);
      }
      if (d > L.r + 200) L._spawned = false;
    }
    updateInteriors();
    let inAny = false;
    for (const b of buildings) {
      const inside = Math.abs(P.pos.x - b.x) < b.hw + 0.5 && Math.abs(P.pos.z - b.z) < b.hd + 0.5;
      if (LOW_GFX) b.roof.visible = !inside; else ghost(b.roof, inside);   // PC: the roof stays in the shadows (it still keeps the sun out), you just see through it
      if (inside) inAny = true;
    }
    if (G.townInside?.(P.pos)) inAny = true;   // a house, shop or shed in Ashford (town.js cuts its roof away)
    G.indoors = G.indoors || inAny;
    const V = G.view || { dist: 7, zoom: 1 };
    P.camDist += ((inAny ? Math.min(3.6, V.dist * V.zoom) : V.dist * V.zoom) - P.camDist) * Math.min(1, dt * 4);
  }
};

G.giveLoot = giveLoot;

/* ---------- Shelter 9 (THE LAST BREATH, Chapter 1) ----------
   A sunken concrete bunker: you wake in the dormitory (south), the control room with the radio is east,
   the failing air plant is west, and the blast door (north) opens onto a ramp up into the ruins.
   Story hooks: G.emit('shelter', { what }) for 'radio', 'plant', 'door'; story.js decides what happens. */
function buildShelter(scene, L, id) {
  const W = 20, D = 14, H = 3.2, T = 0.4, y0 = heightAt(L.x, L.z), C = 0x8a8680, IN = 0xa8a49c;
  const GM = {}, gm = c => GM[c] || (GM[c] = grimy(c));   // stained concrete and paint
  const box = (w, h, d, x, y, z, col, solid = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm(col)); m.position.set(L.x + x, y0 + y, L.z + z); m.castShadow = m.receiveShadow = true; scene.add(m); if (solid) addBox(L.x + x, L.z + z, w, d); return m; };
  // outer walls (the north wall has the blast door gap) and the roof slab with earth piled on it
  box(W, H, T, 0, H / 2, D / 2, C); box(T, H, D, -W / 2, H / 2, 0, C); box(T, H, D, W / 2, H / 2, 0, C);
  box((W - 3.6) / 2, H, T, -(W + 3.6) / 4, H / 2, -D / 2, C); box((W - 3.6) / 2, H, T, (W + 3.6) / 4, H / 2, -D / 2, C);
  const roofSlab = box(W + 1, 0.5, D + 1, 0, H + 0.25, 0, 0x6a6660, false);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0x6e604c)); earth.scale.set(W * 0.72, 2.4, D * 0.8); earth.position.set(L.x, y0 + H - 0.4, L.z); scene.add(earth);   // an earth mound over the bunker
  const vents = [];
  // inner walls: dormitory (south) | corridor | air plant (west) and control room (east)
  const seg = W / 2 - 1.2;   // dorm wall, with a doorway in the middle
  box(seg, H, 0.2, -(seg / 2 + 1), H / 2, 1.6, IN); box(seg, H, 0.2, seg / 2 + 1, H / 2, 1.6, IN);
  box(0.2, H, 5.8, -3.2, H / 2, -3.6, IN); box(0.2, H, 5.8, 3.2, H / 2, -3.6, IN);
  // floor and lights: red emergency light, it flickers in story.js while the plant is down
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.1, D - 0.4), gm(0x5a5854)); floor.position.set(L.x, y0 + 0.05, L.z); floor.receiveShadow = true; scene.add(floor);
  const red = new THREE.PointLight(0xff3020, 2.2, 22, 1.4); red.position.set(L.x, y0 + 2.8, L.z); scene.add(red); G.shelterLight = red;
  // dormitory: cots and lockers (your gear is in the last locker)
  for (let i = 0; i < 4; i++) furniture(scene, 'bed', L.x - 7.5 + i * 3.4, y0 + 0.1, L.z + 4.6, 0, 'shelter', 'shelter9');
  furniture(scene, 'locker', L.x + 7.6, y0 + 0.1, L.z + 3, -Math.PI / 2, 'shelter', 'shelter9');
  // control room (east): desk and the radio
  furniture(scene, 'desk', L.x + 6.6, y0 + 0.1, L.z - 5.6, 0, 'shelter', 'shelter9');
  const radio = box(0.6, 0.35, 0.35, 6.6, 1.05, -5.6, 0x3a3e38, false);
  addInteractable({ x: L.x + 6.6, z: L.z - 5, r: 2, label: () => 'Use the radio', action: () => G.emit('shelter', { what: 'radio' }) });
  // air plant (west): a big humming machine that has stopped
  const plant = box(4.6, 2.6, 2.4, -6.6, 1.3, -5.4, 0x6a7276);
  box(1.2, 1.2, 0.1, -6.6, 1.6, -4.15, 0x2a2e30, false);
  G.shelterPlant = plant;
  addInteractable({ x: L.x - 6.6, z: L.z - 3.8, r: 2.2, label: () => G.save.story?.flags?.plantFixed ? 'The air plant hums' : 'Try to restart the air plant', action: () => G.emit('shelter', { what: 'plant' }) });
  // the blast door: shut until the story opens it
  const door = box(3.6, 2.8, 0.35, 0, 1.4, -D / 2, 0x4a4e52, false);
  const doorCol = addBox(L.x, L.z - D / 2, 3.6, 0.5);
  G.shelterDoor = { x: L.x, z: L.z - D / 2 - 1, open() { if (doorCol.gone) return; removeCollider(doorCol); doorCol.gone = true; G.sfx?.door?.(); door.position.y += 2.7; if (G.save) G.save.world.shelterOpen = true; } };
  addInteractable({ x: L.x, z: L.z - D / 2 + 1, r: 2.2, enabled: () => !doorCol.gone, label: () => 'Open the blast door', action: () => { G.emit('shelter', { what: 'door' }); if (!G.save?.lb || !['wake', 'gear', 'radio', 'door'].includes(G.save.lb.step)) G.shelterDoor.open(); } });   // with no story running, it just opens
  // (an opened door is restored in breath.js once the save is loaded)
  // outside: the ramp up, warning stripes, sign and the red lamp over the door; vents on the mound
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 7), M(0x5a5652)); ramp.position.set(L.x, y0 + 0.05, L.z - D / 2 - 3.5); scene.add(ramp);
  for (let i = 0; i < 5; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.05), M(i % 2 ? 0x1c1c1c : 0xe0b020)); st.position.set(L.x - 1.2 + i * 0.6, y0 + 3.0, L.z - D / 2 - 0.25); st.rotation.z = 0.6; scene.add(st); }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 })); lamp.position.set(L.x + 2.2, y0 + 2.7, L.z - D / 2 - 0.3); scene.add(lamp);
  for (const dx of [-6, 6]) vents.push(prop(scene, new THREE.CylinderGeometry(0.35, 0.35, 2.2, 8), 0x6a6660, L.x + dx, L.z + 3, 4.4, 0));
  roofs.push({ x: L.x, z: L.z, hw: W / 2, hd: D / 2, ceil: y0 + H, objs: [roofSlab, earth, ...vents] });
  houses.push({ x: L.x, z: L.z, hw: W / 2, hd: D / 2 });   // indoor camera inside
  G.shelterSpot = { bed: { x: L.x - 7.5, z: L.z + 3.2 }, x: L.x, z: L.z };
  shelterDetail(scene, L, y0, W, D, H, box, gm);
}

// Shelter 9's insides: pipes, caged lamps, shelves of supplies, crates, barrels, hazard paint and a stencilled sign
function shelterDetail(scene, L, y0, W, D, H, box, gm) {
  const add = (geo, col, x, y, z, ry = 0, mat) => { const m = new THREE.Mesh(geo, mat || gm(col)); m.position.set(L.x + x, y0 + y, L.z + z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  const pipe = (len, r, x, y, z, along, col = 0x5e6a6c) => { const g = new THREE.CylinderGeometry(r, r, len, 8); along === 'x' ? g.rotateZ(Math.PI / 2) : along === 'z' ? g.rotateX(Math.PI / 2) : 0; return add(g, col, x, y, z); };
  // pipes under the ceiling along the long walls, and down into the air plant
  for (const [z, s] of [[D / 2 - 0.35, 1], [-D / 2 + 0.35, -1]]) { pipe(W - 0.8, 0.12, 0, H - 0.35, z, 'x'); pipe(W - 0.8, 0.07, 0, H - 0.6, z - s * 0.05, 'x', 0x7a5a3a); }
  pipe(D - 0.8, 0.1, -9.6, H - 0.35, 0, 'z'); pipe(0.7, 0.15, -8.2, 2.95, -5.4, 'y'); pipe(0.7, 0.15, -5, 2.95, -5.4, 'y');   // from the plant up into the ceiling
  for (let x = -9; x <= 9; x += 3) add(new THREE.BoxGeometry(0.06, 0.4, 0.3), 0x3a3c3c, x, H - 0.3, D / 2 - 0.35);   // pipe brackets
  if (!LOW_GFX) for (const [x, z, t] of [[-3.5, 3.6, 0.12], [4.2, -2.8, -0.1], [-7.2, -3.8, 0.08]]) {   // daylight through cracks in the ceiling, full of dust
    const sh = lightShaft(0.18, 0.75, H - 0.1); sh.position.set(L.x + x, y0 + (H - 0.1) / 2, L.z + z); sh.rotation.z = t; scene.add(sh); }
  // caged lamps: one still gives a weak, warm light over the bunks
  const glow = new THREE.MeshBasicMaterial({ color: 0xffc070 }), dead = new THREE.MeshBasicMaterial({ color: 0x4a4436 });
  [[-6, 6.7], [0, 6.7], [6, 6.7], [0, -0.2]].forEach(([x, z], i) => { add(new THREE.BoxGeometry(0.5, 0.18, 0.22), 0, x, H - 0.9, z, 0, i === 1 ? glow : dead); add(new THREE.BoxGeometry(0.56, 0.24, 0.28), 0x2a2a28, x, H - 0.9, z + (z > 0 ? 0.04 : 0)).material.wireframe = true; });
  const warm = new THREE.PointLight(0xffb060, 1.1, 11, 1.6); warm.position.set(L.x, y0 + H - 1.1, L.z + 5.6); scene.add(warm); G.shelterWarm = warm;
  // dorm: a shelf of supplies on the west wall, a footlocker by each cot
  for (let lv = 0; lv < 3; lv++) add(new THREE.BoxGeometry(0.45, 0.05, 2.4), 0x5a4a38, -9.5, 0.5 + lv * 0.62, 4.6);
  add(new THREE.BoxGeometry(0.45, 1.9, 0.05), 0x4a3c2e, -9.5, 0.95, 3.4); add(new THREE.BoxGeometry(0.45, 1.9, 0.05), 0x4a3c2e, -9.5, 0.95, 5.8);
  const can = new THREE.CylinderGeometry(0.07, 0.07, 0.16, 8), CANS = [0x8a3a2a, 0x9a8a5a, 0x5a6a4a, 0xb0a898];
  for (let lv = 0; lv < 3; lv++) for (let k = 0; k < 7; k++) if ((lv * 7 + k) % 3) add(can, CANS[(lv + k) % 4], -9.45 + (k % 2) * 0.12, 0.61 + lv * 0.62, 3.6 + k * 0.3);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.9, 0.4, 0.5), 0x4a5040, -7.5 + i * 3.4, 0.3, 2.3);
  // corridor: stacked crates and water barrels, a mop bucket
  const crate = new THREE.BoxGeometry(0.8, 0.7, 0.8);
  add(crate, 0x6a5238, 8.9, 0.45, 0.3, 0.2); add(crate, 0x6a5238, 8.9, 1.15, 0.3, -0.1); add(crate, 0x5e4a34, 8.9, 0.45, -0.6, 0.4);
  const barrel = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 12);
  for (const [x, z, c] of [[-2.7, -6.4, 0x3a5a6a], [-2.7, -5.7, 0x3a5a6a], [1.8, 0.8, 0x6a3a2a]]) add(barrel, c, x, 0.55, z);
  // yellow-and-black hazard paint around the air plant and on the blast-door frame
  const stripe = (w, x, z, ry = 0) => { for (let i = 0; i < w / 0.5; i++) add(new THREE.BoxGeometry(0.25, 0.02, 0.5), i % 2 ? 0x1c1c1c : 0xd8a820, x - w / 2 + 0.25 + i * 0.5, 0.12, z, ry); };
  stripe(5.4, -6.6, -3.7); add(new THREE.BoxGeometry(0.25, 2.9, 0.08), 0xd8a820, -1.95, 1.45, -D / 2 + 0.25); add(new THREE.BoxGeometry(0.25, 2.9, 0.08), 0xd8a820, 1.95, 1.45, -D / 2 + 0.25);
  // gauges on the dead machine
  for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14).rotateX(Math.PI / 2), 0xd8d0b8, -8 + i * 0.7, 2.2, -4.15);
  // stencilled sign on the dorm wall
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const x2 = cv.getContext('2d');
  x2.fillStyle = '#c9b48a'; x2.font = 'bold 84px Arial, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.globalAlpha = 0.85; x2.fillText('SHELTER 9', 256, 66);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(3.2, 0.8), 0, 0, 2.3, 1.72, 0, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false }));
}
