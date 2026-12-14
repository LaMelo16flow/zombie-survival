import * as THREE from '../lib/three.module.min.js';
import { toon, paint, merge } from './style.js';

/*
  CHARACTERS (v0.39: rounded, normal proportions)
  Original stylised survivors: realistic-ish proportions (head ≈ 1/6.5 of height), smooth rounded
  limbs (capsules), shaped torso, hands with fingers and a thumb, chunky sneakers.
  Outfits: jacket, hoodie, tactical vest, tee, long coat — plus backpacks, caps, beanies, helmets
  and a range of hairstyles. Faces have separate eyes / brows / mouth so they can blink, talk,
  frown and wince. Zombies: torn clothes, a missing sleeve, blood, glowing eyes and an open jaw.
  Each body part is still ONE merged mesh with vertex colours, so a character stays cheap.
*/

const BODY_MAT = toon(0xffffff, { vertexColors: true });
const EYE_GLOW = new THREE.MeshBasicMaterial({ color: 0xff2a2a, fog: false });
// paint + soft baked shading: faces pointing down get darker, faces pointing up a touch lighter,
// so folds, undersides and creases read even under flat toon light
const P = (geo, hex, ao = 0.16) => {
  const g = paint(geo, hex);
  const n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < c.count; i++) { const k = 1 - ao * (0.5 - n.getY(i) * 0.5) + 0.04 * Math.max(0, n.getY(i)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
  return g;
};
const cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
// LOW: zombies and crowds use fewer segments (they're seen in hordes, from a distance)
let LOW = false;
const lo = (n, min) => LOW ? Math.max(min, Math.round(n * 0.6)) : n;
const sph = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, lo(w, 6), lo(h, 4));
const cap = (r, len, seg = 3, rad = 10) => new THREE.CapsuleGeometry(r, len, LOW ? 2 : Math.min(seg, 3), lo(rad, 6));
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

export const HIP = 0.9;                       // hip height (the body pivot)
export const HAIR_STYLES = ['short', 'spiky', 'curly', 'long', 'ponytail', 'bun', 'buzz', 'afro', 'mohawk', 'braids', 'bald'];
export const BEARDS = ['none', 'stubble', 'full', 'goatee', 'mustache'];
export const HAIR_COLORS = [0x1c1a22, 0x3b2a20, 0x6b4226, 0xd9b26a, 0xb8442f, 0x2d3f73, 0xe8e4e0, 0x4a7a5a];
export const OUTFITS = ['jacket', 'hoodie', 'vest', 'tee', 'coat'];
export const HEADWEAR = ['none', 'cap', 'beanie', 'helmet', 'hood'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const darker = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
const lighter = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), k).getHex();
const rnd = (a, b) => a + Math.random() * (b - a);

// a smooth body shell from a side profile [[radius, y], …], flattened front-to-back
function shell(profile, flat = 0.66, seg = 14) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), lo(seg, 8));
  g.scale(1, 1, flat); return g;
}

/* ---------- Head ---------- */
const HC = 0.2, HR = 0.13;                   // head centre height above the neck pivot, skull radius
// one smooth head: a sphere sculpted into skull, cheeks, a narrower jaw and a chin (no seams)
let SKULL = null;
function skullGeo() {
  if (SKULL && !LOW) return SKULL.clone();
  const g = new THREE.SphereGeometry(HR, LOW ? 14 : 26, LOW ? 10 : 20), v = g.attributes.position;
  for (let i = 0; i < v.count; i++) {
    let x = v.getX(i) * 0.94, y = v.getY(i) * 1.08, z = v.getZ(i);
    const t = Math.max(0, -y / (HR * 1.08));                 // 0 at the equator … 1 at the bottom
    const fwd = Math.max(0, z / HR);
    x *= 1 - 0.2 * t * t - 0.05 * t;                          // jaw narrows toward the chin
    y -= 0.028 * t * t;                                       // longer lower face
    z += 0.026 * t * fwd * fwd - 0.012 * t * (1 - fwd);       // chin forward, under-jaw tucked
    if (y > 0 && z > 0) z *= 1 - 0.04 * fwd;                  // flatter forehead
    const cheek = Math.exp(-((y + 0.03) ** 2) / 0.0015) * fwd * 0.012; x *= 1 + cheek * 4;
    v.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); g.translate(0, HC, 0);
  if (!LOW) SKULL = g;
  return g.clone();
}
function headGeo(o) {
  const z = o.zombie, parts = [];
  const neck = cyl(0.052, 0.06, 0.13, 10); neck.translate(0, 0.05, -0.005); parts.push(P(neck, o.skin, 0));
  parts.push(P(skullGeo(), o.skin, 0));
  if (z) {
    const bridge = cap(0.012, 0.03, 2, 6); bridge.rotateX(0.35); bridge.translate(0, HC - 0.0, HR - 0.006); parts.push(P(bridge, o.skin, 0));
    const nose = sph(0.021, 10, 8); nose.scale(1.05, 0.85, 0.95); nose.translate(0, HC - 0.03, HR + 0.004); parts.push(P(nose, darker(o.skin, 0.95), 0));
    for (const x of [-1, 1]) { const nl = sph(0.011, 6, 5); nl.translate(x * 0.015, HC - 0.036, HR - 0.004); parts.push(P(nl, darker(o.skin, 0.9))); }
  } else {   // v0.50 anime nose: a small soft point with a shadow under it
    const nose = sph(0.0095, 8, 6); nose.scale(0.9, 0.75, 0.8); nose.translate(0, HC - 0.034, HR + 0.001); parts.push(P(nose, o.skin, 0));
    const ns = sph(0.009, 6, 5); ns.scale(1.4, 0.5, 0.6); ns.translate(0, HC - 0.043, HR - 0.002); parts.push(P(ns, darker(o.skin, 0.82), 0));
    for (const x of [-1, 1]) { const bl = sph(0.017, 8, 6); bl.scale(1.3, 0.55, 0.3); bl.translate(x * 0.068, HC - 0.035, HR - 0.022); parts.push(P(bl, new THREE.Color(o.skin).lerp(new THREE.Color(0xff8a80), 0.35).getHex(), 0)); }   // blush
  }
  for (const x of [-1, 1]) { const e = sph(0.032, 10, 8); e.scale(0.42, 1.05, 0.75); e.rotateY(x * 0.3); e.translate(x * HR * 0.92, HC - 0.01, -0.01); parts.push(P(e, darker(o.skin, 0.94), 0));
    const ei = sph(0.016, 6, 5); ei.scale(0.4, 1, 0.7); ei.translate(x * (HR * 0.92 + 0.008), HC - 0.01, -0.005); parts.push(P(ei, darker(o.skin, 0.75))); }
  if (z) {   // zombie face: sunken sockets, open torn jaw, a wound
    for (const x of [-0.045, 0.045]) { const s = sph(0.032, 8, 6); s.scale(1, 0.8, 0.4); s.translate(x, HC + 0.012, HR - 0.012); parts.push(P(s, 0x1e1418)); }
    const m = sph(0.04, 10, 8); m.scale(1.2, 0.85, 0.45); m.translate(0, HC - 0.075, HR - 0.03); parts.push(P(m, 0x2a080c));
    for (const x of [-0.022, 0, 0.022]) { const t = box(0.012, 0.016, 0.01); t.translate(x, HC - 0.052, HR - 0.012); parts.push(P(t, 0xd8cfb0)); }
    const w = sph(0.035, 7, 5); w.scale(1, 1.4, 0.35); w.translate(-0.075, HC + 0.03, 0.1); parts.push(P(w, 0x6a1010));
  }
  return parts;
}
// live face pieces: eyes (blink), each brow (frown / raise), mouth (talk / wince)
function eyesGeo(iris = 0x5a3a24) {
  // v0.50 anime eyes: tall whites, a big iris that is darker at the top, two catch-lights,
  // and a thick upper lash line with a little flick at the outer corner
  const parts = [], dark = darker(iris, 0.55);
  for (const x of [-0.047, 0.047]) {
    const out = Math.sign(x), ix = x - out * 0.003;
    const w = sph(0.029, 14, 10); w.scale(1.12, 1.22, 0.3); w.translate(x, -0.002, 0); parts.push(P(w, 0xfbf8f2, 0));
    const ir = sph(0.021, 14, 10); ir.scale(0.92, 1.25, 0.3); ir.translate(ix, -0.004, 0.004); parts.push(P(ir, iris, 0));
    const top = sph(0.018, 10, 6); top.scale(1.05, 0.55, 0.3); top.translate(ix, 0.014, 0.0065); parts.push(P(top, dark, 0));    // shade under the lid
    const pu = sph(0.009, 8, 6); pu.scale(1, 1.3, 0.3); pu.translate(ix, -0.002, 0.008); parts.push(P(pu, 0x0e0a0a, 0));
    const h1 = sph(0.0062, 6, 5); h1.translate(ix + out * 0.006, 0.009, 0.013); parts.push(P(h1, 0xffffff, 0));
    const h2 = sph(0.003, 5, 4); h2.translate(ix - out * 0.006, -0.012, 0.013); parts.push(P(h2, 0xffffff, 0));
    const lash = new THREE.TorusGeometry(0.031, 0.0072, 4, 14, Math.PI * 0.92); lash.scale(1.08, 0.78, 0.5); lash.rotateZ(Math.PI * 0.04 * -out + Math.PI * 0.04); lash.translate(x, 0.002, 0.005); parts.push(P(lash, 0x17101a, 0));
    const flick = cap(0.0045, 0.014, 2, 5); flick.rotateZ(out * 1.0); flick.translate(x + out * 0.035, 0.012, 0.004); parts.push(P(flick, 0x17101a, 0));
    const lowl = cap(0.0022, 0.02, 2, 4); lowl.rotateZ(Math.PI / 2); lowl.translate(x + out * 0.012, -0.03, 0.004); parts.push(P(lowl, 0x5a3a3a, 0));
  }
  return merge(parts);
}
function browGeo(color) { const b = cap(0.0105, 0.034, 2, 8); b.rotateZ(Math.PI / 2); b.scale(1, 0.85, 0.6); const t = sph(0.011, 6, 5); t.scale(1.2, 0.8, 0.6); t.translate(-0.02, -0.002, 0); return merge([P(b, color, 0), P(t, color, 0)]); }
function mouthGeo() { const m = sph(0.027, 12, 8); m.scale(1, 0.5, 0.35); const t = box(0.03, 0.006, 0.004); t.translate(0, 0.006, 0.004); const lip = sph(0.026, 10, 6); lip.scale(1.05, 0.2, 0.42); lip.translate(0, 0.01, 0.003); const ll = sph(0.022, 10, 6); ll.scale(1, 0.24, 0.42); ll.translate(0, -0.011, 0.003); return merge([P(m, 0x4a1c22, 0), P(t, 0xf2eee6, 0), P(lip, 0x9a5a52, 0), P(ll, 0xa86a60, 0)]); }

