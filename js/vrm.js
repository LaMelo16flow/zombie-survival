import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { clone as cloneSkinned } from '../lib/SkeletonUtils.js';
import { toon } from './style.js';
import { HIP, vrmHooks } from './characters.js';

/* ---------- Anime models (v0.51 prototype) ----------
  A VRM character (VRoid sample models, CC0) is worn over the procedural "puppet" from makeHuman():
  the puppet still does every animation (walk, run, attacks, roll, swim...) and stays invisible; each
  frame its joint rotations are copied onto the model's bones. Because both rigs are compared in the
  same "arms hanging down" rest pose, a puppet joint turned by R turns the matching bone by R too.
  Faces use the model's own expressions (blink, angry, joy, sorrow, surprised, A/I/U/E/O for talking).
  Files are base64 JSON (the artifact host blocks .glb, data: and blob:); textures are decoded with
  createImageBitmap, which needs no URL. */

// v0.51: realistic people are the default; Settings > Characters > Classic, or ?classic, brings back the old ones
import { settings } from './settings.js';
export const isReal = () => settings.people !== 'classic' && !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('classic'));
// realistic cast (Microsoft Rocketbox, MIT): survivors, and light zombie bodies
export const SURVIVORS = { m: ['rb-male-adult-05', 'rb-military-male-01', 'rb-police-male-01', 'rb-fire-male-01', 'rb-construction-male-01'], f: ['rb-female-adult-04', 'rb-military-female-01', 'rb-medical-female-01'] };
export const ZOMBIES = ['rb-male-01-lite', 'rb-female-adult-01-lite', 'rb-police-male-01-lite', 'rb-military-male-01-lite'];
/* Take the model off again (before dressing someone in a new look). */
export function undress(h) {
  const V = h.userData.vrm; if (!V) return;
  const p = h.userData.parts, wr = p.foreR.userData.wrist;
  if (wr) { p.foreR.add(wr); wr.position.set(0, -0.31, 0.03); wr.scale.set(1, 1, 1); }
  V.mix?.mix.stopAllAction(); V.wrap.removeFromParent(); h.userData.vrm = null;
}
export async function wear(mesh, name, skin, style) {
  const ids = [...new Set(Object.values(style?.outfit || {}).filter(x => x && x !== name))];
  const [b, s, ...dl] = await Promise.all([loadVRM(name), skin ? loadSkin(name, skin) : null, ...ids.map(id => loadVRM(id))]);
  const donors = Object.fromEntries(ids.map((id, i) => [id, dl[i]]));
  if (!mesh.parent || mesh.userData.vrm) return; mesh.updateMatrixWorld(true); dressHuman(mesh, b, s, style?.shape, style?.outfit, donors); mesh.userData.vrm.name = name;
  await useMocap(mesh);
  if (style) await styleHuman(mesh, { person: name, ...style });
}
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
// textures without URLs
class BitmapTextures {
  constructor(parser) { this.parser = parser; this.name = 'bitmap_textures'; }
  loadTexture(i) {
    const p = this.parser, img = p.json.images[p.json.textures[i].source];
    return p.getDependency('bufferView', img.bufferView).then(ab => createImageBitmap(new Blob([ab], { type: img.mimeType })))
      .then(bmp => { const t = new THREE.Texture(bmp); t.name = img.name || ''; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; });
  }
}

// puppet part -> VRM humanoid bone
const MAP = { body: 'hips', torso: 'spine', head: 'head', armL: 'leftUpperArm', foreL: 'leftLowerArm', armR: 'rightUpperArm', foreR: 'rightLowerArm',
  legL: 'leftUpperLeg', shinL: 'leftLowerLeg', legR: 'rightUpperLeg', shinR: 'rightLowerLeg' };
const ORDER = Object.keys(MAP);   // parents before children
const FACE = ['Blink', 'Angry', 'Joy', 'Sorrow', 'Surprised', 'A', 'O'];

const bases = {};
export async function loadVRM(name) {
  if (bases[name]) return bases[name];
  return (bases[name] = (async () => {
    const j = await (await fetch(`assets/chars/${name}.json`)).json();
    const loader = new GLTFLoader(); loader.register(p => new BitmapTextures(p));
    const gltf = await new Promise((ok, no) => loader.parse(bytes(j.glb).buffer, '', ok, no));
    const ext = gltf.parser.json.extensions.VRM;
    const root = gltf.scene;
    // name the humanoid bones so clones can find them
    for (const hb of ext.humanoid.humanBones) (await gltf.parser.getDependency('node', hb.node)).userData.hb = hb.bone;
    // expressions: name -> [[meshNodeName, morphIndex, weight]]
    const meshNodes = {};
    root.traverse(o => { if (o.isMesh) { const mi = gltf.parser.associations.get(o)?.meshes; if (mi !== undefined) (meshNodes[mi] ||= []).push(o); } });
    const expr = {};
    for (const g of ext.blendShapeMaster.blendShapeGroups) expr[g.name] = g.binds.flatMap(b => (meshNodes[b.mesh] || []).map(m => { m.userData.face = true; return [m.name, b.index, b.weight / 100]; }));
    // the game's toon look, keeping each texture; cut-outs stay cut-outs
    const mats = new Map(), real = ext.meta?.look === 'real';   // realistic models keep their lit (standard) materials
    root.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.frustumCulled = false;
      if (real) { o.material.envMapIntensity = 0; o.material.roughness = 0.85; o.material.metalness = 0; return; }
      const m0 = o.material; if (!mats.has(m0)) { const m = toon(0xffffff, { unique: true, map: m0.map, side: m0.side, transparent: m0.transparent, alphaTest: m0.alphaTest || (m0.transparent ? 0 : 0.5), depthWrite: !m0.transparent });
        if (m0.color) m.color.copy(m0.color); mats.set(m0, m); }
      o.material = mats.get(m0); });
    return { root, expr, real };
  })());
}

