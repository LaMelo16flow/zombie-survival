import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { heightAt, addBox, removeCollider } from './world.js';
import { addInteractable } from './interact.js';
import { toast, showModal, closeModal, banner } from './ui.js';
import { ROADS } from './country.js';

/* ---------- The quarantine fence and chapter 6 ----------
  The Army ran a chain-link fence around the town of Ashford (a square, 262 m out from the centre) with a gate on
  every road. When the Army pulled back to Camp Rourke (day 7) the gates were left chained shut, each with its small
  side door hanging open: you can walk through, a car can't. One stretch on the east side is torn open: the gap.
  Every gate can be cut open (cars and crowds come through) or sealed (nothing does). Zombies walk into the fence
  like anything else, so a closed gate holds a crowd outside.

  Chapter 6, The Fence (after the chapter 5 choice, or from day 16): see the Route 4 checkpoint, radio out on the
  Army band (only a recording answers), and decide the Route 4 gate: open the road out, close it, or keep the
  fence whole. Optional, any time: step outside through the gap.
  Save data: G.save.world.gates = { id: 'shut' | 'open' | 'sealed' }, G.save.ab.ch6 = { stage, outside, road }. */

export const FENCE = 262, GATE_W = 12, DOOR_W = 1.4, GAP = { side: 'e', at: -120, w: 7 };
const H = 2.5;
const S = () => G.save.ab.ch6 ||= { stage: 0 };
const st = () => G.save.world.gates ||= {};
const inside = (x, z) => Math.abs(x) < FENCE && Math.abs(z) < FENCE;
export const gates = [];

// where roads cross the fence: every country road, plus Route 4 west (the checkpoint) and Main Street east
function crossings() {
  const out = [{ id: 'r4', side: 'w', at: 196, name: 'the Route 4 checkpoint', main: true }, { id: 'main_e', side: 'e', at: 32, name: 'the Main Street gate' }, { id: 'south', side: 's', at: 60, name: 'the Southside gate' }];
  ROADS.forEach((R, i) => {
    for (let k = 0; k < R.pts.length - 1; k++) {
      const [x0, z0] = R.pts[k], [x1, z1] = R.pts[k + 1];
      for (const [side, ax, v] of [['w', 0, -FENCE], ['e', 0, FENCE], ['n', 1, -FENCE], ['s', 1, FENCE]]) {
        const a = ax ? z0 : x0, b = ax ? z1 : x1; if ((a - v) * (b - v) > 0 || a === b) continue;
        const t = (v - a) / (b - a), at = ax ? x0 + (x1 - x0) * t : z0 + (z1 - z0) * t;
        if (Math.abs(at) > FENCE - 10 || out.some(g => g.side === side && Math.abs(g.at - at) < GATE_W + 4)) continue;
        out.push({ id: 'road' + i + side, side, at, name: 'the ' + { n: 'north', s: 'south', w: 'west', e: 'east' }[side] + ' road gate' });
      }
    }
  });
  return out;
}
// a side as a line: world point at distance `at` along it
// a flat chain-link panel with the mesh at the same size as the fence (UVs in 0.8 m squares)
const linkPlane = (w, h) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.8, uv.getY(i) * h / 0.8); return g; };
const P = (side, at, off = 0) => side === 'n' ? [at, -FENCE + off] : side === 's' ? [at, FENCE - off] : side === 'w' ? [-FENCE + off, at] : [FENCE - off, at];

function linkTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(150,152,150,0.95)'; g.lineWidth = 1.6; g.beginPath();
  g.moveTo(0, 0); g.lineTo(32, 32); g.moveTo(32, 0); g.lineTo(0, 32); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
