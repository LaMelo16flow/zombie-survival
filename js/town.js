/* THE LAST BREATH — Ashford as a small town, laid out like Project Zomboid's Muldraugh and West Point.
   No towers: streets of one-storey houses with yards, fences and driveways, shops along Main Street, a gas
   station and a motel on Route 4, a church, a park, a cemetery and warehouses on the east side.
   Every house can be walked into. Rooms have furniture you can search, and what you find depends on the room
   (kitchen cupboards: food; bathroom cabinet: medicine; garage shelves: tools and fuel). Things also lie
   around in the open to pick up.
   Drawing: each block is two meshes (walls, floors and furniture; roofs) with one material that takes its
   photo texture per face from a texture array (assets/tex/town, Poly Haven CC0, made by tools/town-textures.py).
   The roof of the building you're in is cut away so the camera can look in. */
import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { addBox, addCircle, addSlab, CITY_H, addCullable, heightAt, removeCollider } from './world.js';
import { LOCATIONS } from './locations.js';
import { LOW_GFX, withSee } from './style.js';
import { addInteractable } from './interact.js';
import { breakables } from './defenses.js';
import { burst } from './effects.js';
import { addSpot, loadProp } from './realprops.js';
import { rng } from './util.js';
import { toast } from './ui.js';
import { sfx } from './audio.js';

let B = CITY_H;   // ground height of what's being built (the town is flat; houses in the country sit on their own levelled spot)
export const setBase = y => { B = y ?? CITY_H; };
export const base = () => B;

/* ---------- Photo materials: one texture array, one layer per kind of surface ---------- */
export const L = { plas: 0, side: 1, brick: 2, roof: 3, woodf: 4, tile: 5, carpet: 6, metal: 7, plank: 8, conc: 9, asph: 10, glass: 11, wood: 12 };
const NL = 13;
const SC = [1.8, 1.57, 1.0, 4.0, 3.0, 4.0, 1.2, 2.7, 2.0, 3.0, 3.0, 2.0, 1.0];   // metres per texture repeat
// average colour of each layer (linear). A vertex colour is the colour a surface should have on average:
// grey 'paint' layers take any colour, photo layers keep theirs (Low graphics just shows the vertex colours).
const MEAN = [[.504, .504, .504], [.461, .461, .461], [.155, .100, .083], [.368, .368, .368], [.096, .068, .049], [.540, .539, .539],
  [.389, .389, .389], [.394, .394, .394], [.376, .376, .376], [.403, .403, .403], [.112, .111, .098], [.020, .027, .037], [.088, .029, .008]];
let ARR = null;
function arrays() {
  if (ARR) return ARR;
  const mk = (S, srgb) => {
    const t = new THREE.DataArrayTexture(new Uint8Array(S * S * 4 * NL).fill(140), S, S, NL);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  ARR = { alb: mk(1024, true), nr: mk(512, false) };
  for (const [url, t, S] of [['assets/tex/town/alb.webp', ARR.alb, 1024], ['assets/tex/town/nr.webp', ARR.nr, 512]]) {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = S; c.height = S * NL;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); t.image.data.set(x.getImageData(0, 0, S, S * NL).data); t.needsUpdate = true; };
    im.src = url;
  }
  return ARR;
}
export const CUT = { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) };   // x0, z0, x1, z1 of the roof not to draw
const DAY = { value: 1 };   // how bright it is outside: windows seen from inside glow with it
const CUT_GL = 'if (vTW.x > uCut.x && vTW.x < uCut.z && vTW.z > uCut.y && vTW.z < uCut.w) discard;';
const mats = {};
export function townMat(cut = false) {
  const key = cut ? 'cut' : 'main'; if (mats[key]) return mats[key];
  if (LOW_GFX) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = sh => { sh.uniforms.uCut = CUT;
      sh.vertexShader = 'varying vec3 vTW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        { vec4 tw4 = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            tw4 = instanceMatrix * tw4;
          #endif
          vTW = (modelMatrix * tw4).xyz; }`);
      sh.fragmentShader = 'uniform vec4 uCut; varying vec3 vTW;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n' + (cut ? CUT_GL : '')); };
    m.customProgramCacheKey = () => 'townL' + key; return (mats[key] = withSee(m));
  }
  const { alb, nr } = arrays(), f = v => v.toFixed(3);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.tAlb = { value: alb }; sh.uniforms.tNR = { value: nr }; sh.uniforms.uCut = CUT; sh.uniforms.uDay = DAY;
    sh.vertexShader = 'attribute float aLayer; varying float vLay; varying vec3 vTW; varying vec3 vTN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      { vec4 tw4 = vec4(transformed, 1.0); vec3 tn3 = objectNormal;
        #ifdef USE_INSTANCING
          tw4 = instanceMatrix * tw4; tn3 = mat3(instanceMatrix) * tn3;
        #endif
        vTW = (modelMatrix * tw4).xyz; vTN = normalize(mat3(modelMatrix) * tn3); vLay = aLayer; }`);
    sh.fragmentShader = `uniform highp sampler2DArray tAlb, tNR; uniform vec4 uCut; uniform float uDay; varying float vLay; varying vec3 vTW; varying vec3 vTN;
      const float SCL[${NL}] = float[${NL}](${SC.map(f).join(',')});
      const vec3 MEANC[${NL}] = vec3[${NL}](${MEAN.map(v => `vec3(${v.map(f).join(',')})`).join(',')});
      vec4 tN; vec3 tT, tB, tEm;\n` + sh.fragmentShader
      .replace('void main() {', 'void main() {\n' + (cut ? CUT_GL : ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float lay = floor(vLay + 0.5); bool rt = lay > 31.5; if (rt) lay -= 32.0; int li = int(lay);
          vec3 an = abs(vTN); vec2 uv;
          if (an.x > an.y && an.x > an.z) { uv = vec2(vTW.z, -vTW.y); tT = vec3(0.0, 0.0, 1.0); tB = vec3(0.0, 1.0, 0.0); }        // walls facing east or west
          else if (an.y > an.z) { if (rt) { uv = vTW.zx; tT = vec3(0.0, 0.0, 1.0); tB = vec3(-1.0, 0.0, 0.0); }                     // floors and roofs
                                  else { uv = vTW.xz; tT = vec3(1.0, 0.0, 0.0); tB = vec3(0.0, 0.0, -1.0); } }
          else { uv = vec2(vTW.x, -vTW.y); tT = vec3(1.0, 0.0, 0.0); tB = vec3(0.0, 1.0, 0.0); }                                     // walls facing north or south
          uv /= SCL[li];
          vec4 tA = texture(tAlb, vec3(uv, lay)); tN = texture(tNR, vec3(uv, lay));
          vec3 vc = diffuseColor.rgb; diffuseColor.rgb = tA.rgb * clamp(vc / MEANC[li], 0.0, 3.0); tEm = vec3(0.0);
          if (li == 11) { if (dot(vc, vec3(0.3, 0.59, 0.11)) > 0.2) { tEm = vc * 0.55 * uDay; diffuseColor.rgb = vc * 0.12; } }   // a window seen from inside: daylight
          else diffuseColor.rgb *= 0.84 + 0.4 * texture(tAlb, vec3(vTW.xz * 0.011 + vTW.y * 0.015, 9.0)).r; }   // big stains: rain, soot and years of ash`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += tEm;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(tN.b * 1.05, 0.08, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 q = tN.rg * 2.0 - 1.0; vec3 nw = normalize(vTN + tT * q.x + tB * q.y); normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`);
  };
  m.customProgramCacheKey = () => 'town1' + key;
  return (mats[key] = withSee(m));
}

/* ---------- Geometry builder: boxes, triangles and draped strips straight into typed arrays ---------- */
const _cc = new Map();
const lin = c => { if (typeof c !== 'number') return c; let v = _cc.get(c); if (!v) { const k = new THREE.Color(c); v = [k.r, k.g, k.b]; _cc.set(c, v); } return v; };
export const K = (l, k = 1) => MEAN[l].map(v => Math.min(1, v * k));   // a photo layer in its own colour (k: lighter or darker)
// faces: normal, then four corners (signs of the half sizes), counter-clockwise seen from outside. Order: +x -x +y -y +z -z
const FACES = [[1, 0, 0, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1], [-1, 0, 0, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 1, -1],
  [0, 1, 0, -1, 1, 1, 1, 1, 1, 1, 1, -1, -1, 1, -1], [0, -1, 0, -1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1],
  [0, 0, 1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], [0, 0, -1, 1, -1, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1]];
export const NOBOT = 8;   // skip the bottom face
export class Geo {
  constructor() { this.nv = 0; this.ni = 0; this.alloc(4096, 6144); this.frame(0, 0, 0, 0); }
  alloc(v, i) {
    const P = new Float32Array(v * 3), N = new Int8Array(v * 3), C = new Uint8Array(v * 3), A = new Uint8Array(v), I = new Uint32Array(i);
    if (this.P) { P.set(this.P.subarray(0, this.nv * 3)); N.set(this.N.subarray(0, this.nv * 3)); C.set(this.C.subarray(0, this.nv * 3)); A.set(this.A.subarray(0, this.nv)); I.set(this.I.subarray(0, this.ni)); }
    Object.assign(this, { P, N, C, A, I, cv: v, ci: i });
  }
  need(v, i) { if (this.nv + v > this.cv || this.ni + i > this.ci) this.alloc(Math.max(this.cv * 2, this.nv + v), Math.max(this.ci * 2, this.ni + i)); }
  frame(x, y, z, yaw) { this.fx = x; this.fy = y; this.fz = z; this.yaw = yaw; this.fc = Math.cos(yaw); this.fs = Math.sin(yaw); return this; }
  wx(x, z) { return this.fx + x * this.fc + z * this.fs; }
  wz(x, z) { return this.fz - x * this.fs + z * this.fc; }
  vert(x, y, z, nx, ny, nz, c, l) {
    const i = this.nv++, o = i * 3;
    this.P[o] = x; this.P[o + 1] = y; this.P[o + 2] = z;
    this.N[o] = Math.round(nx * 127); this.N[o + 1] = Math.round(ny * 127); this.N[o + 2] = Math.round(nz * 127);
    this.C[o] = c[0] * 255 + 0.5; this.C[o + 1] = c[1] * 255 + 0.5; this.C[o + 2] = c[2] * 255 + 0.5; this.A[i] = l;
    return i;
  }
  // a box centred at local (x, y, z); o: { rx, ry, rz (turns), skip (face bits), f: { face: [colour, layer] } }
  box(x, y, z, w, h, d, col, lay, o) {
    const a = this.yaw + (o?.ry || 0), b = o?.rx || 0, r = o?.rz || 0;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cr = Math.cos(r), sr = Math.sin(r);
    const m00 = ca * cr + sa * sb * sr, m01 = -ca * sr + sa * sb * cr, m02 = sa * cb, m10 = cb * sr, m11 = cb * cr, m12 = -sb,
      m20 = -sa * cr + ca * sb * sr, m21 = sa * sr + ca * sb * cr, m22 = ca * cb;
    const cx = this.wx(x, z), cz = this.wz(x, z), cy = this.fy + y, hw = w / 2, hh = h / 2, hd = d / 2, skip = o?.skip || 0, fo = o?.f;
    col = lin(col);
    for (let f = 0; f < 6; f++) {
      if (skip & (1 << f)) continue;
      const F = FACES[f]; let fc = col, fl = lay; if (fo && fo[f]) { fc = lin(fo[f][0]); fl = fo[f][1]; }
      const nx = m00 * F[0] + m01 * F[1] + m02 * F[2], ny = m10 * F[0] + m11 * F[1] + m12 * F[2], nz = m20 * F[0] + m21 * F[1] + m22 * F[2];
      this.need(4, 6); const s = this.nv;
      for (let k = 0; k < 4; k++) { const lx = F[3 + k * 3] * hw, ly = F[4 + k * 3] * hh, lz = F[5 + k * 3] * hd;
        this.vert(cx + m00 * lx + m01 * ly + m02 * lz, cy + m10 * lx + m11 * ly + m12 * lz, cz + m20 * lx + m21 * ly + m22 * lz, nx, ny, nz, fc, fl); }
      const I = this.I; let n = this.ni; I[n++] = s; I[n++] = s + 1; I[n++] = s + 2; I[n++] = s; I[n++] = s + 2; I[n++] = s + 3; this.ni = n;
    }
  }
  // a triangle (local points [x, y, z]), seen from the side where its corners go counter-clockwise
  tri(a, b, c, col, lay) {
    const p = [a, b, c].map(q => [this.wx(q[0], q[2]), this.fy + q[1], this.wz(q[0], q[2])]);
    const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.need(3, 3); col = lin(col);
    for (const q of p) this.I[this.ni++] = this.vert(q[0], q[1], q[2], nx, ny, nz, col, lay);
  }
  // an upright n-sided column centred at (x, y, z), with a lid
  cyl(x, y, z, r, h, n, col, lay) {
    col = lin(col); const cx = this.wx(x, z), cz = this.wz(x, z), y0 = this.fy + y - h / 2, y1 = y0 + h, I = () => this.I;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832, am = (a0 + a1) / 2, x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r, x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
      this.need(7, 9); const s = this.nv, nx = Math.cos(am), nz = Math.sin(am);
      this.vert(x0, y0, z0, nx, 0, nz, col, lay); this.vert(x1, y0, z1, nx, 0, nz, col, lay); this.vert(x1, y1, z1, nx, 0, nz, col, lay); this.vert(x0, y1, z0, nx, 0, nz, col, lay);
      const t = this.vert(cx, y1, cz, 0, 1, 0, col, lay), u = this.vert(x0, y1, z0, 0, 1, 0, col, lay), v = this.vert(x1, y1, z1, 0, 1, 0, col, lay);
      let k = this.ni; const A = I(); A[k++] = s; A[k++] = s + 2; A[k++] = s + 1; A[k++] = s; A[k++] = s + 3; A[k++] = s + 2; A[k++] = t; A[k++] = v; A[k++] = u; this.ni = k;
    }
  }
  // a cone standing on (x, y, z)
  cone(x, y, z, r, h, n, col, lay) {
    const cx = this.wx(x, z), cz = this.wz(x, z), Y = this.fy + y, tip = [cx, Y + h, cz];
    const f = this.frame.bind(this), keep = [this.fx, this.fy, this.fz, this.yaw]; this.frame(0, 0, 0, 0);
    for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832;
      this.tri([cx + Math.cos(a0) * r, Y, cz + Math.sin(a0) * r], tip, [cx + Math.cos(a1) * r, Y, cz + Math.sin(a1) * r], col, lay); }
    f(...keep);
  }
  // a strip lying on the ground along a world-space line (roads out of town follow the hills); side: curb height
  ribbon(pts, w, yo, col, lay, side = 0) {
    col = lin(col); const seq = [];
    for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let k = i ? 1 : 0; k <= n; k++) seq.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
    let prev = null;
    for (let i = 0; i < seq.length; i++) {
      const [x, z] = seq[i], [px, pz] = seq[Math.max(0, i - 1)], [qx, qz] = seq[Math.min(seq.length - 1, i + 1)];
      let dx = qx - px, dz = qz - pz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const ox = -dz * w / 2, oz = dx * w / 2, ya = heightAt(x + ox, z + oz) + yo, yb = heightAt(x - ox, z - oz) + yo;
      this.need(side ? 6 : 2, side ? 18 : 6);
      const a = this.vert(x + ox, ya, z + oz, 0, 1, 0, col, lay), b = this.vert(x - ox, yb, z - oz, 0, 1, 0, col, lay);
      let sa = -1, sb = -1;
      if (side) { sa = this.vert(x + ox, ya - side, z + oz, -dz, 0, dx, col, lay); this.vert(x + ox, ya, z + oz, -dz, 0, dx, col, lay);
        sb = this.vert(x - ox, yb - side, z - oz, dz, 0, -dx, col, lay); this.vert(x - ox, yb, z - oz, dz, 0, -dx, col, lay); }
      if (prev) {
        const I = this.I; let n = this.ni;
        I[n++] = prev[0]; I[n++] = a; I[n++] = b; I[n++] = prev[0]; I[n++] = b; I[n++] = prev[1];
        if (side) { I[n++] = prev[2]; I[n++] = prev[2] + 1; I[n++] = sa + 1; I[n++] = prev[2]; I[n++] = sa + 1; I[n++] = sa;
          I[n++] = prev[3]; I[n++] = sb; I[n++] = sb + 1; I[n++] = prev[3]; I[n++] = sb + 1; I[n++] = prev[3] + 1; }
        this.ni = n;
      }
      prev = [a, b, sa, sb];
    }
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, this.nv * 3), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, this.nv * 3), 3, true));
    g.setAttribute('aLayer', new THREE.BufferAttribute(this.A.slice(0, this.nv), 1));
    g.setIndex(new THREE.BufferAttribute(this.I.slice(0, this.ni), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
}

/* ---------- The plan: streets, then lots between them ---------- */
const ZS = [-238, -184, -130, -76, -22, 32, 86, 140, 194], XS = [-228, -156, -84, -12, 60, 132, 204];
export const MAIN = 32, ROUTE = 194, AVE = 60;   // Main Street, Route 4 and Centre Avenue run straight through
const art = (axis, v) => axis === 'z' ? v === MAIN || v === ROUTE : v === AVE;
const HWA = (axis, v) => art(axis, v) ? 5 : 4;   // half the width of the asphalt
const SWW = 2;                                     // sidewalk
let PLAN = null;
export function planTown() {
  if (PLAN) return PLAN;
  const r = rng(4242);
  const locs = LOCATIONS.filter(l => Math.abs(l.x) < 290 && Math.abs(l.z) < 290);
  const cut = (axis, v, a0, a1) => {   // a street line minus the stretches inside places (they have their own parking lots)
    let parts = [[a0, a1]];
    if (!art(axis, v)) for (const l of locs) {
      const off = axis === 'z' ? l.z - v : l.x - v, R = l.r + 3; if (Math.abs(off) >= R) continue;
      const c = Math.sqrt(R * R - off * off), m = axis === 'z' ? l.x : l.z;
      parts = parts.flatMap(([p, q]) => q <= m - c || p >= m + c ? [[p, q]] : [[p, m - c], [m + c, q]].filter(([u, w]) => w - u > 0));
    }
    return parts.filter(([p, q]) => q - p > 14);
  };
  const streets = [];
  for (const z of ZS) for (const [a, b] of cut('z', z, -244, 244)) streets.push({ axis: 'z', v: z, a, b, art: art('z', z) });
  for (const x of XS) for (const [a, b] of cut('x', x, -238, ROUTE)) streets.push({ axis: 'x', v: x, a, b, art: art('x', x) });
  const streetAt = (axis, v, at) => streets.some(s => s.axis === axis && s.v === v && at >= s.a - 1 && at <= s.b + 1);
  // lots: in every block, one row facing the street on each side; houses unless the block is something else
  const lots = [], cols = [...XS, 232], rows = [...ZS, 230];
  const nearLoc = (x0, z0, x1, z1, pad) => locs.some(l => Math.hypot(Math.max(x0, Math.min(l.x, x1)) - l.x, Math.max(z0, Math.min(l.z, z1)) - l.z) < l.r + pad);
  const SPECIAL = { '0,0': 'cemetery', '3,6': 'park', '2,3': 'church' };
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < cols.length - 1; j++) {
    const z0 = rows[i], z1 = rows[i + 1], x0 = cols[j], x1 = cols[j + 1], last = i + 1 >= ZS.length;
    const za = z0 + HWA('z', z0) + SWW + 0.5, zb = last ? z1 : z1 - HWA('z', z1) - SWW - 0.5;
    const xa = x0 + HWA('x', x0) + SWW + 0.5, xb = j + 1 < XS.length ? x1 - HWA('x', x1) - SWW - 0.5 : x1;
    const block = i * 10 + j, spec = SPECIAL[j + ',' + i];
    if (spec === 'park' || spec === 'cemetery') { lots.push({ x0: xa, x1: xb, zf: zb, zbk: za, face: 1, zone: spec, block, seed: block * 977 + 3 }); continue; }
    const two = !last && zb - za > 30, zm = (za + zb) / 2;
    const sides = two ? [[za, zm, -1, z0], [zb, zm, 1, z1]] : [[za, zb, -1, z0]];
    for (const [zf, zbk, face, street] of sides) {
      if (!streetAt('z', street, (xa + xb) / 2) && !streetAt('z', street, xa + 8) && !streetAt('z', street, xb - 8)) continue;   // no street in front
      let zone = street === MAIN ? 'shop' : 'house';
      if (spec === 'church' && face < 0) zone = 'church';
      if (j >= 5 && i >= 1 && i <= 3) zone = 'warehouse';
      const one = zone === 'church' || zone === 'warehouse';
      let x = xa;
      while (xb - x > 10) {
        let w = one ? Math.min(xb - x, zone === 'warehouse' ? 40 : 60) : zone === 'shop' ? 14 + r() * 6 : 16 + r() * 6;
        if (xb - x - w < (zone === 'shop' ? 12 : 14)) w = xb - x;
        const lot = { x0: x, x1: x + w, zf, zbk, face, zone, block, street, seed: Math.floor(r() * 1e9) };
        x += w;
        const lz0 = Math.min(zf, zbk), lz1 = Math.max(zf, zbk);
        if (zone === 'house') { const hp = houseParams(lot), c = local(lot, hp.hx, -hp.set - hp.D / 2);   // a house only needs its own footprint clear of a place
          if (nearLoc(c.x - hp.W / 2 - 1.5, c.z - hp.D / 2 - 1.5, c.x + hp.W / 2 + 1.5, c.z + hp.D / 2 + 1.5, 3)) continue; }
        else if (nearLoc(lot.x0, lz0, lot.x1, lz1, 5)) continue;
        if (Math.abs(lot.x0) > 236 || Math.abs(lot.x1) > 236) continue;
        lots.push(lot);
      }
    }
  }
  // the county courthouse: the Main Street shops of one block become one lot (chapter 5, chapter5.js). Done after the
  // loop so every other lot keeps the same seed as before, and older saves keep their houses and cupboards.
  const cl = lots.filter(l => l.block === 52 && l.face < 0 && l.zone === 'shop');
  if (cl.length) { Object.assign(cl[0], { x0: Math.min(...cl.map(l => l.x0)), x1: Math.max(...cl.map(l => l.x1)), zone: 'courthouse', merged: cl.length }); for (const l of cl.slice(1)) lots.splice(lots.indexOf(l), 1); }
  // Route 4: a gas station and a motel on the south side, a diner on the north side
  const pick = (zone, fz, x) => { const l = lots.find(l => l.zone === 'house' && l.street === ROUTE && Math.sign(l.zf - ROUTE) === fz && l.x0 <= x && l.x1 >= x); if (l) l.zone = zone; };
  pick('gas', 1, 96); pick('motel', 1, -110); pick('diner', -1, 150); pick('gas', -1, -190);
  // houses: size and place on the lot (the trees need to know where they are)
  const trees = [];
  for (const lot of lots) {
    const q = rng(lot.seed), lw = lot.x1 - lot.x0, ld = Math.abs(lot.zf - lot.zbk);
    if (lot.zone === 'house') {
      lot.p = houseParams(lot, q); const { W, hx, drive } = lot.p;
      const side = drive ? -drive : (q() < 0.5 ? -1 : 1), tx = side * (lw / 2 - 1.6);   // a tree in the front yard, away from the driveway
      if (q() < 0.55 && Math.abs(tx - hx) > W / 2 + 1) trees.push(local(lot, tx, -1.8));
      if (q() < 0.5) trees.push(local(lot, (q() - 0.5) * (lw - 5), -ld + 2.2));   // and one out back
    } else if (lot.zone === 'park') {
      for (let k = 0; k < 16; k++) { const x = lot.x0 + 4 + q() * (lot.x1 - lot.x0 - 8), z = lot.zbk + 4 + q() * (lot.zf - lot.zbk - 8);
        if (Math.hypot(x - (lot.x0 + lot.x1) / 2, z - (lot.zbk + lot.zf) / 2) > 9 && Math.abs(x - (lot.x0 + lot.x1) / 2) > 2.5) trees.push({ x, z }); }
    } else if (lot.zone === 'cemetery') {
      for (let k = 0; k < 7; k++) trees.push({ x: lot.x0 + 3 + q() * (lot.x1 - lot.x0 - 6), z: lot.zbk + 3 + q() * 4 });
    }
  }
  return (PLAN = { streets, lots, trees, locs });
}
// how big a house is and where it stands on its lot (the first numbers drawn from the lot's seed)
function houseParams(lot, q = rng(lot.seed)) {
  const lw = LW(lot), ld = LD(lot);
  const W = Math.min(lw - 4.5, 9 + q() * 4.5), D = Math.min(ld - 8, 8 + q() * 2.5), set = 4 + q() * 2;
  const drive = lw - W >= 7.5 ? (q() < 0.5 ? -1 : 1) : 0, hx = drive ? -drive * (lw / 2 - 1.4 - W / 2) * 0.9 : 0;
  return { W, D, set, hx, drive };
}
// lot-local (x across, z toward the street, 0 = the front line) to world
export function local(lot, x, z) {
  if (lot.ox !== undefined) { const c = Math.cos(lot.yaw), sn = Math.sin(lot.yaw); return { x: lot.ox + x * c + z * sn, z: lot.oz - x * sn + z * c }; }   // a lot in the country, turned to face its road
  const cx = (lot.x0 + lot.x1) / 2; return lot.face > 0 ? { x: cx + x, z: lot.zf + z } : { x: cx - x, z: lot.zf - z };
}
const LW = lot => lot.lw ?? lot.x1 - lot.x0, LD = lot => lot.ld ?? Math.abs(lot.zf - lot.zbk), LY = lot => lot.yaw ?? (lot.face > 0 ? 0 : Math.PI);
export function townTrees() { return planTown().trees; }