/* ---------- Hair & headwear ---------- */
// covered: under a cap or beanie: only what shows below it (back, long hair, ponytail)
// [locks, length, sideways sweep] of the fringe; null = shine band only
const FRINGE = { short: [5, 0.075, 0], spiky: [4, 0.06, 0.12], long: [7, 0.1, 0], ponytail: [5, 0.085, 0.15], bun: [5, 0.075, 0], braids: [5, 0.07, -0.1], mohawk: null };
function hairGeo(style, color, zombie, covered = false) {
  const parts = [], r = HR + 0.012;
  if (style === 'bald') {   // just a little stubble around the sides and back
    const c = new THREE.SphereGeometry(HR + 0.003, 16, 10, Math.PI * 0.75, Math.PI * 1.5, Math.PI * 0.42, Math.PI * 0.22); c.translate(0, HC, -0.004); parts.push(P(c, color));
    return parts;
  }
  if (style === 'afro' && !covered) {   // a big round cloud of hair, open at the face
    const a = new THREE.SphereGeometry(HR + 0.06, 18, 12, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.62); a.scale(1.06, 1, 1.04); a.translate(0, HC + 0.035, -0.02); parts.push(P(a, color));
    const top = sph(HR + 0.045, 16, 10); top.scale(1.02, 0.62, 0.9); top.translate(0, HC + 0.12, 0.0); parts.push(P(top, color));
    return parts;
  }
  const capTop = (len = 0.5) => { const c = new THREE.SphereGeometry(r, lo(14, 10), lo(10, 6), 0, Math.PI * 2, 0, Math.PI * len); c.scale(0.97, 1.1, 1.03); c.translate(0, HC + 0.004, -0.006); return c; };
  const back = (to = 0.8) => { const c = new THREE.SphereGeometry(r, lo(12, 8), lo(8, 5), Math.PI, Math.PI, Math.PI * 0.4, Math.PI * (to - 0.4)); c.scale(0.97, 1.1, 1.05); c.translate(0, HC, -0.006); return c; };
  const sides = (low = 0) => { for (const x of [-1, 1]) { const s = sph(0.04, 8, 6); s.scale(0.5, 1.2, 1.1); s.translate(x * (HR - 0.005), HC + 0.035 - low, -0.02); parts.push(P(s, color)); } };
  if (style === 'buzz') { const c = new THREE.SphereGeometry(HR + 0.004, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45); c.scale(0.95, 1.09, 1.01); c.translate(0, HC + 0.003, -0.003); parts.push(P(c, color)); parts.push(P(back(0.7), color)); return parts; }
  if (covered) { parts.push(P(back(style === 'long' ? 0.85 : 0.75), color)); sides(0.035); }
  else { parts.push(P(capTop(), color), P(back(style === 'long' ? 0.85 : 0.75), color)); sides(); }
  if (covered && style !== 'long' && style !== 'ponytail') { /* hidden under the hat */ }
  else if (style === 'short') {
    const f = sph(0.07, 12, 8); f.scale(1.5, 0.5, 0.9); f.rotateX(0.35); f.translate(0.02, HC + 0.105, 0.075); parts.push(P(f, color));
  } else if (style === 'spiky') {   // swept-up quiff
    for (let i = 0; i < 6; i++) { const c = new THREE.ConeGeometry(0.04, 0.12, 6); c.rotateX(-0.7 - i * 0.12); c.rotateZ((i % 2 ? 1 : -1) * 0.2 * (i % 3)); c.translate(((i % 3) - 1) * 0.04, HC + 0.12 + (i < 3 ? 0.02 : 0), 0.05 - Math.floor(i / 3) * 0.07); parts.push(P(c, color)); }
  } else if (style === 'curly') {
    let seed = 7; const sr = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // same curls every time
    for (let i = 0, n = 0; n < 26 && i < 200; i++) { const a = sr() * Math.PI * 2, b = sr() * Math.PI * 0.5, rr = 0.034 + sr() * 0.012;
      if (Math.sin(a) > 0.25 && b > Math.PI * 0.27) continue;    // keep the face clear
      n++; const s = sph(rr, 6, 4);
      s.translate(Math.cos(a) * Math.sin(b) * (r + 0.01), HC + 0.02 + Math.cos(b) * (r + 0.02), Math.sin(a) * Math.sin(b) * (r + 0.01) - 0.012); parts.push(P(s, color)); }
  } else if (style === 'long') {
    const hang = cap(0.06, 0.16, 3, 10); hang.scale(1.7, 1, 0.7); hang.translate(0, HC - 0.11, -0.095); parts.push(P(hang, color));
    for (const x of [-1, 1]) { const l = cap(0.03, 0.14, 3, 8); l.translate(x * 0.112, HC - 0.06, 0.03); parts.push(P(l, color)); }
    if (!covered) { const f = sph(0.065, 12, 8); f.scale(1.6, 0.45, 0.9); f.rotateX(0.5); f.translate(-0.03, HC + 0.1, 0.08); parts.push(P(f, color)); }
  } else if (style === 'ponytail') {
    const t = cap(0.035, 0.17, 3, 8); t.rotateX(0.35); t.translate(0, HC - 0.02, -0.17); parts.push(P(t, color));
    const tie = new THREE.TorusGeometry(0.03, 0.01, 5, 10); tie.translate(0, HC + 0.07, -0.14); parts.push(P(tie, 0xc9372c));
    if (!covered) { const f = sph(0.065, 12, 8); f.scale(1.6, 0.45, 0.9); f.rotateX(0.45); f.translate(0.02, HC + 0.105, 0.075); parts.push(P(f, color)); }
  } else if (style === 'bun') {
    const b = sph(0.055, 10, 8); b.translate(0, HC + 0.13, -0.08); parts.push(P(b, color));
  } else if (style === 'mohawk') {   // shaved sides, a crest front to back
    for (let i = 0; i < 7; i++) { const a = -0.45 + i * 0.27, c = new THREE.ConeGeometry(0.03, 0.1, 5); c.rotateX(a * 0.8 - 0.3); c.translate(0, HC + Math.cos(a) * (HR + 0.03), Math.sin(a) * (HR + 0.03)); parts.push(P(c, color)); }
  } else if (style === 'braids') {   // two braids over the shoulders
    for (const x of [-1, 1]) for (let i = 0; i < 5; i++) { const b = sph(0.026 - i * 0.002, 8, 6); b.scale(1, 1.25, 1); b.translate(x * 0.105, HC - 0.04 - i * 0.045, 0.02 - i * 0.006); parts.push(P(b, color)); }
    if (!covered) { const f = sph(0.06, 12, 8); f.scale(1.7, 0.4, 0.9); f.rotateX(0.5); f.translate(0, HC + 0.105, 0.075); parts.push(P(f, color)); }
  }
  // v0.50 anime hair: a fringe of pointed locks over the forehead, and a shine band across the top
  const fr = FRINGE[style];
  if (!zombie && !covered && fr) { const [n, len, sweep] = fr;
    for (let i = 0; i < n; i++) { const u = i / (n - 1) - 0.5, x = u * 0.2, l = len * (1 - Math.abs(u) * 0.5) * (i % 2 ? 0.85 : 1);
      const c = new THREE.ConeGeometry(0.03, l, 4); c.scale(1, 1, 0.45); c.rotateX(Math.PI); c.rotateX(-0.32); c.rotateZ(u * 0.55 + sweep);
      const yy = HC + 0.09 - l * 0.32, zz = Math.sqrt(Math.max(0, 0.125 * 0.125 - x * x)) + 0.006; c.translate(x + sweep * 0.04, yy, zz); parts.push(P(c, color)); } }
  if (!zombie && !covered && fr !== undefined) {
    const ring = new THREE.TorusGeometry(0.118, 0.0065, 4, 22, Math.PI * 0.7); ring.rotateZ(Math.PI * 0.15); ring.rotateX(Math.PI / 2 - 0.35); ring.translate(0, HC + 0.08, -0.004);
    parts.push(P(ring, lighter(color, 0.45), 0)); }
  if (zombie) for (let i = 0; i < 4; i++) { const c = new THREE.ConeGeometry(0.02, 0.07, 4); c.rotateX(rnd(-1, 1)); c.rotateZ(rnd(-1.4, 1.4)); c.translate(rnd(-0.1, 0.1), HC + rnd(0.05, 0.13), rnd(-0.1, 0.04)); parts.push(P(c, color)); }
  return parts;
}
function beardGeo(kind, color, skin) {
  if (!kind || kind === 'none') return [];
  const parts = [], fuzz = new THREE.Color(skin).lerp(new THREE.Color(color), 0.55).getHex();
  const jaw = (gap, col, puff = 0.004) => { const j = new THREE.SphereGeometry(HR + puff, 16, 10, Math.PI / 2 - gap, gap * 2, Math.PI * 0.56, Math.PI * 0.32); j.scale(0.94, 1.08, 1); j.translate(0, HC - 0.012, 0.004); parts.push(P(j, col)); };
  const stache = () => { for (const x of [-1, 1]) { const m = cap(0.009, 0.026, 2, 6); m.rotateZ(Math.PI / 2 + x * 0.35); m.translate(x * 0.017, HC - 0.052, HR + 0.006); parts.push(P(m, color)); } };
  if (kind === 'stubble') jaw(1.25, fuzz);
  if (kind === 'full') { jaw(1.35, color, 0.012); const c = sph(0.05, 10, 8); c.scale(1.15, 0.95, 0.8); c.translate(0, HC - 0.115, HR - 0.035); parts.push(P(c, color)); stache(); }
  if (kind === 'goatee') { const c = sph(0.028, 8, 6); c.scale(1, 1.3, 0.7); c.translate(0, HC - 0.11, HR - 0.012); parts.push(P(c, color)); stache(); }
  if (kind === 'mustache') stache();
  return parts;
}
function headwearGeo(kind, color, band) {
  const parts = [];
  if (kind === 'cap') {
    const c = new THREE.SphereGeometry(HR + 0.02, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48); c.scale(0.98, 0.95, 1.04); c.translate(0, HC + 0.032, -0.005); parts.push(P(c, color));
    const brim = cyl(0.085, 0.085, 0.012, 14); brim.scale(1, 1, 0.75); brim.rotateX(0.18); brim.translate(0, HC + 0.088, 0.122); parts.push(P(brim, darker(color, 0.8)));
    const b = sph(0.012, 6, 5); b.translate(0, HC + 0.15, 0); parts.push(P(b, darker(color, 0.8)));
  } else if (kind === 'beanie') {
    const c = new THREE.SphereGeometry(HR + 0.024, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52); c.scale(0.98, 1.18, 1.04); c.translate(0, HC + 0.005, -0.008); parts.push(P(c, color));
    const fold = cyl(HR + 0.03, HR + 0.03, 0.045, 18); fold.scale(0.98, 1, 1.04); fold.translate(0, HC + 0.015, -0.008); parts.push(P(fold, darker(color, 0.85)));
    const pom = sph(0.028, 8, 6); pom.translate(0, HC + 0.17, -0.01); parts.push(P(pom, lighter(color, 0.5)));
  } else if (kind === 'hood') {   // a pulled-up hood, open at the face, draping onto the shoulders
    const c = new THREE.SphereGeometry(HR + 0.05, 18, 12, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7, 0, Math.PI * 0.8); c.scale(1.02, 1.1, 1.12); c.translate(0, HC + 0.015, -0.03); parts.push(P(c, color));
    const d = cyl(0.11, 0.2, 0.16, 14, true); d.translate(0, HC - 0.17, -0.04); parts.push(P(d, darker(color, 0.9)));
  } else if (kind === 'helmet') {
    const c = new THREE.SphereGeometry(HR + 0.032, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55); c.scale(1, 0.98, 1.06); c.translate(0, HC + 0.005, -0.01); parts.push(P(c, color));
    const rim = new THREE.TorusGeometry(HR + 0.03, 0.012, 6, 20); rim.rotateX(Math.PI / 2); rim.scale(1, 1.06, 1); rim.translate(0, HC - 0.012, -0.01); parts.push(P(rim, darker(color, 0.75)));
    for (const x of [-1, 1]) { const s = box(0.012, 0.09, 0.012); s.translate(x * 0.12, HC - 0.07, 0.02); parts.push(P(s, 0x2a2622)); }
  }
  if (band) {   // faction bandana: a headband with a knot at the back
    const t = new THREE.TorusGeometry(HR + 0.012, 0.016, 6, 20); t.rotateX(Math.PI / 2); t.scale(0.97, 1, 1.04); t.translate(0, HC + 0.06, -0.006); parts.push(P(t, band));
    for (const x of [-1, 1]) { const k = box(0.03, 0.07, 0.012); k.rotateZ(x * 0.5); k.translate(x * 0.02, HC + 0.03, -HR - 0.02); parts.push(P(k, band)); }
  }
  return parts;
}