/* Skins (made by tools/make-skins.py): new textures for the same model, e.g. 'flannel', 'zombie'. */
const skins = {};
export function loadSkin(name, skin) {
  const key = name + '.' + skin;
  return (skins[key] ||= (async () => {
    const j = await (await fetch(`assets/chars/${key}.json`)).json(), out = {};
    await Promise.all(Object.entries(j).map(async ([n, v]) => { const [mime, b64] = v.split(';');
      const t = new THREE.Texture(await createImageBitmap(new Blob([bytes(b64)], { type: mime }))); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; out[n] = t; }));
    return out;
  })());
}

/* ---------- Clothing by slot (v0.51, Project Zomboid style) ----------
  outfit = { top, bottom, shoes, hair }: each names another realistic person whose piece you wear. All Rocketbox people
  share one skeleton, so a piece cut from one person is bound to the wearer's bones by bone name. The wearer's own
  piece is cut away. Zones: shoes below 8.5% of height, bottoms up to the hips (50%), top above; hair is the
  see-through hair-card material. Borrowed bare skin (arms, legs, hands) is recoloured to the wearer's skin tone. */
export const OUTFIT_SLOTS = { top: 'Top', bottom: 'Trousers / skirt', shoes: 'Shoes', hair: 'Hair' };
// own piece cut: [from, to) of body height; borrowed piece: a little wider so it tucks over/under its neighbours
const CUT = { top: [0.5, 2], bottom: [0.085, 0.5], shoes: [-1, 0.085] }, TAKE = { top: [0.44, 2], bottom: [0.065, 0.54], shoes: [-1, 0.1] };
function zones(model) {
  const meshes = []; model.updateMatrixWorld(true); model.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  let lo = 1e9, hi = -1e9; const v = new THREE.Vector3();
  let eye = null; model.traverse(o => { if (/LEye$/.test(o.name)) eye = o.getWorldPosition(new THREE.Vector3()); });
  // true up/down: skin each vertex in the resting pose and take it to the world (raw meshes are 3ds Max, Z-up)
  const up = (m, i) => { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); return v.applyMatrix4(m.matrixWorld).y; };
  for (const m of meshes) if (m.material.map?.name === 'body') { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 7) { const y = up(m, i); lo = Math.min(lo, y); hi = Math.max(hi, y); } }
  return meshes.map(m => {
    // per triangle: its height as a fraction of the body (0 feet .. 1 shoulders/neck); -1 face and neck, -2 hair cards,
    // -3 the hair part of the head (above the brows or behind the face; never eyes, teeth or lips)
    const part = m.material.map?.name, I = m.geometry.index, n = I.count / 3, z = new Float32Array(n);
    const SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, B = m.skeleton.bones;
    const facial = i => { let best = 0, bi = 0; for (let j = 0; j < 4; j++) { const w = SW.getComponent(i, j); if (w > best) { best = w; bi = SI.getComponent(i, j); } } return /Eye|Teeth|Tongue|Lip|Jaw|Mouth/.test(B[bi]?.name || ''); };
    // the head: hair is welded to the skull in these models, so go by position around the eyes (never eye, teeth or
    // lip parts): -3 = hair you can borrow (above the brows or behind the face), -4 = also cut from your own head
    // (a smaller area, so borrowed hair always overlaps it: no holes). Borrowed neck skin takes your skin tone.
    if (part !== 'body' && part !== 'opacity') {
      for (let t = 0; t < n; t++) {
        z[t] = -1; if (!eye) continue;
        let cy = 0, cz = 0, fac = false;
        for (let k = 0; k < 3; k++) { const i = I.getX(t * 3 + k); cy += up(m, i); cz += v.z; fac ||= facial(i); }
        cy /= 3; cz /= 3; if (fac) continue;
        if (cy > eye.y + 0.08 || (cz > eye.z + 0.06 && cy > eye.y - 0.02)) z[t] = -4;
        else if (cy > eye.y + 0.045 || cz > eye.z + 0.04) z[t] = -3;   // the face looks toward -Z
      }
      return { m, z };
    }
    for (let t = 0; t < n; t++) {
      if (part === 'opacity') { z[t] = -2; continue; }
      let y = 0; for (let k = 0; k < 3; k++) y += up(m, I.getX(t * 3 + k));
      z[t] = (y / 3 - lo) / (hi - lo);
    }
    return { m, z };
  });
}
function subsetIndex(geo, z, keep) {
  const I = geo.index, out = [];
  for (let t = 0; t < z.length; t++) if (keep(z[t])) out.push(I.getX(t * 3), I.getX(t * 3 + 1), I.getX(t * 3 + 2));
  const g = geo.clone(); g.setIndex(out); return g;
}
function graft(model, outfit, donors) {
  const mine = zones(model), bones = {}; model.traverse(o => { if (o.isBone || /^Bip01/.test(o.name)) bones[o.name] = o; });
  const swap = Object.entries(outfit || {}).filter(([k, id]) => id && donors[id] && OUTFIT_SLOTS[k]);
  if (!swap.length) return;
  const inR = (x, [a, b]) => x >= 0 && x >= a && x < b, isHair = x => x === -2 || x === -3 || x === -4, cutF = x => swap.some(([k]) => k === 'hair' ? x === -2 || x === -4 : inR(x, CUT[k]));
  for (const { m, z } of mine) if (z.some(cutF)) m.geometry = subsetIndex(m.geometry, z, x => !cutF(x));
  const anchor = mine.find(x => x.m.material.map?.name === 'body')?.m || mine[0].m;
  for (const [slot, id] of swap) {
    const src = cloneSkinned(donors[id].root);
    for (const { m, z } of zones(src)) {
      const takeF = x => slot === 'hair' ? isHair(x) : inR(x, TAKE[slot]);
      if (!z.some(takeF)) continue;
      const g = subsetIndex(m.geometry, z, takeF);
      if (slot === 'hair' && g.attributes.normal) {   // sit a few millimetres above the wearer's scalp
        g.computeBoundingBox(); const k = (g.boundingBox.max.z - g.boundingBox.min.z + g.boundingBox.max.y - g.boundingBox.min.y) * 0.006;
        const P = g.attributes.position.clone(), N = g.attributes.normal; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * k, P.getY(i) + N.getY(i) * k, P.getZ(i) + N.getZ(i) * k);
        g.setAttribute('position', P);
      }
      const piece = new THREE.SkinnedMesh(g, m.material.clone()); piece.name = 'outfit-' + slot; piece.userData.maskOf = id; piece.castShadow = true; piece.frustumCulled = false;
      const sk = new THREE.Skeleton(m.skeleton.bones.map(b => bones[b.name] || bones.Bip01_Head), m.skeleton.boneInverses.map(x => x.clone()));
      anchor.parent.add(piece); piece.bind(sk, anchor.bindMatrix.clone());
    }
  }
}