let linkMat, postMat;
function panelStrip(pos, uv, idx, side, a0, a1) {   // chain link from a0 to a1 along a side, following the ground, 3 m steps
  for (let a = a0; a < a1 - 0.01; a += 3) {
    const b = Math.min(a1, a + 3), [xa, za] = P(side, a), [xb, zb] = P(side, b), ya = heightAt(xa, za), yb = heightAt(xb, zb), n = pos.length / 3;
    pos.push(xa, ya, za, xb, yb, zb, xb, yb + H, zb, xa, ya + H, za);
    uv.push(a / 0.8, 0, b / 0.8, 0, b / 0.8, H / 0.8, a / 0.8, H / 0.8);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    addBox((xa + xb) / 2, (za + zb) / 2, side === 'n' || side === 's' ? b - a : 0.2, side === 'n' || side === 's' ? 0.2 : b - a, Math.max(ya, yb) + H);
  }
}
function buildFence(scene) {
  linkMat = new THREE.MeshStandardMaterial({ map: linkTexture(), alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.5 });
  postMat = new THREE.MeshStandardMaterial({ color: 0x6a6c6a, roughness: 0.5, metalness: 0.6 });
  const pos = [], uv = [], idx = [], posts = [];
  for (const side of ['n', 's', 'w', 'e']) {
    const holes = gates.filter(g => g.side === side).map(g => [g.at - GATE_W / 2, g.at + GATE_W / 2]);
    if (GAP.side === side) holes.push([GAP.at - GAP.w / 2, GAP.at + GAP.w / 2]);
    holes.sort((a, b) => a[0] - b[0]);
    let a = -FENCE; for (const [h0, h1] of [...holes, [FENCE, FENCE]]) { if (h0 > a) panelStrip(pos, uv, idx, side, a, h0); a = Math.max(a, h1); }
    for (let t = -FENCE; t <= FENCE; t += 3) if (!holes.some(([h0, h1]) => t > h0 + 0.1 && t < h1 - 0.1)) posts.push(P(side, t));
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, linkMat); m.receiveShadow = true; scene.add(m);
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, H + 0.25, 0.09).translate(0, (H + 0.25) / 2, 0), postMat, posts.length), o = new THREE.Object3D();
  posts.forEach(([x, z], i) => { o.position.set(x, heightAt(x, z), z); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); }); pm.castShadow = true; scene.add(pm);
  // the gap: the panel torn and folded down, a car pushed into it
  const [gx, gz] = P(GAP.side, GAP.at, 0.6), torn = new THREE.Mesh(linkPlane(GAP.w * 0.6, 1.6), linkMat); torn.position.set(gx + 1.2, heightAt(gx, gz) + 0.3, gz); torn.rotation.set(-1.2, Math.PI / 2, 0); scene.add(torn);
}