/* ---------- Search and loot ---------- */
function tapAction() {
  if (G.hasWater?.() === false) return toast('Nothing comes out. The water is off.');
  const st = G.save.stats;
  if (st.thirst > 95) { G.save.inv.water = (G.save.inv.water || 0) + 1; toast('You fill a bottle with water.', 1.6); }
  else { st.thirst = 100; toast('You drink from the tap.', 1.4); }
  sfx.pickup?.();
}
export const spots = [];   // every container in town: { id, x, z, label, loot } (the story puts notes and your home's things in them)
export const beds = [], tvs = [];   // world positions of beds and TVs (the story picks your home; TVs show the news)
export function search(id, x, z, label, loot, r = 1.5) {   // a container: its contents are rolled once and kept (containers.js)
  spots.push({ id, x, z, label, loot });
  addInteractable({ x, z, y: B, r, label: () => G.containerLabel(id, label), action: () => G.openContainer(id, loot, label) });
}

/* ---------- Things lying around: one instanced mesh per kind for the whole town ---------- */
const PK = {
  food:    { label: 'Pick up a can of food', give: { food: 1 }, c: 0x9a8a62 },
  water:   { label: 'Pick up a bottle of water', give: { water: 1 }, c: 0x8fb4c4 },
  meds:    { label: 'Pick up a first-aid kit', give: { meds: 1 }, c: 0xb83a32 },
  bandage: { label: 'Pick up a roll of bandages', give: { bandage: 1 }, c: 0xe4e0d6 },
  ammo:    { label: 'Pick up a box of bullets', give: { ammo: 5 }, c: 0x5a6644 },
  fuel:    { label: 'Pick up a fuel can', give: { fuel: 1 }, c: 0xa83228 },
  wood:    { label: 'Pick up some planks', give: { wood: 2 }, c: 0x9a7650 },
  scrap:   { label: 'Pick up some scrap', give: { scrap: 2 }, c: 0x6a6a68 },
  cloth:   { label: 'Pick up some rags', give: { cloth: 1 }, c: 0x8a7a6a }
};
const PGEO = {
  food: () => new THREE.CylinderGeometry(0.05, 0.05, 0.11, 10).translate(0, 0.055, 0),
  water: () => new THREE.CylinderGeometry(0.075, 0.08, 0.3, 10).translate(0, 0.15, 0),
  meds: () => new THREE.BoxGeometry(0.32, 0.13, 0.22).translate(0, 0.065, 0),
  bandage: () => new THREE.CylinderGeometry(0.06, 0.06, 0.07, 10).translate(0, 0.035, 0),
  ammo: () => new THREE.BoxGeometry(0.22, 0.12, 0.11).translate(0, 0.06, 0),
  fuel: () => new THREE.BoxGeometry(0.34, 0.44, 0.16).translate(0, 0.22, 0),
  wood: () => new THREE.BoxGeometry(1.4, 0.05, 0.3).translate(0, 0.025, 0),
  scrap: () => new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6).rotateZ(Math.PI / 2).translate(0, 0.03, 0),
  cloth: () => new THREE.BoxGeometry(0.4, 0.06, 0.3).translate(0, 0.03, 0)
};
const PROPK = { food: 'can_rusted', water: 'plastic_bottle_gallon', meds: 'medical_box', bandage: 'medical_tape', ammo: 'ammo_box', fuel: 'metal_jerrycan', scrap: 'rusted_wheel_rim_01', cloth: 'cardboard_box_01' };   // PC: Poly Haven models (CC0)
const PICK = [];   // { k, x, y, z, a, id }
export function pickup(k, x, y, z, a, id) { PICK.push({ k, x, y, z, a, id }); }
const taken = id => { const t = G.save.world.taken?.[id]; return t !== undefined && G.save.world.day - t < 10; };
function buildPickups(scene) {
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(0, 0, 0);
  for (const k of Object.keys(PK)) {
    const list = PICK.filter(p => p.k === k); if (!list.length) continue;
    const mat = LOW_GFX ? new THREE.MeshLambertMaterial({ color: PK[k].c }) : new THREE.MeshStandardMaterial({ color: PK[k].c, roughness: 0.55, metalness: k === 'food' || k === 'scrap' ? 0.6 : 0 });
    const im = new THREE.InstancedMesh(PGEO[k](), mat, list.length); im.castShadow = true;
    list.forEach((p, i) => {
      const set = () => { e.set(0, p.a, 0); q.setFromEuler(e); M4.compose(v.set(p.x, p.y, p.z), q, taken(p.id) ? zero : one); im.setMatrixAt(i, M4); im.instanceMatrix.needsUpdate = true; };
      set();
      addInteractable({ x: p.x, z: p.z, y: p.y - 0.5, r: 1.3, enabled: () => !taken(p.id), label: () => PK[k].label, action: () => {
        const w = G.save.world; (w.taken = w.taken || {})[p.id] = w.day;
        const inv = G.save.inv; for (const [it, n] of Object.entries(PK[k].give)) inv[it] = (inv[it] || 0) + n;
        sfx.pickup(); toast(PK[k].label.replace('Pick up ', 'You take ') + '.'); G.emit('looted', { id: p.id, type: 'pickup' }); set();
      } });
    });
    im.computeBoundingSphere(); scene.add(im);
    if (!LOW_GFX && PROPK[k]) loadProp(PROPK[k]).then(parts => {   // swap the stand-in box for the real thing; extra parts share the same placements
      im.geometry = parts[0].g; im.material = parts[0].m; im.computeBoundingSphere();
      for (const p of parts.slice(1)) { const e = new THREE.InstancedMesh(p.g, p.m, list.length); e.instanceMatrix = im.instanceMatrix; e.castShadow = true; e.computeBoundingSphere(); scene.add(e); }
    }).catch(e => console.warn('pickup model', k, e));
  }
}

/* ---------- One building at a time: walls with doors and windows, rooms, furniture ---------- */
export const SIDING = [0xe2dccd, 0xb8c6cf, 0xb2bba0, 0xd9c98f, 0xa8a49a, 0xc9a99b, 0x9fb2b8, 0xcfc2a8, 0x8f9a86, 0xd8cfc0];
export const ROOFC = [0x4a4a4c, 0x5b4c42, 0x6b3f36, 0x505a62, 0x5a5f52, 0x3e3a38];
const INWALL = [0xd6ccb4, 0xbac4ab, 0xaebdca, 0xd5bcb2, 0xd8cc9c, 0xb9b8b0, 0xc9b79a, 0xe0d8c8];
export const CARPETC = [0x9a8a72, 0x51607a, 0x7a4c44, 0x5d6b4c, 0x8a8478, 0x6a5a4a];
const TILEC = [0xd8d4c8, 0xa9b8b6, 0xd4c7a8, 0xc8c8c0];
export const FABRIC = [0x6a5a48, 0x4a5a6a, 0x7a4a3a, 0x5a6a4a, 0x8a7a62, 0x3e3e44];
const TRIM = 0xe6e2d8, WALLTOP = [0xc8c0b0, L.plas], WOODC = K(L.wood, 1.15), CONC = 0x9a958c;
export const H = 2.75, TW = 0.2, TI = 0.12;
export const houses = [];   // { x0, z0, x1, z1, slab } — the roof is cut away while you're inside
export const windows = [];  // every window: glass that breaks, boards that go up (see 'Doors and windows' below)
export const DOORS = [];    // every outside door: a leaf that opens and shuts

// A building being built: its geometry, its place in the world, and helpers for colliders in local coordinates.
export class Bld {
  constructor(g, gr, x, z, yaw, id, q) { Object.assign(this, { g, gr, x, z, yaw, id, q, n: 0 }); g.frame(x, B, z, yaw); gr.frame(x, B, z, yaw); }
  wx(lx, lz) { return this.g.wx(lx, lz); } wz(lx, lz) { return this.g.wz(lx, lz); }
  sw() { return Math.abs(Math.sin(this.yaw)) > 0.5; }
  // an axis-aligned collider given in local coordinates
  coll(lx, lz, w, d, top) { const s = this.sw(); return addBox(this.wx(lx, lz), this.wz(lx, lz), s ? d : w, s ? w : d, B + top); }
  // a wall-shaped collider: along 'x' at z = c from p to q, or along 'z' at x = c
  wcoll(along, c, p, q, th, top) { return along === 'x' ? this.coll((p + q) / 2, c, q - p, th, top) : this.coll(c, (p + q) / 2, th, q - p, top); }
  nid() { return this.id + ':' + (this.n++); }
  // draw something in its own frame (x, z local, turned by rot), then come back
  at(x, z, rot, fn) { const g = this.g, wx = g.wx(x, z), wz = g.wz(x, z); g.frame(wx, B, wz, this.yaw + rot); fn(g); g.frame(this.x, B, this.z, this.yaw); }
  search(x, z, label, loot) { search(this.nid(), this.wx(x, z), this.wz(x, z), label, loot); }
  pick(k, x, y, z) { pickup(k, this.wx(x, z), B + y, this.wz(x, z), this.q() * 6.28, this.nid()); }
  tap(x, z) { addInteractable({ x: this.wx(x, z), z: this.wz(x, z), y: B, r: 1.1, label: () => G.hasWater?.() === false ? 'The tap is dry' : G.save.stats.thirst > 95 ? 'Fill a bottle at the tap' : 'Drink from the tap', action: tapAction }); }
  // the roof of this rectangle is cut away while you stand inside it; slab: the camera won't go into the roof from outside
  inside(x0, z0, x1, z1, roofTop, wallTop) {
    const a = [this.wx(x0, z0), this.wz(x0, z0)], b = [this.wx(x1, z1), this.wz(x1, z1)];
    const h = { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
    h.slab = addSlab((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, h.x1 - h.x0 + 0.8, h.z1 - h.z0 + 0.8, B + wallTop, B + roofTop);
    houses.push(h); return h;
  }
}

// One straight wall (local coordinates): along 'x' at z = c, or along 'z' at x = c, from a0 to a1, th thick, hh high.
// fA / fB: the look of the +z (+x) and -z (-x) faces at a position along the wall: [colour, layer].
// opens: [{ a, b, k: 'door' | 'win', sill, head, v: 'glass' | 'broken' | 'boarded' | 'curtain' }]. out: +1 if the A side is outdoors, -1 if B is, 0 inside.
export function wallRun(bd, along, c, a0, a1, th, hh, fA, fB, opens = [], cuts = [], out = 0, look = {}) {
  const g = bd.g, P = [...new Set([a0, a1, ...cuts.filter(v => v > a0 + 0.01 && v < a1 - 0.01), ...opens.flatMap(o => [o.a, o.b])])].sort((x, y) => x - y), solid = [];
  const put = (u, v, y, lu, lv, ly, col, lay, o) => along === 'x' ? g.box(u, y, c + v, lu, ly, lv, col, lay, o) : g.box(c + v, y, u, lv, ly, lu, col, lay, o);
  const piece = (p, q, y0, y1) => {
    if (q - p < 0.005 || y1 - y0 < 0.005) return; const m = (p + q) / 2, A = fA(m), Bf = fB(m);
    const f = along === 'x' ? { 4: A, 5: Bf, 2: WALLTOP, 3: WALLTOP } : { 0: A, 1: Bf, 2: WALLTOP, 3: WALLTOP };
    put(m, 0, (y0 + y1) / 2, q - p, th, y1 - y0, A[0], A[1], { f, skip: y0 < 0.01 ? NOBOT : 0 });
  };
  for (let i = 0; i < P.length - 1; i++) {
    const p = P[i], q = P[i + 1], m = (p + q) / 2, o = opens.find(o => m > o.a && m < o.b);
    if (!o) { piece(p, q, 0, hh); solid.push([p, q]); continue; }
    if (o.k === 'door') piece(p, q, o.head, hh); else { piece(p, q, 0, o.sill); piece(p, q, o.head, hh); }
  }
  const merged = []; for (const [p, q] of solid) { const l = merged[merged.length - 1]; if (l && Math.abs(l[1] - p) < 0.01) l[1] = q; else merged.push([p, q]); }
  for (const [p, q] of merged) bd.wcoll(along, c, p, q, th, hh);
  const s = out, tc = look.trim ?? TRIM;
  for (const o of opens) {
    const mid = (o.a + o.b) / 2, w = o.b - o.a;
    if (o.k === 'door') {
      if (s) {   // frame and a step outside
        for (const e of [o.a - 0.05, o.b + 0.05]) put(e, s * (th / 2 + 0.02), o.head / 2, 0.1, 0.05, o.head, tc, L.plas);
        put(mid, s * (th / 2 + 0.02), o.head + 0.05, w + 0.2, 0.05, 0.1, tc, L.plas);
        if (o.step !== false) put(mid, s * (th / 2 + 0.4), 0.07, w + 0.5, 0.8, 0.14, CONC, L.conc);
        // the door itself: one leaf, or two for a wide doorway. It opens inward; you can shut it behind you
        const leaves = w > 1.65 ? [[o.a, w / 2, 1], [o.b, w / 2, -1]] : [[o.a, w, 1]];
        const closedY = along === 'x' ? bd.yaw : bd.yaw - Math.PI / 2, inward = along === 'x' ? s * Math.PI / 2 : -s * Math.PI / 2;
        for (const [hu, lw, dir] of leaves) {
          const hx = along === 'x' ? bd.wx(hu, c) : bd.wx(c, hu), hz = along === 'x' ? bd.wz(hu, c) : bd.wz(c, hu);
          const cy = closedY + (dir < 0 ? Math.PI : 0);
          DOORS.push({ hx, hz, by: B, w: lw, closedY: cy, openY: cy + inward * dir, along: (along === 'x') !== bd.sw() ? 'x' : 'z', col: look.door ?? 0x6a4a3a, id: 'd' + Math.round(hx * 10) + '_' + Math.round(hz * 10),
            outY: along === 'x' ? bd.yaw + (s > 0 ? 0 : Math.PI) : bd.yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2) });
        }
      }
      continue;
    }
    const cl = bd.wcoll(along, c, o.a, o.b, th, hh);
    const ym = (o.sill + o.head) / 2, hgt = o.head - o.sill, ov = s * (th / 2 + 0.025);
    const wx = along === 'x' ? bd.wx(mid, c) : bd.wx(c, mid), wz = along === 'x' ? bd.wz(mid, c) : bd.wz(c, mid);
    if (s) windows.push({ x: wx, z: wz, y: B + ym, by: B, w, h: hgt, sill: o.sill, th, coll: cl, along: (along === 'x') !== bd.sw() ? 'x' : 'z',
      outY: along === 'x' ? bd.yaw + (s > 0 ? 0 : Math.PI) : bd.yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2), v: o.v, id: 'w' + Math.round(wx * 10) + '_' + Math.round(wz * 10) });
    if (!s) continue;
    for (const e of [o.a - 0.05, o.b + 0.05]) put(e, ov, ym, 0.1, 0.05, hgt + 0.1, tc, L.plas);
    put(mid, ov, o.head + 0.05, w + 0.2, 0.05, 0.1, tc, L.plas);
    put(mid, s * (th / 2 + 0.06), o.sill - 0.03, w + 0.24, 0.14, 0.06, tc, L.plas);
    if (o.v === 'broken') put(o.a + 0.18, 0, o.head - 0.22, 0.34, 0.02, 0.42, K(L.glass), L.glass, along === 'x' ? { rz: 0.5 } : { rx: 0.5 });   // a shard left in the frame
    if (o.v === 'glass' || o.v === 'curtain') { put(mid, s * 0.02, ym, 0.04, 0.03, hgt, tc, L.plas); if (hgt > 0.9) put(mid, s * 0.02, ym, w, 0.03, 0.04, tc, L.plas); }
    if (o.v === 'curtain') for (const e of [o.a + 0.22, o.b - 0.22]) put(e, -s * (th / 2 + 0.06), ym + 0.1, 0.46, 0.04, hgt + 0.3, look.curtain ?? 0x8a6a5a, L.carpet);
  }
}