/* Where a beard grows, as triangles in the head picture (UV), found in the resting pose: the lower face below the
   nose, the jaw and the upper lip, never the lips themselves (their own bones). */
function beardArea(model) {
  let eye = null; model.updateMatrixWorld(true); model.traverse(o => { if (/LEye$/.test(o.name)) eye = o.getWorldPosition(new THREE.Vector3()); });
  if (!eye) return null;
  const out = { chin: [], lip: [] }, v = new THREE.Vector3();
  model.traverse(m => {
    if (!m.isSkinnedMesh || m.material.map?.name !== 'head') return;
    const I = m.geometry.index, UV = m.geometry.attributes.uv, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, B = m.skeleton.bones;
    const lipBone = i => { let best = 0, bi = 0; for (let j = 0; j < 4; j++) { const w = SW.getComponent(i, j); if (w > best) { best = w; bi = SI.getComponent(i, j); } } return /Lip|Teeth|Tongue|Eye/.test(B[bi]?.name || ''); };
    for (let t = 0; t < I.count / 3; t++) {
      let y = 0, z = 0, lip = false; const ids = [I.getX(t * 3), I.getX(t * 3 + 1), I.getX(t * 3 + 2)];
      for (const i of ids) { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); y += v.y; z += v.z; lip ||= lipBone(i); }
      y /= 3; z /= 3; if (lip || z > eye.z + 0.035) continue;        // front of the face only (not under the jaw)
      const tri = ids.map(i => [UV.getX(i), UV.getY(i)]);
      if (y < eye.y - 0.075 && y > eye.y - 0.155) out.chin.push(tri);   // jaw, chin, cheeks (not the neck)
      else if (y < eye.y - 0.05 && y >= eye.y - 0.075) out.lip.push(tri);   // upper lip (moustache)
    }
  });
  return out;
}

/* Put a loaded model on a puppet (the Group from makeHuman). skin: textures from loadSkin(), optional. */
export function dressHuman(h, base, skin, shape = null, outfit = null, donors = null) {
  const p = h.userData.parts, model = cloneSkinned(base.root), bones = {};
  if (outfit && donors && base.real) graft(model, outfit, donors);
  const beard = base.real ? beardArea(model) : null;
  if (shape && base.real && Object.values(shape).some(x => x !== 1)) bakeShape(model, shape);
  if (skin) { const done = new Map(); model.traverse(o => { const t = o.isMesh && o.material.map && skin[o.material.map.name]; if (!t) return;
    if (!done.has(o.material)) { const m = o.material.clone(); m.map = t; if (/Hair/.test(t.name || o.material.map.name)) m.color.set(0xffffff); done.set(o.material, m); } o.material = done.get(o.material); }); }
  model.traverse(o => { if (o.userData.hb) bones[o.userData.hb] = o; });
  model.rotation.y = Math.PI;                 // VRM 0.x faces -Z, the game faces +Z
  const wrap = new THREE.Group(); wrap.add(model); h.add(wrap);
  // scale to a person's height (1.72 m) — AI-made models can have short legs and big heads, so hip height won't do
  model.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(model), k = 1.72 * (shape?.height ?? 1) * h.scale.y / ((bb.max.y - bb.min.y) || 1);
  wrap.scale.setScalar(k);
  // hang the arms (VRM rest is a T-pose; the puppet's rest has arms down)
  wrap.updateMatrixWorld(true);
  const down = new THREE.Vector3(0, -1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), pw = new THREE.Quaternion();
  for (const [up, lo] of [['leftUpperArm', 'leftLowerArm'], ['rightUpperArm', 'rightLowerArm'], ['leftLowerArm', 'leftHand'], ['rightLowerArm', 'rightHand']]) {
    wrap.updateMatrixWorld(true);
    bones[up].getWorldPosition(a); bones[lo].getWorldPosition(b);
    q.setFromUnitVectors(b.sub(a).normalize(), down);                     // world-space turn
    bones[up].parent.getWorldQuaternion(pw);
    const wq = bones[up].getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    bones[up].quaternion.copy(pw.invert().multiply(wq));
  }
  wrap.updateMatrixWorld(true);
  const body = armClearance(h, model, bones), clear = clearAngles(body);
  // rest orientations in the puppet's space (h space)
  const hq = h.getWorldQuaternion(new THREE.Quaternion()).invert();
  const rest = {}; for (const part of ORDER) rest[part] = bones[MAP[part]].getWorldQuaternion(new THREE.Quaternion()).premultiply(hq);
  const restLocal = {}; for (const part of ORDER) restLocal[part] = bones[MAP[part]].quaternion.clone();
  // the weapon follows the model's forearm, in the puppet forearm's frame
  const grip = new THREE.Group(); bones.rightLowerArm.add(grip);
  grip.quaternion.copy(rest.foreR).invert();         // grip turns like the puppet forearm does
  grip.position.copy(bones.rightHand.position);
  const hs = h.getWorldScale(new THREE.Vector3()).x;
  grip.scale.setScalar(hs / bones.rightLowerArm.getWorldScale(new THREE.Vector3()).x);
  // then hand it to the hand bone, so the weapon moves with the wrist (not floating off the forearm), and sit it in the palm
  model.updateMatrixWorld(true); bones.rightHand.attach(grip);
  const knuckle = bones.rightMiddleProximal || bones.rightIndexProximal; if (knuckle) grip.position.addScaledVector(knuckle.position, 0.7);
  // face morphs
  const faces = []; model.traverse(o => { if (o.isMesh && o.morphTargetInfluences && o.userData.face) faces.push(o); });
  const expr = {}; for (const [n, list] of Object.entries(base.expr)) expr[n] = list.flatMap(([mn, i, w]) => faces.filter(f => f.name === mn).map(f => [f, i, w]));
  // hide the puppet's own meshes (keep the weapon)
  for (const part of ORDER) for (const c of p[part].children) if (c.isMesh) c.visible = false;
  for (const part of ORDER) if (p[part].isMesh) p[part].material = HIDE;
  if (p.face) for (const f of Object.values(p.face)) f.visible = false;
  // finger joints, for fists and grips
  const fingers = [];
  for (const side of ['left', 'right']) for (const f of ['Index', 'Middle', 'Ring', 'Little', 'Thumb']) for (const seg of ['Proximal', 'Intermediate', 'Distal']) {
    const b = bones[side + f + seg]; if (b) fingers.push({ b, q0: b.quaternion.clone(), s: side === 'left' ? 1 : -1, thumb: f === 'Thumb', right: side === 'right' });
  }
  h.userData.vrm = { wrap, model, bones, rest, restLocal, grip, expr, k, face: {}, fingers, curl: 0.4, body, clear, out: 0, real: !!base.real, beard };
  const wr = p.foreR.userData.wrist; if (wr) moveWeapon(h, wr);
  return h.userData.vrm;
}
const HIDE = new THREE.MeshBasicMaterial({ visible: false });

