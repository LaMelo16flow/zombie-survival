import * as THREE from '../lib/three.module.min.js';

/*
  STYLISED LOOK (v0.38: softer)
  • toon(): soft stylised shading — a smooth ramp from shadow to light instead of hard bands
  • Outline: a post-process pass that draws ink lines wherever depth jumps (silhouettes)
  • Sky: painted gradient dome with sun, puffy clouds and stars
*/

/* ---------- Toon materials ---------- */
const gradient = (() => {
  // shadow → light, sampled smoothly: soft gradients with a gentle shoulder, toy-like rather than flat cel bands
  const v = [118, 150, 190, 228, 250, 255];
  const d = new Uint8Array(v.flatMap(x => [x, x, x, 255]));
  const t = new THREE.DataTexture(d, v.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();
const cache = new Map();
export function toon(color = 0xffffff, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!opts.unique && cache.has(key)) return cache.get(key);
  const { unique, ...rest } = opts;
  // THE LAST BREATH: smooth (Lambert) shading instead of cel bands, so the world matches the realistic people
  const m = new THREE.MeshLambertMaterial({ color, ...rest });
  if (!opts.unique) cache.set(key, m);
  return m;
}

/* ---------- Ground look (v0.47): soft colour patches and drifting cloud shadows ----------
   Only the terrain uses it. uPatch 0/1 turns the patches on, uCloud 0…1 is how many cloud shadows (0 = none).
   Both are cheap noise in the shader; Low quality turns both off, Medium keeps the patches only. */
export const groundFx = { uniforms: { uTime: { value: 0 }, uCloud: { value: 0 }, uPatch: { value: 1 }, uWind: { value: new THREE.Vector2(1, 0.35) } } };
const NOISE = `uniform float uTime, uCloud, uPatch; uniform vec2 uWind;
  float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
  float cloudShade(vec2 xz){ if (uCloud <= 0.0) return 1.0; vec2 c = xz * 0.02 + uWind * uTime * 0.03;
    float n = gn(c) * 0.62 + gn(c * 2.1 + 5.0) * 0.38; return 1.0 - uCloud * 0.38 * smoothstep(0.44, 0.64, n); }
`;
const CLOUD_OUT = `outgoingLight *= cloudShade(vGW.xz);
        #include <opaque_fragment>`;

/* ---------- THE LAST BREATH: realistic surfaces (textures made with FLUX.1-schnell, assets/tex/real) ----------
   The ground blends four photo textures (dead grass, dirt, asphalt, dust) by the 'surf' weights world.js gives
   each vertex. Buildings, walls and props keep their painted colours but get grime from a concrete texture
   projected from three sides (no UVs needed), so every batch of boxes looks weathered. */
const TL = new THREE.TextureLoader();
export function realTex(name, rep = true) {
  const t = TL.load(`assets/tex/real/${name}.webp`);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const SURF = { tGrass: { value: realTex('grass') }, tDirt: { value: realTex('dirt') }, tAsph: { value: realTex('asphalt') }, tDust: { value: realTex('dust') }, tConc: { value: realTex('concrete') } };
export function grimy(color) {   // with a colour: a plain coloured surface with the same grime
  const m = new THREE.MeshLambertMaterial(color === undefined ? { vertexColors: true } : { color });
  m.onBeforeCompile = sh => {
    sh.uniforms.tConc = SURF.tConc;
    sh.vertexShader = 'varying vec3 vGW2; varying vec3 vGN2;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vGW2 = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN2 = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = 'uniform sampler2D tConc; varying vec3 vGW2; varying vec3 vGN2;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 w = abs(vGN2); w = w / (w.x + w.y + w.z);
        vec3 p = vGW2 / 3.5;
        float g = dot(texture2D(tConc, p.yz).rgb, vec3(.333)) * w.x + dot(texture2D(tConc, p.xz).rgb, vec3(.333)) * w.y + dot(texture2D(tConc, p.xy).rgb, vec3(.333)) * w.z;
        diffuseColor.rgb *= mix(1.0, g / 0.62, 0.75);                                    // grime, stains and cracks
        }`);
  };
  m.customProgramCacheKey = () => 'grimy1';
  return m;
}

export function groundMaterial() {
  const m = toon(0xffffff, { vertexColors: true, unique: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, groundFx.uniforms, SURF);
    sh.vertexShader = 'attribute vec4 surf; varying vec4 vSurf; varying vec3 vGW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vSurf = surf;');
    sh.fragmentShader = 'uniform sampler2D tGrass, tDirt, tAsph, tDust; varying vec4 vSurf; varying vec3 vGW;\n' + NOISE + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uPatch > 0.5) { vec2 q = vGW.xz;
          float a = gn(q * 0.035) * 0.6 + gn(q * 0.11) * 0.4, b = gn(q * 0.016 + 17.0);
          diffuseColor.rgb *= mix(vec3(0.84, 0.91, 0.82), vec3(1.1, 1.07, 0.96), a);            // lighter and darker grass
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.05, 0.72), smoothstep(0.58, 0.82, b) * 0.75); }   // dry, yellower patches
        { // THE LAST BREATH: photo textures, sampled at two scales (rotated) so the tiling doesn't show
          mat2 R = mat2(0.8, -0.6, 0.6, 0.8); float mx = gn(vGW.xz * 0.05);
          #define S(t, k) mix(texture2D(t, vGW.xz / k).rgb, texture2D(t, R * vGW.xz / (k * 2.7)).rgb, mx)
          vec3 tex = S(tGrass, 4.0) * vSurf.x + S(tDirt, 2.6) * vSurf.y + S(tAsph, 4.0) * vSurf.z + S(tDust, 6.0) * vSurf.w;
          float vl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = mix(diffuseColor.rgb, tex * (0.55 + vl * 1.1), 0.82 * clamp(vSurf.x + vSurf.y + vSurf.z + vSurf.w, 0.0, 1.0)); }`)
      .replace('#include <opaque_fragment>', CLOUD_OUT);
  };
  m.customProgramCacheKey = () => 'ground-lb1';
  return m;
}

/* ---------- Outline post-process ---------- */
export class Outline {
  constructor(renderer) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: ('ontouchstart' in window) ? 2 : 4 });
    this.rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
        near: { value: 0.1 }, far: { value: 600 }, px: { value: new THREE.Vector2(1 / size.x, 1 / size.y) },
        ink: { value: new THREE.Color(0x2a2440) }, night: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) }, vig: { value: 0.22 }, inkAmt: { value: 0 }, time: { value: 0 }
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform float near; uniform float far;
        uniform vec2 px; uniform vec3 ink; uniform float night; uniform vec3 tint; uniform float vig; uniform float inkAmt; uniform float time; varying vec2 vUv;
        float lin(vec2 uv){ float d = texture2D(tDepth, uv).x; return (near * far) / (far - d * (far - near)); }
        void main(){
          vec4 c = texture2D(tColor, vUv);
          float D = lin(vUv);
          float w = clamp(1.6 - D / 25.0, 0.6, 1.6);            // v0.50: bolder ink up close (characters), thin far away
          float e = 0.0;
          e = max(e, abs(lin(vUv + vec2(px.x * w, 0.0)) - D));
          e = max(e, abs(lin(vUv - vec2(px.x * w, 0.0)) - D));
          e = max(e, abs(lin(vUv + vec2(0.0, px.y * w)) - D));
          e = max(e, abs(lin(vUv - vec2(0.0, px.y * w)) - D));
          float edge = smoothstep(0.05, 0.12, e / D) * (1.0 - smoothstep(50.0, 130.0, D));
          // THE LAST BREATH film grade (Days Gone-like): filmic tone curve, a little less saturation,
          // dust haze that lifts the far distance, and a fine grain. The ink outline is off (inkAmt = 0).
          vec3 col = c.rgb * 1.12;
          col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 0.88);
          col *= tint;                                                   // time-of-day grade
          col = mix(col, vec3(0.86, 0.62, 0.42) * (1.0 - night * 0.7), smoothstep(30.0, 220.0, D) * 0.18);   // airborne dust in the distance
          col = mix(col, ink * (0.75 + night * 0.5), inkAmt * edge * mix(0.85, 0.55, smoothstep(6.0, 30.0, D)));
          col += (fract(sin(dot(vUv * 913.0 + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.028;   // film grain
          vec2 vq = vUv - 0.5; col *= 1.0 - vig * pow(clamp(length(vq) * 1.45, 0.0, 1.0), 2.4);   // soft vignette
          gl_FragColor = vec4(max(col, 0.0), 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  setSize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt.setSize(s.x, s.y); this.mat.uniforms.px.value.set(1 / s.x, 1 / s.y);
  }
  render(scene, camera) {
    this.mat.uniforms.time.value = (this.mat.uniforms.time.value + 0.37) % 100;
    this.mat.uniforms.near.value = camera.near; this.mat.uniforms.far.value = camera.far;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.cam);
  }
}

/* ---------- Sky dome, sun, clouds, stars ---------- */
export function createSky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x9a5a3a) }, horizon: { value: new THREE.Color(0xc99a72) }, sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, sunCol: { value: new THREE.Color(0xffc58a) }, sunVis: { value: 1 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunVis; varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(horizon, top, smoothstep(0.0, 0.55, h));
        float s = dot(normalize(vDir), normalize(sunDir));
        c += sunCol * (smoothstep(0.9975, 0.998, s) * 1.2 + pow(max(s, 0.0), 40.0) * 0.35) * sunVis;   // hard disc + soft glow
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), mat);
  dome.renderOrder = -1; dome.frustumCulled = false;
  scene.add(dome);

  // Puffy anime clouds
  const clouds = new THREE.Group();
  const cMat = new THREE.MeshToonMaterial({ color: 0xb8a48c, gradientMap: gradient, fog: false, emissive: 0x8a5a3a, emissiveIntensity: 0.6 });   // dusty clouds under the orange sky
  const ball = new THREE.IcosahedronGeometry(1, 2);
  for (let i = 0; i < 26; i++) {
    const c = new THREE.Group();
    const n = 4 + Math.floor(Math.random() * 4);
    for (let j = 0; j < n; j++) {
      const m = new THREE.Mesh(ball, cMat);
      const r = 9 + Math.random() * 9;
      m.scale.set(r, r * 0.7, r);
      m.position.set((j - n / 2) * 11 + Math.random() * 5, Math.random() * 5 + (j === Math.floor(n / 2) ? 6 : 0), Math.random() * 8);
      c.add(m);
    }
    const a = Math.random() * Math.PI * 2, d = 200 + Math.random() * 230;
    c.position.set(Math.sin(a) * d, 120 + Math.random() * 60, Math.cos(a) * d);
    c.rotation.y = Math.random() * 6;
    clouds.add(c);
  }
  {   // performance: bake all cloud puffs into one mesh
    clouds.updateMatrixWorld(true); const parts = [];
    clouds.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); parts.push(g); } });
    clouds.clear(); clouds.add(new THREE.Mesh(merge(parts), cMat));
  }
  scene.add(clouds);

  // Stars
  const sp = [];
  for (let i = 0; i < 900; i++) {
    const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y) + 0.05; v.normalize().multiplyScalar(500);
    sp.push(v.x, v.y, v.z);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const sMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(sg, sMat);
  scene.add(stars);

  return {
    dome, clouds, stars, mat, cMat, sMat,
    // follow the camera so the sky is always "infinitely" far
    update(camera, dt) {
      dome.position.copy(camera.position); stars.position.copy(camera.position);
      clouds.position.x = camera.position.x * 0.9; clouds.position.z = camera.position.z * 0.9;
      clouds.rotation.y += dt * 0.004;
    }
  };
}