/* ---------- Furniture: drawn in its own frame (front toward +z), returns its size and what it holds ---------- */
export const FURN = {
  sofa: (g, c) => { g.box(0, 0.22, 0.03, 2, 0.44, 0.84, c, L.carpet); g.box(0, 0.64, -0.33, 2, 0.5, 0.24, c, L.carpet); for (const x of [-0.92, 0.92]) g.box(x, 0.33, 0.03, 0.2, 0.62, 0.86, c, L.carpet);
    for (const x of [-0.45, 0.45]) g.box(x, 0.49, 0.06, 0.82, 0.12, 0.66, c, L.carpet); return { w: 2.04, d: 0.9, h: 0.6, search: ['Search the sofa', 'sofa'] }; },
  armchair: (g, c) => { g.box(0, 0.22, 0.03, 0.9, 0.44, 0.8, c, L.carpet); g.box(0, 0.62, -0.3, 0.9, 0.5, 0.22, c, L.carpet); for (const x of [-0.38, 0.38]) g.box(x, 0.33, 0.03, 0.16, 0.6, 0.82, c, L.carpet);
    return { w: 0.92, d: 0.86, h: 0.6 }; },
  coffee: g => { g.box(0, 0.4, 0, 1.1, 0.05, 0.6, WOODC, L.wood); for (const [x, z] of [[-0.48, -0.24], [0.48, -0.24], [-0.48, 0.24], [0.48, 0.24]]) g.box(x, 0.19, z, 0.06, 0.38, 0.06, WOODC, L.wood, { skip: NOBOT });
    return { w: 1.1, d: 0.6, h: 0.42, top: 0.43 }; },
  tv: g => { g.box(0, 0.25, 0, 1.3, 0.5, 0.45, WOODC, L.wood, { skip: NOBOT }); g.box(0, 0.82, -0.05, 0.95, 0.6, 0.14, 0x1a1a1c, L.conc); g.box(0, 0.82, 0.03, 0.86, 0.5, 0.01, 0x0c0e10, L.glass);
    return { w: 1.3, d: 0.45, h: 0.5, search: ['Search the TV cabinet', 'living'] }; },
  shelf: (g, c, q) => { g.box(0, 0.95, -0.15, 1.0, 1.9, 0.04, WOODC, L.wood); for (const x of [-0.48, 0.48]) g.box(x, 0.95, 0, 0.04, 1.9, 0.34, WOODC, L.wood);
    for (const y of [0.05, 0.5, 0.95, 1.4, 1.88]) g.box(0, y, 0, 0.92, 0.03, 0.34, WOODC, L.wood);
    for (const y of [0.07, 0.52, 0.97, 1.42]) for (let x = -0.42; x < 0.4;) { const bw = 0.04 + q() * 0.05, bh = 0.2 + q() * 0.14; if (q() < 0.8) g.box(x + bw / 2, y + bh / 2, 0, bw, bh, 0.22, [0x7a3a32, 0x3a4a6a, 0x5a6a3a, 0x8a7a5a, 0x2a2a2e][Math.floor(q() * 5)], L.plas); x += bw + 0.005; }
    return { w: 1.0, d: 0.36, h: 1.9, tall: true, search: ['Search the bookshelf', 'living'] }; },
  rug: (g, c) => { g.box(0, 0.075, 0, 2.3, 0.015, 1.6, c, L.carpet); return { w: 2.3, d: 1.6, h: 0, flat: true }; },
  table: (g, c, q) => { g.box(0, 0.75, 0, 1.4, 0.05, 0.85, WOODC, L.wood); for (const [x, z] of [[-0.62, -0.34], [0.62, -0.34], [-0.62, 0.34], [0.62, 0.34]]) g.box(x, 0.37, z, 0.06, 0.74, 0.06, WOODC, L.wood, { skip: NOBOT });
    for (const [x, z, r] of [[-0.35, 0.62, 0], [0.35, 0.62, 0], [-0.35, -0.62, Math.PI], [0.35, -0.62, Math.PI]]) {
      const dz = z + (q() - 0.5) * 0.2, k = r ? -1 : 1, tip = q() < 0.12;
      if (tip) { g.box(x, 0.24, dz + k * 0.2, 0.44, 0.04, 0.44, WOODC, L.wood, { rx: 1.4 * k }); continue; }   // knocked over
      g.box(x, 0.45, dz, 0.42, 0.04, 0.42, WOODC, L.wood); g.box(x, 0.7, dz + k * 0.2, 0.42, 0.5, 0.04, WOODC, L.wood);
      for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) g.box(x + a, 0.22, dz + b, 0.04, 0.44, 0.04, WOODC, L.wood, { skip: NOBOT }); }
    return { w: 1.4, d: 0.85, h: 0.76, top: 0.78, pad: 0.65 }; },
  counter: (g, c, q, len = 2.4) => { g.box(0, 0.44, 0, len, 0.88, 0.6, c, L.plas, { skip: NOBOT }); g.box(0, 0.9, 0.02, len + 0.04, 0.04, 0.64, 0xb8b0a0, L.tile);
    for (let x = -len / 2 + 0.3; x < len / 2; x += 0.6) g.box(x, 0.46, 0.305, 0.008, 0.7, 0.01, 0x3a3a3a, L.plas);
    g.box(len / 2 - 0.55, 0.905, 0.02, 0.6, 0.03, 0.42, 0x8a8e92, L.conc); g.box(len / 2 - 0.55, 1.05, -0.24, 0.04, 0.3, 0.04, 0xa8acb0, L.conc);   // sink and tap
    return { w: len, d: 0.62, h: 0.92, top: 0.93, search: ['Search the cupboards', 'cupboard'] }; },
  stove: g => { g.box(0, 0.45, 0, 0.76, 0.9, 0.64, 0xd8d4cc, L.plas, { skip: NOBOT }); g.box(0, 0.91, 0, 0.74, 0.02, 0.62, 0x1c1c1e, L.conc); g.box(0, 0.45, 0.325, 0.6, 0.36, 0.01, 0x1a1a1c, L.glass);
    g.box(0, 1.0, -0.3, 0.76, 0.18, 0.04, 0xd8d4cc, L.plas); return { w: 0.76, d: 0.66, h: 0.92, search: ['Check the oven', 'oven'] }; },
  fridge: (g, c) => { g.box(0, 0.9, 0, 0.82, 1.8, 0.72, c, L.plas, { skip: NOBOT }); g.box(0.3, 1.25, 0.37, 0.04, 0.5, 0.04, 0x9a9a9a, L.conc); g.box(0, 1.08, 0.362, 0.8, 0.01, 0.01, 0x6a6a6a, L.plas);
    return { w: 0.82, d: 0.74, h: 1.8, tall: true, search: ['Open the fridge', 'fridge'] }; },
  bed: (g, c, q, wide = 1.6) => { const fw = wide; g.box(0, 0.2, 0, fw + 0.06, 0.3, 2.06, WOODC, L.wood, { skip: NOBOT }); g.box(0, 0.45, 0.02, fw, 0.22, 1.98, 0xd8d2c4, L.carpet);
    g.box(0, 0.58, 0.28, fw + 0.04, 0.06, 1.4, c, L.carpet, { rz: (q() - 0.5) * 0.06 }); for (let k = 0; k < (fw > 1.2 ? 2 : 1); k++) g.box(fw > 1.2 ? (k - 0.5) * 0.7 : 0, 0.62, -0.78, 0.56, 0.14, 0.36, 0xe8e2d4, L.carpet);
    g.box(0, 0.6, -1.02, fw + 0.08, 1.0, 0.08, WOODC, L.wood); return { w: fw + 0.08, d: 2.08, h: 0.62, top: 0.62, search: ['Look under the bed', 'bed'] }; },
  wardrobe: g => { g.box(0, 1.0, 0, 1.2, 2.0, 0.6, WOODC, L.wood, { skip: NOBOT }); g.box(0, 1.0, 0.302, 0.01, 1.9, 0.01, 0x2a1a10, L.plas); for (const x of [-0.08, 0.08]) g.box(x, 1.05, 0.31, 0.02, 0.18, 0.03, 0xb0a070, L.conc);
    return { w: 1.2, d: 0.62, h: 2.0, tall: true, search: ['Search the wardrobe', 'wardrobe'] }; },
  dresser: (g, c, q) => { g.box(0, 0.42, 0, 1.1, 0.84, 0.5, WOODC, L.wood, { skip: NOBOT }); for (const y of [0.22, 0.48, 0.72]) g.box(0, y, 0.252, 1.0, 0.01, 0.01, 0x2a1a10, L.plas);
    if (q() < 0.5) g.box(0, 1.25, -0.24, 0.7, 0.8, 0.03, 0x9aa4ac, L.glass); return { w: 1.1, d: 0.5, h: 0.85, top: 0.86, search: ['Search the dresser', 'dresser'] }; },
  night: g => { g.box(0, 0.28, 0, 0.48, 0.56, 0.4, WOODC, L.wood, { skip: NOBOT }); g.box(0, 0.42, 0.202, 0.4, 0.01, 0.01, 0x2a1a10, L.plas);
    return { w: 0.48, d: 0.4, h: 0.56, top: 0.57, search: ['Search the nightstand', 'nightstand'] }; },
  tub: g => { g.box(0, 0.28, 0, 1.66, 0.56, 0.76, 0xe8e4dc, L.plas, { skip: NOBOT }); g.box(0, 0.5, 0, 1.46, 0.1, 0.56, 0xc8c4bc, L.plas); return { w: 1.66, d: 0.76, h: 0.56 }; },
  toilet: g => { g.box(0, 0.2, 0.08, 0.38, 0.4, 0.52, 0xe8e4dc, L.plas, { skip: NOBOT }); g.box(0, 0.6, -0.2, 0.44, 0.46, 0.2, 0xe8e4dc, L.plas); return { w: 0.46, d: 0.7, h: 0.5 }; },
  bsink: g => { g.box(0, 0.4, 0, 0.18, 0.8, 0.18, 0xe8e4dc, L.plas, { skip: NOBOT }); g.box(0, 0.84, 0.04, 0.56, 0.14, 0.44, 0xe8e4dc, L.plas);
    g.box(0, 1.55, -0.18, 0.5, 0.62, 0.12, 0xd8d4cc, L.plas); g.box(0, 1.55, -0.115, 0.44, 0.54, 0.01, 0xa4aeb4, L.glass);
    return { w: 0.56, d: 0.46, h: 0.9, top: 0.92, search: ['Open the medicine cabinet', 'medicine'] }; },
  desk: (g, c, q) => { g.box(0, 0.75, 0, 1.3, 0.04, 0.65, WOODC, L.wood); g.box(-0.42, 0.37, 0, 0.42, 0.74, 0.62, WOODC, L.wood, { skip: NOBOT }); g.box(0.62, 0.37, 0, 0.04, 0.74, 0.62, WOODC, L.wood, { skip: NOBOT });
    g.box(0.15, 0.46, 0.55, 0.44, 0.05, 0.42, 0x3a3a3e, L.conc); g.box(0.15, 0.75, 0.75, 0.44, 0.5, 0.05, 0x3a3a3e, L.conc);
    return { w: 1.3, d: 0.66, h: 0.77, top: 0.78, search: ['Search the desk', 'desk'] }; },
  toolshelf: (g, c, q) => { for (const [x, z] of [[-0.58, -0.2], [0.58, -0.2], [-0.58, 0.2], [0.58, 0.2]]) g.box(x, 0.95, z, 0.04, 1.9, 0.04, 0x5a5e60, L.metal);
    for (const y of [0.1, 0.65, 1.2, 1.75]) { g.box(0, y, 0, 1.2, 0.03, 0.44, 0x6a6e70, L.metal); for (let x = -0.5; x < 0.45; x += 0.3) if (q() < 0.6) g.box(x + 0.12, y + 0.14, (q() - 0.5) * 0.1, 0.24, 0.24, 0.3, [0x8a6a44, 0x4a5a6a, 0xa83228, 0x5a6a3a][Math.floor(q() * 4)], L.plas); }
    return { w: 1.2, d: 0.46, h: 1.9, tall: true, search: ['Search the shelves', 'tools'] }; },
  bench: (g, c, q) => { g.box(0, 0.88, 0, 1.8, 0.06, 0.7, WOODC, L.wood); for (const x of [-0.82, 0.82]) g.box(x, 0.43, 0, 0.08, 0.86, 0.66, WOODC, L.wood, { skip: NOBOT });
    g.box(0.6, 0.98, 0.25, 0.16, 0.14, 0.12, 0x4a5a4a, L.metal); g.box(0, 1.5, -0.34, 1.8, 1.0, 0.03, 0x8a7a5a, L.plank);
    return { w: 1.8, d: 0.72, h: 0.92, top: 0.92, search: ['Search the workbench', 'tools'] }; }
};

const DIMS = {}, MEASURE = new Geo();
// Put a room's furniture against its walls, keeping doorways clear and tall things away from windows.
export function furnish(bd, room, list) {
  const q = bd.q, inset = 0.16, X0 = room.x0 + inset, X1 = room.x1 - inset, Z0 = room.z0 + inset, Z1 = room.z1 - inset, placed = [];
  const clear = room.clear || [];   // rectangles in front of doorways
  const over = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const free = R => R[0] >= X0 - 0.01 && R[2] <= X1 + 0.01 && R[1] >= Z0 - 0.01 && R[3] <= Z1 + 0.01 && !placed.some(p => over(R, p)) && !clear.some(p => over(R, p));
  const out = [];
  for (const it of list) {
    const kind = it.k, f = FURN[kind], dk = kind + ':' + it.arg;
    const dims = DIMS[dk] || (DIMS[dk] = f(MEASURE, it.c ?? 0xffffff, rng(1), it.arg));   // measure each kind once
    const { w, d } = dims, pad = dims.pad || 0;
    let spot = null;
    const sides = (it.walls || 'nsew').split('').sort(() => q() - 0.5);
    if (it.centre) { const cx = (X0 + X1) / 2 + (q() - 0.5) * 0.4, cz = (Z0 + Z1) / 2 + (q() - 0.5) * 0.4, rot = X1 - X0 > Z1 - Z0 ? 0 : Math.PI / 2, s = rot ? [d, w] : [w, d];
      const R = [cx - s[0] / 2 - pad, cz - s[1] / 2 - pad, cx + s[0] / 2 + pad, cz + s[1] / 2 + pad];
      if (dims.flat || free(R)) spot = { x: cx, z: cz, rot, R }; }
    for (const sd of it.centre ? [] : sides) {
      const alongX = sd === 'n' || sd === 's', lo = alongX ? X0 + w / 2 : Z0 + w / 2, hi = alongX ? X1 - w / 2 : Z1 - w / 2; if (hi < lo) continue;
      const wins = (room.wins?.[sd] || []);
      const tries = []; for (let t = lo; t <= hi + 0.001; t += 0.2) tries.push(t); if (q() < 0.5) tries.reverse();
      for (const t of tries) {
        if (dims.tall && wins.some(([a, b]) => t + w / 2 > a - 0.1 && t - w / 2 < b + 0.1)) continue;
        let x, z, rot, R;
        if (sd === 'n') { x = t; z = Z0 + d / 2; rot = 0; R = [x - w / 2, Z0, x + w / 2, Z0 + d]; }
        else if (sd === 's') { x = t; z = Z1 - d / 2; rot = Math.PI; R = [x - w / 2, Z1 - d, x + w / 2, Z1]; }
        else if (sd === 'w') { z = t; x = X0 + d / 2; rot = Math.PI / 2; R = [X0, z - w / 2, X0 + d, z + w / 2]; }
        else { z = t; x = X1 - d / 2; rot = -Math.PI / 2; R = [X1 - d, z - w / 2, X1, z + w / 2]; }
        if (free(R)) { spot = { x, z, rot, R }; break; }
      }
      if (spot) break;
    }
    if (!spot) continue;
    if (!dims.flat) placed.push(spot.R);
    let res; bd.at(spot.x, spot.z, spot.rot, g => { res = f(g, it.c, q, it.arg); });
    const turned = Math.abs(Math.sin(spot.rot)) > 0.5;
    if (!dims.flat && res.h > 0.3) bd.coll(spot.x, spot.z, (turned ? res.d : res.w) - 0.1, (turned ? res.w : res.d) - 0.1, res.h);
    if (res.search) { const fx = spot.x + Math.sin(spot.rot) * (res.d / 2 + 0.3), fz = spot.z + Math.cos(spot.rot) * (res.d / 2 + 0.3); bd.search(fx, fz, res.search[0], res.search[1]); }
    if (kind === 'bed' || kind === 'tv') { const fx = spot.x + Math.sin(spot.rot) * (res.d / 2 + 0.3), fz = spot.z + Math.cos(spot.rot) * (res.d / 2 + 0.3), cx = Math.cos(spot.rot) * 0.55, cz = -Math.sin(spot.rot) * 0.55;
      const w = { x: bd.wx(fx + cx, fz + cz), z: bd.wz(fx + cx, fz + cz), bx: bd.wx(spot.x, spot.z), bz: bd.wz(spot.x, spot.z) };
      if (kind === 'bed') { beds.push(w); addInteractable({ x: w.bx, z: w.bz, y: B, r: 1.6, label: () => 'Sleep', action: () => G.sleepIn?.(w) }); }
      else { tvs.push(w); addInteractable({ x: w.x, z: w.z, y: B, r: 1.2, label: () => G.tvLabel?.() || 'Turn on the TV', action: () => G.watchTV?.(w) }); }
    }
    if (kind === 'bsink' || kind === 'counter') {   // a tap: water until the county's water goes off (decay.js)
      const sx = Math.cos(spot.rot) * (kind === 'counter' ? 0.6 : 0.35), sz = -Math.sin(spot.rot) * (kind === 'counter' ? 0.6 : 0.35);
      bd.tap(spot.x + Math.sin(spot.rot) * (res.d / 2 + 0.3) + sx, spot.z + Math.cos(spot.rot) * (res.d / 2 + 0.3) + sz);
    }
    out.push({ ...spot, res, k: kind });
  }
  return out;
}