export function moveWeapon(h, wrist) {
  const V = h.userData.vrm; if (!V || !wrist) return;
  V.grip.add(wrist); wrist.position.set(0, 0, 0.03);
}

/* ---------- Motion capture (Rocketbox clips, MIT; tools/rocketbox-clips.mjs) ----------
  Idle, walk, run and sprint come from real recorded movement; zombies walk with a drunk / injured gait. The game's
  own moves (attacks, rolls, swimming, climbing, sitting...) still come from the puppet, and the two are blended per
  bone: attacks, aiming and blocking keep the legs on mocap and give the upper body to the puppet. */
let clipsP = null;
const loadClips = () => (clipsP ||= (async () => {
  const j = await (await fetch('assets/chars/clips.json')).json(), out = {};
  for (const [name, list] of Object.entries(j)) out[name] = list.map(c => {
    const times = Float32Array.from({ length: c.frames }, (_, i) => i / c.fps);
    const tracks = c.tracks.map(t => t.p === 'q' ? new THREE.QuaternionKeyframeTrack(t.n + '.quaternion', times, t.v) : new THREE.VectorKeyframeTrack(t.n + '.position', times, t.v));
    const clip = new THREE.AnimationClip(name, c.duration, tracks);
    const root = c.tracks.find(t => t.n === 'Bip01' && t.p === 'p');
    clip.userData = { base: root ? root.v.slice(0, 3) : null };
    return clip;
  });
  return out;
})());
const LOCO = ['idle', 'walk', 'run', 'sprint', 'crouch'], ZLOCO = ['idle', 'shamble', 'lurch'];
const UPPER = /Spine1|Spine2|Neck|Clavicle|Hand|Head/;
export async function useMocap(h) {
  const V = h.userData.vrm; if (!V || V.mix || !V.real) return;
  const C = await loadClips(), g = /female/.test(V.name || '') ? 1 : 0;
  const mix = new THREE.AnimationMixer(V.model), act = {};
  for (const n of [...new Set([...LOCO, ...ZLOCO])]) { const a = mix.clipAction(C[n][g]); a.play(); a.setEffectiveWeight(0); act[n] = a; }
  // bones the clips move, with their resting pose (the puppet's starting point when it takes over)
  const named = {}; V.model.traverse(o => { if (o.isBone || /^Bip01/.test(o.name)) named[o.name] = o; });
  const bones = [...new Set(C.walk[g].tracks.map(t => t.name.split('.')[0]))].map(n => named[n]).filter(Boolean);
  const rest = new Map(bones.map(b => [b, { q: b.quaternion.clone(), p: b.position.clone() }]));
  const mapped = new Set(Object.values(MAP).map(n => V.bones[n]));
  V.mix = { mix, act, bones, rest, mapped, base: C.idle[g].userData.base, mq: new Map(), phase: 0, up: 0, leg: 0, w: {} };
}
function mocap(V, dt, o, speed) {
  const M = V.mix, z = !!o.zombie;
  // how much of the body follows the recording
  const busy = o.move || o.roll > 0 || o.swim || o.air || o.climb || o.sit || o.work || o.stagger > 0 || o.cinePose || (o.crouch && speed >= 0.04);   // cinePose: cut-scene acting (js/acting.js); sneaking on the move: the puppet's crouch-walk
  const upT = busy || z || o.attack > 0 || o.aim || o.block ? 0 : 1, legT = busy ? 0 : 1;
  M.up += (upT - M.up) * Math.min(1, dt * 10); M.leg += (legT - M.leg) * Math.min(1, dt * 10);
  // which clip: blend by speed (0 still .. 1 sprinting)
  const s = Math.max(0, speed), L = z ? ZLOCO : LOCO, w = {};
  if (z) { w.idle = s < 0.04 ? 1 : 0; w.lurch = s > 0.55 ? 1 : 0; w.shamble = 1 - w.idle - w.lurch; }
  else {
    const walk = s < 0.04 ? 0 : s < 0.5 ? 1 : s < 0.75 ? 1 - (s - 0.5) / 0.25 : 0;
    const sprint = s > 0.85 ? Math.min(1, (s - 0.85) / 0.1) : 0, run = s < 0.04 ? 0 : 1 - walk - sprint;
    const cr = o.crouch && s < 0.04 ? 1 : 0;   // sneaking, standing still: the recorded crouch
    Object.assign(w, { idle: s < 0.04 && !cr ? 1 : 0, crouch: cr, walk, run: Math.max(0, run), sprint });
  }
  for (const n of L) { M.w[n] = (M.w[n] || 0) + ((w[n] || 0) - (M.w[n] || 0)) * Math.min(1, dt * 8); }
  // one shared step phase so blended clips put their feet down together; the pace follows the speed
  const pace = z ? 0.8 + s * 1.6 : 0.55 + s * 1.25;
  M.phase = (M.phase + dt * pace) % 1;
  for (const [n, a] of Object.entries(M.act)) {
    const wt = L.includes(n) ? M.w[n] || 0 : 0; a.setEffectiveWeight(wt);
    a.time = n === 'idle' || n === 'crouch' ? (a.time + dt) % a.getClip().duration : M.phase * a.getClip().duration;
  }
  M.mix.update(0);
  for (const b of M.bones) M.mq.set(b, b.quaternion.clone());
  const root = M.bones.find(b => b.name === 'Bip01');
  if (root) { M.rootPos = root.position.clone(); }
  // bones the puppet doesn't drive: rest pose <-> recording
  for (const b of M.bones) if (!M.mapped.has(b)) {
    const r = M.rest.get(b), wt = UPPER.test(b.name) ? M.up : M.leg;
    b.quaternion.copy(r.q).slerp(M.mq.get(b), wt);
  }
  // body height and sway, relative to this clip's own resting height
  if (root && M.base) { const r = M.rest.get(root); root.position.set(r.p.x + (M.rootPos.x - M.base[0]) * M.leg, r.p.y + (M.rootPos.y - M.base[1]) * M.leg, r.p.z + (M.rootPos.z - M.base[2]) * M.leg); }
}