/* ---------- Torso & outfits ---------- */
function torsoGeo(o) {
  const parts = [], f = o.build === 'f', z = o.zombie;
  const top = o.shirt, inner = o.inner ?? (o.outfit === 'jacket' || o.outfit === 'coat' ? lighter(top, 0.55) : top);
  // body shape: hips → waist → chest → shoulders → neck
  const chestR = f ? 0.175 : 0.2, waistR = f ? 0.135 : 0.16, hipR = f ? 0.175 : 0.165;
  const upper = shell([[0.0, 0.1], [hipR * 0.97, 0.1], [waistR, 0.23], [chestR * 0.97, 0.36], [chestR * 1.04, 0.44], [chestR * 1.06, 0.5], [chestR * 0.95, 0.55], [0.13, 0.59], [0.075, 0.625], [0.0, 0.632]], f ? 0.72 : 0.7);
  parts.push(P(upper, inner));
  // trapezius slope into the shoulders, so arms join the body instead of floating
  for (const x of [-1, 1]) { const tr = sph(0.075, 12, 9); tr.scale(1.35, 0.6, 0.95); tr.translate(x * (f ? 0.115 : 0.13), 0.535, -0.005); parts.push(P(tr, inner)); }

  if (f) for (const x of [-1, 1]) { const b = sph(0.06, 10, 8); b.scale(1, 0.75, 0.6); b.translate(x * 0.058, 0.415, 0.07); parts.push(P(b, inner)); }
  const hips = shell([[0.0, -0.085], [hipR * 0.78, -0.085], [hipR * 1.02, -0.01], [hipR * 1.0, 0.13], [0, 0.13]], 0.76);
  parts.push(P(hips, o.pants));
  const belt = cyl(hipR * 1.01, hipR * 1.01, 0.04, 16); belt.scale(1, 1, 0.71); belt.translate(0, 0.115, 0); parts.push(P(belt, 0x2a2420));
  if (!LOW) for (const x of [-1, 1]) { const bp = box(0.075, 0.07, 0.01); bp.translate(x * 0.07, 0.04, -hipR * 0.76 - 0.002); parts.push(P(bp, darker(o.pants, 0.86)));
    const loop = box(0.012, 0.045, 0.012); loop.translate(x * 0.1, 0.115, hipR * 0.72); parts.push(P(loop, 0x2a2420)); }
  const buckle = box(0.04, 0.03, 0.01); buckle.translate(0, 0.115, hipR * 0.71); parts.push(P(buckle, 0xb8a060));
  const front = (chestR * (f ? 0.72 : 0.7));      // front surface depth at chest
  if (o.outfit === 'jacket' || o.outfit === 'coat') {  // open jacket over a tee: two front panels + collar
    for (const x of [-1, 1]) {
      const pan = shell([[0.0, 0.12], [waistR * 1.04, 0.12], [chestR * 1.05, 0.4], [chestR * 1.04, 0.5], [0.14, 0.58], [0.0, 0.6]], 0.7, 14);
      // keep only the half on this side, opened at the front
      const pos = pan.attributes.position; for (let i = 0; i < pos.count; i++) { const px = pos.getX(i), pz = pos.getZ(i); if (px * x < 0.03) pos.setX(i, x * Math.max(Math.abs(px), 0.03 + Math.max(0, pz) * 0.25)); }
      pan.computeVertexNormals(); parts.push(P(pan, top));
      const lap = box(0.05, 0.16, 0.012); lap.rotateZ(x * 0.35); lap.translate(x * 0.06, 0.52, front + 0.012); parts.push(P(lap, darker(top, 0.8)));
      const pk = box(0.07, 0.05, 0.01); pk.translate(x * 0.1, 0.2, front * 0.85 + 0.01); parts.push(P(pk, darker(top, 0.82)));
    }
    if (!LOW) for (const x of [-1, 1]) { const zp = box(0.006, 0.42, 0.006); zp.translate(x * 0.045, 0.34, front + 0.01); parts.push(P(zp, 0xb8b2a6)); }
    const col = new THREE.TorusGeometry(0.085, 0.03, 6, 14, Math.PI * 1.3); col.rotateX(Math.PI / 2); col.rotateZ(Math.PI * 0.85); col.translate(0, 0.6, -0.005); parts.push(P(col, darker(top, 0.85)));
    if (o.outfit === 'coat') { const sk = shell([[hipR * 1.12, 0.14], [hipR * 1.18, 0.0], [hipR * 1.3, -0.28], [hipR * 1.28, -0.3]], 0.74, 14); sk.computeVertexNormals();
      const pos = sk.attributes.position; for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > 0.03 && Math.abs(pos.getX(i)) < 0.07) pos.setZ(i, 0.03); parts.push(P(sk, top)); }
  } else if (o.outfit === 'hoodie') {
    const hood = new THREE.TorusGeometry(0.095, 0.04, 8, 16); hood.rotateX(Math.PI / 2 - 0.35); hood.scale(1.1, 1, 1); hood.translate(0, 0.6, -0.04); parts.push(P(hood, darker(top, 0.9)));
    const hb = sph(0.09, 10, 8); hb.scale(1.2, 0.7, 0.6); hb.translate(0, 0.56, -0.115); parts.push(P(hb, darker(top, 0.88)));
    const pocket = box(0.2, 0.1, 0.015); pocket.translate(0, 0.21, front * 0.82); parts.push(P(pocket, darker(top, 0.88)));
    for (const x of [-0.03, 0.03]) { const s = cyl(0.005, 0.005, 0.12, 4); s.translate(x, 0.5, front + 0.005); parts.push(P(s, 0xeeeeee)); }
    const band = cyl(hipR * 1.03, hipR * 1.02, 0.04, 16); band.scale(1, 1, 0.68); band.translate(0, 0.14, 0); parts.push(P(band, darker(top, 0.85)));
  } else if (o.outfit === 'vest') {   // tactical vest over a tee
    const v = shell([[0.0, 0.2], [waistR * 1.12, 0.2], [chestR * 1.1, 0.4], [chestR * 1.08, 0.53], [0.0, 0.535]], 0.72, 14); parts.push(P(v, o.vest ?? 0x4a5238));
    for (const x of [-0.07, 0, 0.07]) { const p = box(0.055, 0.07, 0.035); p.translate(x, 0.29, front * 1.1 + 0.02); parts.push(P(p, darker(o.vest ?? 0x4a5238, 0.85))); }
    for (const x of [-1, 1]) { const st = box(0.045, 0.06, 0.2); st.translate(x * 0.13, 0.565, 0); parts.push(P(st, o.vest ?? 0x4a5238)); }
    const col = new THREE.TorusGeometry(0.075, 0.018, 5, 12); col.rotateX(Math.PI / 2); col.translate(0, 0.615, 0); parts.push(P(col, darker(inner, 0.85)));
  } else {      // tee
    const col = new THREE.TorusGeometry(0.075, 0.016, 5, 12); col.rotateX(Math.PI / 2); col.translate(0, 0.615, 0); parts.push(P(col, darker(top, 0.8)));
    const hem = cyl(waistR * 1.06, hipR * 1.04, 0.05, 16); hem.scale(1, 1, 0.68); hem.translate(0, 0.16, 0); parts.push(P(hem, top));
  }
  if (o.scarf && !z) { const s = new THREE.TorusGeometry(0.09, 0.035, 6, 14); s.rotateX(Math.PI / 2); s.translate(0, 0.6, 0.005); parts.push(P(s, o.scarf));
 }
  if (o.pack && !z) {   // backpack with straps and a rolled mat
    const bag = box(0.27, 0.32, 0.13); bag.translate(0, 0.37, -chestR * 0.64 - 0.075); parts.push(P(bag, o.pack));
    const lid = cap(0.065, 0.2, 3, 8); lid.rotateZ(Math.PI / 2); lid.scale(1, 0.7, 1); lid.translate(0, 0.53, -chestR * 0.64 - 0.075); parts.push(P(lid, darker(o.pack, 0.85)));
    const pk = box(0.18, 0.11, 0.04); pk.translate(0, 0.28, -chestR * 0.64 - 0.155); parts.push(P(pk, darker(o.pack, 0.85)));
    const mat = cyl(0.045, 0.045, 0.3, 10); mat.rotateZ(Math.PI / 2); mat.translate(0, 0.19, -chestR * 0.64 - 0.09); parts.push(P(mat, 0x4f7a8a));
    for (const x of [-1, 1]) { const s = box(0.035, 0.42, 0.012); s.rotateX(-0.08); s.translate(x * 0.085, 0.4, front + 0.008); parts.push(P(s, darker(o.pack, 0.7))); }
  }
  if (!z && !LOW) {   // v0.50 gear: a pouch on the belt and a canteen strap
    const pch = box(0.07, 0.075, 0.05); pch.translate(hipR * 0.82, 0.075, hipR * 0.25); parts.push(P(pch, 0x5a4a36));
    const flap = box(0.074, 0.025, 0.054); flap.translate(hipR * 0.82, 0.11, hipR * 0.25); parts.push(P(flap, 0x47392a));
  }
  if (z) {   // torn hem, blood, a rip showing skin
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + rnd(0, 0.4); const t = new THREE.ConeGeometry(0.03, rnd(0.05, 0.1), 4); t.rotateX(Math.PI); t.translate(Math.sin(a) * waistR * 1.05, 0.11, Math.cos(a) * waistR * 0.7); parts.push(P(t, inner)); }
    const rip = sph(0.06, 8, 6); rip.scale(1, 1.3, 0.3); rip.translate(0.07, 0.33, front - 0.005); parts.push(P(rip, o.skin));
    // v0.50: blood runs down in drips (a stain with streaks under it) instead of round blobs
    for (let i = 0; i < 3; i++) { const a = rnd(-1.1, 1.1), y0 = rnd(0.3, 0.52), cx = Math.sin(a) * chestR * 0.92, cz = Math.cos(a) * front * 0.99;
      const st = sph(rnd(0.035, 0.05), 7, 5); st.scale(1.3, 0.8, 0.25); st.rotateY(a); st.translate(cx, y0, cz); parts.push(P(st, 0x4e0a0e));
      for (let k = 0; k < 3; k++) { const len = rnd(0.06, 0.16), dx = rnd(-0.03, 0.03); const d = cap(0.008, len, 2, 5); d.scale(1, 1, 0.4); d.rotateY(a);
        d.translate(cx + dx * Math.cos(a), y0 - len / 2 - 0.01, cz - dx * Math.sin(a) + 0.002); parts.push(P(d, 0x5e0d10)); } }
    if (Math.random() < 0.4) {   // a bite wound with ribs showing
      const wd = sph(0.07, 8, 6); wd.scale(1.1, 1.2, 0.22); wd.translate(-0.07, 0.36, front - 0.004); parts.push(P(wd, 0x2a0608));
      for (let k = 0; k < 3; k++) { const rb = cap(0.008, 0.08, 2, 5); rb.rotateZ(Math.PI / 2 - 0.2); rb.scale(1, 1, 0.5); rb.translate(-0.07, 0.32 + k * 0.035, front + 0.006); parts.push(P(rb, 0xe6dcc4)); } }
  }
  return parts;
}