export const pickV = q => { const r = q(); return r < 0.4 ? 'glass' : r < 0.58 ? 'broken' : r < 0.86 ? 'boarded' : 'curtain'; };
export const win = (q, c, w, sill = 0.9, head = 2.1) => ({ a: c - w / 2, b: c + w / 2, k: 'win', sill, head, v: pickV(q) });
export const door = (c, w = 1.5, head = 2.15, step) => ({ a: c - w / 2, b: c + w / 2, k: 'door', head, step });   // wide enough for people to find their way through
// a gable roof over x in [-W/2, W/2], z in [-D/2, D/2], ridge along x, walls hh high; rot: the ridge runs along z instead
export function gable(gr, W, D, hh, pitch, col, ext, ov = 0.45, og = 0.32, turn = false) {
  const t = Math.tan(pitch), Hr = hh + D / 2 * t, run = D / 2 + ov, Ls = run / Math.cos(pitch), RL = L.roof + (turn ? 32 : 0);
  for (const s of [1, -1]) {
    gr.box(0, hh + (D / 2 - run / 2) * t + 0.07 / Math.cos(pitch), s * run / 2, W + 2 * og, 0.12, Ls, col, RL, { rx: s * pitch, f: { 3: [0x6a6258, L.plank] } });
    gr.box(0, hh - ov * t - 0.06, s * (run - 0.02), W + 2 * og, 0.2, 0.05, TRIM, L.plas);   // fascia board
  }
  gr.box(0, Hr + 0.1, 0, W + 2 * og, 0.1, 0.24, col, RL);   // ridge cap
  for (const s of [1, -1]) {   // gable ends, both faces
    const x = s * W / 2, a = [x, hh, s * D / 2], b = [x, hh, -s * D / 2], c = [x, Hr, 0];
    gr.tri(a, b, c, ext[0], ext[1]); const xi = x - s * 0.12; gr.tri([xi, hh, -s * D / 2], [xi, hh, s * D / 2], [xi, Hr, 0], 0x8a8478, L.plank);
  }
  return Hr;
}

/* ---------- A house: living room and kitchen at the front, bedrooms and a bathroom at the back ---------- */
export function buildHouse(g, gr, lot) {
  const q = rng(lot.seed), { W, D, set, hx, drive } = lot.p, lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const c = local(lot, hx, -set - D / 2), bd = new Bld(g, gr, c.x, c.z, yaw, 'h' + lot.seed, q);
  const style = q() < 0.2 ? 'brick' : q() < 0.12 ? 'stucco' : 'siding', paint = SIDING[Math.floor(q() * SIDING.length)];
  const EXT = style === 'brick' ? [K(L.brick, 0.85 + q() * 0.35), L.brick] : [paint, style === 'stucco' ? L.plas : L.side];
  const roofC = ROOFC[Math.floor(q() * ROOFC.length)], pitch = 0.42 + q() * 0.18, trim = q() < 0.85 ? TRIM : 0x4a4038;
  // rooms
  const fd = D * (0.52 + q() * 0.08), zs = D / 2 - fd, ks = q() < 0.5 ? -1 : 1, kw = Math.min(W * 0.42, 3.3 + q() * 0.9), xk = ks > 0 ? W / 2 - kw : -W / 2 + kw;
  const living = { k: 'living', x0: ks > 0 ? -W / 2 : xk, x1: ks > 0 ? xk : W / 2, z0: zs, z1: D / 2 };
  const kitchen = { k: 'kitchen', x0: ks > 0 ? xk : -W / 2, x1: ks > 0 ? W / 2 : xk, z0: zs, z1: D / 2 };
  const backK = W >= 11 ? ['bed', 'bath', 'bed2'] : ['bed', 'bath']; if (q() < 0.5) backK.reverse();
  const rooms = [living, kitchen], bounds = []; let x = -W / 2;
  for (const k of backK) { const w = k === 'bath' ? 2.4 : (W - 2.4) / (backK.length - 1); rooms.push({ k, x0: x, x1: x + w, z0: -D / 2, z1: zs }); x += w; if (x < W / 2 - 0.1) bounds.push(x); }
  const carpet = q() < 0.6;
  for (const r of rooms) {
    r.wall = r.k === 'bath' ? TILEC[Math.floor(q() * TILEC.length)] : INWALL[Math.floor(q() * INWALL.length)]; r.wins = { n: [], s: [], e: [], w: [] };
    r.floor = r.k === 'kitchen' || r.k === 'bath' ? [TILEC[Math.floor(q() * TILEC.length)], L.tile] : (r.k === 'living' ? carpet : q() < 0.5) ? [CARPETC[Math.floor(q() * CARPETC.length)], L.carpet] : [K(L.woodf, 1.5), L.woodf];
    g.box((r.x0 + r.x1) / 2, 0.035, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.05, r.z1 - r.z0, r.floor[0], r.floor[1], { skip: NOBOT });
  }
  const roomAt = (x, z) => rooms.find(r => x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && z >= r.z0 - 0.01 && z <= r.z1 + 0.01) || living;
  const inF = (x, z) => { const r = roomAt(x, z); return [r.wall, r.k === 'bath' ? L.tile : L.plas]; }, ext = () => EXT;
  const clear = [], keep = (x0, z0, x1, z1) => clear.push([x0, z0, x1, z1]);
  const winsOn = (side, opens, along) => { for (const o of opens) if (o.k === 'win') for (const r of rooms) {
    const m = (o.a + o.b) / 2; if (along === 'x' ? m > r.x0 && m < r.x1 && (side === 's' ? r.z1 === D / 2 : r.z0 === -D / 2) : m > r.z0 && m < r.z1 && (side === 'w' ? r.x0 === -W / 2 : r.x1 === W / 2)) r.wins[side].push([o.a, o.b]); } };
  // front: the door into the living room, windows either side, the kitchen window
  const dc = Math.max(living.x0 + 1.0, Math.min(living.x1 - 1.0, (living.x0 + living.x1) / 2 + (q() - 0.5) * 0.6)), fo = [door(dc)];
  for (const [a, b] of [[living.x0 + 0.35, dc - 1.15], [dc + 1.15, living.x1 - 0.35]]) if (b - a > 1.3) fo.push(win(q, (a + b) / 2, Math.min(1.5, b - a - 0.2)));
  if (kitchen.x1 - kitchen.x0 > 1.9) fo.push(win(q, (kitchen.x0 + kitchen.x1) / 2, Math.min(1.2, kitchen.x1 - kitchen.x0 - 0.8), 1.05));
  keep(dc - 0.75, D / 2 - 1.3, dc + 0.75, D / 2);
  wallRun(bd, 'x', D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, H, ext, u => inF(u, D / 2 - 0.3), fo, [xk], 1, { trim }); winsOn('s', fo, 'x');
  // back: a window per bedroom, a small high one in the bathroom
  const bo = []; for (const r of rooms) if (r.z0 === -D / 2) { const m = (r.x0 + r.x1) / 2; bo.push(r.k === 'bath' ? win(q, m, 0.7, 1.5, 2.05) : win(q, m, Math.min(1.3, r.x1 - r.x0 - 0.8))); }
  wallRun(bd, 'x', -D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, H, u => inF(u, -D / 2 + 0.3), ext, bo, bounds, -1, { trim }); winsOn('n', bo, 'x');
  // sides: a back door from the kitchen, windows in the other rooms
  for (const s of [-1, 1]) {
    const so = [], fr = roomAt(s * (W / 2 - 0.3), (zs + D / 2) / 2), br = roomAt(s * (W / 2 - 0.3), (zs - D / 2) / 2);
    if (fr === kitchen) { const m = (zs + D / 2) / 2; so.push(door(m, 1.4)); keep(s > 0 ? W / 2 - 1.3 : -W / 2, m - 0.7, s > 0 ? W / 2 : -W / 2 + 1.3, m + 0.7); }
    else if (D / 2 - zs > 2) so.push(win(q, (zs + D / 2) / 2, 1.2));
    if (zs + D / 2 > 2.2 && br.k !== 'bath') so.push(win(q, (zs - D / 2) / 2, 1.2));
    wallRun(bd, 'z', s * W / 2, -D / 2 + TW / 2, D / 2 - TW / 2, TW, H, s > 0 ? ext : u => inF(-W / 2 + 0.3, u), s > 0 ? u => inF(W / 2 - 0.3, u) : ext, so, [zs], s, { trim });
    winsOn(s > 0 ? 'e' : 'w', so, 'z');
  }
  // inside walls: kitchen | living room, front rooms | back rooms (a doorway into each back room), between the back rooms
  const kg = (zs + D / 2) / 2;
  wallRun(bd, 'z', xk, zs + TI / 2, D / 2 - TW / 2, TI, H, u => inF(xk + 0.3, u), u => inF(xk - 0.3, u), [door(kg, 1.4, 2.15)]);
  keep(xk - 1.2, kg - 0.75, xk + 1.2, kg + 0.75);
  const go = [];
  for (const r of rooms) if (r.z1 === zs) {
    let m = (r.x0 + r.x1) / 2; if (Math.abs(m - xk) < 0.9) m = xk + (m < xk ? -0.9 : 0.9);
    m = Math.max(r.x0 + 0.8, Math.min(r.x1 - 0.8, m)); go.push(door(m, 1.4, 2.15)); keep(m - 0.7, zs - 1.2, m + 0.7, zs + 1.2);
  }
  wallRun(bd, 'x', zs, -W / 2 + TW / 2, W / 2 - TW / 2, TI, H, u => inF(u, zs + 0.3), u => inF(u, zs - 0.3), go, [xk, ...bounds]);
  for (const bx of bounds) wallRun(bd, 'z', bx, -D / 2 + TW / 2, zs - TI / 2, TI, H, u => inF(bx + 0.3, u), u => inF(bx - 0.3, u));
  // furniture and things lying around
  const fab = FABRIC[Math.floor(q() * FABRIC.length)], blank = FABRIC[Math.floor(q() * FABRIC.length)];
  for (const r of rooms) {
    r.clear = clear;
    const list = r.k === 'living' ? [{ k: 'rug', c: CARPETC[Math.floor(q() * CARPETC.length)], centre: true }, { k: 'sofa', c: fab }, { k: 'tv' }, { k: 'shelf' }, { k: 'armchair', c: fab }, { k: 'coffee', centre: true }]
      : r.k === 'kitchen' ? [{ k: 'counter', c: q() < 0.5 ? 0xe4ded2 : K(L.wood, 1.3), arg: Math.min(2.8, Math.max(r.x1 - r.x0, r.z1 - r.z0) - 1.3) }, { k: 'fridge', c: q() < 0.7 ? 0xe0dcd2 : 0xa8a49a }, { k: 'stove' }, { k: 'table', centre: true }]
      : r.k === 'bath' ? [{ k: 'tub', walls: 'nsew' }, { k: 'bsink' }, { k: 'toilet' }]
      : r.k === 'bed' ? [{ k: 'bed', c: blank, arg: 1.6 }, { k: 'night' }, { k: 'wardrobe' }, { k: 'dresser' }]
      : [{ k: 'bed', c: FABRIC[Math.floor(q() * FABRIC.length)], arg: 1.0 }, { k: 'desk' }, { k: 'wardrobe' }, { k: 'night' }];
    const got = furnish(bd, r, list);
    for (const f of got) {
      const t = f.res.top; if (!t || q() > { counter: 0.45, coffee: 0.2, night: 0.25, bsink: 0.35, dresser: 0.15, table: 0.25, desk: 0.15 }[f.k]) continue;
      const k = { counter: q() < 0.6 ? 'food' : 'water', coffee: q() < 0.5 ? 'ammo' : 'cloth', night: q() < 0.5 ? 'ammo' : 'meds', bsink: q() < 0.6 ? 'bandage' : 'meds', dresser: 'cloth', table: q() < 0.5 ? 'food' : 'water', desk: 'ammo' }[f.k];
      bd.pick(k, f.x + (q() - 0.5) * 0.3, t, f.z + (q() - 0.5) * 0.2);
    }
    if (q() < 0.12) bd.pick(['cloth', 'scrap', 'wood', 'food'][Math.floor(q() * 4)], r.x0 + 0.6 + q() * (r.x1 - r.x0 - 1.2), 0.06, r.z0 + 0.6 + q() * (r.z1 - r.z0 - 1.2));
  }
  // roof, porch, chimney
  const porch = q() < 0.45, pw = Math.min(living.x1 - living.x0 + 0.6, W - 0.4), px = Math.max(-W / 2 + pw / 2 + 0.2, Math.min(W / 2 - pw / 2 - 0.2, (living.x0 + living.x1) / 2));
  const Hr = gable(gr, W, D, H, pitch, roofC, EXT);
  if (porch) {
    g.box(px, 0.05, D / 2 + 0.95, pw, 0.1, 1.9, 0x8a7a66, L.plank, { skip: NOBOT });
    for (const s of [-1, 1]) { const ex = px + s * (pw / 2 - 0.12); g.box(ex, H / 2, D / 2 + 1.75, 0.14, H - 0.1, 0.14, trim, L.plas, { skip: NOBOT }); addCircle(bd.wx(ex, D / 2 + 1.75), bd.wz(ex, D / 2 + 1.75), 0.12); }
    gr.box(px, H - 0.22, D / 2 + 1.0, pw + 0.4, 0.1, 2.1, roofC, L.roof, { rx: 0.14 });
  }
  if (q() < 0.35) { const s = q() < 0.5 ? -1 : 1, cz = (q() - 0.5) * D * 0.4; g.box(s * (W / 2 + 0.33), (Hr + 0.7) / 2, cz, 0.62, Hr + 0.7, 0.7, K(L.brick, 0.8), L.brick, { skip: NOBOT }); bd.coll(s * (W / 2 + 0.33), cz, 0.62, 0.7, Hr); }
  bd.inside(-W / 2 - 0.55, -D / 2 - 0.55, W / 2 + 0.55, D / 2 + (porch ? 2.3 : 0.55), Hr + 0.3, H);
  // the yard
  const lc = local(lot, 0, 0), yb = new Bld(g, gr, lc.x, lc.z, yaw, 'y' + lot.seed, q), dx = hx + dc;
  g.box(dx, 0.045, -(set - (porch ? 1.9 : 0.8)) / 2, 1.1, 0.09, set - (porch ? 1.9 : 0.8), 0x8f8a80, L.conc, { skip: NOBOT });   // front walk
  const drx = drive * (lw / 2 - 1.9), drl = set + D * 0.85;
  if (drive) g.box(drx, 0.045, -drl / 2, 3.0, 0.09, drl, 0x8a857c, L.conc, { skip: NOBOT });
  if (q() < 0.75) { const mx = dx + (drive ? -drive : 1) * 1.3; g.box(mx, 0.55, -0.45, 0.08, 1.1, 0.08, 0x5a4a3a, L.wood, { skip: NOBOT }); g.box(mx, 1.15, -0.45, 0.22, 0.24, 0.46, [0x3a3a3e, 0x6a2a24, 0x2a3a5a][Math.floor(q() * 3)], L.metal); }
  if (q() < 0.32) {   // a picket fence along the front
    const fc = q() < 0.6 ? 0xd8d4c8 : 0x8a7a64, gaps = [[dx - 0.8, dx + 0.8]]; if (drive) gaps.push([drx - 1.7, drx + 1.7]);
    let runs = [[-lw / 2 + 0.15, lw / 2 - 0.15]]; for (const [a, b] of gaps) runs = runs.flatMap(([p, r2]) => r2 <= a || p >= b ? [[p, r2]] : [[p, a], [b, r2]]).filter(([p, r2]) => r2 - p > 0.4);
    for (const [p, r2] of runs) {
      for (const y of [0.32, 0.74]) g.box((p + r2) / 2, y, -0.38, r2 - p, 0.07, 0.04, fc, L.plank);
      for (let x2 = p + 0.08; x2 < r2 - 0.05; x2 += 0.21) g.box(x2, 0.47, -0.35, 0.085, 0.94, 0.02, fc, L.plank, { skip: 15 });
      yb.coll((p + r2) / 2, -0.37, r2 - p, 0.12, 1.0);
    }
  }
  const back = ld - set - D;
  if (q() < 0.45 && back > 3) {   // a board fence round the back yard
    const fc = [0x7a6a58, 0x6a5e50, 0x8a7a66][Math.floor(q() * 3)], bz = -ld + 0.1, z0 = -set - D + 1;
    const board = (along, c2, a, b) => { if (b - a < 0.3) return; const m = (a + b) / 2;
      if (along === 'x') { g.box(m, 0.65, c2, b - a, 1.3, 0.06, fc, L.plank, { skip: NOBOT }); yb.coll(m, c2, b - a, 0.12, 1.3); for (let t = a; t <= b; t += 2.4) g.box(t, 0.7, c2, 0.1, 1.4, 0.1, fc, L.plank, { skip: NOBOT }); }
      else { g.box(c2, 0.65, m, 0.06, 1.3, b - a, fc, L.plank, { skip: NOBOT }); yb.coll(c2, m, 0.12, b - a, 1.3); for (let t = a; t <= b; t += 2.4) g.box(c2, 0.7, t, 0.1, 1.4, 0.1, fc, L.plank, { skip: NOBOT }); } };
    board('z', -lw / 2 + 0.08, bz, z0);
    if (lot.face > 0) { const gx = (q() - 0.5) * (lw - 4); board('x', bz, -lw / 2, gx - 0.65); board('x', bz, gx + 0.65, lw / 2); }
  }
  if (back > 4.2 && q() < 0.38) buildShed(g, gr, local(lot, (drive ? -drive : (q() < 0.5 ? -1 : 1)) * (lw / 2 - 1.9), -ld + 1.6), yaw, 'sh' + lot.seed, q);
  else if (back > 3 && q() < 0.2) yb.pick(q() < 0.6 ? 'wood' : 'scrap', (q() - 0.5) * (lw - 4), 0.02, -ld + 1.5);
  // a car on the driveway, bins by the street
  if (drive && q() < 0.45) { const cz = -2.7 - q() * Math.max(0, set - 3), w = local(lot, drx, cz); car(w.x, w.z, yaw + (q() - 0.5) * 0.08, q); const t = local(lot, drx, cz + 2.7); search('tr' + lot.seed, t.x, t.z, 'Search the car trunk', 'trunk'); }
  if (!LOW_GFX && q() < 0.4) { const w = local(lot, drive ? drx + drive * 1.9 : dx + 1.4, -0.9); addSpot('metal_trash_can', w.x, w.z, yaw + q(), 1); addCircle(w.x, w.z, 0.35); }
  if (!LOW_GFX && q() < 0.18) { const w = local(lot, (q() - 0.5) * (lw - 3), -set * 0.5); addSpot(q() < 0.5 ? 'old_tyre' : 'barrel_03', w.x, w.z, q() * 6.3, 1, q() < 0.5 ? { tilt: 1.57 } : {}); }
}