/* Copy the puppet's pose onto the model. Call after animateHuman(). */
const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), pq = new THREE.Quaternion(), hinv = new THREE.Quaternion(), oq = new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1);
const ARM_SIDE = { armL: 'L', foreL: 'L', armR: 'R', foreR: 'R' };
/* How far each arm must swing out so it clears the body. For each height along the hanging arm, the body's
   half-width there (mesh, arms excluded) is compared with where the arm would be; the worst point decides. */
function armClearance(h, model, bones) {
  const inv = new THREE.Matrix4().copy(h.matrixWorld).invert(), v = new THREE.Vector3(), sp = {}, hp = {};
  for (const [s, up, hand] of [['L', 'leftUpperArm', 'leftHand'], ['R', 'rightUpperArm', 'rightHand']]) {
    sp[s] = bones[up].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv); hp[s] = bones[hand].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  }
  const top = sp.L.y, bot = hp.L.y - 0.1, BIN = 0.02, n = Math.ceil((top - bot) / BIN) + 1;
  const wid = { L: new Float32Array(n), R: new Float32Array(n) }, lim = Math.abs(sp.L.x) * 1.15;
  model.traverse(o => {
    if (!o.isSkinnedMesh) return; const P = o.geometry.attributes.position, M = o.matrixWorld;
    for (let i = 0; i < P.count; i += 2) {
      v.fromBufferAttribute(P, i).applyMatrix4(M).applyMatrix4(inv);
      if (v.y < bot || v.y > top || Math.abs(v.x) > lim) continue;
      const k = Math.floor((v.y - bot) / BIN), w = v.x * Math.sign(sp.L.x) > 0 ? wid.L : wid.R; w[k] = Math.max(w[k], Math.abs(v.x));
    }
  });
  return { sp, len: { L: sp.L.distanceTo(hp.L), R: sp.R.distanceTo(hp.R) }, wid, bot, BIN };
}
// radians per side; build widens the body (body-shape slider)
function clearAngles(c) { const build = 1;
  const a = s => {
    let need = 0; const sx = Math.abs(c.sp[s].x), L = c.len[s];
    c.wid[s].forEach((w, k) => {
      const d = c.sp[s].y - (c.bot + (k + 0.5) * c.BIN);       // distance down the arm
      if (d < L * 0.22 || d > L * 0.9) return;                    // the shoulder may touch; so may the hand on the thigh
      const r = d < L * 0.5 ? 0.04 : 0.03;                       // arm thickness
      need = Math.max(need, Math.asin(Math.min(1, Math.max(0, (w * build + r - sx) / d))));
    });
    return Math.sign(c.sp[s].x) * Math.min(0.5, need);
  };
  return { L: a('L'), R: a('R') };
}
export function syncHuman(h, dt, o = {}, speed = 0) {
  const V = h.userData.vrm; if (!V) return;
  const p = h.userData.parts;
  if (V.mix) mocap(V, dt, o, speed);
  // full clearance when standing, walking or running; less while attacking so two-handed grips still meet
  V.out += ((o.move ? 0.35 : 1) - V.out) * Math.min(1, dt * 10);
  h.updateMatrixWorld(true);
  hinv.copy(h.getWorldQuaternion(pq)).invert();
  const world = {};
  for (const part of ORDER) {
    // the puppet joint's turn from rest, in h space, applied to the bone's rest
    const d = p[part].getWorldQuaternion(new THREE.Quaternion()).premultiply(hinv);
    const want = d.multiply(V.rest[part]);
    // swing the whole arm out from the shoulder so hands and arms clear this body's hips and belly
    const side = ARM_SIDE[part]; if (side && V.out) want.premultiply(oq.setFromAxisAngle(ZAX, V.clear[side] * V.out));
    world[part] = want;
    const bone = V.bones[MAP[part]];
    // parent's h-space rotation (from the bone chain, which already has this frame's parents set)
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(tq).premultiply(hinv);
    bone.quaternion.copy(tq.invert().multiply(want));
    if (V.mix) { const M = V.mix, mq = M.mq.get(bone); if (mq) bone.quaternion.slerp(mq, /arm|fore|head|torso/.test(part) ? M.up : M.leg); }
    bone.updateMatrixWorld(true);
  }
  // pelvis offset
  // the puppet's hip bob and dip, moved into the hip bone's own space (VRM and Rocketbox frames differ)
  const bp = p.body.position, hb = V.bones.hips, pw = V.mix ? 1 - V.mix.leg : 1;
  V.hips0 ??= hb.position.clone();
  hb.position.copy(V.hips0);
  if (pw > 0.001) {
    hb.parent.updateWorldMatrix(true, false); hb.updateWorldMatrix(false, false);
    const wpos = hb.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(bp.x, bp.y - HIP, bp.z).multiplyScalar(pw).applyQuaternion(h.getWorldQuaternion(pq)).multiplyScalar(h.getWorldScale(tv).x);
    hb.position.copy(hb.parent.worldToLocal(wpos.add(d)));
  }
  // hands: relaxed, a fist when fighting, a grip around a weapon
  const fight = o.move || o.attack > 0 || o.block || h.userData.anim.wpn ? 1.25 : 0.45;
  V.curl += (fight - V.curl) * Math.min(1, dt * 12);
  for (const f of V.fingers) { const c = f.thumb ? V.curl * 0.5 : V.curl; f.b.quaternion.copy(f.q0).multiply(cq.setFromAxisAngle(f.thumb ? AX_T : AX_F, c * f.s)); }
  faceHuman(h, dt, o);
}
const cq = new THREE.Quaternion(), AX_F = new THREE.Vector3(0, 0, 1), AX_T = new THREE.Vector3(0, 1, 0);