// ---------- gates ----------
const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
function buildGate(scene, g) {
  const along = g.side === 'n' || g.side === 's', [x, z] = P(g.side, g.at), y = heightAt(x, z);
  g.x = x; g.z = z; g.y = y;
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = along ? 0 : Math.PI / 2; scene.add(grp); grp.updateMatrixWorld(true);   // localToWorld below needs it
  // two frame posts, the gate leaves (with the side door at one end), sandbags and a sign on the main checkpoint
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, H + 0.6, 0.2).translate(0, (H + 0.6) / 2, 0), postMat); p.position.x = s * GATE_W / 2; grp.add(p); }
  const leafW = GATE_W - DOOR_W, leaf = new THREE.Mesh(linkPlane(leafW, H), linkMat); leaf.position.set(-DOOR_W / 2, H / 2, 0);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.08, 0.08), postMat); frame.position.set(-DOOR_W / 2, H, 0);
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 6, 10), M(0x8a7a40)); chain.position.set(-DOOR_W / 2, 1.1, 0.1);
  const seal = new THREE.Group();   // what sealing adds: planks over the side door and a car across the road
  const planks = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, 1.8, 0.12).translate(0, 0.9, 0), M(0x7a5e40)); planks.position.set(GATE_W / 2 - DOOR_W / 2, 0, 0.12); seal.add(planks);
  const car = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.3, 1.8).translate(0, 0.65, 0), M(0x5a6a7a)); car.position.set(0, 0, 2.4); seal.add(car);
  grp.add(leaf, frame, chain, seal);
  if (g.main) {
    for (const s of [-1, 1]) { const sb = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 0.8).translate(0, 0.45, 0), M(0x8a7a5a)); sb.position.set(s * (GATE_W / 2 + 2), 0, 1.6); grp.add(sb); }
    const hut = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 2.2).translate(0, 1.2, 0), M(0x5a6248)); hut.position.set(GATE_W / 2 + 3.5, 0, 3.4); grp.add(hut);
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.35), M(0x3e4a36)); radio.position.set(GATE_W / 2 + 3.5, 0.95, 2.1); grp.add(radio);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.78, 0.6).translate(0, 0.39, 0), M(0x6a5a40)); desk.position.set(GATE_W / 2 + 3.5, 0, 2.1); grp.add(desk);
    grp.updateMatrixWorld(true); const w = grp.localToWorld(new THREE.Vector3(GATE_W / 2 + 3.5, 0, 1.2)); g.radio = { x: w.x, z: w.z };
  }
  g.parts = { leaf, frame, chain, seal };
  g.coll = null;
  const sideDoor = grp.localToWorld(new THREE.Vector3(GATE_W / 2 - DOOR_W / 2, 0, 0)); g.door = { x: sideDoor.x, z: sideDoor.z };
  applyGate(g);
  for (const sgn of [1, -1]) {   // the same prompts from both sides of the fence
    const p = grp.localToWorld(new THREE.Vector3(-2, 0, sgn * 1.6));
    addInteractable({ x: p.x, z: p.z, y, r: 1.8, enabled: () => (st()[g.id] || 'shut') === 'shut', label: () => 'The gate is chained. Cut it open, or seal it?', action: () => decideGate(g) });
  }
  if (g.radio) addInteractable({ x: g.radio.x, z: g.radio.z, y, r: 1.6, label: () => 'Radio out on the Army band', action: radioOut });
}
function applyGate(g) {
  const s = st()[g.id] || 'shut', along = g.side === 'n' || g.side === 's';
  if (g.coll) { for (const c of g.coll) removeCollider(c); g.coll = null; }
  g.parts.leaf.visible = g.parts.frame.visible = g.parts.chain.visible = s !== 'open';
  g.parts.seal.visible = s === 'sealed';
  if (s === 'open') return;
  // shut: the leaves stop cars and crowds, the side door lets one person at a time through. Sealed: all of it.
  const w = s === 'sealed' ? GATE_W : GATE_W - DOOR_W, c = s === 'sealed' ? 0 : -DOOR_W / 2;
  const [cx, cz] = along ? [g.x + c, g.z] : [g.x, g.z - c];   // turned 90°: the gate's local x runs along -z
  g.coll = [addBox(cx, cz, along ? w : 0.3, along ? 0.3 : w, g.y + H)];
}
function decideGate(g) {
  const main = g.main && S().stage >= 1 && S().stage < 4;
  showModal(`<div class="panel center ab-note c5-choice"><small>${g.name[0].toUpperCase() + g.name.slice(1)}</small><h2>The gate is chained shut</h2>
    <p>The small side door hangs open. You can walk through it; a car can't.${main ? ' Whatever you do here, the town lives with it.' : ''}</p>
    <button class="c5-opt" data-g="open"><b>Cut the chain</b><span>The road is open: cars get through, and so does any crowd that comes this way.</span></button>
    <button class="c5-opt" data-g="sealed"><b>Seal it (2 wood or 2 scrap)</b><span>Plank the side door and push a car across. Nothing gets through here, you included.</span></button>
    <button class="c5-opt" data-g="keep"><b>Leave it as it is</b><span>${main ? 'Keep the fence whole. Let whoever is left out there believe it still works.' : 'Walk away.'}</span></button></div>`);
  document.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
    const k = b.dataset.g, inv = G.save.inv;
    if (k === 'sealed') { const m = (inv.wood || 0) >= 2 ? 'wood' : (inv.scrap || 0) >= 2 ? 'scrap' : null; if (!m) return toast('You need 2 wood or 2 scrap to seal it.'); inv[m] -= 2; }
    closeModal();
    if (k !== 'keep') { st()[g.id] = k; applyGate(g); G.sfx?.pickup?.(); G.emit('noise', { x: g.x, z: g.z, r: 20 }); toast(k === 'open' ? 'The chain snaps. The gate swings open.' : 'Nothing is getting through here now.', 2.4); }
    if (g.main) endChapter(k);
  });
}
function radioOut() {
  showModal(`<div class="panel center ab-cast"><small>Army band · Ashford Control</small>
    <p>You key the handset. "Hello? Is anyone there? This is Ashford, inside the fence."</p>
    <p><i>Static. Then a voice, too calm, the same words every eleven seconds:</i></p>
    <p>"This is Ashford Control. Ashford County is under quarantine. Remain in your homes. Do not approach the perimeter fence."</p>
    <p><i>It's a recording. You try three more times. Nobody else is on the band.</i></p>
    <div class="ab-row"><button class="primary" id="c6-off">Put the handset down</button></div></div>`);
  document.getElementById('c6-off').onclick = closeModal;
  G.save.ab.notes.ch6_radio ??= G.save.world.day;
  if (S().stage === 2) go(3);
}