// a garden shed: corrugated metal, a door toward the house, shelves of tools inside
export function buildShed(g, gr, c, yaw, id, q) {
  const bd = new Bld(g, gr, c.x, c.z, yaw, id, q), W = 2.8, D = 2.2, h = 2.25, col = [0x7a8478, 0x8a8a84, 0x8a6a54][Math.floor(q() * 3)], E = () => [col, L.metal], I = () => [0x8a8678, L.plank];
  g.box(0, 0.04, 0, W, 0.08, D, 0x8a857c, L.conc, { skip: NOBOT });
  wallRun(bd, 'x', D / 2, -W / 2 - 0.05, W / 2 + 0.05, 0.08, h, E, I, [door(0.3, 1.4, 1.95, false)], [], 1, { trim: 0x5a5a56 });
  wallRun(bd, 'x', -D / 2, -W / 2 - 0.05, W / 2 + 0.05, 0.08, h - 0.25, I, E, [], [], -1);
  for (const s of [-1, 1]) wallRun(bd, 'z', s * W / 2, -D / 2 + 0.04, D / 2 - 0.04, 0.08, h - 0.12, s > 0 ? E : I, s > 0 ? I : E, [], [], s);
  gr.box(0, h - 0.05, 0, W + 0.4, 0.06, D + 0.5, col, L.metal, { rx: -0.11 });
  furnish(bd, { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, wins: {}, clear: [[-0.4, 0.3, 1.0, 1.2]] }, [{ k: 'toolshelf', walls: 'n' }]);
  if (q() < 0.3) bd.pick(q() < 0.5 ? 'fuel' : 'scrap', -0.9, 0.06, 0.5);
  bd.inside(-W / 2 - 0.3, -D / 2 - 0.3, W / 2 + 0.3, D / 2 + 0.3, h + 0.3, h - 0.3);
}

// cars: a real covered car on PC, a box car on low graphics
const CARC = [0x7a2020, 0x204a7a, 0x777777, 0x2f5a2f, 0xb08a20, 0x222222, 0xe8e4e0, 0x5a4a3a];
let LOWCARS = null;
export function car(x, z, a, q, burnt = false) {
  const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
  addBox(x, z, 1.85 * ca + 4.4 * sa, 1.85 * sa + 4.4 * ca, B + 1.5);
  if (!LOW_GFX) return addSpot('covered_car', x, z, a, 1, { y: B - heightAt(x, z), roll: (q() - 0.5) * (burnt ? 0.12 : 0.05) });   // PC: abandoned in the road, still under its cover
  const g = LOWCARS || (LOWCARS = new Geo()), c = burnt ? 0x2e2622 : CARC[Math.floor(q() * CARC.length)];
  g.frame(x, B, z, a);
  g.box(0, 0.72, 0, 1.8, 0.62, 4.3, c, L.metal, { skip: NOBOT }); g.box(0, 1.3, -0.2, 1.62, 0.56, 2.1, burnt ? 0x1a1614 : 0x2a3036, burnt ? L.metal : L.glass, { skip: NOBOT });
  for (const [wx, wz] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) g.box(wx, 0.34, wz, 0.24, 0.68, 0.68, 0x141414, L.conc);
}

/* ---------- Shops on Main Street (and the gas station, diner and motel on Route 4) ---------- */
const SHOPS = { grocery: 'FOOD MART', pharmacy: 'PHARMACY', hardware: 'HARDWARE', diner: 'DINER', bar: 'BAR', clothing: 'CLOTHING', laundry: 'LAUNDROMAT',
  books: 'BOOKS', bank: 'BANK', post: 'POST OFFICE', barber: 'BARBER', pawn: 'PAWN', bakery: 'BAKERY', video: 'VIDEO', gas: 'GAS & GO', motel: 'MOTEL' };
const SHOPLOOT = { grocery: 'grocery', pharmacy: 'pharmacy', hardware: 'hardware', diner: 'diner', bar: 'bar', clothing: 'clothes', bakery: 'grocery', pawn: 'pawn', gas: 'gas', bank: 'shop' };
export const SIGNS = [];   // { x, y, z, w, h, yaw, text, bg } — one mesh with a lettering texture
FURN.gondola = (g, c, q, len = 3) => {   // a free-standing shop shelf, stocked on both sides
  g.box(0, 0.08, 0, len, 0.16, 0.9, 0x5a5e60, L.metal, { skip: NOBOT }); g.box(0, 0.85, 0, len, 1.5, 0.05, 0x8a8e90, L.metal);
  for (const y of [0.55, 1.0, 1.45]) { g.box(0, y, 0, len, 0.03, 0.86, 0x9a9ea0, L.metal); for (const s of [-1, 1]) for (let x = -len / 2 + 0.1; x < len / 2 - 0.1;) { const w = 0.12 + q() * 0.22;
    if (q() < 0.55) g.box(x + w / 2, y + 0.12, s * 0.22, w, 0.2 + q() * 0.06, 0.3, c ?? [0xb83a32, 0x3a6a9a, 0xd8b040, 0x4a8a4a, 0xe8e4dc][Math.floor(q() * 5)], L.plas); x += w + 0.03; } }
  return { w: len, d: 0.9, h: 1.55, tall: true };
};
FURN.till = g => { g.box(0, 0.5, 0, 1.8, 1.0, 0.7, 0x8a6a4a, L.wood, { skip: NOBOT }); g.box(0, 1.02, 0, 1.86, 0.04, 0.76, 0x5a5a5a, L.conc); g.box(0.4, 1.15, -0.05, 0.4, 0.22, 0.36, 0x2a2a2c, L.metal);
  return { w: 1.8, d: 0.7, h: 1.05, top: 1.05, search: ['Check the till', 'register'] }; };
FURN.booth = (g, c) => { g.box(0, 0.74, 0, 1.0, 0.05, 0.7, 0xd8d4c8, L.plas); g.box(0, 0.37, 0, 0.1, 0.74, 0.1, 0x9a9a9a, L.metal);
  for (const s of [-1, 1]) { g.box(0, 0.24, s * 0.72, 1.1, 0.46, 0.5, c, L.carpet, { skip: NOBOT }); g.box(0, 0.7, s * 0.95, 1.1, 0.6, 0.12, c, L.carpet); }
  return { w: 1.1, d: 2.0, h: 0.8, top: 0.77 }; };
FURN.rack = (g, c, q) => { g.box(0, 1.5, 0, 1.6, 0.04, 0.04, 0x9a9a9a, L.metal); for (const x of [-0.78, 0.78]) g.box(x, 0.75, 0, 0.05, 1.5, 0.5, 0x9a9a9a, L.metal);
  for (let x = -0.7; x < 0.7; x += 0.12) g.box(x, 1.05, 0, 0.04, 0.8, 0.45, FABRIC[Math.floor(q() * FABRIC.length)], L.carpet);
  return { w: 1.6, d: 0.55, h: 1.6, tall: true, search: ['Search the clothes rack', 'clothes'] }; };
FURN.washer = g => { g.box(0, 0.5, 0, 0.68, 1.0, 0.66, 0xe4e0d8, L.plas, { skip: NOBOT }); g.box(0, 0.55, 0.335, 0.4, 0.4, 0.01, 0x2a3036, L.glass); return { w: 0.7, d: 0.68, h: 1.0 }; };
FURN.crates = (g, c, q) => { for (let k = 0; k < 3; k++) g.box((k - 1) * 0.62 + (q() - 0.5) * 0.06, 0.3, (q() - 0.5) * 0.1, 0.58, 0.6, 0.6, 0x8a6a40, L.plank, { skip: NOBOT, ry: (q() - 0.5) * 0.2 });
  g.box(-0.31, 0.9, 0, 0.58, 0.6, 0.58, 0x9a7a50, L.plank, { ry: q() * 0.3 }); return { w: 1.9, d: 0.66, h: 1.2, search: ['Search the crates', 'storage'] }; };
FURN.barc = g => { g.box(0, 0.52, 0, 3.6, 1.04, 0.6, 0x5a3a24, L.wood, { skip: NOBOT }); g.box(0, 1.06, 0.05, 3.7, 0.05, 0.75, 0x3a2416, L.wood);
  return { w: 3.6, d: 0.7, h: 1.06, top: 1.08, search: ['Search behind the bar', 'bar'] }; };

export function buildShop(g, gr, lot, type, opt = {}) {
  const q = rng(lot.seed), lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const W = opt.W || lw - 0.8, D = opt.D || Math.min(15, ld - 4), set = opt.set ?? 1.2, Hs = 3.9, ox = opt.ox || 0;
  const c = local(lot, ox, -set - D / 2), bd = new Bld(g, gr, c.x, c.z, yaw, 's' + lot.seed, q);
  const brick = type !== 'diner' && q() < 0.6, EXT = brick ? [K(L.brick, 0.75 + q() * 0.4), L.brick] : [type === 'diner' ? 0xb8ccc4 : SIDING[Math.floor(q() * SIDING.length)], L.plas];
  const inner = [INWALL[Math.floor(q() * INWALL.length)], L.plas], back = -D / 2 + 3.4, loot = SHOPLOOT[type] || 'shop';
  const floorC = [TILEC[Math.floor(q() * TILEC.length)], L.tile];
  g.box(0, 0.035, (back + D / 2) / 2, W, 0.05, D / 2 - back, floorC[0], floorC[1], { skip: NOBOT });
  g.box(0, 0.035, (back - D / 2) / 2, W, 0.05, back + D / 2, 0x8a857c, L.conc, { skip: NOBOT });
  const iF = () => inner, ext = () => EXT, dc = (q() - 0.5) * Math.max(0, W - 6) * 0.6;
  const fo = [door(dc, 1.8, 2.4)];
  for (const [a, b] of [[-W / 2 + 0.5, dc - 1.2], [dc + 1.2, W / 2 - 0.5]]) if (b - a > 1) fo.push({ a, b, k: 'win', sill: 0.45, head: 2.75, v: q() < 0.55 ? 'glass' : q() < 0.5 ? 'broken' : 'boarded' });
  wallRun(bd, 'x', D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hs, ext, iF, fo, [], 1, { trim: 0x3a3632 });
  const bx = (q() - 0.5) * (W - 3);
  wallRun(bd, 'x', -D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hs, iF, ext, [door(bx, 1.1, 2.15)], [], -1);
  for (const s of [-1, 1]) wallRun(bd, 'z', s * W / 2, -D / 2 + TW / 2, D / 2 - TW / 2, TW, Hs, s > 0 ? ext : iF, s > 0 ? iF : ext, opt.sideWin ? [win(q, D / 4, 1.4)] : [], [], s);
  const sd = (q() - 0.5) * (W - 3);
  wallRun(bd, 'x', back, -W / 2 + TW / 2, W / 2 - TW / 2, TI, Hs, iF, iF, [door(sd, 1.3, 2.3)]);
  // flat roof behind a parapet; a sign over the windows; sometimes an awning
  gr.box(0, Hs + 0.12, 0, W + 0.3, 0.24, D + 0.3, 0x5e5a56, L.conc);
  g.box(0, Hs + 0.7, D / 2 + 0.02, W + 0.3, 1.4, 0.26, EXT[0], EXT[1], { skip: NOBOT });
  for (const s of [-1, 1]) g.box(s * (W / 2 + 0.02), Hs + 0.3, 0, 0.26, 0.6, D + 0.3, EXT[0], EXT[1], { skip: NOBOT });
  g.box(0, Hs + 0.3, -D / 2 - 0.02, W + 0.3, 0.6, 0.26, EXT[0], EXT[1], { skip: NOBOT });
  const bg = [0x2a3a5a, 0x5a2a24, 0x2a4a3a, 0x3a3a3e, 0xd8d0b8][Math.floor(q() * 5)];
  const sw = Math.min(W - 1, 2 + SHOPS[type].length * 0.42), sp = local(lot, ox, -set + 0.16);
  SIGNS.push({ x: sp.x, y: B + Hs - 0.25, z: sp.z, w: sw, h: 0.75, yaw, text: SHOPS[type], bg });
  if (q() < 0.45) g.box(0, 2.95, D / 2 + 0.8, W - 0.4, 0.05, 1.6, [0x6a2a24, 0x2a4a3a, 0x3a4a6a, 0x8a6a2a][Math.floor(q() * 4)], L.carpet, { rx: 0.26 });
  // inside
  const room = { x0: -W / 2, x1: W / 2, z0: back, z1: D / 2, wins: { s: fo.filter(o => o.k === 'win').map(o => [o.a, o.b]), n: [], e: [], w: [] },
    clear: [[dc - 1.2, D / 2 - 2.2, dc + 1.2, D / 2], [sd - 0.9, back, sd + 0.9, back + 1.4]] };
  const store = { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: back, wins: {}, clear: [[bx - 0.8, -D / 2, bx + 0.8, -D / 2 + 1.3], [sd - 0.9, back - 1.4, sd + 0.9, back]] };
  const label = { grocery: 'Search the shelves', pharmacy: 'Search the pharmacy shelves', hardware: 'Search the hardware shelves', books: 'Search the shelves', video: 'Search the shelves', pawn: 'Search the display', bakery: 'Search the shelves', gas: 'Search the shelves' }[type];
  if (label) {   // aisles of shelves
    for (let x = -W / 2 + 1.7; x <= W / 2 - 1.7; x += 2.5) {
      const len = Math.min(4.2, D / 2 - back - 3.6); if (len < 1.5) break;
      const zz = back + 1.3 + len / 2; if (Math.abs(x - dc) < 1.6 && zz + len / 2 > D / 2 - 2.4) continue;
      bd.at(x, zz, Math.PI / 2, gg => FURN.gondola(gg, null, q, len)); bd.coll(x, zz, 0.9, len, 1.55);
      bd.search(x + 0.8, zz, label, loot); if (q() < 0.4) bd.pick(type === 'pharmacy' ? (q() < 0.5 ? 'meds' : 'bandage') : type === 'hardware' ? 'scrap' : q() < 0.6 ? 'food' : 'water', x + 0.75, 0.06, zz + (q() - 0.5) * len);
    }
    furnish(bd, room, [{ k: 'till', walls: 'ew' }]);
  } else if (type === 'diner') {
    furnish(bd, room, [{ k: 'booth', c: 0x8a2a2a, walls: 'ew' }, { k: 'booth', c: 0x8a2a2a, walls: 'ew' }, { k: 'booth', c: 0x8a2a2a, walls: 'ew' }, { k: 'till', walls: 'n' }, { k: 'booth', c: 0x8a2a2a, walls: 'ew' }]);
    furnish(bd, store, [{ k: 'stove', walls: 'n' }, { k: 'fridge', c: 0xc8ccd0, walls: 'n' }, { k: 'counter', c: 0xb8bcc0, arg: 2.2, walls: 'nsew' }]);
  } else if (type === 'bar') {
    furnish(bd, room, [{ k: 'barc', walls: 'ew' }, { k: 'table', centre: true }, { k: 'shelf', walls: 'nsew' }]);
  } else if (type === 'clothing') {
    furnish(bd, room, [{ k: 'rack' }, { k: 'rack' }, { k: 'rack' }, { k: 'till', walls: 'ew' }, { k: 'rack' }]);
  } else if (type === 'laundry') {
    furnish(bd, room, Array.from({ length: 8 }, () => ({ k: 'washer', walls: 'ewn' })).concat([{ k: 'till', walls: 'n' }]));
  } else {
    furnish(bd, room, [{ k: 'till', walls: 'ewn' }, { k: 'desk', walls: 'nsew' }, { k: 'shelf', walls: 'nsew' }, { k: 'desk', walls: 'nsew' }]);
  }
  furnish(bd, store, [{ k: 'toolshelf', walls: 'nsew' }, { k: 'crates', walls: 'nsew' }, { k: 'toolshelf', walls: 'nsew' }]);
  if (q() < 0.3) bd.pick(['wood', 'scrap', 'fuel', 'cloth'][Math.floor(q() * 4)], (q() - 0.5) * (W - 2), 0.06, (back - D / 2) / 2);
  bd.inside(-W / 2 - 0.4, -D / 2 - 0.4, W / 2 + 0.4, D / 2 + 0.4, Hs + 1.5, Hs);
  return bd;
}