function faceHuman(h, dt, o) {
  const V = h.userData.vrm, A = h.userData.anim, F = V.face, set = (n, w) => { F[n] = w; };
  // blink
  A.blink -= dt; let lid = 0;
  if (A.blink < 0) { lid = 1 - Math.abs(A.blink + 0.07) / 0.07; if (A.blink < -0.14) { A.blink = 2 + Math.random() * 3.5; lid = 0; } }
  const hurt = Math.min(1, (o.hurt || 0) * 4 + (o.stagger > 0 ? 0.7 : 0));
  const shout = (o.attack > 0 || o.move) ? 1 : 0, angry = A.mood === 'angry' ? 1 : 0, happy = A.mood === 'happy' ? 1 : 0, scared = A.mood === 'scared' ? 1 : 0;
  const e = (k, v, s) => (A[k] = (A[k] || 0) + (v - (A[k] || 0)) * Math.min(1, dt * s));
  const ang = e('vAng', Math.max(shout, angry), 14), sor = e('vSor', Math.max(hurt, scared * 0.7), 16), joy = e('vJoy', happy, 4);
  A.talk = Math.max(0, (A.talk || 0) - dt);
  let mouth = 0; if (A.talk > 0 || A.speaking) { A.tp = (A.tp || 0) + dt * 14; mouth = 0.3 + 0.7 * Math.abs(Math.sin(A.tp) * Math.sin(A.tp * 0.37 + 1)); }
  set('Angry', ang * (1 - sor)); set('Sorrow', sor); set('Joy', joy * (1 - ang) * (1 - sor)); set('Surprised', 0);
  set('Blink', Math.max(lid, sor * 0.6) * (1 - ang * 0.5));
  set('A', Math.max(shout * 0.9, mouth * 0.8, hurt * 0.6)); set('O', 0);
  for (const n of FACE) for (const [m, i, w] of V.expr[n] || []) m.morphTargetInfluences[i] = 0;
  for (const n of FACE) for (const [m, i, w] of V.expr[n] || []) m.morphTargetInfluences[i] = Math.min(1, m.morphTargetInfluences[i] + (F[n] || 0) * w);
}

vrmHooks.sync = syncHuman; vrmHooks.weapon = moveWeapon;

/* ---------- Personal look for realistic people (v0.51) ----------
  look.real = { person, colors: { skin, hair, top, bottom, shoes } (hex or null = as made),
                shape: { height, build, head, shoulders } (1 = as made), marks: { scar, dirt } }
  Colours: a mask per picture (tools/rocketbox-regions.py) says where skin, hair, top, bottoms and shoes are; the
  shader swaps the colour there and keeps the original light and dark. */