/* ---------- Merge simple geometries into one (trees, characters) ---------- */
// Paint a geometry one colour (stored per vertex, so many colours can share one material).
export function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export function merge(geos) {
  const parts = geos.map(g => g.index ? g.toNonIndexed() : g);
  const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const withColor = parts.some(g => g.attributes.color);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = withColor ? new Float32Array(count * 3).fill(1) : null;
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (col && g.attributes.color) col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

/* ---------- Wind (used by trees, grass and flags) ---------- */
export const wind = { time: { value: 0 }, strength: { value: 1 } };

// Bend the top of a mesh with the wind. Works for instanced meshes (each tree/blade gets its own phase).
export function windMaterial(mat, bendStart = 1.5, amount = 0.035) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWindT = wind.time; sh.uniforms.uWindS = wind.strength;
    Object.assign(sh.uniforms, groundFx.uniforms);
    sh.fragmentShader = 'varying vec3 vGW;\n' + NOISE + sh.fragmentShader.replace('#include <opaque_fragment>', CLOUD_OUT);
    sh.vertexShader = 'uniform float uWindT; uniform float uWindS; varying vec3 vGW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vGW = (modelMatrix * wp).xyz; }`).replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec2 ip = vec2(0.0);
        #ifdef USE_INSTANCING
          ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #endif
        float bend = max(0.0, transformed.y - ${bendStart.toFixed(2)}) * ${amount.toFixed(4)} * uWindS;
        transformed.x += sin(uWindT * 1.6 + ip.x * 0.21 + ip.y * 0.13) * bend + sin(uWindT * 4.1 + ip.y) * bend * 0.25;
        transformed.z += cos(uWindT * 1.2 + ip.x * 0.17) * bend * 0.6;
      }`);
  };
  mat.customProgramCacheKey = () => 'wind' + bendStart + amount;
  return mat;
}