/* ---------- Route 4: a gas station, a motel ---------- */
function buildGas(g, gr, lot) {
  const q = rng(lot.seed + 1), lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const lc = local(lot, 0, 0), yb = new Bld(g, gr, lc.x, lc.z, yaw, 'gs' + lot.seed, q);
  g.box(0, 0.05, -ld / 2, lw - 0.4, 0.1, ld - 0.4, K(L.asph, 1.15), L.asph, { skip: NOBOT });
  const cz = -5.5, cw = Math.min(lw - 6, 16);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { g.box(s * (cw / 2 - 0.5), 2.3, cz + t * 2.6, 0.35, 4.6, 0.35, 0xd8d4c8, L.plas, { skip: NOBOT }); yb.coll(s * (cw / 2 - 0.5), cz + t * 2.6, 0.4, 0.4, 4.6); }
  g.box(0, 4.75, cz, cw, 0.5, 7.4, 0xd8d4c8, L.plas); g.box(0, 4.75, cz + 3.71, cw, 0.48, 0.02, 0xb83a32, L.plas); g.box(0, 4.75, cz - 3.71, cw, 0.48, 0.02, 0xb83a32, L.plas);
  for (const s of [-1, 1]) { const px = s * cw / 4; g.box(px, 0.12, cz, 1.2, 0.24, 3.6, 0x9a958c, L.conc);
    for (const t of [-1, 1]) { g.box(px, 0.95, cz + t * 0.9, 0.7, 1.5, 0.5, 0xc8c4bc, L.plas); g.box(px, 1.35, cz + t * 0.9 + t * 0.255, 0.5, 0.4, 0.01, 0x1a2a2a, L.glass); }
    yb.coll(px, cz, 1.2, 3.6, 1.7); }
  SIGNS.push({ ...local(lot, 0, cz + 3.73), y: B + 4.75, w: 4.4, h: 0.42, yaw, text: 'GAS & GO', bg: 0xb83a32 });
  if (q() < 0.7) { const w = local(lot, (q() - 0.5) * cw * 0.5, cz + (q() - 0.5) * 2); car(w.x, w.z, yaw + Math.PI / 2 + (q() - 0.5) * 0.4, q); }
  buildShop(g, gr, { ...lot, seed: lot.seed + 7 }, 'gas', { W: Math.min(12, lw - 8), D: 8, set: ld - 9.5, ox: (lw / 2 - 7) * (q() < 0.5 ? -1 : 1) * 0.5 });
}
function buildMotel(g, gr, lot) {
  const q = rng(lot.seed), lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const lc = local(lot, 0, 0); new Bld(g, gr, lc.x, lc.z, yaw, 'mp' + lot.seed, q);
  g.box(0, 0.05, -ld * 0.3, lw - 0.6, 0.1, ld * 0.6, K(L.asph, 1.1), L.asph, { skip: NOBOT });
  const n = Math.floor((lw - 2) / 4.2), RW = 4.2, D = 6.5, z0 = -ld + D / 2 + 0.8, ext = [SIDING[Math.floor(q() * SIDING.length)], L.side];
  for (let i = 0; i < n; i++) {
    const x = -(n * RW) / 2 + RW / 2 + i * RW, c = local(lot, x, z0), bd = new Bld(g, gr, c.x, c.z, yaw, 'mo' + lot.seed + '_' + i, q);
    g.box(0, 0.035, 0, RW, 0.05, D, CARPETC[Math.floor(q() * CARPETC.length)], L.carpet, { skip: NOBOT });
    const E = () => ext, I = () => [0xc8bca4, L.plas], dx = -RW / 2 + 0.9;
    wallRun(bd, 'x', D / 2, -RW / 2 - TW / 2, RW / 2 + TW / 2, TW, H, E, I, [door(dx, 1.1), win(q, 0.8, 1.4)], [], 1);
    wallRun(bd, 'x', -D / 2, -RW / 2 - TW / 2, RW / 2 + TW / 2, TW, H, I, E, [], [], -1);
    for (const s of [-1, 1]) {   // rooms share their side walls: each draws its east one, the first also its west one
      if (s < 0 && i > 0) continue; const outer = s < 0 || i === n - 1;
      wallRun(bd, 'z', s * RW / 2, -D / 2 + TW / 2, D / 2 - TW / 2, TW, H, s > 0 ? (outer ? E : I) : I, s > 0 ? I : E, [], [], outer ? s : 0);
    }
    furnish(bd, { x0: -RW / 2, x1: RW / 2, z0: -D / 2, z1: D / 2, wins: {}, clear: [[dx - 0.7, D / 2 - 1.3, dx + 0.7, D / 2]] }, [{ k: 'bed', c: 0x6a5a48, arg: 1.5, walls: 'n' }, { k: 'night', walls: 'n' }, { k: 'tv', walls: 'ew' }]);
    gr.box(0, H + 0.1, 0, RW + 0.02, 0.2, D + 0.4, 0x5a5652, L.conc);
    g.box(0, H - 0.1, D / 2 + 1.0, RW + 0.02, 0.1, 2.0, 0x8a8478, L.plank);   // walkway roof
    if (q() < 0.2) bd.pick(['food', 'water', 'cloth', 'ammo'][Math.floor(q() * 4)], 1.0, 0.06, 0.5);
    bd.inside(-RW / 2 - 0.1, -D / 2 - 0.2, RW / 2 + 0.1, D / 2 + 0.2, H + 0.4, H);
  }
  SIGNS.push({ ...local(lot, lw / 2 - 2.5, -0.6), y: B + 4.2, w: 3.2, h: 0.9, yaw, text: 'MOTEL', bg: 0x2a4a5a });
  g.box(lw / 2 - 2.5, 1.9, -0.6, 0.2, 3.8, 0.2, 0x5a5a5a, L.metal);
  for (let k = 0; k < 2; k++) if (q() < 0.6) { const w = local(lot, (q() - 0.5) * (lw - 8), -ld * 0.3); car(w.x, w.z, yaw + (q() - 0.5) * 0.3, q); }
}

/* ---------- The church, the park, the cemetery, the warehouses ---------- */
FURN.pew = g => { g.box(0, 0.44, 0, 3.0, 0.06, 0.42, K(L.wood, 1.2), L.wood); g.box(0, 0.8, -0.2, 3.0, 0.7, 0.06, K(L.wood, 1.2), L.wood);
  for (const x of [-1.45, 1.45]) g.box(x, 0.45, 0, 0.08, 0.9, 0.5, K(L.wood, 1.1), L.wood, { skip: NOBOT }); return { w: 3.0, d: 0.5, h: 0.9 }; };
function buildChurch(g, gr, lot) {
  const q = rng(lot.seed), lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const W = 11, D = Math.min(18, ld - 8), Hc = 5.2, set = 5.5;
  const c = local(lot, 0, -set - D / 2), bd = new Bld(g, gr, c.x, c.z, yaw, 'ch' + lot.seed, q);
  const EXT = [0xd8d2c4, L.side], E = () => EXT, I = () => [0xd8ccb0, L.plas];
  g.box(0, 0.035, 0, W, 0.05, D, K(L.woodf, 1.4), L.woodf, { skip: NOBOT });
  wallRun(bd, 'x', D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hc, E, I, [door(0, 2.0, 2.8)], [], 1);
  wallRun(bd, 'x', -D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hc, I, E, [door(W / 2 - 1.5, 1.1, 2.15)], [], -1);
  for (const s of [-1, 1]) { const o = []; for (let z = -D / 2 + 2.5; z < D / 2 - 2; z += 3.2) o.push({ a: z - 0.45, b: z + 0.45, k: 'win', sill: 1.5, head: 4.2, v: q() < 0.6 ? 'glass' : 'broken' });
    wallRun(bd, 'z', s * W / 2, -D / 2 + TW / 2, D / 2 - TW / 2, TW, Hc, s > 0 ? E : I, s > 0 ? I : E, o, [], s); }
  for (let z = -D / 2 + 4.2; z < D / 2 - 2.5; z += 1.25) for (const s of [-1, 1]) { bd.at(s * 2.6, z, 0, gg => FURN.pew(gg)); bd.coll(s * 2.6, z, 3.0, 0.45, 0.9); }
  g.box(0, 0.5, -D / 2 + 2.0, 2.2, 1.0, 0.9, 0xe4dcc8, L.plas, { skip: NOBOT }); bd.coll(0, -D / 2 + 2.0, 2.2, 0.9, 1.0);
  bd.search(0, -D / 2 + 3.0, 'Search the altar', 'church');
  furnish(bd, { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: -D / 2 + 3, wins: {}, clear: [[-1.5, -D / 2, 1.5, -D / 2 + 3], [W / 2 - 2.4, -D / 2, W / 2, -D / 2 + 1.5]] }, [{ k: 'wardrobe', walls: 'nw' }]);
  gr.frame(c.x, B, c.z, yaw + Math.PI / 2); const Hr = gable(gr, D, W, Hc, 0.78, 0x3e3a38, EXT, 0.45, 0.32, true); gr.frame(c.x, B, c.z, yaw);
  // the steeple stands in front of the door: you walk in through its base. The tallest thing in town now.
  const TH = 13, tz = D / 2 + 1.7, SW = [EXT[0], EXT[1]];
  for (const sx of [-1, 1]) { g.box(sx * 1.7, Hc / 2, tz, 0.3, Hc, 3.4, SW[0], SW[1], { skip: NOBOT }); gr.box(sx * 1.7, (Hc + TH) / 2, tz, 0.3, TH - Hc, 3.4, SW[0], SW[1]); bd.coll(sx * 1.7, tz, 0.3, 3.4, TH);
    g.box(sx * 1.35, Hc / 2, D / 2 + 3.4, 0.7, Hc, 0.3, SW[0], SW[1], { skip: NOBOT }); bd.coll(sx * 1.35, D / 2 + 3.4, 0.7, 0.3, TH); }
  g.box(0, (2.8 + Hc) / 2, D / 2 + 3.4, 2.0, Hc - 2.8, 0.3, SW[0], SW[1]); gr.box(0, (Hc + TH) / 2, D / 2 + 3.4, 3.7, TH - Hc, 0.3, SW[0], SW[1]);
  gr.box(0, (Hr + TH) / 2, D / 2 + 0.15, 3.7, TH - Hr, 0.3, SW[0], SW[1]);
  g.box(0, 0.035, tz, 3.1, 0.05, 3.4, K(L.woodf, 1.4), L.woodf, { skip: NOBOT });
  for (const [ox, oz, w, d] of [[0, D / 2 + 3.57, 1.1, 0.05], [1.87, tz, 0.05, 1.1], [-1.87, tz, 0.05, 1.1]]) gr.box(ox, TH - 1.7, oz, w, 1.7, d, 0x14161a, L.glass);
  const sy = TH + 0.1, tip = [0, sy + 5.4, tz];
  for (const [a, b] of [[[-1.95, sy, tz + 1.95], [1.95, sy, tz + 1.95]], [[1.95, sy, tz + 1.95], [1.95, sy, tz - 1.95]], [[1.95, sy, tz - 1.95], [-1.95, sy, tz - 1.95]], [[-1.95, sy, tz - 1.95], [-1.95, sy, tz + 1.95]]]) gr.tri(a, b, tip, 0x3e3a38, L.roof);
  gr.box(0, sy - 0.05, tz, 4.0, 0.2, 4.0, 0xd8d2c4, L.plas);
  gr.box(0, sy + 5.8, tz, 0.08, 0.9, 0.08, 0x2a2a2a, L.metal); gr.box(0, sy + 5.95, tz, 0.5, 0.08, 0.08, 0x2a2a2a, L.metal);
  bd.inside(-W / 2 - 0.5, -D / 2 - 0.5, W / 2 + 0.5, D / 2 + 3.8, TH + 6, Hc);
  const yb = local(lot, 0, -1); new Bld(g, gr, yb.x, yb.z, yaw, 'chy', q); g.box(0, 0.045, -(set - 0.8) / 2 + 1, 2.4, 0.09, set - 0.8, 0x8f8a80, L.conc, { skip: NOBOT });
  SIGNS.push({ ...local(lot, -4, -0.8), y: B + 1.3, w: 2.6, h: 0.8, yaw, text: 'ST. MARY', bg: 0x2a2a2e });
  g.box(-4, 0.5, 0.2, 2.7, 1.0, 0.3, 0x6a6258, L.brick);
}
function buildPark(g, gr, lot) {
  const q = rng(lot.seed), x0 = lot.x0, x1 = lot.x1, z0 = lot.zbk, z1 = lot.zf, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  g.frame(0, B, 0, 0);
  g.box(cx, 0.04, cz, 2.6, 0.08, z1 - z0, 0x9a948a, L.conc, { skip: NOBOT }); g.box(cx, 0.041, cz, x1 - x0, 0.08, 2.6, 0x9a948a, L.conc, { skip: NOBOT });
  // the gazebo in the middle
  const R = 3.4, hh = 2.7; g.box(cx, 0.08, cz, 7.2, 0.16, 7.2, 0x8a7a66, L.plank);
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, px = cx + Math.cos(a) * R, pz = cz + Math.sin(a) * R; g.box(px, hh / 2 + 0.3, pz, 0.16, hh, 0.16, 0xe0dcd0, L.plas); addCircle(px, pz, 0.12);
    g.box(cx + Math.cos(a + Math.PI / 6) * R * 0.87, 0.75, cz + Math.sin(a + Math.PI / 6) * R * 0.87, 0.06, 0.08, R, 0xe0dcd0, L.plas, { ry: -(a + Math.PI / 6) }); }
  const ty = hh + 0.3, tip = [cx, ty + 2.2, cz];
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, b = a + Math.PI / 3, Rr = R + 0.5; g.tri([cx + Math.cos(b) * Rr, ty, cz + Math.sin(b) * Rr], [cx + Math.cos(a) * Rr, ty, cz + Math.sin(a) * Rr], tip, 0x4e5660, L.roof); }
  // benches along the paths, a dry fountain, the swings
  for (let k = 0; k < 8; k++) { const along = k % 2, t = (k < 4 ? -1 : 1) * (8 + q() * 12), bx = along ? cx + t : cx + 1.9, bz = along ? cz + 1.9 : cz + t;
    g.box(bx, 0.45, bz, along ? 1.8 : 0.5, 0.06, along ? 0.5 : 1.8, K(L.wood, 1.3), L.wood); g.box(bx, 0.22, bz, along ? 1.6 : 0.3, 0.44, along ? 0.3 : 1.6, 0x4a4a4a, L.metal); }
  const fx = cx + (x1 - x0) * 0.28, fz = cz - (z1 - z0) * 0.25;
  g.box(fx, 0.35, fz, 4.4, 0.7, 4.4, 0x9a948a, L.conc); g.box(fx, 0.72, fz, 3.8, 0.06, 3.8, 0x5a5450, L.conc); g.box(fx, 1.3, fz, 0.6, 1.2, 0.6, 0x9a948a, L.conc); addBox(fx, fz, 4.4, 4.4, B + 0.7);
  const sx = cx - (x1 - x0) * 0.3, sz = cz + (z1 - z0) * 0.22;
  for (const s of [-1, 1]) for (const t of [-1, 1]) g.box(sx + s * 2.2, 1.2, sz + t * 0.6, 0.08, 2.5, 0.08, 0x6a4a3a, L.metal, { rx: t * 0.24 });
  g.box(sx, 2.35, sz, 4.6, 0.1, 0.1, 0x6a4a3a, L.metal);
  for (const s of [-1, 1]) { g.box(sx + s, 1.45, sz, 0.02, 1.8, 0.02, 0x3a3a3a, L.metal); g.box(sx + s, 0.55, sz, 0.5, 0.05, 0.22, 0x3a3a3a, L.metal, { rz: s * 0.1 }); }
  SIGNS.push({ x: cx, y: B + 1.0, z: z1 - 1, w: 3.4, h: 0.7, yaw: 0, text: 'ASHFORD GREEN', bg: 0x2a4a3a });
  g.box(cx + 3, 0.5, z1 - 1.05, 0.1, 1.0, 0.1, 0x3a3a3a, L.metal);
  for (let k = 0; k < 3; k++) pickup(['water', 'food', 'cloth'][k], cx + (q() - 0.5) * 30, B + 0.06, cz + (q() - 0.5) * 30, q() * 6, 'park' + k);
}
function buildCemetery(g, gr, lot) {
  const q = rng(lot.seed), x0 = lot.x0, x1 = lot.x1, z0 = lot.zbk, z1 = lot.zf, cx = (x0 + x1) / 2;
  g.frame(0, B, 0, 0);
  const wall = (ax, az, bx2, bz2) => { const w = Math.abs(bx2 - ax) || 0.4, d = Math.abs(bz2 - az) || 0.4; g.box((ax + bx2) / 2, 0.45, (az + bz2) / 2, w, 0.9, d, 0x8a847a, L.brick); addBox((ax + bx2) / 2, (az + bz2) / 2, w, d, B + 0.9); };
  wall(x0, z0, x1, z0); wall(x0, z0, x0, z1); wall(x1, z0, x1, z1); wall(x0, z1, cx - 1.5, z1); wall(cx + 1.5, z1, x1, z1);
  for (let x = x0 + 3; x < x1 - 2; x += 2.6) for (let z = z0 + 8; z < z1 - 3; z += 3.2) {
    if (Math.abs(x - cx) < 2 || q() < 0.15) continue;
    const t = q(), lean = (q() - 0.5) * 0.25, hx = x + (q() - 0.5) * 0.3;
    if (t < 0.6) g.box(hx, 0.4, z, 0.6, 0.8, 0.14, 0x8a8680, L.conc, { rx: lean });
    else if (t < 0.85) { g.box(hx, 0.6, z, 0.12, 1.2, 0.12, 0x8a8680, L.conc, { rz: lean }); g.box(hx, 0.9, z, 0.6, 0.12, 0.12, 0x8a8680, L.conc, { rz: lean }); }
    else g.box(hx, 0.25, z + 0.6, 0.8, 0.5, 1.8, 0x9a948a, L.conc);
    g.box(hx, 0.02, z + 1.0, 0.9, 0.04, 1.8, 0x5a5040, L.plank, { skip: NOBOT });
    addBox(hx, z, 0.6, 0.2, B + 0.8);
  }
  g.box(cx, 0.04, (z0 + z1) / 2, 2.4, 0.08, z1 - z0, 0x9a948a, L.conc, { skip: NOBOT });
  SIGNS.push({ x: cx, y: B + 2.4, z: z1, w: 3.6, h: 0.6, yaw: 0, text: 'ASHFORD CEMETERY', bg: 0x2a2a2e });
  for (const s of [-1, 1]) g.box(cx + s * 1.7, 1.2, z1, 0.3, 2.4, 0.3, 0x6a6258, L.brick);
}
FURN.pallet = (g, c, q) => { g.box(0, 0.07, 0, 1.2, 0.14, 1.0, 0x9a7a50, L.plank, { skip: NOBOT }); for (let k = 0; k < 2 + Math.floor(q() * 3); k++) g.box((q() - 0.5) * 0.5, 0.3 + k * 0.32, (q() - 0.5) * 0.4, 0.5, 0.3, 0.4, 0x8a6a44, L.plank);
  return { w: 1.2, d: 1.0, h: 1.0 }; };
FURN.bigrack = (g, c, q) => { for (const x of [-1.45, 1.45]) for (const z of [-0.5, 0.5]) g.box(x, 1.8, z, 0.08, 3.6, 0.08, 0x3a5a8a, L.metal, { skip: NOBOT });
  for (const y of [0.15, 1.3, 2.45]) { g.box(0, y, 0, 3.0, 0.08, 1.1, 0xb87a2a, L.metal); for (let k = 0; k < 3; k++) if (q() < 0.7) g.box(-1 + k, y + 0.4, 0, 0.8, 0.7, 0.9, [0x8a6a44, 0x9a9488, 0x5a6a4a][Math.floor(q() * 3)], L.plank); }
  return { w: 3.0, d: 1.1, h: 3.6, tall: true, search: ['Search the racks', 'warehouse'] }; };