const masks = {};
export function loadMask(name) {
  return (masks[name] ||= (async () => {
    const j = await (await fetch(`assets/chars/${name}.mask.json`)).json(), out = {};
    for (const [k, v] of Object.entries(j)) {
      if (typeof v !== 'string' || k.endsWith('_rgb')) { out[k] = v; continue; }     // brightness, scar spots, colours
      // the shoes channel is alpha: keep colour under transparent pixels
      const t = new THREE.Texture(await createImageBitmap(new Blob([bytes(v)], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); t.flipY = false; t.premultiplyAlpha = false; t.needsUpdate = true; out[k] = t;
    }
    return out;
  })().catch(() => ({})));
}
const SLOT = ['skin', 'hair', 'top', 'bottom', 'shoes'];
let marks = null;
const loadMarks = () => (marks ||= (async () => {
  const j = await (await fetch('assets/chars/pat/marks.json')).json();
  const scar = await createImageBitmap(new Blob([bytes(j.scar)], { type: 'image/png' }));
  const dirt = new THREE.Texture(await createImageBitmap(new Blob([bytes(j.dirt)], { type: 'image/jpeg' }))); dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.colorSpace = THREE.SRGBColorSpace; dirt.needsUpdate = true;
  const beard = await createImageBitmap(new Blob([bytes(j.beard)], { type: 'image/jpeg' }));
  return { scar, dirt, beard };
})());
// a copy of the head picture with a scar painted on (Hugging Face scar, placed by tools/rocketbox-regions.py)
const BEARDS = { stubble: [0.38, false], short: [0.8, true], full: [0.95, true] };   // strength, moustache
export const BEARD_STYLES = { stubble: 'Stubble', short: 'Short beard', full: 'Full beard' };
function paintHead(map, scarUV, K, area, beard, colour) {
  const img = map.image, W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  if (beard && area && BEARDS[beard]) {   // Hugging Face beard hair, tinted, inside the beard triangles
    const [k, tache] = BEARDS[beard], tris = tache ? [...area.chin, ...area.lip] : area.chin;
    // soft-edged area: fill the triangles, then blur that mask so the beard fades out at its edges
    const mask = document.createElement('canvas'); mask.width = W; mask.height = H; const mg = mask.getContext('2d');
    mg.filter = `blur(${Math.round(W * 0.008)}px)`; mg.fillStyle = '#fff'; mg.beginPath();
    for (const t of tris) { mg.moveTo(t[0][0] * W, t[0][1] * H); mg.lineTo(t[1][0] * W, t[1][1] * H); mg.lineTo(t[2][0] * W, t[2][1] * H); mg.closePath(); }
    mg.fill();
    // fine hair: the pattern at a small scale, tinted to the hair colour
    const tile = document.createElement('canvas'), ts = Math.max(24, Math.round(W * (beard === 'stubble' ? 0.03 : 0.09))); tile.width = tile.height = ts; tile.getContext('2d').drawImage(K.beard, 0, 0, ts, ts);
    const pat = document.createElement('canvas'); pat.width = W; pat.height = H; const pg = pat.getContext('2d');
    pg.fillStyle = pg.createPattern(tile, 'repeat'); pg.fillRect(0, 0, W, H);
    pg.globalCompositeOperation = 'multiply'; pg.fillStyle = colour || '#3a2a1e'; pg.fillRect(0, 0, W, H);
    pg.globalCompositeOperation = 'destination-in'; pg.drawImage(mask, 0, 0);
    g.save(); g.globalAlpha = k; g.globalCompositeOperation = beard === 'stubble' ? 'multiply' : 'source-over'; g.drawImage(pat, 0, 0); g.restore();
  }
  if (scarUV) { const s = W * 0.075; g.save(); g.translate(scarUV[0] * W, scarUV[1] * H); g.rotate(0.6); g.globalAlpha = 0.85; g.drawImage(K.scar, -s / 2, -s / 2, s, s); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.name = map.name; return t;
}
function recolor(mat, mask, avg, cols, part, dirt = null, dirtAmt = 0) {
  // channel use per picture: body R skin G top B bottom A shoes; head R skin G hair; opacity G hair
  const ch = part === 'body' ? ['skin', 'top', 'bottom', 'shoes'] : part === 'head' ? ['skin', 'hair', null, null] : [null, 'hair', null, null];
  const u = { rcMask: { value: mask }, rcAvg: { value: new THREE.Vector4(...avg.map(v => Math.max(0.02, v))) }, rcOn: { value: new THREE.Vector4() },
    rc0: { value: new THREE.Color() }, rc1: { value: new THREE.Color() }, rc2: { value: new THREE.Color() }, rc3: { value: new THREE.Color() },
    rcDirt: { value: dirt }, rcDirtAmt: { value: dirt ? dirtAmt : 0 } };
  ch.forEach((n, i) => { const c = n && cols[n]; if (c != null) { u.rcOn.value.setComponent(i, 1); u['rc' + i].value.set(c); } });
  mat.userData.rc = u;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D rcMask, rcDirt; uniform vec4 rcAvg, rcOn; uniform vec3 rc0, rc1, rc2, rc3; uniform float rcDirtAmt;
      vec3 rcSwap(vec3 c, vec3 to, float avg, float w) { float l = dot(c, vec3(.2126, .7152, .0722)); return mix(c, to * min(l / avg, 1.35), w); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec4 m = texture2D(rcMask, vMapUv) * rcOn;
        diffuseColor.rgb = rcSwap(diffuseColor.rgb, rc0, rcAvg.x, m.x); diffuseColor.rgb = rcSwap(diffuseColor.rgb, rc1, rcAvg.y, m.y);
        diffuseColor.rgb = rcSwap(diffuseColor.rgb, rc2, rcAvg.z, m.z); diffuseColor.rgb = rcSwap(diffuseColor.rgb, rc3, rcAvg.w, m.w);
        if (rcDirtAmt > 0.0) { vec3 d = texture2D(rcDirt, vMapUv * 2.0).rgb; float g = dot(d, vec3(0.33)); diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.62, 0.52, 0.40), vec3(1.0), smoothstep(0.35, 0.95, g)), rcDirtAmt); } }`);
  };
  mat.customProgramCacheKey = () => 'rc';
  mat.needsUpdate = true;
}
/* Body shape, baked into the mesh while the skeleton stays a clean T-pose rig.
   - Build (slim .. heavy): every vertex is pushed away from (or toward) the bone it hangs on, at right angles
     to that bone, by that bone's thickness factor. Bone lengths and rotations don't change.
   - Shoulders: each arm, with the skin that follows it, moves out along its collarbone.
   - Head size: the head and its face bones scale around the head bone.
   Moved bones get matching bind matrices, so mocap, the game's moves and the arm clearance all work as before. */
function thickness(name, b) {
  return { hips: b, spine: b, chest: b, upperChest: b, neck: 0.6 + 0.4 * b,
    leftUpperLeg: 0.4 + 0.6 * b, rightUpperLeg: 0.4 + 0.6 * b, leftLowerLeg: 0.7 + 0.3 * b, rightLowerLeg: 0.7 + 0.3 * b,
    leftUpperArm: 0.5 + 0.5 * b, rightUpperArm: 0.5 + 0.5 * b, leftLowerArm: 0.75 + 0.25 * b, rightLowerArm: 0.75 + 0.25 * b,
    leftShoulder: 0.7 + 0.3 * b, rightShoulder: 0.7 + 0.3 * b }[name] ?? 1;
}
function bakeShape(model, s) {
  const b = s.build ?? 1, sh = s.shoulders ?? 1, hd = s.head ?? 1;
  const skinned = []; model.traverse(o => { if (o.isSkinnedMesh) skinned.push(o); });
  const hb = {}; model.traverse(o => { if (o.userData.hb) hb[o.userData.hb] = o; });
  const under = (root, x) => { for (let o = x; o; o = o.parent) if (o === root) return true; return false; };
  model.updateMatrixWorld(true);
  for (const m of skinned) {
    const sk = m.skeleton, B = sk.bones, n = B.length;
    // bind pose, world space: where each bone sits and which way it points (toward its first child bone)
    const bind = sk.boneInverses.map(iv => new THREE.Matrix4().copy(iv).invert());
    const pos = bind.map(M => new THREE.Vector3().setFromMatrixPosition(M));
    // Biped bones run along their own X axis (a child-direction guess fails where bones overlap, e.g. pelvis/spine)
    const axis = bind.map(M => new THREE.Vector3().setFromMatrixColumn(M, 0).normalize());
    const f = B.map(bn => thickness(bn.userData.hb, b));
    // moves: head-size scaling, and each arm sliding out along its collarbone
    const headB = hb.head, headI = B.indexOf(headB), headSet = new Set(B.filter(x => headB && under(headB, x)));
    const armMove = new Map();
    for (const side of ['left', 'right']) {
      const cl = hb[side + 'Shoulder'], ua = hb[side + 'UpperArm']; if (!cl || !ua || sh === 1) continue;
      const d = pos[B.indexOf(ua)].clone().sub(pos[B.indexOf(cl)]).multiplyScalar(sh - 1);
      for (const x of B) if (under(ua, x)) armMove.set(x, d);
    }
    const P = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight;
    const P2 = new Float32Array(P.count * 3), v = new THREE.Vector3(), r = new THREE.Vector3(), acc = new THREE.Vector3();
    const toW = m.bindMatrix, toL = m.bindMatrix.clone().invert();   // (bindMatrixInverse can be stale on clones)
    for (let k = 0; k < P.count; k++) {
      v.fromBufferAttribute(P, k).applyMatrix4(toW); acc.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        const i = SI.getComponent(k, j), w = SW.getComponent(k, j); if (!w) continue;
        if (f[i] !== 1 && axis[i]) { r.copy(v).sub(pos[i]); r.addScaledVector(axis[i], -r.dot(axis[i])); acc.addScaledVector(r, w * (f[i] - 1)); }
        if (hd !== 1 && headSet.has(B[i])) acc.addScaledVector(r.copy(v).sub(pos[headI]), w * (hd - 1));
        const am = armMove.get(B[i]); if (am) acc.addScaledVector(am, w);
      }
      v.add(acc).applyMatrix4(toL); P2.set([v.x, v.y, v.z], k * 3);
    }
    const g = m.geometry.clone(); g.setAttribute('position', new THREE.BufferAttribute(P2, 3)); g.computeBoundingBox(); g.computeBoundingSphere(); m.geometry = g;
    // bones that moved: new bind matrices (world delta d -> inverse * T(-d))
    sk.boneInverses = sk.boneInverses.map((iv, i) => {
      let d = armMove.get(B[i]) || null;
      if (hd !== 1 && headSet.has(B[i]) && B[i] !== headB) d = pos[i].clone().sub(pos[headI]).multiplyScalar(hd - 1).add(d || new THREE.Vector3());
      return d ? iv.clone().multiply(new THREE.Matrix4().makeTranslation(-d.x, -d.y, -d.z)) : iv;
    });
  }
  // move the bone nodes by the same amounts (only the top moved bone of each chain; children follow)
  const moved = new Map();
  for (const side of ['left', 'right']) { const cl = hb[side + 'Shoulder'], ua = hb[side + 'UpperArm']; if (cl && ua && sh !== 1) moved.set(ua, ua.getWorldPosition(new THREE.Vector3()).sub(cl.getWorldPosition(new THREE.Vector3())).multiplyScalar(sh - 1)); }
  if (hb.head && hd !== 1) for (const c of hb.head.children) if (c.isBone || /^Bip01/.test(c.name)) moved.set(c, c.getWorldPosition(new THREE.Vector3()).sub(hb.head.getWorldPosition(new THREE.Vector3())).multiplyScalar(hd - 1));
  for (const [bn, d] of moved) { const wp = bn.getWorldPosition(new THREE.Vector3()).add(d); bn.position.copy(bn.parent.worldToLocal(wp)); }
  model.updateMatrixWorld(true);
}
export async function styleHuman(h, R = {}) {
  const V = h.userData.vrm; if (!V) return;
  const cols = R.colors || {}, mk = R.marks || {};
  const who = R.person || V.name, borrowed = []; V.model.traverse(o => { if (o.userData.maskOf) borrowed.push(o.userData.maskOf); });
  if (SLOT.some(n => cols[n] != null) || mk.dirt > 0 || mk.scar || mk.beard || borrowed.length) {
    const ids = [...new Set([who, ...borrowed])], ms = await Promise.all(ids.map(loadMask)), MS = Object.fromEntries(ids.map((id, i) => [id, ms[i]]));
    const K = await loadMarks(), own = MS[who];
    const done = new Map();
    V.model.traverse(o => {
      if (!o.isMesh) return; const part = o.material.map?.name, M = MS[o.userData.maskOf || who]; if (!M?.[part]) return;
      const c = o.userData.maskOf ? { ...cols, skin: cols.skin ?? own.skin_rgb } : cols;   // borrowed bare skin takes the wearer's tone
      const base = V.orig?.get(o) || o.material; (V.orig ||= new Map()).set(o, base);     // restyling starts from the original
      if (!done.has(base)) {
        const m = base.clone();
        if (part === 'head' && ((mk.scar && M['scar_' + mk.scar]) || mk.beard)) m.map = paintHead(base.map, mk.scar && M['scar_' + mk.scar], K, V.beard, mk.beard, cols.hair || own.hair_rgb);
        recolor(m, M[part], M[part + '_avg'], c, part, part === 'opacity' ? null : K.dirt, mk.dirt || 0); done.set(base, m);
      }
      o.material = done.get(base);
    });
  } else if (V.orig) V.model.traverse(o => { if (V.orig.has(o)) o.material = V.orig.get(o); });
  V.style = R;
}