// ---------- chapter 6 ----------
const STEPS = [null,
  { text: 'The Army left the fence. Go and see the Route 4 checkpoint', target: () => gates.find(g => g.main) },
  { text: 'Radio out on the Army band from the checkpoint', target: () => gates.find(g => g.main)?.radio },
  { text: 'Decide the Route 4 gate: cut the chain, seal it, or keep the fence whole', target: () => gates.find(g => g.main) },
];
function guide() {
  const s = S().stage, step = STEPS[s];
  if (!step) { if (G.guide?.ch6) G.guide = null; return; }
  if (G.guide && !G.guide.ch6) return;
  G.guide = { ch6: true, title: 'The fence ' + s + '/3', text: step.text, target: step.target };
}
function go(n) { S().stage = n; if (G.guide?.ch6) G.guide = null; guide(); }
function endChapter(k) {
  S().road = k; go(4);
  const [t, sub] = k === 'open' ? ['THE ROAD OUT IS OPEN', 'AND THE ROAD IN'] : k === 'sealed' ? ['THE ROAD OUT IS CLOSED', 'YOU STAY'] : ['THE FENCE STILL STANDS', 'FOR NOW'];
  banner(t, sub, 4); G.addXP?.(80, 'the fence');
  toast(k === 'open' ? 'Crowds from outside will find the open road. So will you.' : k === 'sealed' ? 'Ashford is closed. What comes now comes through the gap, or not at all.' : 'The fence is whole. Nobody on the other side knows nobody is guarding it.', 5);
}

export const fenceSystem = {
  init() {
    gates.length = 0; gates.push(...crossings());
    buildFence(G.scene); for (const g of gates) buildGate(G.scene, g);
    G.fence = { FENCE, inside, gates, gateState: id => st()[id] || 'shut' };
    if (!G.save.ab) return;
    guide();
  },
  update() {
    if (!G.save.ab || G.dead) return;
    const s = S(), p = G.player.pos;
    if (!s.outside && !inside(p.x, p.z) && !G.cine) { s.outside = G.save.world.day; toast('You\'re outside the fence. Nobody is watching it any more.', 3.5); G.addXP?.(30, 'outside the fence'); }
    if (s.stage === 0 && ((G.save.ab.ch5?.stage ?? 0) >= 8 || G.save.world.day >= 16)) go(1);
    const main = gates.find(g => g.main);
    if (s.stage === 1 && main && Math.hypot(p.x - main.x, p.z - main.z) < 16) go(2);
    if (!G.guide) guide();
  }
};