function buildWarehouse(g, gr, lot) {
  const q = rng(lot.seed), lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const W = Math.min(lw - 3, 32), D = ld - 6, Hw = 6, set = 4.5;
  const c = local(lot, 0, -set - D / 2), bd = new Bld(g, gr, c.x, c.z, yaw, 'wh' + lot.seed, q);
  const col = [0x7a8a94, 0x8a8a84, 0x9a6a54, 0x6a7a6a][Math.floor(q() * 4)], E = () => [col, L.metal], I = () => [0x9a968c, L.metal];
  g.box(0, 0.035, 0, W, 0.05, D, 0x8a857c, L.conc, { skip: NOBOT });
  const rd = (q() - 0.5) * (W - 10);
  wallRun(bd, 'x', D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hw, E, I, [door(rd + 3.6, 1.2, 2.2)], [], 1, { trim: 0x4a4a4a });
  g.box(rd, 2.0, D / 2 + 0.12, 4.4, 4.0, 0.06, 0xa8a8a0, L.metal);   // the big shutter, rolled down
  wallRun(bd, 'x', -D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hw, I, E, [], [], -1);
  for (const s of [-1, 1]) { const o = []; for (let z = -D / 2 + 3; z < D / 2 - 2; z += 4) o.push({ a: z - 1, b: z + 1, k: 'win', sill: 4.2, head: 5.2, v: q() < 0.5 ? 'glass' : 'broken' });
    wallRun(bd, 'z', s * W / 2, -D / 2 + TW / 2, D / 2 - TW / 2, TW, Hw, s > 0 ? E : I, s > 0 ? I : E, o, [], s); }
  const Hr = gable(gr, W, D, Hw, 0.14, col, [col, L.metal], 0.3, 0.2);
  for (let x = -W / 2 + 3; x < W / 2 - 2.5; x += 4.2) for (const zz of [-D / 2 + 1.2, -D / 2 + 4.6]) {
    if (zz + 0.6 > D / 2 - 2.5) continue;
    bd.at(x, zz, 0, gg => FURN.bigrack(gg, null, q)); bd.coll(x, zz, 3.0, 1.1, 3.6); bd.search(x, zz + 1.0, 'Search the racks', 'warehouse');
  }
  for (let k = 0; k < 3; k++) { const px = (q() - 0.5) * (W - 4), pz = D / 2 - 3 - q() * 2; bd.at(px, pz, q() * 0.5, gg => FURN.pallet(gg, null, q)); bd.coll(px, pz, 1.1, 1.0, 1.0); }
  g.box(-W / 2 + 3, 0.9, D / 2 - 4, 1.2, 1.8, 2.2, 0xd8a030, L.metal); g.box(-W / 2 + 3, 2.2, D / 2 - 3.3, 1.0, 0.1, 1.0, 0x2a2a2a, L.metal); bd.coll(-W / 2 + 3, D / 2 - 4, 1.2, 2.2, 1.8);   // a forklift
  if (q() < 0.5) bd.pick(q() < 0.5 ? 'fuel' : 'wood', (q() - 0.5) * (W - 4), 0.06, D / 2 - 5);
  bd.inside(-W / 2 - 0.3, -D / 2 - 0.3, W / 2 + 0.3, D / 2 + 0.3, Hr + 0.5, Hw);
  const lc = local(lot, 0, 0); new Bld(g, gr, lc.x, lc.z, yaw, 'whl', q);
  g.box(rd, 0.045, -(set) / 2, 6, 0.09, set, K(L.asph, 1.2), L.asph, { skip: NOBOT });
  SIGNS.push({ ...local(lot, 0, -set + 0.14), y: B + Hw - 0.8, w: 6, h: 0.8, yaw, text: ['KESSLER FREIGHT', 'ASHFORD STORAGE', 'TRI-COUNTY SUPPLY', 'MILLER & SONS'][Math.floor(q() * 4)], bg: 0x2a3a4a });
}

/* ---------- Streets: asphalt, painted lines, sidewalks, power lines, lamps, parked cars, rubbish ---------- */
const cutIv = (parts, a, b) => parts.flatMap(([p, q]) => q <= a || p >= b ? [[p, q]] : [[p, a], [b, q]]).filter(([p, q]) => q - p > 0.3);
function buildStreets(g, plan, q) {
  const S = plan.streets, POLE = 0x4a3a2e;
  const line = (s, p, q2, off) => s.axis === 'z' ? [[p, s.v + off], [q2, s.v + off]] : [[s.v + off, p], [s.v + off, q2]];
  const pt = (s, t, off) => s.axis === 'z' ? { x: t, z: s.v + off } : { x: s.v + off, z: t };
  g.frame(0, 0, 0, 0);
  for (const s of S) {
    const hw = HWA(s.axis, s.v), cross = S.filter(t => t.axis !== s.axis && s.v >= t.a - 0.5 && s.v <= t.b + 0.5 && t.v > s.a - 8 && t.v < s.b + 8);
    let parts = [[s.a, s.b]];
    if (s.axis === 'x') for (const t of cross) parts = cutIv(parts, t.v - HWA('z', t.v), t.v + HWA('z', t.v));
    for (const [p, q2] of parts) g.ribbon(line(s, p, q2, 0), hw * 2, 0.06, K(L.asph), L.asph);
    let lp = [[s.a, s.b]]; for (const t of cross) lp = cutIv(lp, t.v - HWA(t.axis, t.v) - 1.5, t.v + HWA(t.axis, t.v) + 1.5);
    for (const [p, q2] of lp) {
      if (s.art) for (const o of [-0.13, 0.13]) g.ribbon(line(s, p, q2, o), 0.1, 0.075, 0xb89a48, L.conc);
      else for (let t = p + 1; t < q2 - 3; t += 7) g.ribbon(line(s, t, t + 3, 0), 0.12, 0.075, 0xb8a878, L.conc);
    }
    if (s.art) for (const t of cross) for (const sd of [-1, 1]) { const at = t.v + sd * (HWA(t.axis, t.v) + 1.3);
      for (let k = -hw + 0.6; k < hw - 0.4; k += 0.9) g.ribbon(s.axis === 'z' ? [[at - 1, s.v + k], [at + 1, s.v + k]] : [[s.v + k, at - 1], [s.v + k, at + 1]], 0.45, 0.075, 0xc8c4b8, L.conc); }
    for (const side of [-1, 1]) {   // sidewalks with a kerb; the east-west ones run through the corners
      let sp = [[s.a, s.b]];
      for (const t of cross) sp = cutIv(sp, t.v - HWA(t.axis, t.v) - (s.axis === 'x' ? SWW : 0), t.v + HWA(t.axis, t.v) + (s.axis === 'x' ? SWW : 0));
      for (const [p, q2] of sp) g.ribbon(line(s, p, q2, side * (hw + SWW / 2)), SWW, 0.14, 0x9a958c, L.conc, 0.1);
    }
    const nearCross = t => cross.some(c => Math.abs(c.v - t) < HWA(c.axis, c.v) + 5);
    // wooden power poles down one side, wires between them
    if (s.axis === 'z') {
      let prev = null;
      for (let t = s.a + 8; t < s.b - 6; t += 31) {
        if (nearCross(t)) { prev = null; continue; }
        const o = pt(s, t, hw + SWW - 0.4);
        g.box(o.x, B + 4.3, o.z, 0.26, 8.6, 0.26, POLE, L.plank, { skip: NOBOT }); g.box(o.x, B + 8.0, o.z, 0.12, 0.12, 2.3, POLE, L.plank);
        for (const k of [-1, 0, 1]) g.box(o.x, B + 8.12, o.z + k * 1.0, 0.08, 0.16, 0.08, 0x9aa4a8, L.glass);
        if (q() < 0.25) g.box(o.x + 0.35, B + 6.9, o.z, 0.5, 0.8, 0.5, 0x7a7e80, L.metal);
        addCircle(o.x, o.z, 0.2);
        if (prev) for (const k of [-1, 0, 1]) { const ax = prev.x, bx = o.x, mx = (ax + bx) / 2, y = B + 8.15, sag = 0.5, half = (bx - ax) / 2, ang = Math.atan2(sag, half);
          g.box((ax + mx) / 2, y - sag / 2, o.z + k * 1.0, Math.hypot(half, sag), 0.035, 0.035, 0x1a1a1a, L.metal, { rz: -ang });
          g.box((mx + bx) / 2, y - sag / 2, o.z + k * 1.0, Math.hypot(half, sag), 0.035, 0.035, 0x1a1a1a, L.metal, { rz: ang }); }
        prev = o;
      }
    }
    // street lamps on the big roads (PC), parked cars and rubbish everywhere
    if (!LOW_GFX && s.art) for (let t = s.a + 12, k = 0; t < s.b - 8; t += 30, k++) { if (nearCross(t)) continue; const sd = k % 2 ? 1 : -1, o = pt(s, t, sd * (hw + SWW - 0.5));
      const a = s.axis === 'z' ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2); const down = q() < 0.1;
      addSpot('street_lamp_02', o.x, o.z, a, 1, { y: B + 0.14 - heightAt(o.x, o.z), tilt: down ? 1.45 : (q() - 0.5) * 0.1 }); if (!down) addCircle(o.x, o.z, 0.25); }
    for (let t = s.a + 6; t < s.b - 6; t += 9 + q() * 26) {
      if (nearCross(t)) continue;
      const sd = q() < 0.5 ? -1 : 1, r = q();
      if (r < 0.42) { const o = pt(s, t, sd * (hw - 1.25)); car(o.x, o.z, (s.axis === 'z' ? Math.PI / 2 : 0) + (sd < 0 ? Math.PI : 0) + (q() - 0.5) * 0.12, q); }
      else if (r < 0.5 && s.art) { const o = pt(s, t, (q() - 0.5) * hw); car(o.x, o.z, q() * 6.28, q, true); }
      else if (!LOW_GFX && r < 0.8) { const o = pt(s, t, sd * (hw + SWW - 0.6)), lift = { y: B + 0.14 - heightAt(o.x, o.z) }, p2 = q();
        if (p2 < 0.45) for (let j = 0; j < 2 + Math.floor(q() * 3); j++) addSpot('trashbag', o.x + (q() - 0.5) * 1.6, o.z + (q() - 0.5) * 1.6, q() * 6.3, 0.8 + q() * 0.4, lift);
        else if (p2 < 0.62) { addSpot('metal_trash_can', o.x, o.z, q() * 6.3, 1, lift); addCircle(o.x, o.z, 0.35); }
        else if (p2 < 0.75) { addSpot('fire_hydrant', o.x, o.z, q() * 6.3, 1, lift); addCircle(o.x, o.z, 0.2); }
        else if (p2 < 0.87) { addSpot('barrel_03', o.x, o.z, q() * 6.3, 1, { ...lift, tilt: q() < 0.3 ? 1.57 : 0 }); addCircle(o.x, o.z, 0.35); }
        else { addSpot('utility_box_01', o.x, o.z, s.axis === 'z' ? 0 : 1.57, 1, lift); addCircle(o.x, o.z, 0.4); } }
      else if (r < 0.86) { const o = pt(s, t, sd * (hw + SWW * 0.5)); pickup(['food', 'water', 'scrap', 'cloth', 'wood'][Math.floor(q() * 5)], o.x, B + 0.15, o.z, q() * 6, 'st' + Math.round(o.x) + '_' + Math.round(o.z)); }
    }
  }
  // the army gave up a few crossings on the big roads
  if (!LOW_GFX) for (const [x, z] of [[AVE, MAIN], [AVE, -130], [-84, ROUTE], [132, MAIN]]) {
    const onX = q() < 0.5;
    for (let j = -2; j <= 2; j++) { if (q() < 0.2) continue; const bx = x + (onX ? j * 1.7 : 7), bz = z + (onX ? 7 : j * 1.7);
      addSpot('concrete_road_barrier', bx, bz, (onX ? 0 : Math.PI / 2) + (q() - 0.5) * 0.3, 1, { y: B + 0.06 - heightAt(bx, bz) }); addBox(bx, bz, onX ? 1.6 : 0.7, onX ? 0.7 : 1.6, B + 0.9); }
    const cx = x + (onX ? 3 : 10), cz = z + (onX ? 10 : 3); addSpot('old_military_crate', cx, cz, q() * 6.3, 1, { y: B + 0.14 - heightAt(cx, cz) }); search('army' + x + '_' + z, cx, cz, 'Search the army crate', 'military');
  }
  // roads out of town: Route 4 west to the gas station and east to Greyhaven, Centre Avenue south to Southside
  for (const [pts, w] of [[[[-244, ROUTE], [-280, ROUTE + 2], [-312, 200]], 10], [[[244, ROUTE], [276, 184], [300, 150], [312, 110], [316, 96]], 10], [[[AVE, ROUTE + 5], [AVE + 2, 250], [AVE - 2, 300], [AVE, 334]], 8]]) {
    g.ribbon(pts, w, 0.08, K(L.asph, 0.95), L.asph);
    for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.floor(Math.hypot(bx - ax, bz - az) / 7);
      for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 0.43) / n; g.ribbon([[ax + (bx - ax) * t0, az + (bz - az) * t0], [ax + (bx - ax) * t1, az + (bz - az) * t1]], 0.12, 0.1, 0xb8a878, L.conc); } }
  }
}