/* ---------- Limbs ---------- */
// arms: shoulder → elbow (upper), elbow → hand (fore). Sleeve length depends on the outfit.
function upperArmGeo(o) {
  const parts = [], short = (o.outfit === 'tee' || o.outfit === 'vest'), sl = o.zombie && o.ripL ? o.skin : o.shirt;
  const delt = sph(0.064, 12, 9); delt.scale(1.0, 1.05, 1.0); delt.translate(0.004, -0.025, 0); parts.push(P(delt, short && o.outfit === 'vest' ? o.shirt : sl));
  if (short) {
    const s = cyl(0.064, 0.06, 0.13, 12); s.translate(0, -0.06, 0); parts.push(P(s, sl));
    const a = cap(0.048, 0.2, 3, 10); a.translate(0, -0.17, 0); parts.push(P(a, o.skin));
  } else { const a = new THREE.LatheGeometry([[0.001, -0.3], [0.048, -0.3], [0.054, -0.27], [0.06, -0.15], [0.06, -0.06], [0.055, 0.0], [0.001, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), lo(12, 8)); parts.push(P(a, sl));
    const el = sph(0.05, 10, 8); el.translate(0, -0.3, 0); parts.push(P(el, sl));
    if (!LOW) { const fold = new THREE.TorusGeometry(0.056, 0.007, 4, 12); fold.rotateX(Math.PI / 2); fold.translate(0, -0.22, 0); parts.push(P(fold, darker(sl, 0.88))); } }
  return parts;
}
function forearmGeo(o, bare) {
  const parts = [], skin = o.skin, short = bare || o.outfit === 'tee' || o.outfit === 'vest';
  if (short) { const f = cap(0.047, 0.19, 3, 10); f.translate(0, -0.12, 0); parts.push(P(f, skin)); }
  else {
    const f = cap(0.05, 0.17, 3, 12); f.translate(0, -0.11, 0); parts.push(P(f, o.shirt));
    const cuff = cyl(0.047, 0.045, 0.035, 12); cuff.translate(0, -0.225, 0); parts.push(P(cuff, darker(o.shirt, 0.75)));
    const wr = cyl(0.036, 0.034, 0.03, 10); wr.translate(0, -0.25, 0); parts.push(P(wr, skin));
  }
  // hand: palm, four fingers curled slightly, thumb
  const palm = sph(0.042, 10, 8); palm.scale(0.9, 1.05, 0.62); palm.translate(0, -0.29, 0.004); parts.push(P(palm, skin));
  if (LOW) { const m = sph(0.032, 6, 5); m.scale(1.25, 1.1, 0.55); m.translate(0, -0.335, 0.01); parts.push(P(m, skin)); } else
  for (let i = 0; i < 4; i++) { const fg = cap(0.0105, 0.04, 2, 6); fg.rotateX(0.35); fg.translate(-0.022 + i * 0.0147, -0.338 + Math.abs(i - 1.5) * 0.004, 0.012); parts.push(P(fg, skin)); }
  const th = cap(0.012, 0.035, 2, 6); th.rotateZ(0.6); th.rotateX(0.5); th.translate(0.034, -0.3, 0.02); parts.push(P(th, skin));
  if (o.zombie) { const b = sph(0.03, 6, 5); b.scale(1, 1.5, 0.5); b.translate(0, -0.15, 0.04); parts.push(P(b, 0x5e0d10)); }
  return parts;
}
function thighGeo(o) {
  const parts = [];
  const hip = sph(0.096, 12, 9); hip.scale(1, 1, 1.05); parts.push(P(hip, o.pants));
  const t = new THREE.LatheGeometry([[0.001, -0.42], [0.068, -0.42], [0.076, -0.35], [0.094, -0.16], [0.097, -0.04], [0.09, 0], [0.001, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), lo(12, 8));
  parts.push(P(t, o.pants));
  const kn = sph(0.07, 10, 8); kn.translate(0, -0.42, 0.006); parts.push(P(kn, o.pants));
  if (!LOW) { for (const y of [-0.385, -0.4]) { const cr = new THREE.TorusGeometry(0.07, 0.004, 3, 10, Math.PI); cr.rotateX(Math.PI / 2); cr.translate(0, y, 0.004); parts.push(P(cr, darker(o.pants, 0.82))); } }
  if (o.outfit === 'vest') for (const x of [1]) { const p = box(0.02, 0.1, 0.09); p.translate(x * 0.085, -0.2, 0.0); parts.push(P(p, darker(o.pants, 0.85))); }
  if (o.zombie) { const t2 = new THREE.ConeGeometry(0.02, 0.06, 4); t2.rotateX(Math.PI); t2.translate(0.05, -0.12, 0.06); parts.push(P(t2, darker(o.pants, 0.7))); }
  return parts;
}
function shinGeo(o) {
  const parts = [];
  const s = new THREE.LatheGeometry([[0.001, -0.36], [0.05, -0.36], [0.056, -0.3], [0.074, -0.14], [0.072, -0.04], [0.068, 0], [0.001, 0]].map(([r, y]) => new THREE.Vector2(r, y)), lo(12, 8));
  parts.push(P(s, o.pants));
  const cuff = cyl(0.058, 0.06, 0.04, 12); cuff.translate(0, -0.345, 0); parts.push(P(cuff, darker(o.pants, 0.85)));
  // chunky sneaker: rounded upper, toe cap, white sole, laces
  const up = sph(0.07, 12, 9); up.scale(0.95, 0.7, 1.75); up.translate(0, -0.415, 0.045); parts.push(P(up, o.shoes));
  const toe = sph(0.055, 10, 8); toe.scale(1.1, 0.75, 1); toe.translate(0, -0.43, 0.12); parts.push(P(toe, darker(o.shoes, 0.88)));
  const sole = cap(0.062, 0.13, 3, 10); sole.rotateX(Math.PI / 2); sole.scale(1.0, 1, 0.42); sole.translate(0, -0.462, 0.05); parts.push(P(sole, o.zombie ? 0x3a3530 : 0xf0eeea));
  if (!LOW) { const tg = sph(0.03, 8, 6); tg.scale(1.3, 1.1, 0.6); tg.rotateX(-0.4); tg.translate(0, -0.37, 0.035); parts.push(P(tg, lighter(o.shoes, 0.15)));
    for (const x of [-1, 1]) { const st = cap(0.008, 0.07, 2, 4); st.rotateX(Math.PI / 2 - 0.25); st.translate(x * 0.064, -0.425, 0.06); parts.push(P(st, o.shoes === 0xe8e4e0 ? 0xd1495b : lighter(o.shoes, 0.7))); } }
  if (!LOW) for (let i = 0; i < 3; i++) { const l = box(0.06, 0.008, 0.012); l.translate(0, -0.37 - i * 0.006, 0.07 + i * 0.025); parts.push(P(l, o.zombie ? 0x6a6050 : 0xf0f0f0)); }
  return parts;
}

/* ---------- Build a character ---------- */
const geoCache = new Map();
function cached(key, fn) { if (key && geoCache.has(key)) return geoCache.get(key); const g = fn(); if (key) geoCache.set(key, g); return g; }

// opts: skin, shirt, pants, shoes, hair, hairStyle, outfit, headwear, hatColor, hat (faction bandana colour),
//       build ('m'|'f'), zombie, scarf, pack, inner, vest, cacheKey
export function makeHuman(opts = {}) {
  const o = {
    skin: 0xc68e62, shirt: 0x37506b, pants: 0x2d2a33, shoes: 0x3a3030,
    hair: pick(HAIR_COLORS), outfit: pick(OUTFITS), headwear: 'none', build: 'm', ...opts
  };
  if (!o.hairStyle) o.hairStyle = pick(o.build === 'f' ? ['long', 'ponytail', 'bun', 'curly', 'short'] : ['short', 'spiky', 'curly', 'buzz']);
  if (!OUTFITS.includes(o.outfit)) o.outfit = 'jacket';
  if (o.zombie) { o.shoes = 0x2a2622; o.ripL = true; o.pack = null; }
  LOW = !!(o.zombie || o.low);
  const key = o.cacheKey;      // zombies of the same look share geometry
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = HIP; g.add(body);
  const mesh = (geo, mat = BODY_MAT) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };
  const f = o.build === 'f', sw = f ? 0.19 : 0.21;

  const torso = mesh(cached(key && key + 't', () => merge(torsoGeo(o)))); body.add(torso);
  const head = new THREE.Group(); head.position.y = 0.6; head.scale.setScalar(o.zombie ? 1.14 : 1.22); torso.add(head);   // v0.50: anime proportions
  const hw = o.headwear && o.headwear !== 'none' ? o.headwear : null;
  const headParts = [...headGeo(o), ...(o.zombie ? [] : beardGeo(o.beard, o.hair, o.skin)), ...hairGeo(hw === 'helmet' ? 'buzz' : o.hairStyle, o.hair, o.zombie, hw === 'cap' || hw === 'beanie' || hw === 'hood'), ...headwearGeo(hw, o.hatColor ?? (hw === 'helmet' ? 0x4a5238 : darker(o.shirt, 0.8)), o.hat)];
  head.add(mesh(cached(key && key + 'h', () => merge(headParts))));
  const face = {};
  if (o.zombie) {   // glowing eyes in the sunken sockets
    head.add(new THREE.Mesh(cached('zeyes2', () => { const a = sph(0.017, 8, 6); a.scale(1, 0.8, 0.5); a.translate(-0.045, HC + 0.012, HR - 0.004); const b = a.clone(); b.translate(0.09, 0, 0); return merge([a, b]); }), EYE_GLOW));
  } else {
    const irisCol = o.eyes ?? [0x5a3a24, 0x3a5a7a, 0x4a6a3a, 0x2a1e18][Math.floor(Math.abs(o.skin * 7 + o.hair) % 4)];
    face.eyes = mesh(cached('eyes' + irisCol, () => eyesGeo(irisCol))); face.eyes.position.set(0, HC + 0.004, HR - 0.008); face.eyes.castShadow = false; head.add(face.eyes);
    const browCol = darker(o.hair, 0.8);
    for (const s of [-1, 1]) { const b = mesh(cached('brow' + browCol, () => browGeo(browCol))); b.scale.set(1.15, 0.9, 1); b.position.set(s * 0.05, HC + 0.056, HR - 0.006); b.castShadow = false; head.add(b); face[s < 0 ? 'browL' : 'browR'] = b; }
    face.mouth = mesh(cached('mouth', mouthGeo)); face.mouth.scale.set(0.8, 0.85, 1); face.mouth.position.set(0, HC - 0.07, HR - 0.012); face.mouth.castShadow = false; head.add(face.mouth);
  }
  const ua = cached(key && key + 'ua', () => merge(upperArmGeo(o)));
  const uaR = o.zombie ? cached(key && key + 'uaR', () => merge(upperArmGeo({ ...o, ripL: false }))) : ua;
  const armL = mesh(ua); armL.position.set(-sw, 0.505, 0); torso.add(armL);
  const armR = mesh(uaR); armR.position.set(sw, 0.505, 0); torso.add(armR);
  const foreL = mesh(cached(key && key + 'faL', () => merge(forearmGeo(o, o.zombie)))); foreL.position.y = -0.3; armL.add(foreL);
  const foreR = mesh(cached(key && key + 'faR', () => merge(forearmGeo(o, false)))); foreR.position.y = -0.3; armR.add(foreR);
  const th = cached(key && key + 'th', () => merge(thighGeo(o))), sh = cached(key && key + 'sh', () => merge(shinGeo(o)));
  const legL = mesh(th); legL.position.set(-0.095, 0.0, 0); body.add(legL);
  const legR = mesh(th); legR.position.set(0.095, 0.0, 0); body.add(legR);
  const shinL = mesh(sh); shinL.position.y = -0.42; legL.add(shinL);
  const shinR = mesh(sh); shinR.position.y = -0.42; legR.add(shinR);

  LOW = false;
  if (o.body === 'heavy') { torso.scale.set(1.14, 1.02, 1.16); legL.scale.x = legR.scale.x = 1.1; }
  if (o.age === 'young') g.scale.setScalar(0.92);
  g.userData.age = o.age || 'adult';
  g.userData.parts = { body, torso, head, armL, armR, legL, legR, foreL, foreR, shinL, shinR, face };
  g.userData.anim = { turn: 0, lastRot: null, hurt: 0, breath: Math.random() * 6, look: 0, lookT: 0, wpn: null, blink: rnd(1, 4), talk: 0 };
  g.userData.phase = Math.random() * 10;
  return g;
}

/* ---------- Weapons ---------- */
const WMAT = toon(0xffffff, { vertexColors: true });
const WEAPON_GEO = {
  bat: () => { const h = cyl(0.03, 0.03, 0.3, 6); h.translate(0, 0.1, 0); const b = cyl(0.06, 0.035, 0.6, 7); b.translate(0, 0.55, 0); return merge([P(h, 0x3a2a20), P(b, 0xc89a5a)]); },
  machete: () => { const h = new THREE.BoxGeometry(0.05, 0.2, 0.05); h.translate(0, 0.05, 0); const bl = new THREE.BoxGeometry(0.02, 0.6, 0.11); bl.translate(0, 0.45, 0.02); return merge([P(h, 0x222222), P(bl, 0xd8dde3)]); },
  pistol: () => { const s = new THREE.BoxGeometry(0.07, 0.09, 0.3); s.translate(0, 0.02, 0.08); const gr = new THREE.BoxGeometry(0.06, 0.16, 0.08); gr.rotateX(0.25); gr.translate(0, -0.07, -0.02); return merge([P(s, 0x2b2e36), P(gr, 0x4a3a2a)]); },
  spear: () => { const sh = cyl(0.03, 0.03, 1.6, 6); sh.translate(0, 0.5, 0); const tip = new THREE.ConeGeometry(0.06, 0.3, 5); tip.translate(0, 1.43, 0); return merge([P(sh, 0x8a6a44), P(tip, 0xece4d4)]); },
  sledge: () => { const h = cyl(0.035, 0.035, 1.0, 6); h.translate(0, 0.4, 0); const hd = new THREE.BoxGeometry(0.16, 0.18, 0.34); hd.translate(0, 0.92, 0); const band = new THREE.BoxGeometry(0.17, 0.05, 0.2); band.translate(0, 0.92, 0); return merge([P(h, 0x6a4a2c), P(hd, 0x5d636b), P(band, 0x9aa2ab)]); },
  axe: () => { const h = cyl(0.035, 0.035, 0.9, 6); h.translate(0, 0.35, 0); const hd = new THREE.BoxGeometry(0.06, 0.22, 0.3); hd.translate(0, 0.72, 0.1); return merge([P(h, 0xc0392b), P(hd, 0xbfc6cd)]); },
  katana: () => { const h = cyl(0.03, 0.03, 0.26, 6); h.translate(0, 0.05, 0); const g = new THREE.BoxGeometry(0.14, 0.03, 0.1); g.translate(0, 0.19, 0); const b = new THREE.BoxGeometry(0.02, 0.85, 0.06); b.translate(0, 0.62, 0); return merge([P(h, 0x2a1f3d), P(g, 0xffc94a), P(b, 0xf0f4f8)]); },
  shotgun: () => { const s = cyl(0.04, 0.04, 0.75, 6); s.rotateX(Math.PI / 2); s.translate(0, 0.04, 0.3); const st = new THREE.BoxGeometry(0.08, 0.14, 0.4); st.translate(0, -0.02, -0.12); return merge([P(s, 0x2b2e36), P(st, 0x7a5236)]); },
  crossbow: () => { const s = new THREE.BoxGeometry(0.07, 0.08, 0.6); s.translate(0, 0, 0.15); const bow = new THREE.BoxGeometry(0.7, 0.04, 0.05); bow.translate(0, 0.02, 0.4); const bolt = cyl(0.012, 0.012, 0.5, 4); bolt.rotateX(Math.PI / 2); bolt.translate(0, 0.06, 0.2); return merge([P(s, 0x6b4a2b), P(bow, 0x2a2622), P(bolt, 0xe8e4d8)]); },
  rifle: () => { const s = new THREE.BoxGeometry(0.07, 0.1, 0.9); s.translate(0, 0.02, 0.28); const st = new THREE.BoxGeometry(0.07, 0.15, 0.25); st.translate(0, -0.03, -0.15); const sc = cyl(0.03, 0.03, 0.2, 6); sc.rotateX(Math.PI / 2); sc.translate(0, 0.1, 0.25); return merge([P(s, 0x2f3328), P(st, 0x5a4030), P(sc, 0x111111)]); }
};
const wCache = {};
export function giveWeapon(h, kind) {
  const { foreR } = h.userData.parts;
  if (foreR.userData.weapon) foreR.userData.weapon.removeFromParent();
  foreR.userData.weapon = null; h.userData.anim && (h.userData.anim.wpn = kind || null);
  if (!WEAPON_GEO[kind]) return;
  const w = new THREE.Mesh(wCache[kind] || (wCache[kind] = WEAPON_GEO[kind]()), WMAT);
  w.castShadow = true;
  // held in the fist, pointing forward from the hand. v0.51: the fist is a wrist joint, so attacks can
  // flex the weapon forward/back (x) and roll it around the forearm (y) — a chop ends pointing down, a slash flat
  const wrist = new THREE.Group(); wrist.position.set(0, -0.31, 0.03); w.rotation.x = Math.PI / 2; wrist.add(w);
  foreR.add(wrist); foreR.userData.weapon = wrist; foreR.userData.wrist = wrist;
  if (h.userData.vrm) vrmHooks.weapon(h, wrist);
}
// v0.51: anime models (vrm.js) wear the puppet; it registers here so this file doesn't import it
export const vrmHooks = { sync: null, weapon: null };

/* ---------- Animation ----------
  Procedural, human-like motion (all angles in radians):
  • Gait: a walk/run cycle where hips swing, knees bend in the swing phase and lock in the stance phase,
    the pelvis bobs twice per step and sways side to side, shoulders counter-rotate the hips, arms swing
    opposite the legs with bent elbows. Running leans forward with high knees and pumping arms.
  • Turning leans into the turn; stopping and starting tilt the body.
  • Idle: breathing, slow weight shift between feet, glancing around.
  • Actions: weapon-specific attacks with wind-up → strike → follow-through, two-handed aiming for long guns,
    guard pose for blocking, tucked dodge roll, flinch when hit, swimming strokes in water.
  • Zombies: an uneven shamble — one stiff dragging leg, lolling head, arms reaching, lurching torso.
*/
const lerp = (a, b, t) => a + (b - a) * t;
/* ---------- Melee choreography (v0.51) ----------
  Every move is a set of whole-body keyframes, not an arm swing with extras: hips (body), torso, head,
  both arms and forearms, both thighs and shins, and where the pelvis sits. Keys are at points of the move
  (0 = start, M.hit = contact, 1 = end); the move starts and ends in the guard stance, and everything not
  named in a key returns toward guard. The segment that arrives at contact is a fast ease-out (the snap);
  the others are smooth. Heavy weapons have slower moves (melee.js), so the same keys read as weighty.
  Channels: by bx bz = hips turn/lean/tilt (added), px py pz = pelvis offset (added), tx ty tz = torso,
  hx hy = head, wf / wy = wrist flex (+ tips the weapon forward and down) and roll, Rx Ry Rz / rx = weapon arm and forearm, Lx Ly Lz / lx = off arm, gLx gLz gRx gRz = thighs,
  sL sR = knees. Signs: negative arm x raises the arm forward, positive ty turns the weapon side back,
  negative thigh x steps that leg forward, positive knee bends it, positive tx leans forward. */
const GUARD = { py: -0.06, tx: 0.1, hx: 0.02, Rx: -0.55, Rz: 0.12, rx: -1.05, Lx: -0.75, Lz: 0.25, lx: -1.45, gLx: -0.28, gLz: -0.06, gRx: 0.18, gRz: 0.08, sL: 0.32, sR: 0.34 };
const CH = ['wf', 'wy', 'by', 'bx', 'bz', 'px', 'py', 'pz', 'tx', 'ty', 'tz', 'hx', 'hy', 'Rx', 'Ry', 'Rz', 'rx', 'Lx', 'Ly', 'Lz', 'lx', 'gLx', 'gLz', 'gRx', 'gRz', 'sL', 'sR'];
// keys: [time (number) or 'h' / 'h+0.12' (relative to contact), values]. The key that lands on contact is the snap.
const MOVES = {
  // ---- fists: quick, the whole body turns behind each punch
  jab: [['w0.55', { ty: 0.3, by: 0.12, Rx: -0.9, rx: -1.9, Lx: -1.3, lx: -1.6, gLx: -0.35, sL: 0.4, py: -0.08 }],
        ['h', { ty: -0.45, by: -0.18, tx: 0.2, Rx: -1.62, rx: -0.08, Rz: 0, Lx: -1.25, lx: -1.7, gLx: -0.6, sL: 0.5, gRx: 0.38, sR: 0.28, pz: 0.14, py: -0.1, hy: 0.3 }],
        ['h+0.15', { ty: -0.35, tx: 0.18, Rx: -1.45, rx: -0.35, Lx: -1.25, lx: -1.7, gLx: -0.55, sL: 0.45, gRx: 0.35, pz: 0.12 }]],
  cross: [['w0.55', { ty: -0.35, by: -0.15, Lx: -0.8, lx: -1.9, Rx: -1.2, rx: -1.7, gRx: 0.35, sR: 0.45, py: -0.08 }],
          ['h', { ty: 0.65, by: 0.3, tx: 0.22, Lx: -1.62, lx: -0.08, Lz: 0, Rx: -1.15, rx: -1.8, gLx: -0.55, sL: 0.45, gRx: 0.55, gRz: 0.15, sR: 0.2, pz: 0.16, py: -0.11, hy: -0.35 }],
          ['h+0.15', { ty: 0.5, tx: 0.18, Lx: -1.45, lx: -0.35, Rx: -1.15, rx: -1.8, gLx: -0.5, gRx: 0.5, pz: 0.14 }]],
  hook: [['w0.6', { ty: 0.75, by: 0.25, Rx: -1.3, Rz: 1.0, rx: -1.3, Lx: -1.3, lx: -1.6, py: -0.1, sL: 0.45, sR: 0.45, gLx: -0.3 }],
         ['h', { ty: -0.75, by: -0.35, tx: 0.15, Rx: -1.45, Rz: -0.45, rx: -1.45, Lx: -1.2, lx: -1.6, gLx: -0.45, gRx: 0.4, gRz: 0.2, sL: 0.5, sR: 0.3, py: -0.12, bz: -0.08, hy: 0.4 }],
         ['h+0.15', { ty: -0.9, by: -0.4, Rx: -1.35, Rz: -0.7, rx: -1.4, gLx: -0.45, gRx: 0.4, py: -0.11 }]],
  uppercut: [['w0.6', { py: -0.22, tx: 0.35, ty: 0.45, by: 0.2, sL: 0.85, sR: 0.85, gLx: -0.55, gRx: -0.2, Rx: -0.15, rx: -2.1, Lx: -1.2, lx: -1.6, hx: -0.15 }],
             ['h', { py: 0.12, tx: -0.3, ty: -0.35, by: -0.15, sL: 0.05, sR: 0.25, gLx: -0.3, gRx: 0.1, Rx: -2.75, rx: -0.45, Lx: -0.5, Lz: -0.3, lx: -1.2, hx: -0.35, pz: 0.12 }],
             ['h+0.18', { py: 0.08, tx: -0.25, Rx: -2.6, rx: -0.6, Lx: -0.6, lx: -1.2, sL: 0.15, sR: 0.25, hx: -0.25 }]],
  kick: [['w0.55', { gRx: -0.55, sR: 1.9, tx: -0.15, ty: 0.25, Lx: -1.1, lx: -1.5, Rx: -0.9, rx: -1.4, sL: 0.4, py: -0.05 }],
         ['h', { gRx: -1.65, sR: 0.08, tx: -0.38, ty: -0.2, by: -0.25, bz: 0.08, Rx: 0.35, Rz: 0.7, rx: -0.6, Lx: -0.9, Lz: -0.55, lx: -1.2, gLx: 0.15, sL: 0.3, pz: 0.1, hx: 0.2 }],
         ['h+0.15', { gRx: -1.3, sR: 0.7, tx: -0.3, Rx: 0.2, Rz: 0.6, Lx: -0.9, Lz: -0.5, sL: 0.3 }]],
  // ---- blades and bats: hips lead, torso whips, the off arm swings the other way for balance
  slashR: [['w0.7', { wf: -0.3, wy: 1.2, by: 0.35, ty: 0.95, tx: -0.05, bz: 0.05, Rx: -1.95, Rz: 0.95, rx: -0.95, Lx: -1.05, Lz: 0.35, lx: -1.1, gLx: -0.1, sL: 0.42, gRx: 0.3, sR: 0.5, py: -0.09, pz: -0.05, hy: -0.6 }],
           ['h', { wy: 1.4, by: -0.25, ty: -0.6, tx: 0.2, bz: -0.06, Rx: -1.4, Rz: -0.3, rx: -0.2, Lx: 0.35, Lz: -0.65, lx: -0.6, gLx: -0.78, sL: 0.52, gRx: 0.48, gRz: 0.12, sR: 0.25, py: -0.15, pz: 0.2, hy: 0.25 }],
           ['h+0.16', { wy: 1.3, by: -0.4, ty: -1.1, tx: 0.24, Rx: -1.0, Rz: -0.95, rx: -0.3, Lx: 0.5, Lz: -0.5, lx: -0.6, gLx: -0.72, sL: 0.56, gRx: 0.5, sR: 0.35, py: -0.16, pz: 0.22, hy: 0.4 }],
           [0.86, { wy: 0.6, by: -0.15, ty: -0.45, tx: 0.15, Rx: -0.8, Rz: -0.35, rx: -0.8, gLx: -0.5, sL: 0.45, gRx: 0.3, py: -0.1, pz: 0.12 }]],
  slashL: [['w0.7', { wf: -0.3, wy: -1.2, by: -0.32, ty: -0.95, tx: -0.03, bz: -0.05, Rx: -1.7, Rz: -0.95, rx: -1.7, Lx: -0.6, Lz: 0.55, lx: -1.5, gRx: -0.1, sR: 0.42, gLx: 0.3, sL: 0.5, py: -0.09, hy: 0.55 }],
           ['h', { wy: -1.4, by: 0.28, ty: 0.65, tx: 0.2, bz: 0.06, Rx: -1.45, Rz: 0.6, rx: -0.25, Lx: 0.3, Lz: 0.6, lx: -0.7, gRx: -0.75, gRz: 0.1, sR: 0.52, gLx: 0.45, sL: 0.25, py: -0.15, pz: 0.2, hy: -0.25 }],
           ['h+0.16', { wy: -1.3, by: 0.42, ty: 1.1, tx: 0.24, Rx: -1.15, Rz: 1.05, rx: -0.3, Lx: 0.45, Lz: 0.45, gRx: -0.7, sR: 0.56, gLx: 0.5, sL: 0.35, py: -0.16, pz: 0.22, hy: -0.4 }],
           [0.86, { wy: -0.6, by: 0.15, ty: 0.45, tx: 0.15, Rx: -0.85, Rz: 0.5, rx: -0.8, gRx: -0.45, sR: 0.45, gLx: 0.3, py: -0.1, pz: 0.12 }]],
  overhead: [['w0.68', { wf: -0.5, tx: -0.38, ty: 0.3, by: 0.15, py: -0.02, Rx: -3.05, Rz: 0.1, rx: -0.85, Lx: -1.2, Lz: -0.3, lx: -1.2, gLx: -0.45, sL: 0.25, gRx: 0.28, sR: 0.3, hx: -0.25, pz: -0.06 }],
             ['h', { wf: 0.8, tx: 0.6, ty: -0.1, by: -0.05, py: -0.27, Rx: -0.55, Rz: -0.05, rx: -0.1, Lx: 0.2, Lz: -0.5, lx: -0.8, gLx: -0.95, sL: 1.0, gRx: 0.62, sR: 0.42, pz: 0.26, hx: 0.35 }],
             ['h+0.18', { wf: 0.9, tx: 0.68, py: -0.3, Rx: -0.25, rx: -0.1, Lx: 0.3, Lz: -0.5, gLx: -0.95, sL: 1.05, gRx: 0.62, sR: 0.45, pz: 0.27, hx: 0.4 }],
             [0.88, { wf: 0.5, tx: 0.3, py: -0.15, Rx: -0.6, rx: -0.6, gLx: -0.6, sL: 0.6, gRx: 0.4, pz: 0.15 }]],
  thrust: [['w0.68', { wf: 1.5, wy: -1.5, ty: 0.65, by: 0.3, tx: -0.05, Rx: -1.0, Rz: 0.35, rx: -2.05, Lx: -1.3, Lz: -0.2, lx: -1.0, pz: -0.1, gRx: 0.35, sR: 0.55, gLx: -0.2, sL: 0.42, py: -0.1, hy: -0.45 }],
           ['h', { wf: 1.4, wy: 0.6, ty: -0.45, by: -0.22, tx: 0.28, Rx: -1.65, Rz: 0, rx: -0.04, Lx: 0.45, Lz: -0.45, lx: -0.5, gLx: -0.95, sL: 0.62, gRx: 0.65, sR: 0.18, pz: 0.38, py: -0.17, hy: 0.25 }],
           ['h+0.16', { wf: 1.4, wy: 0.6, ty: -0.4, tx: 0.3, Rx: -1.6, rx: -0.1, Lx: 0.45, Lz: -0.4, gLx: -0.95, sL: 0.62, gRx: 0.65, sR: 0.2, pz: 0.38, py: -0.17 }]],
  spin: [['w0.55', { wy: 1.3, by: -0.7, ty: 0.7, py: -0.14, sL: 0.65, sR: 0.65, gLx: -0.35, gRx: 0.25, Rx: -1.45, Rz: 1.25, rx: -0.2, Lx: -1.35, Lz: -1.2, lx: -0.3, tx: 0.15 }],
         ['h', { wy: 1.45, by: 2.0, ty: -0.2, py: 0.02, sL: 0.3, sR: 0.45, gLx: -0.15, gRx: 0.1, Rx: -1.55, Rz: 1.45, rx: -0.1, Lx: -1.45, Lz: -1.3, lx: -0.2, tx: 0.05, bz: -0.12 }],
         ['h+0.2', { wy: 1.45, by: 4.4, ty: -0.4, py: -0.1, sL: 0.55, sR: 0.55, Rx: -1.5, Rz: 1.3, rx: -0.2, Lx: -1.4, Lz: -1.25, tx: 0.12, bz: -0.06 }],
         [0.9, { wy: 0.7, by: 6.283, py: -0.12, sL: 0.5, sR: 0.5, Rx: -0.9, Rz: 0.6, rx: -0.6, tx: 0.12 }]],
  slam: [['w0.66', { wf: -0.5, tx: -0.45, py: 0.06, Rx: -3.15, rx: -0.6, Lx: -3.05, Lz: 0.2, lx: -0.6, gLx: -0.25, sL: 0.1, gRx: 0.2, sR: 0.12, hx: -0.3 }],
         ['h', { wf: 0.9, tx: 0.6, py: -0.42, Rx: -1.0, rx: -0.1, Lx: -1.0, Lz: 0.35, lx: -0.3, gLx: -1.05, sL: 1.3, gRx: -0.15, sR: 1.35, pz: 0.22, hx: 0.45 }],
         ['h+0.2', { wf: 0.95, tx: 0.62, py: -0.45, Rx: -0.95, Lx: -0.95, Lz: 0.35, gLx: -1.05, sL: 1.35, gRx: -0.15, sR: 1.4, pz: 0.22, hx: 0.5 }],
         [0.9, { wf: 0.5, tx: 0.4, py: -0.2, Rx: -0.7, Lx: -0.7, gLx: -0.6, sL: 0.7, sR: 0.7, pz: 0.12 }]],
  shove: [['w0.6', { tx: -0.12, py: -0.12, Rx: -0.8, Lx: -0.8, rx: -1.75, lx: -1.75, Rz: -0.2, Lz: 0.2, gRx: 0.3, sR: 0.5, sL: 0.5 }],
          ['h', { tx: 0.35, py: -0.14, Rx: -1.55, Lx: -1.55, rx: -0.1, lx: -0.1, Rz: -0.25, Lz: 0.25, gLx: -0.75, sL: 0.42, gRx: 0.55, sR: 0.2, pz: 0.28, hx: 0.15 }],
          ['h+0.15', { tx: 0.3, Rx: -1.5, Lx: -1.5, rx: -0.15, lx: -0.15, gLx: -0.7, gRx: 0.5, pz: 0.26 }]],
  iai: [['w0.68', { wy: -1.3, wf: -0.4, py: -0.24, tx: 0.48, ty: -0.95, by: -0.3, Rx: -0.55, Rz: -0.95, rx: -1.0, Lx: -0.45, Lz: 0.4, lx: -1.3, gLx: -0.95, sL: 1.05, gRx: 0.62, sR: 0.65, hy: 0.7 }],
        ['h', { wf: -1.5, py: -0.26, tx: 0.3, ty: 1.0, by: 0.45, Rx: -1.45, Rz: 1.25, rx: -0.08, Lx: 0.45, Lz: -0.55, lx: -0.6, gLx: -1.0, sL: 0.85, gRx: 0.75, sR: 0.35, pz: 0.32, bz: 0.08, hy: -0.4 }],
        ['h+0.2', { wf: -1.5, py: -0.24, tx: 0.25, ty: 1.3, by: 0.5, Rx: -1.2, Rz: 1.55, rx: -0.1, Lx: 0.5, Lz: -0.5, gLx: -1.0, sL: 0.9, gRx: 0.75, sR: 0.4, pz: 0.32, hy: -0.5 }]],
  leap: [['w0.4', { py: -0.18, tx: 0.3, sL: 0.9, sR: 0.9, gLx: -0.4, gRx: -0.2, Rx: -1.0, Lx: -0.9, rx: -1.2, lx: -1.2 }],
         ['w0.85', { wf: -0.45, py: 0.55, tx: -0.3, gLx: -1.05, sL: 1.35, gRx: 0.35, sR: 1.45, Rx: -3.05, rx: -0.7, Lx: -2.7, Lz: -0.4, lx: -0.8, hx: -0.2 }],
         ['h', { wf: 0.2, py: -0.28, tx: 0.75, gLx: -0.95, sL: 1.15, gRx: 0.55, sR: 0.95, Rx: -0.45, rx: -0.1, Lx: 0.2, Lz: -0.6, lx: -0.7, pz: 0.2, hx: 0.4 }],
         ['h+0.2', { wf: 0.25, py: -0.3, tx: 0.78, gLx: -0.95, sL: 1.2, gRx: 0.55, sR: 1.0, Rx: -0.3, Lx: 0.25, Lz: -0.6, pz: 0.2, hx: 0.45 }]],
  stab: [['w0.65', { wf: 0.8, py: -0.34, tx: 0.2, gLx: -1.1, sL: 1.45, gRx: 0.3, sR: 1.75, Rx: -2.85, rx: -0.4, Lx: -2.75, Lz: 0.15, lx: -0.4, hx: 0.2 }],
         ['h', { wf: 1.2, py: -0.5, tx: 0.85, gLx: -1.15, sL: 1.6, gRx: 0.35, sR: 1.9, Rx: -0.35, rx: -0.15, Lx: -0.35, Lz: 0.2, lx: -0.15, hx: 0.55 }],
         ['h+0.25', { wf: 1.2, py: -0.5, tx: 0.9, gLx: -1.15, sL: 1.6, gRx: 0.35, sR: 1.9, Rx: -0.3, Lx: -0.3, Lz: 0.2, hx: 0.6 }]]
};
const easeOut = t => 1 - Math.pow(1 - t, 3);
const keyCache = new Map();
function keysFor(pose, h) {
  const id = pose + h.toFixed(3); if (keyCache.has(id)) return keyCache.get(id);
  const ks = [[0, GUARD, false]];
  for (const [at, v] of MOVES[pose]) {
    const t = typeof at === 'number' ? at : at === 'h' ? h : at[0] === 'w' ? parseFloat(at.slice(1)) * h : h + parseFloat(at.slice(1));
    ks.push([Math.min(0.97, t), { ...GUARD, ...v }, at === 'h']);
  }
  ks.push([1, GUARD, false]); ks.sort((a, b) => a[0] - b[0]);
  keyCache.set(id, ks); return ks;
}
function movePose(p, M) {
  const t = M.t, h = M.hit ?? 0.45, R = p.armR, FR = p.foreR, L = p.armL, FL = p.foreL, T = p.torso;
  if (M.pose === 'grabbed') { const j = Math.sin(t * Math.PI * 2); T.rotation.x -= 0.2; T.rotation.y += j * 0.25; R.rotation.x = -1.2 + j * 0.3; L.rotation.x = -1.2 - j * 0.3; FR.rotation.x = FL.rotation.x = -1.2; p.head.rotation.x = 0.2; return; }
  if (!MOVES[M.pose]) return;
  const ks = keysFor(M.pose, h);
  let i = 0; while (i < ks.length - 2 && t > ks[i + 1][0]) i++;
  const [t0, a] = ks[i], [t1, b, snap] = ks[i + 1], u = Math.max(0, Math.min(1, (t - t0) / Math.max(1e-4, t1 - t0)));
  const k = snap ? easeOut(u) : ease(u), V = {};
  for (const c of CH) { let d = (b[c] || 0) - (a[c] || 0); if (c === 'by') d = Math.atan2(Math.sin(d), Math.cos(d)); V[c] = (a[c] || 0) + d * k; }   // hips turn the short way (a full spin ends where it began)
  // the two-handed hold: the off hand rides along the weapon arm
  if (M.two && !['slam', 'stab', 'leap'].includes(M.pose)) { V.Lx = V.Rx * 0.92; V.Lz = 0.5 - V.Rz * 0.35; V.lx = -1.15; V.Ly = 0; }
  p.body.rotation.y += V.by; p.body.rotation.x += V.bx; p.body.rotation.z += V.bz;
  p.body.position.y += V.py; p.body.position.z += V.pz; p.body.position.x += V.px;
  T.rotation.set(V.tx, V.ty, V.tz); p.head.rotation.x = V.hx; p.head.rotation.y = V.hy;
  R.rotation.set(V.Rx, V.Ry, V.Rz); FR.rotation.x = V.rx; L.rotation.set(V.Lx, V.Ly, V.Lz); FL.rotation.x = V.lx;
  p.legL.rotation.x = V.gLx; p.legL.rotation.z = V.gLz; p.legR.rotation.x = V.gRx; p.legR.rotation.z = V.gRz;
  p.shinL.rotation.x = V.sL; p.shinR.rotation.x = V.sR;
  const A = p.body.parent?.userData?.anim; if (A) { A.wf = V.wf; A.wy = V.wy; }
}

/* ---------- Faces ----------
  Blinks every few seconds; mouth flaps while talking (A.talk > 0 or a cinematic line);
  brows: angry when attacking or hostile, worried when hurt / scared, raised when surprised. */
export function setTalk(h, secs) { const A = h?.userData?.anim; if (A) A.talk = Math.max(A.talk || 0, secs); }
export function setMood(h, mood) { const A = h?.userData?.anim; if (A) A.mood = mood; }
function animateFace(h, dt, o, A) {
  const F = h.userData.parts.face;
  A.blink -= dt; let lid = 1;
  if (A.blink < 0) { lid = Math.abs(A.blink + 0.07) / 0.07; if (A.blink < -0.14) { A.blink = rnd(2, 5.5); lid = 1; } }
  const hurt = Math.min(1, (o.hurt || 0) * 4 + (o.stagger > 0 ? 0.7 : 0));
  const angry = (o.attack > 0 || A.mood === 'angry') ? 1 : 0, scared = A.mood === 'scared' ? 1 : 0, happy = A.mood === 'happy' ? 1 : 0;
  A.ang = lerp(A.ang || 0, angry, Math.min(1, dt * 8)); A.scr = lerp(A.scr || 0, Math.max(scared, hurt), Math.min(1, dt * 10));
  F.eyes.scale.y = Math.max(0.08, lid) * (1 - 0.45 * hurt) * (1 - 0.15 * A.ang) * (1 + 0.15 * scared);
  // brows: inner ends down = angry, inner ends up = worried
  const tilt = A.ang * 0.45 - A.scr * 0.4;
  F.browL.rotation.z = -tilt; F.browR.rotation.z = tilt;
  const by = 0.042 - A.ang * 0.008 + A.scr * 0.008 + happy * 0.004;
  F.browL.position.y = F.browR.position.y = HC + by;
  // mouth
  A.talk = Math.max(0, (A.talk || 0) - dt);
  let open = 0.0, wide = 1;
  if (A.talk > 0 || A.speaking) { A.tp = (A.tp || 0) + dt * 14; open = 0.35 + 0.65 * Math.abs(Math.sin(A.tp) * Math.sin(A.tp * 0.37 + 1)); }
  if (hurt > 0.2) { open = Math.max(open, 0.9 * hurt); wide = 1.2; }
  if (A.ang > 0.5 && o.attack > 0) { open = Math.max(open, 0.5); wide = 1.25; }
  if (happy) wide = 1.15;
  F.mouth.scale.set(wide, 0.35 + open * 1.6, 1);
}

const ease = t => t * t * (3 - 2 * t);
const TWO_HANDED = { rifle: 1, shotgun: 1, crossbow: 1 };
const HEAVY = { bat: 1, axe: 1, sledge: 1 };

/* ---------- Pose blending (v0.41) ----------
  poseHuman() works out the target pose for this frame; animateHuman() then eases every joint
  toward it, so switching between idle / walk / run / jump / land / attack / aim never snaps.
  Fast moments (strike, roll) blend faster; the roll's full flip is never blended (it would spin back). */
const BLEND_PARTS = ['body', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR'];
export function animateHuman(h, dt, speed, o = {}) {
  poseHuman(h, dt, speed, o);
  const p = h.userData.parts, A = h.userData.anim;
  const n = BLEND_PARTS.length * 3 + 3;
  if (!A.pose || A.pose.length !== n || A.snap) { A.pose = new Float32Array(n); A.snap = false; let i = 0;
    for (const k of BLEND_PARTS) { const r = p[k].rotation; A.pose[i++] = r.x; A.pose[i++] = r.y; A.pose[i++] = r.z; }
    A.pose[i++] = p.body.position.x; A.pose[i++] = p.body.position.y; A.pose[i++] = p.body.position.z; return; }
  const mvT = o.move ? o.move.t - (o.move.hit ?? 0.45) : 1;
  const fast = o.move && mvT > -0.12 && mvT < 0.12 ? 60 : (o.attack > 0 || o.move || o.stagger > 0 || (o.hurt || 0) > 0.05) ? 26 : o.zombie ? 12 : 15;   // v0.50: the strike itself snaps
  const k = 1 - Math.exp(-dt * fast);
  const rolling = (o.roll || 0) > 0;
  let i = 0;
  for (const name of BLEND_PARTS) {
    const r = p[name].rotation;
    for (const ax of ['x', 'y', 'z']) {
      const prev = A.pose[i];
      let v = r[ax];
      if (!(rolling && name === 'body' && ax === 'x')) { let dv = v - prev; if (ax === 'y') dv = Math.atan2(Math.sin(dv), Math.cos(dv)); v = prev + dv * k; }   // y wraps: no unwinding after a spin
      r[ax] = v; A.pose[i++] = v;
    }
  }
  const bp = p.body.position, ky = 1 - Math.exp(-dt * (fast + 6));
  bp.x = A.pose[i] + (bp.x - A.pose[i]) * k; A.pose[i++] = bp.x;
  bp.y = A.pose[i] + (bp.y - A.pose[i]) * ky; A.pose[i++] = bp.y;
  bp.z = A.pose[i] + (bp.z - A.pose[i]) * k; A.pose[i++] = bp.z;
  if (rolling) A.pose[BLEND_PARTS.indexOf('body') * 3] = 0;   // after a roll, blend back from upright
  const wr = p.foreR.userData.wrist;
  const relaxed = !o.move && !o.attack && !o.aim && !o.block && !o.zombie && !o.sharpen && h.userData.vrm && (o.weapon ?? h.userData.anim?.wpn) && !/pistol|rifle|shotgun|smg|bow|gun|fists/.test(o.weapon ?? h.userData.anim?.wpn);   // at rest the barrel hangs down by the leg, not sticking out
  if (wr) { const tf = o.move ? (A.wf || 0) : relaxed ? HANG : 0, ty = o.move ? (A.wy || 0) : 0; wr.rotation.x += (tf - wr.rotation.x) * k; wr.rotation.y += (ty - wr.rotation.y) * k; }
  if (h.userData.vrm) vrmHooks.sync(h, dt, o, speed);
}
const HANG = 0.95;
function poseHuman(h, dt, speed, o = {}) {
  const { zombie = false, attack = 0, aim = false, roll = 0, block = false, stagger = 0, swim = false, sprint = false, hurt = 0, combo = 0, move: mv = null } = o;
  const p = h.userData.parts, A = h.userData.anim || (h.userData.anim = { turn: 0, lastRot: null, hurt: 0, breath: 0, look: 0, lookT: 0 });
  const wpn = o.weapon ?? A.wpn;
  // turning rate (for leaning into turns)
  const rot = h.rotation.y;
  if (A.lastRot !== null) { let dr = rot - A.lastRot; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); A.turn = lerp(A.turn, dt > 0 ? dr / dt : 0, Math.min(1, dt * 8)); }
  A.lastRot = rot;
  const run = Math.min(1, Math.max(0, (speed - 0.55) / 0.45));           // 0 walk … 1 sprint
  const move = Math.min(1, speed * 1.6);
  h.userData.phase += dt * (zombie ? 3 + speed * 9 : 4.5 + speed * 8.5);
  const ph = h.userData.phase, s = Math.sin(ph), c = Math.cos(ph);
  A.breath += dt * (1.6 + run * 2.5);

  if (!zombie && p.face && p.face.eyes) animateFace(h, dt, o, A);
  // reset the pose we drive every frame
  p.body.position.set(0, HIP, 0); p.body.rotation.set(0, 0, 0);
  p.torso.rotation.set(0, 0, 0); p.torso.scale.set(1, 1, 1); p.head.rotation.set(0, 0, 0);
  for (const k of ['armL', 'armR', 'legL', 'legR', 'foreL', 'foreR', 'shinL', 'shinR']) p[k].rotation.set(0, 0, 0);

  if (zombie) {   // ---------- shamble
    const drag = Math.sin(ph * 0.5) * 0.5 + 0.5;
    p.legL.rotation.x = s * 0.55 * move; p.shinL.rotation.x = Math.max(0, -c) * 0.7 * move;
    p.legR.rotation.x = -s * 0.35 * move; p.shinR.rotation.x = 0.1;                       // the stiff leg
    p.body.position.y = HIP + Math.abs(c) * 0.06 * move - drag * 0.03;
    p.body.rotation.z = Math.sin(ph * 0.5) * 0.09; p.body.position.x = Math.sin(ph * 0.5) * 0.04;
    p.torso.rotation.x = 0.22 + Math.sin(ph * 0.5) * 0.05; p.torso.rotation.y = s * 0.12;
    p.head.rotation.z = 0.3 + Math.sin(ph * 0.37) * 0.15; p.head.rotation.x = 0.12 + Math.sin(ph * 0.23) * 0.1;
    p.armL.rotation.x = -1.25 + Math.sin(ph * 0.7) * 0.18; p.foreL.rotation.x = -0.25 + Math.sin(ph * 0.9) * 0.15;
    p.armR.rotation.x = -1.1 + Math.cos(ph * 0.6) * 0.2 - attack * 0.8; p.foreR.rotation.x = -0.45 + attack * 0.4;
    p.armL.rotation.z = -0.1; p.armR.rotation.z = 0.06;
    if (attack > 0) { p.torso.rotation.x += Math.sin(attack * Math.PI) * 0.35; p.armL.rotation.x -= attack * 0.6; }
    if (stagger > 0) { p.torso.rotation.x = -0.35; p.head.rotation.x = -0.5; p.armL.rotation.x = -0.4; p.armR.rotation.x = -0.3; p.body.position.z = -0.05; }
    return;
  }

  // ---------- legs: walk / run cycle
  const swing = lerp(0.62, 0.98, run) * move;
  p.legL.rotation.x = s * swing; p.legR.rotation.x = -s * swing;
  const kneeAmt = lerp(1.0, 1.55, run) * move;
  p.shinL.rotation.x = Math.max(0, -c) * kneeAmt + Math.max(0, s) * 0.12 * move;      // knee bends while the leg swings forward
  p.shinR.rotation.x = Math.max(0, c) * kneeAmt + Math.max(0, -s) * 0.12 * move;
  // pelvis: bob twice per step, sway toward the standing leg, rotate with the stride
  p.body.position.y = HIP - 0.045 * move + Math.abs(c) * lerp(0.055, 0.1, run) * move;
  p.body.position.x = s * 0.025 * move * (1 - run);
  p.body.rotation.y = s * 0.12 * move;
  // torso: counter-rotate shoulders, lean forward with speed, lean into turns
  p.torso.rotation.y = -s * lerp(0.14, 0.22, run) * move;
  p.torso.rotation.x = lerp(0.07, 0.28, run) * move;
  p.body.rotation.z = Math.max(-0.22, Math.min(0.22, -A.turn * 0.05 * (0.3 + speed)));
  // speeding up leans forward, stopping leans back; the head looks into turns first
  const acc = dt > 0 ? (speed - (A.spd ?? speed)) / dt : 0; A.spd = speed;
  A.acc = lerp(A.acc || 0, Math.max(-6, Math.min(6, acc)), Math.min(1, dt * 6));
  p.torso.rotation.x += Math.max(-0.12, Math.min(0.14, A.acc * 0.035));
  p.head.rotation.y += Math.max(-0.35, Math.min(0.35, A.turn * 0.09));
  p.head.rotation.x -= p.torso.rotation.x * 0.5;                       // keep eyes on the horizon when leaning
  p.head.rotation.x += Math.abs(c) * 0.05 * move; p.head.rotation.z = -s * 0.04 * move;   // v0.48: the head nods with each step
  // a little extra bounce in the shoulders and a real elbow pump when sprinting
  p.torso.rotation.z += s * 0.04 * move * (1 - run * 0.5);
  // arms: swing opposite the legs, elbows bend more when running
  const aSwing = lerp(0.62, 0.98, run) * move;
  p.armL.rotation.x = -s * aSwing; p.armR.rotation.x = s * aSwing;
  p.foreL.rotation.x = -lerp(0.38, 1.25, run) - Math.max(0, s) * 0.35 * move;
  p.foreR.rotation.x = -lerp(0.38, 1.25, run) - Math.max(0, -s) * 0.35 * move;
  p.armL.rotation.z = -0.1 - run * 0.1; p.armR.rotation.z = 0.1 + run * 0.1;          // arms clear the hips
  // ---------- idle life: breathing, weight shift, glancing
  if (move < 0.15) {
    const idle = 1 - move / 0.15, shift = Math.sin(A.breath * 0.23);
    p.torso.scale.y = 1 + Math.sin(A.breath) * 0.012 * idle;
    p.body.position.x += shift * 0.03 * idle; p.body.rotation.z += shift * 0.03 * idle;
    p.legL.rotation.z = -0.03 + shift * 0.03 * idle; p.legR.rotation.z = 0.03 + shift * 0.03 * idle;
    p.shinL.rotation.x += Math.max(0, shift) * 0.12 * idle; p.shinR.rotation.x += Math.max(0, -shift) * 0.12 * idle;
    A.lookT -= dt; if (A.lookT <= 0) { A.lookT = 2 + Math.random() * 4; A.look = (Math.random() - 0.5) * 1.1; }
    p.head.rotation.y = lerp(p.head.rotation.y, A.look, 0.5) * idle;
    // relaxed stance: weight on one leg (contrapposto), the other knee soft, shoulders loose, elbows bent,
    // palms turned in toward the thighs, head with a slight tilt — no more mannequin
    const w = A.stance ?? (A.stance = Math.random() < 0.5 ? 1 : -1);
    p.body.rotation.z += w * 0.035 * idle; p.body.position.x += w * 0.02 * idle;
    p.torso.rotation.z -= w * 0.05 * idle; p.torso.rotation.y += w * 0.06 * idle;
    (w > 0 ? p.legR : p.legL).rotation.z += w * 0.04 * idle;
    const free = w > 0 ? p.legL : p.legR, freeShin = w > 0 ? p.shinL : p.shinR;
    free.rotation.x -= 0.1 * idle; freeShin.rotation.x += 0.2 * idle; free.rotation.z -= w * 0.06 * idle; free.rotation.y = -w * 0.25 * idle;
    p.armL.rotation.z -= 0.04 * idle; p.armR.rotation.z += 0.04 * idle;
    p.armL.rotation.x += 0.06 + Math.sin(A.breath * 0.5) * 0.03; p.armR.rotation.x += 0.03 - Math.sin(A.breath * 0.5 + 1) * 0.03;
    p.foreL.rotation.x -= 0.24; p.foreR.rotation.x -= 0.2;
    p.armL.rotation.y = -0.12 * idle; p.armR.rotation.y = 0.12 * idle;
    p.head.rotation.z = -w * 0.06 * idle + Math.sin(A.breath * 0.31) * 0.02;
    // v0.47: NPCs with free hands do something while they wait: hands on hips, arms crossed, a stretch, a look around
    if (o.npc && !wpn && idle > 0.9 && !(A.talk > 0 || A.speaking)) {
      A.idleT = (A.idleT ?? rnd(2, 6)) - dt;
      if (A.idleT <= 0) { A.idleT = rnd(4, 9); A.idle = pick(['none', 'none', 'hips', 'cross', 'stretch', 'look']); A.idleK = 0; }
      A.idleK = Math.min(1, (A.idleK || 0) + dt * 1.8);
      const q = A.idleK * Math.min(1, A.idleT * 1.5);
      if (A.idle === 'hips') { p.armL.rotation.z -= 0.55 * q; p.armR.rotation.z += 0.55 * q; p.foreL.rotation.x -= 1.4 * q; p.foreR.rotation.x -= 1.4 * q; p.foreL.rotation.y = -0.6 * q; p.foreR.rotation.y = 0.6 * q; }
      if (A.idle === 'cross') { p.armL.rotation.x -= 0.45 * q; p.armR.rotation.x -= 0.45 * q; p.armL.rotation.y = 0.5 * q; p.armR.rotation.y = -0.5 * q; p.foreL.rotation.x -= 1.65 * q; p.foreR.rotation.x -= 1.55 * q; }
      if (A.idle === 'stretch') { const t = Math.sin(Math.min(1, A.idleK * 0.8) * Math.PI); p.armL.rotation.x -= 2.6 * t; p.armR.rotation.x -= 2.6 * t; p.torso.rotation.x -= 0.15 * t; p.head.rotation.x -= 0.25 * t; }
      if (A.idle === 'look') { p.head.rotation.y = Math.sin(A.breath * 0.8) * 0.9 * q; p.torso.rotation.y += Math.sin(A.breath * 0.8) * 0.2 * q; }
    }
  }
  // v0.47: hands move while talking
  if (o.npc && (A.talk > 0 || A.speaking) && move < 0.15 && !wpn) {
    const t = A.breath * 3.2, a = Math.sin(t) * 0.5 + 0.5, b = Math.sin(t * 0.7 + 2) * 0.5 + 0.5;
    p.armR.rotation.x -= 0.35 + a * 0.35; p.foreR.rotation.x -= 0.9 + b * 0.4; p.foreR.rotation.y = 0.4 * a;
    p.armL.rotation.x -= 0.15 + b * 0.25; p.foreL.rotation.x -= 0.6 + a * 0.4;
  }
  // v0.47: sitting (by a campfire)
  if (o.sit) {
    p.body.position.y = 0.42; p.torso.rotation.x = 0.12;
    p.legL.rotation.x = -1.45; p.legR.rotation.x = -1.4; p.legL.rotation.z = -0.18; p.legR.rotation.z = 0.18;
    p.shinL.rotation.x = 1.6; p.shinR.rotation.x = 1.55;
    p.armL.rotation.x = -0.75; p.armR.rotation.x = -0.75; p.foreL.rotation.x = -0.6; p.foreR.rotation.x = -0.6;
    p.armL.rotation.z = -0.2; p.armR.rotation.z = 0.2;
  }
  // v0.48: working (hammering at something low in front): bent over, one arm beating up and down
  if (o.work && !o.sit) {
    const hit = Math.max(0, Math.sin(A.breath * 3.2));
    p.torso.rotation.x += 0.45; p.head.rotation.x -= 0.15; p.body.position.y -= 0.06;
    p.shinL.rotation.x += 0.35; p.shinR.rotation.x += 0.35; p.legL.rotation.x -= 0.25; p.legR.rotation.x -= 0.15;
    p.armR.rotation.x = -1.2 - hit * 1.1; p.foreR.rotation.x = -0.9 + hit * 0.5;
    p.armL.rotation.x = -0.9; p.foreL.rotation.x = -0.7; p.armL.rotation.z = 0.15;
  }
  if (h.userData.age === 'old') { p.torso.rotation.x += 0.13; p.head.rotation.x -= 0.1; }
  // ---------- swimming: body forward, breaststroke arms, frog kick
  if (swim) {
    const st = Math.sin(ph * 0.7);
    p.torso.rotation.x = 0.9; p.body.position.y = HIP - 0.3;
    p.armL.rotation.x = -2.4 + st * 0.6; p.armR.rotation.x = -2.4 + st * 0.6; p.armL.rotation.z = 0.4 + st * 0.5; p.armR.rotation.z = -0.4 - st * 0.5;
    p.foreL.rotation.x = -0.6 - st * 0.4; p.foreR.rotation.x = -0.6 - st * 0.4;
    p.legL.rotation.x = 0.9 + st * 0.3; p.legR.rotation.x = 0.9 - st * 0.3; p.shinL.rotation.x = 0.6 + Math.max(0, st); p.shinR.rotation.x = 0.6 + Math.max(0, -st);
  }
  // ---------- aiming
  if (aim) {
    p.torso.rotation.y += 0.15; p.head.rotation.y = -0.15; p.torso.rotation.x *= 0.5;
    if (TWO_HANDED[wpn]) {   // stock to shoulder, support hand under the barrel
      p.armR.rotation.x = -1.3; p.armR.rotation.z = -(0.2); p.foreR.rotation.x = -0.28; p.foreR.rotation.y = 0.15;
      p.armL.rotation.x = -1.2; p.armL.rotation.z = -(-0.6); p.foreL.rotation.x = -0.55;
    } else {                 // pistol: one straight arm, the other hand cups it
      p.armR.rotation.x = -1.5; p.foreR.rotation.x = -0.08;
      p.armL.rotation.x = -1.3; p.armL.rotation.z = -(-0.5); p.foreL.rotation.x = -0.5;
    }
  }
  // ---------- melee: wind-up → strike → follow-through, different per weapon
  if (attack > 0) {
    const t = 1 - Math.min(1, attack);                                   // 0 → 1 through the swing
    const wind = t < 0.28 ? ease(t / 0.28) : 1 - ease(Math.min(1, (t - 0.28) / 0.2));
    const strike = t < 0.28 ? 0 : ease(Math.min(1, (t - 0.28) / 0.2));
    const back = t > 0.5 ? 1 - (t - 0.5) / 0.5 : 1;                      // recover
    if (!wpn || wpn === 'fists') {                                       // jab / cross, alternating
      const R = combo % 2 === 0, arm = R ? p.armR : p.armL, fore = R ? p.foreR : p.foreL;
      arm.rotation.x = lerp(-0.6, -1.55, strike) * back - wind * 0.2; fore.rotation.x = lerp(-1.6, -0.05, strike * back);
      p.torso.rotation.y += (R ? 1 : -1) * (-0.35 * strike + 0.2 * wind) * back;
      p.legL.rotation.x += 0.2 * strike * back;
    } else if (wpn === 'spear') {                                        // two-handed thrust
      p.armR.rotation.x = lerp(-0.9, -1.6, strike) * back; p.foreR.rotation.x = lerp(-1.4, -0.1, strike * back);
      p.armL.rotation.x = lerp(-0.8, -1.4, strike) * back; p.foreL.rotation.x = -0.8;
      p.torso.rotation.x += 0.15 * strike * back; p.body.position.z = 0.15 * strike * back;
    } else if (wpn === 'katana' || wpn === 'machete') {                 // diagonal slash from over the shoulder
      p.armR.rotation.x = lerp(-2.6, -0.4, strike) * (wind > 0 ? 1 : back) - wind * 0.3; p.armR.rotation.z = -(lerp(-0.9, 0.6, strike));
      p.foreR.rotation.x = -0.5 * (1 - strike);
      p.torso.rotation.y += lerp(-0.6, 0.55, strike) * back; p.armL.rotation.x = -0.6 * back;
    } else {                                                             // bat / axe: big two-handed swing
      const heavy = HEAVY[wpn] ? 1 : 0.8;
      p.torso.rotation.y += (wind * -0.85 + strike * 0.9) * back * heavy;
      p.armR.rotation.x = (-2.3 * wind + lerp(-2.3, -0.9, strike) * (1 - wind)) * back; p.armR.rotation.z = -0.4 * wind + 0.3 * strike;
      p.foreR.rotation.x = -1.1 * wind - 0.2;
      p.armL.rotation.x = p.armR.rotation.x * 0.9; p.armL.rotation.z = 0.45 - 0.3 * strike; p.foreL.rotation.x = -1.2;
      p.legL.rotation.x += 0.25 * strike * back; p.legR.rotation.x -= 0.15 * strike * back;
      p.body.rotation.y += 0.2 * strike * back;
    }
    if (combo === 0 && attack > 1) p.body.position.y -= 0.05;            // finisher: a deeper step-in
  }
  if (mv) movePose(p, mv);
  // ---------- guard
  if (block && !mv) {
    p.armL.rotation.x = -1.35; p.armR.rotation.x = -1.35; p.armL.rotation.z = -(-0.35); p.armR.rotation.z = -(0.35);
    p.foreL.rotation.x = -1.4; p.foreR.rotation.x = -1.4; p.torso.rotation.x = 0.18; p.head.rotation.x = 0.15;
    p.shinL.rotation.x += 0.35; p.shinR.rotation.x += 0.35; p.legL.rotation.x -= 0.2; p.legR.rotation.x -= 0.15; p.body.position.y -= 0.06;
  }
  // ---------- dodge roll: tuck tight and flip
  if (roll > 0) {
    const tuck = Math.sin(roll * Math.PI);
    p.body.rotation.x = roll * Math.PI * 2; p.body.position.y = HIP - tuck * 0.35;
    p.legL.rotation.x = p.legR.rotation.x = -1.4 * tuck; p.shinL.rotation.x = p.shinR.rotation.x = 2.0 * tuck;
    p.armL.rotation.x = p.armR.rotation.x = -1.2 * tuck; p.foreL.rotation.x = p.foreR.rotation.x = -1.6 * tuck;
    p.torso.rotation.x = 0.6 * tuck; p.head.rotation.x = 0.5 * tuck;
  }
  // ---------- hit flinch / stagger
  const fl = Math.max(hurt * 3, stagger > 0 ? 0.8 : 0);
  if (fl > 0) { p.torso.rotation.x -= 0.35 * fl; p.head.rotation.x -= 0.4 * fl; p.armL.rotation.x -= 0.3 * fl; p.armR.rotation.x -= 0.3 * fl; p.body.position.z = -0.06 * fl; }
  // ---------- jumping, falling, climbing, landing (blended so it never snaps)
  const air = o.air || 0, climb = o.climb || 0, land = o.land || 0;
  A.air = lerp(A.air || 0, air, Math.min(1, dt * 12));
  if (Math.abs(A.air) > 0.02 && !climb) {
    const up = Math.max(0, Math.min(1, A.air)), down = Math.min(1, Math.max(0, -A.air)), apex = air !== 0 ? Math.max(0, 1 - Math.abs(air) * 1.6) : 0;
    p.legR.rotation.x -= 0.5 * apex; p.shinR.rotation.x += 0.9 * apex; p.legL.rotation.x -= 0.3 * apex; p.shinL.rotation.x += 0.4 * apex;
    p.legL.rotation.x = lerp(p.legL.rotation.x, -0.9 * up - 0.25 * down, Math.abs(A.air)); p.shinL.rotation.x = lerp(p.shinL.rotation.x, 1.3 * up + 0.4 * down, Math.abs(A.air));
    p.legR.rotation.x = lerp(p.legR.rotation.x, -0.2 * up + 0.3 * down, Math.abs(A.air)); p.shinR.rotation.x = lerp(p.shinR.rotation.x, 0.6 * up + 0.2 * down, Math.abs(A.air));
    p.armL.rotation.z = lerp(p.armL.rotation.z, -0.35 - 0.55 * down, Math.min(1, Math.abs(A.air))); p.armR.rotation.z = lerp(p.armR.rotation.z, 0.35 + 0.55 * down, Math.min(1, Math.abs(A.air)));
    p.armL.rotation.x = lerp(p.armL.rotation.x, -0.9 * up - 0.7 * down, Math.min(1, Math.abs(A.air))); if (!attack && !aim) p.armR.rotation.x = lerp(p.armR.rotation.x, 0.3 * up - 0.7 * down, Math.min(1, Math.abs(A.air)));
    p.torso.rotation.x = lerp(p.torso.rotation.x, 0.12 * up + 0.1 * apex - 0.08 * down, Math.min(1, Math.abs(A.air))); p.head.rotation.x += 0.15 * down;
  }
  if (climb > 0) {   // reach up, pull, swing a leg over
    const reach = Math.sin(Math.min(1, climb * 1.6) * Math.PI / 2), pull = Math.sin(climb * Math.PI);
    p.armL.rotation.x = p.armR.rotation.x = -2.8 * (1 - climb) - 0.6 * pull; p.foreL.rotation.x = p.foreR.rotation.x = -0.4 * pull;
    p.armL.rotation.z = -0.25; p.armR.rotation.z = 0.25;
    p.legL.rotation.x = -1.3 * pull; p.shinL.rotation.x = 1.6 * pull; p.legR.rotation.x = 0.4 * reach * (1 - climb); p.shinR.rotation.x = 0.8 * pull;
    p.torso.rotation.x = 0.45 * pull; p.head.rotation.x = -0.2 * (1 - climb);
  }
  A.crouch = lerp(A.crouch || 0, o.crouch || 0, Math.min(1, dt * 8));
  if (A.crouch > 0.02 && !climb) {   // sneaking: knees bent, hips low, leaning in
    const k = A.crouch;
    p.body.position.y -= 0.26 * k; p.legL.rotation.x -= 0.75 * k; p.legR.rotation.x -= 0.75 * k; p.shinL.rotation.x += 1.2 * k; p.shinR.rotation.x += 1.2 * k;
    p.torso.rotation.x += 0.42 * k; p.head.rotation.x -= 0.3 * k; if (!attack && !aim) { p.armL.rotation.x -= 0.25 * k; p.armR.rotation.x -= 0.25 * k; }
  }
  if (land > 0) {    // knees give on landing
    const k = Math.min(1, land / 0.18);
    p.body.position.y -= 0.18 * k; p.legL.rotation.x -= 0.55 * k; p.legR.rotation.x -= 0.55 * k; p.shinL.rotation.x += 1.0 * k; p.shinR.rotation.x += 1.0 * k;
    p.torso.rotation.x += 0.3 * k; p.head.rotation.x -= 0.2 * k; p.armL.rotation.z -= 0.35 * k; p.armR.rotation.z += 0.35 * k; p.armL.rotation.x -= 0.3 * k; p.armR.rotation.x -= 0.3 * k;
  }
  // ---------- cut-scene acting (js/acting.js): in bed, sharpening a blade, checking the mask, coughing, arms crossed, looking off
  if (o.bed != null) {   // o.lie: 1 flat on your back … 0 sitting up in bed, legs straight out; o.bed: hip height
    const k = o.lie ?? 1, b = Math.sin(A.breath * 0.8);
    p.body.rotation.set(-Math.PI / 2 * k, 0, 0); p.body.position.set(0, o.bed, 0);
    p.legL.rotation.set(-Math.PI / 2 * (1 - k) + 0.05, 0, -0.06); p.legR.rotation.set(-Math.PI / 2 * (1 - k) + 0.02, 0, 0.08); p.shinL.rotation.x = 0.12; p.shinR.rotation.x = 0.05;
    p.torso.rotation.set(0.25 * (1 - k) + b * 0.015, 0, 0); p.head.rotation.set(0.25 * (1 - k) - 0.15 * k, Math.sin(A.breath * 0.23) * 0.25 * (1 - k), 0.1 * k);
    p.armL.rotation.set(0.15 - 0.2 * (1 - k), 0, -0.14 - 0.12 * (1 - k)); p.armR.rotation.set(0.1 - 0.2 * (1 - k), 0, 0.14 + 0.12 * (1 - k)); p.foreL.rotation.set(-0.25, 0, 0); p.foreR.rotation.set(-0.3, 0, 0);
  }
  if (o.sharpen && o.sit) {   // a blade across the lap, a whetstone going up and down it
    const t = Math.sin(A.breath * 2.4);
    p.torso.rotation.x += 0.18; p.head.rotation.x = 0.42; p.head.rotation.y = 0;
    p.armR.rotation.set(-0.55, 0, 0.12); p.foreR.rotation.set(-1.05, -0.95, 0);
    p.armL.rotation.set(-0.75 + t * 0.14, 0, -0.08); p.foreL.rotation.set(-1.15 - t * 0.25, 0.35, 0);
  }
  if (o.mask > 0) {   // both hands up at the mask: checking the filter's seal
    const m = Math.min(1, o.mask), w = Math.sin(A.breath * 3) * 0.05;
    p.armL.rotation.x = lerp(p.armL.rotation.x, -1.75 + w, m); p.armR.rotation.x = lerp(p.armR.rotation.x, -1.8 - w, m);
    p.armL.rotation.z = lerp(p.armL.rotation.z, 0.3, m); p.armR.rotation.z = lerp(p.armR.rotation.z, -0.3, m);
    p.foreL.rotation.x = lerp(p.foreL.rotation.x, -1.75, m); p.foreR.rotation.x = lerp(p.foreR.rotation.x, -1.7, m);
    p.head.rotation.x = lerp(p.head.rotation.x, 0.12, m);
  }
  if (o.cough) {   // fits of coughing into a fist
    const f = Math.pow(Math.max(0, Math.sin(A.breath * 1.3)), 6) * (0.6 + 0.4 * Math.sin(A.breath * 11));
    p.torso.rotation.x += 0.3 * f + 0.08; p.head.rotation.x += 0.35 * f + 0.1;
    p.armR.rotation.x = -1.35; p.armR.rotation.z = -0.2; p.foreR.rotation.x = -1.9;
  }
  if (o.cross) { p.armL.rotation.set(-0.45, 0.5, 0); p.armR.rotation.set(-0.45, -0.5, 0); p.foreL.rotation.set(-1.65, 0, 0); p.foreR.rotation.set(-1.55, 0, 0); }
  if (o.headY) { p.head.rotation.y = o.headY; p.torso.rotation.y += o.headY * 0.25; }
}