/* ---------- Shop signs: one mesh, the lettering drawn on a canvas ---------- */
function buildSigns(scene) {
  if (!SIGNS.length) return;
  const RH = 72, cv = document.createElement('canvas'); cv.width = 640; cv.height = RH * SIGNS.length;
  const x = cv.getContext('2d'), r = rng(9);
  SIGNS.forEach((s, i) => {
    const y0 = i * RH, c = new THREE.Color(s.bg); x.fillStyle = '#' + c.getHexString(); x.fillRect(0, y0, 640, RH);
    x.fillStyle = c.getHSL({}).l > 0.5 ? '#2a2622' : '#ece4cc';
    x.font = `bold ${Math.round(RH * 0.62)}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const tw = x.measureText(s.text).width, k = Math.min(1, 600 / tw); x.save(); x.translate(320, y0 + RH / 2 + 2); x.scale(k, 1); x.fillText(s.text, 0, 0); x.restore();
    x.globalAlpha = 0.35; x.fillStyle = '#000'; for (let n = 0; n < 40; n++) x.fillRect(r() * 640, y0 + r() * RH, 2 + r() * 30, 1 + r() * 3); x.globalAlpha = 1;   // grime and peeled paint
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const pos = [], nor = [], uv = [], idx = [];
  SIGNS.forEach((s, i) => {
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw), nx = sn, nz = c, hw = s.w / 2, hh = s.h / 2, ox = s.x + nx * 0.04, oz = s.z + nz * 0.04, b = pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(ox + u * hw * c, s.y + v * hh, oz - u * hw * sn); nor.push(nx, 0, nz); uv.push((u + 1) / 2, 1 - (i + (1 - (v + 1) / 2)) / SIGNS.length); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, LOW_GFX ? new THREE.MeshLambertMaterial({ map: tex }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 })); m.receiveShadow = true; scene.add(m);
}

/* ---------- Doors and windows: shut a door behind you; the Burned smash windows and climb in; board them up ---------- */
const WD = () => (G.save.world.wd = G.save.world.wd || {});   // saved by id: o open, h door hp, x door broken, g glass broken, b boards hp, s boards on the inside
const BOARD_HP = 150, DOOR_HP = 170, GLASS_HP = 20;
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), ZERO = new THREE.Vector3(0, 0, 0);
let glassIM, leafIM, boardIM;
const place = (im, i, x, y, z, yaw, sx, sy, sz = 1) => { EU.set(0, yaw, 0); Q.setFromEuler(EU); M4.compose(V3.set(x, y, z), Q, S3.set(sx, sy, sz)); im.setMatrixAt(i, M4); im.instanceMatrix.needsUpdate = true; };
const hide = (im, i) => { M4.compose(V3.set(0, -100, 0), Q.identity(), ZERO); im.setMatrixAt(i, M4); im.instanceMatrix.needsUpdate = true; };
// boards over window or door number i (boards slot = index in OPENINGS)
const OPENINGS = [];   // windows first, then doors: { kind, ...record, st, bslot }
function showBoards(o) {
  o.bShown = o.st.b > 0;
  if (!o.bShown) return hide(boardIM, o.bslot);
  const inSide = !!o.st.s, yaw = (o.kind === 'win' ? o.outY : o.outY) + (inSide ? Math.PI : 0), off = (o.th || 0.2) / 2 + 0.06;
  const x = o.cx + Math.sin(yaw) * off, z = o.cz + Math.cos(yaw) * off;
  place(boardIM, o.bslot, x, o.cy, z, yaw, o.w + 0.36, o.kind === 'win' ? o.h + 0.1 : 2.1);
}
function openingColliders(o) {   // what's solid in the opening right now
  for (const c of o.cols || []) removeCollider(c); o.cols = [];
  const s = o.along === 'x', solidTop = o.kind === 'win' ? o.by + 2.75 : o.by + 2.2;
  const box = top => o.cols.push(addBox(o.cx, o.cz, s ? o.w : 0.2, s ? 0.2 : o.w, top));
  if (o.kind === 'win') { if (o.st.b > 0 || !o.st.g) box(solidTop); else box(o.by + o.sill); }   // a broken window still has its sill: climb over it
  else if (o.st.b > 0 || (!o.st.o && !o.st.x)) box(solidTop);
}
function breakGlass(o, quiet) {
  if (o.st.g) return; o.st.g = 1; hide(glassIM, o.gslot); openingColliders(o);
  if (!quiet) { burst(o.cx, o.cy, o.cz, 0xb8d4e0, 18, 3.5, 0.1); (G.sfx?.glass || sfx.hit)?.(o.cx, o.cz); G.emit?.('noise', { x: o.cx, z: o.cz, r: 26 }); }
}
function setDoor(o, open) {
  if (o.st.x) return; o.st.o = open;
  place(leafIM, o.lslot, o.hx, o.by, o.hz, open ? o.openY : o.closedY, o.w, 1, 1); openingColliders(o);
}
function buildOpenings(scene) {
  const ms = WD(), mat = townMat();
  // glass: a unit pane scaled to each window; its +z face is outdoors (dark glass), -z faces into the room (daylight)
  const gg = new Geo(); gg.box(0, 0, 0, 1, 1, 0.02, K(L.glass), L.glass, { f: { 5: [0xe0d8c4, L.glass] } });
  // boards: four rough planks across a unit opening, nailed on the +z side
  const bg = new Geo(); [-0.36, -0.12, 0.12, 0.36].forEach((y, k) => bg.box(0, y, 0, 1, 0.2, 0.035, k % 2 ? 0x8a7458 : 0x9a8466, L.plank, { rz: (k % 2 ? 1 : -1) * (0.05 + k * 0.012) }));
  // a door leaf: hinged at x = 0, one unit wide, panels and a handle
  const lg = new Geo(); lg.box(0.5, 1.05, 0, 0.98, 2.08, 0.05, 0xffffff, L.plas); for (const y of [0.55, 1.45]) lg.box(0.5, y, 0.03, 0.7, 0.6, 0.01, 0xd8d8d8, L.plas); lg.box(0.86, 1.0, 0.05, 0.06, 0.06, 0.08, 0x9a8a60, L.metal);
  const wins = windows, n = wins.length + DOORS.length;
  glassIM = new THREE.InstancedMesh(gg.mesh(mat).geometry, mat, Math.max(1, wins.length));
  boardIM = new THREE.InstancedMesh(bg.mesh(mat).geometry, mat, Math.max(1, n));
  leafIM = new THREE.InstancedMesh(lg.mesh(mat).geometry, mat, Math.max(1, DOORS.length));
  for (const im of [glassIM, boardIM, leafIM]) { im.castShadow = true; im.receiveShadow = true; }
  const tint = new THREE.Color();
  wins.forEach((w, i) => {
    const st = ms[w.id] || { g: w.v === 'broken' ? 1 : 0, b: w.v === 'boarded' ? BOARD_HP : 0 };
    const o = { kind: 'win', ...w, cx: w.x, cz: w.z, cy: w.y, st, gslot: i, bslot: OPENINGS.length }; OPENINGS.push(o);
    removeCollider(w.coll); o.cols = [];
    place(glassIM, i, w.x, w.y, w.z, w.outY, w.w, w.h); glassIM.setColorAt(i, tint.setScalar(w.v === 'boarded' || st.b > 0 ? 0.35 : 1));
    if (st.g) hide(glassIM, i);
    openingColliders(o); showBoards(o);
  });
  DOORS.forEach((d, i) => {
    const st = ms[d.id] || { o: true, h: DOOR_HP };
    const cx = d.hx + Math.cos(d.closedY) * d.w / 2, cz = d.hz - Math.sin(d.closedY) * d.w / 2;
    const o = { kind: 'door', ...d, cx, cz, cy: d.by + 1.05, th: 0.2, st, lslot: i, bslot: OPENINGS.length };
    OPENINGS.push(o); o.cols = [];
    leafIM.setColorAt(i, tint.set(d.col));
    if (st.x) hide(leafIM, i); else place(leafIM, i, d.hx, d.by, d.hz, st.o ? d.openY : d.closedY, d.w, 1, 1);
    openingColliders(o); showBoards(o);
    addInteractable({ x: cx, z: cz, y: d.by, r: 1.5, enabled: () => !st.x && !(st.b > 0), label: () => st.o ? 'Close the door' : 'Open the door',
      action: () => { setDoor(o, !st.o); ms[d.id] = st; (st.o ? G.sfx?.doorOpen : G.sfx?.doorShut)?.(cx, cz); } });
  });
  for (let i = DOORS.length + wins.length; i < n; i++) hide(boardIM, i);
  for (const im of [glassIM, boardIM, leafIM]) { if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); scene.add(im); }
  // the Burned claw at boards, shut doors and glass; they climb in through broken windows
  for (const o of OPENINGS) {
    const st = o.st, rot = o.along === 'x' ? 0 : Math.PI / 2;
    breakables.push({ x: o.cx, z: o.cz, hw: o.w / 2 + 0.1, hd: 0.3, rot, max: BOARD_HP, opening: o,
      get hp() { return st.b > 0 ? st.b : o.kind === 'win' ? (st.g ? 0 : (st.gh ?? GLASS_HP)) : (st.x || st.o ? 0 : (st.h ?? DOOR_HP)); },
      set hp(v) { if (st.b > 0) st.b = v; else if (o.kind === 'win') st.gh = v; else st.h = v; },
      closed: () => st.b > 0 || (o.kind === 'win' ? !st.g : !st.o && !st.x),
      onDamage() { WD()[o.id] = st; if (o.bShown && !(st.b > 0)) { st.b = 0; showBoards(o); openingColliders(o); burst(o.cx, o.cy, o.cz, 0xb0773f, 16, 4, 0.14);
        const P = G.player.pos; if (Math.hypot(P.x - o.cx, P.z - o.cz) < 40) toast('Zombies tore the boards off!', 2); } },
      onBreak() { if (o.kind === 'win') breakGlass(o); else { st.x = 1; hide(leafIM, o.lslot); openingColliders(o); burst(o.cx, o.cy, o.cz, 0x8a6a4a, 20, 4, 0.14); sfx.hit(); } WD()[o.id] = st; },
      climb(zb, dt, tx, tz) {   // a broken, unboarded window: they haul themselves over the sill
        if (o.kind !== 'win' || !st.g || st.b > 0) return false;
        const dx = zb.pos.x - o.cx, dz = zb.pos.z - o.cz, lx = rot ? dz : dx, lz = rot ? -dx : dz, tlz = rot ? -(tx - o.cx) : tz - o.cz;
        if (Math.abs(lx) > o.w / 2 + 0.2 || Math.abs(lz) > 1.0 || lz * tlz > 0) { zb.climbT = 0; return false; }
        zb.climbT = (zb.climbT || 0) + dt; zb.atkAnim = 0.6;
        if (zb.climbT > 1.3) { zb.climbT = 0; const k = -Math.sign(lz) * (Math.abs(lz) + 0.95); if (rot) zb.pos.x -= k; else zb.pos.z += k; }
        return true;
      } });
  }
}
// what you can board up or break near a point: the nearest window or door in front of you
export function openingNear(x, z, fx, fz, r = 2.6) {
  let best = null, bd = r;
  for (const o of OPENINGS) { const dx = o.cx - x, dz = o.cz - z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) > -0.3) { bd = d; best = o; } }
  return best;
}
// board it up from the side you're standing on (or repair the boards already there)
export function boardUp(o, px, pz) {
  const st = o.st, inside = ((px - o.cx) * Math.sin(o.outY) + (pz - o.cz) * Math.cos(o.outY)) < 0;
  if (!(st.b > 0)) st.s = inside ? 1 : 0;
  st.b = BOARD_HP; WD()[o.id] = st; showBoards(o); openingColliders(o); (G.sfx?.hammer || sfx.hit)?.(o.cx, o.cz);
}
export function unboard(o) { o.st.b = 0; WD()[o.id] = o.st; showBoards(o); openingColliders(o); }
// a melee swing near glass breaks it; a swing at boards or a shut door knocks them about
function hitWorld(x, z, fx, fz, range, dmg) {
  const o = openingNear(x, z, fx, fz, range + 0.6); if (!o) return false;
  const st = o.st;
  if (st.b > 0) { st.b -= dmg * 0.5; burst(o.cx, o.cy, o.cz, 0xb0773f, 6, 2.5, 0.1); if (st.b <= 0) { st.b = 0; showBoards(o); openingColliders(o); } WD()[o.id] = st; return true; }
  if (o.kind === 'win' && !st.g) { breakGlass(o); WD()[o.id] = st; return true; }
  if (o.kind === 'door' && !st.o && !st.x) { st.h = (st.h ?? DOOR_HP) - dmg * 0.6; burst(o.cx, o.cy, o.cz, 0x8a6a4a, 6, 2.5, 0.1); if (st.h <= 0) { st.x = 1; hide(leafIM, o.lslot); openingColliders(o); } WD()[o.id] = st; return true; }
  return false;
}
export function openingGhost(o) { return o ? { x: o.cx, y: o.cy, z: o.cz, yaw: o.outY, w: o.w + 0.36, h: o.kind === 'win' ? o.h + 0.1 : 2.1, th: o.th || 0.2 } : null; }

/* ---------- Build it all; work out which building you're in ---------- */
const HG = new Map(), hk = (x, z) => Math.floor(x / 30) + ',' + Math.floor(z / 30);
let cur = null;
// is (x, z) inside a town building (pad: how far round its walls, for the eaves)? for cut-scene cameras (chapters.js)
export function buildingAt(x, z, pad = 0) {
  const list = HG.get(hk(x, z));
  if (list) for (const c of list) if (x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad) return c;
  return null;
}
function townInside(P) {
  DAY.value = G.sun ? Math.max(0.04, Math.min(1, G.sun.intensity / 2.3)) : 1;
  const list = HG.get(hk(P.x, P.z)); let h = null;
  if (list) for (const c of list) if (P.x > c.x0 + 0.35 && P.x < c.x1 - 0.35 && P.z > c.z0 + 0.35 && P.z < c.z1 - 0.35) { h = c; break; }
  if (h !== cur) {
    if (cur) cur.slab.off = false;
    cur = h;
    if (h) { h.slab.off = true; CUT.value.set(h.x0, h.z0, h.x1, h.z1); } else CUT.value.set(1e9, 1e9, -1e9, -1e9);
  }
  return !!h;
}
/* ---------- The Ashford County Courthouse (chapter 5: a home of your own) ----------
  A courtroom at the front, the jail, a break room and the records room at the back. Steel front doors, a hand pump
  and a generator out back. Its world positions go to G.courthouse for chapter5.js. */
export const COURT = {};
function buildCourthouse(g, gr, lot) {
  const q = rng(lot.seed), lw = LW(lot), ld = LD(lot), yaw = LY(lot);
  const W = Math.min(lw - 6, 30), D = Math.min(22, ld - 9), Hc = 4.4, set = 7;
  const c = local(lot, 0, -set - D / 2), bd = new Bld(g, gr, c.x, c.z, yaw, 'ct' + lot.seed, q);
  const EXT = [0xcfc6b2, L.side], E = () => EXT, I = () => [0xd6cdb6, L.plas], J = () => [0x9a9a92, L.conc];
  const zi = -D / 2 + 7, xs = W / 6;
  g.box(0, 0.035, 0, W, 0.05, D, K(L.woodf, 1.3), L.woodf, { skip: NOBOT });
  const fw = []; for (const x of [-W / 2 + 3, -W / 4, W / 4, W / 2 - 3]) fw.push({ a: x - 0.6, b: x + 0.6, k: 'win', sill: 1.1, head: 3.2, v: q() < 0.7 ? 'glass' : 'broken' });
  wallRun(bd, 'x', D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hc, E, I, [door(0, 2.4, 2.8), ...fw], [], 1);
  wallRun(bd, 'x', -D / 2, -W / 2 - TW / 2, W / 2 + TW / 2, TW, Hc, I, E, [door(0, 1.2, 2.15), { a: -W / 2 + 2, b: -W / 2 + 3, k: 'win', sill: 1.6, head: 2.4, v: 'glass' }, { a: W / 2 - 3, b: W / 2 - 2, k: 'win', sill: 1.6, head: 2.4, v: 'glass' }], [], -1);
  for (const s of [-1, 1]) { const o = []; for (let z = -D / 2 + 9; z < D / 2 - 1.5; z += 3.4) o.push({ a: z - 0.6, b: z + 0.6, k: 'win', sill: 1.1, head: 3.2, v: q() < 0.7 ? 'glass' : 'broken' });
    wallRun(bd, 'z', s * W / 2, -D / 2 + TW / 2, D / 2 - TW / 2, TW, Hc, s > 0 ? E : I, s > 0 ? I : E, o, [], s); }
  // the back rooms: the jail (left), the break room (middle), the records room (right)
  wallRun(bd, 'x', zi, -W / 2 + TW / 2, W / 2 - TW / 2, TI, Hc, I, I, [door(-W / 3, 1.2), door(0, 1.2), door(W / 3, 1.2)], [-xs, xs], 0);
  for (const s of [-1, 1]) wallRun(bd, 'z', s * xs, -D / 2 + TW / 2, zi - TI / 2, TI, Hc, s < 0 ? I : J, s < 0 ? J : I, [], [], 0);
  // the courtroom: the judge's bench, then the pews in two rows
  g.box(0, 0.55, zi + 1.4, 4.6, 1.1, 1.2, 0x5a4230, L.wood, { skip: NOBOT }); bd.coll(0, zi + 1.4, 4.6, 1.2, 1.1);
  g.box(0, 1.2, zi + 0.6, 1.6, 0.1, 0.8, 0x5a4230, L.wood);
  for (let z = zi + 4.2; z < D / 2 - 3; z += 1.3) for (const s of [-1, 1]) { bd.at(s * 3.2, z, 0, gg => FURN.pew(gg)); bd.coll(s * 3.2, z, 3.0, 0.45, 0.9); }
  bd.search(-W / 2 + 1.5, zi + 1.5, 'Search the clerk\'s desk', 'desk');
  furnish(bd, { x0: -W / 2, x1: -xs, z0: -D / 2, z1: zi, wins: {}, clear: [[-W / 3 - 0.9, zi - 1.4, -W / 3 + 0.9, zi]] }, [{ k: 'bed', c: 0x6a6e5a, arg: 0.9, walls: 'n' }, { k: 'bed', c: 0x6a6e5a, arg: 0.9, walls: 'n' }, { k: 'toilet' }]);
  furnish(bd, { x0: -xs, x1: xs, z0: -D / 2, z1: zi, wins: {}, clear: [[-0.9, zi - 1.4, 0.9, zi], [-0.9, -D / 2, 0.9, -D / 2 + 1.4]] }, [{ k: 'counter', c: 0xe4ded2, arg: 2.2 }, { k: 'fridge', c: 0xe0dcd2 }, { k: 'table', centre: true }]);
  furnish(bd, { x0: xs, x1: W / 2, z0: -D / 2, z1: zi, wins: {}, clear: [[W / 3 - 0.9, zi - 1.4, W / 3 + 0.9, zi]] }, [{ k: 'shelf' }, { k: 'shelf' }, { k: 'desk' }, { k: 'desk' }]);
  // the porch: four columns and a step
  g.box(0, 0.12, D / 2 + 1.6, 12, 0.24, 3.2, 0xbab2a0, L.conc, { skip: NOBOT });
  for (const x of [-5, -1.8, 1.8, 5]) { g.box(x, Hc / 2, D / 2 + 2.8, 0.5, Hc, 0.5, 0xe2dccc, L.plas); bd.coll(x, D / 2 + 2.8, 0.5, 0.5, Hc); }
  gr.box(0, Hc + 0.25, D / 2 + 1.6, 12.4, 0.5, 3.4, 0xd8d0be, L.plas);
  const Hr = gable(gr, W, D, Hc, 0.2, 0x4a4440, EXT, 0.45, 0.32);
  bd.inside(-W / 2 - 0.3, -D / 2 - 0.3, W / 2 + 0.3, D / 2 + 0.3, Hr + 0.5, Hc);
  // out back: the hand pump and the generator
  g.box(-2.5, 0.5, -D / 2 - 2, 0.3, 1.0, 0.3, 0x3a4a3a, L.metal); g.box(-2.5, 1.05, -D / 2 - 1.8, 0.12, 0.1, 0.7, 0x3a4a3a, L.metal); bd.coll(-2.5, -D / 2 - 2, 0.4, 0.4, 1.0);
  g.box(3.5, 0.45, -D / 2 - 2, 1.4, 0.9, 0.8, 0xa8942a, L.metal); g.box(3.5, 0.95, -D / 2 - 2, 1.2, 0.1, 0.6, 0x2a2a2a, L.metal); bd.coll(3.5, -D / 2 - 2, 1.4, 0.8, 0.95);
  SIGNS.push({ ...local(lot, 0, -set + 0.2 + 3.3), y: B + Hc + 0.25, w: 7, h: 0.55, yaw, text: 'ASHFORD COUNTY COURTHOUSE', bg: 0x3a3a34 });
  const w = (x, z) => ({ x: bd.wx(x, z), z: bd.wz(x, z) });
  Object.assign(COURT, { at: w, inside: [w(-W / 3, -D / 2 + 3), w(-W / 3 + 1.5, -D / 2 + 5), w(0, -D / 2 + 3), w(W / 3, -D / 2 + 3), w(W / 3 - 1.5, -D / 2 + 5), w(-W / 2 + 3, D / 2 - 3), w(W / 2 - 3, zi + 3)], ...w(0, 0), r: Math.hypot(W, D) / 2 + 3, door: w(0, D / 2 + 1.2), pump: w(-2.5, -D / 2 - 1.3), gen: w(3.5, -D / 2 - 1.2), lamp: w(0, D / 2 + 1.6),
    records: [w(W / 2 - 2.2, -D / 2 + 2), w(W / 2 - 4.5, zi - 1.2), w(xs + 1.5, -D / 2 + 3.5)], cells: w(-W / 3, -D / 2 + 2.5), x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, yaw, cx: bd.wx(0, 0), cz: bd.wz(0, 0) });
}
export function buildTown(scene, more) {
  const t0 = performance.now(), plan = planTown(), byBlock = new Map();
  const geo = b => byBlock.get(b) || byBlock.set(b, { g: new Geo(), gr: new Geo() }).get(b);
  const shops = ['grocery', 'pharmacy', 'hardware', 'diner', 'bar', 'clothing', 'laundry', 'books', 'bank', 'post', 'barber', 'pawn', 'bakery', 'video', 'hardware', 'grocery', 'bar', 'clothing', 'pharmacy', 'books'];
  let si = 0;
  for (const lot of plan.lots) {
    const { g, gr } = geo(lot.block);
    switch (lot.zone) {
      case 'house': buildHouse(g, gr, lot); break;
      case 'shop': buildShop(g, gr, lot, shops[si++ % shops.length]); break;
      case 'diner': buildShop(g, gr, lot, 'diner', { sideWin: true, D: 12, set: 6 }); break;
      case 'gas': buildGas(g, gr, lot); break;
      case 'motel': buildMotel(g, gr, lot); break;
      case 'church': buildChurch(g, gr, lot); break;
      case 'courthouse': buildCourthouse(g, gr, lot); si += lot.merged - 1; break;   // the shops it replaced keep their turn in the list
      case 'park': buildPark(g, gr, lot); break;
      case 'cemetery': buildCemetery(g, gr, lot); break;
      case 'warehouse': buildWarehouse(g, gr, lot); break;
    }
  }
  const main = townMat(), roof = townMat(true);
  let verts = 0;
  for (const { g, gr } of byBlock.values()) for (const [gg, mat] of [[g, main], [gr, roof]]) {
    if (!gg.nv) continue; verts += gg.nv;
    const m = gg.mesh(mat); scene.add(m); const bs = m.geometry.boundingSphere; addCullable(m, bs.center.x, bs.center.z, bs.radius, 330);
  }
  const sg = new Geo(); buildStreets(sg, plan, rng(77)); verts += sg.nv; scene.add(sg.mesh(main));
  more?.(scene);   // the countryside, built with the same pieces (country.js)
  if (LOWCARS) scene.add(LOWCARS.mesh(main));
  buildSigns(scene); buildPickups(scene); buildOpenings(scene);
  G.hitWorld = hitWorld;
  G.townSpots = () => spots;
  G.boardsNear = (x, z, r) => OPENINGS.filter(o => o.st?.b > 0 && Math.hypot(o.cx - x, o.cz - z) < r).length;   // horde nights count the boards on your home
  G.glassAt = (x, z) => OPENINGS.some(o => o.kind === 'win' && o.st?.g && !(o.st.b > 0) && Math.hypot(o.cx - x, o.cz - z) < 1.1);   // broken glass still in the frame: climbing through cuts you
  for (const h of houses) for (let cx = Math.floor(h.x0 / 30); cx <= Math.floor(h.x1 / 30); cx++) for (let cz = Math.floor(h.z0 / 30); cz <= Math.floor(h.z1 / 30); cz++) {
    const k = cx + ',' + cz; (HG.get(k) || HG.set(k, []).get(k)).push(h); }
  G.townInside = townInside;
  console.info(`town: ${plan.lots.length} lots, ${houses.length} buildings, ${PICK.length} things lying around, ${(verts / 1e6).toFixed(2)}M vertices, ${Math.round(performance.now() - t0)} ms`);
}
