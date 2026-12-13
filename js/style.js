import * as THREE from '../lib/three.module.min.js';

/*
  STYLISED LOOK (v0.38: softer)
  • toon(): soft stylised shading — a smooth ramp from shadow to light instead of hard bands
  • Outline: a post-process pass that draws ink lines wherever depth jumps (silhouettes)
  • Sky: painted gradient dome with sun, puffy clouds and stars
*/

// a soft round dot for particles (ash, dust motes, snow): points are drawn as squares without it
export const SOFT_DOT = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

// a shaft of dusty light (through a crack in a ceiling, a broken window): an open cone drawn additively, brightest
// at the top and fading at its edges and its foot, so it never looks like a solid object
const SHAFT_MAT = new THREE.ShaderMaterial({
  uniforms: { col: { value: new THREE.Color(1.0, 0.82, 0.6) }, k: { value: 0.32 } },
  vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
    void main(){ vY = uv.y; vec4 wp = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-wp.xyz); gl_Position = projectionMatrix * wp; }`,
  fragmentShader: `uniform vec3 col; uniform float k; varying float vY; varying vec3 vN; varying vec3 vV;
    void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); float a = k * edge * smoothstep(0.0, 0.6, vY) * (0.55 + 0.45 * vY); gl_FragColor = vec4(col * a, 1.0); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
});
export function lightShaft(r0, r1, h) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 20, 1, true), SHAFT_MAT); m.castShadow = false; m.receiveShadow = false; m.renderOrder = 5; return m; }

/* ---------- Toon materials ---------- */
const gradient = (() => {
  // shadow → light, sampled smoothly: soft gradients with a gentle shoulder, toy-like rather than flat cel bands
  const v = [118, 150, 190, 228, 250, 255];
  const d = new Uint8Array(v.flatMap(x => [x, x, x, 255]));
  const t = new THREE.DataTexture(d, v.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();
// Low graphics keeps cheap Lambert shading; everything else gets physically based materials (light from the sky
// map, normal and roughness maps). Decided once at start from the saved setting, or from the graphics chip on Auto.
export const LOW_GFX = (() => {
  let q = 'auto'; try { q = JSON.parse(localStorage.getItem('deadground.settings') || '{}').quality || 'auto'; } catch {}
  if (q !== 'auto') return q === 'low';
  try { const gl = document.createElement('canvas').getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|basic render|(^|[^u])hd graphics|gma /.test(name); } catch { return false; }
})();
/* ---------- ISOMETRIC: seeing through walls (Zomboid-style) ----------
   Walls, roofs and trees between the camera and you are cut down: near you down to knee height, farther away only
   what rises above the line from the camera to your feet. Indoors, everything above ceiling height round you goes.
   uSee = (your x, y, z, hole half-width; 0 = off), uSeeD = (camera direction x, z on the ground, tan(pitch), ceiling cut). */
export const SEE = { uSee: { value: new THREE.Vector4(0, 0, 0, 0) }, uSeeD: { value: new THREE.Vector4(0, 0, 0, 0) } };
const SEE_GL = `if (uSee.w > 0.0) { vec2 sd2 = vSeeW.xz - uSee.xz; float sAl = dot(sd2, uSeeD.xy), sSide = abs(sd2.x * uSeeD.y - sd2.y * uSeeD.x);
    if (sAl > -0.6 && sSide < uSee.w + max(sAl, 0.0) * 0.18 && vSeeW.y > uSee.y + max(0.55, sAl * uSeeD.z * 0.85 + 0.3)) discard;
    if (uSeeD.w > 0.0 && vSeeW.y > uSee.y + uSeeD.w && dot(sd2, sd2) < 400.0) discard; }`;
export function seeThrough(sh) {   // call from a material's onBeforeCompile: the hole above applies to it
  sh.uniforms.uSee = SEE.uSee; sh.uniforms.uSeeD = SEE.uSeeD;
  sh.vertexShader = 'varying vec3 vSeeW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
    { vec4 sw4 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        sw4 = instanceMatrix * sw4;
      #endif
      vSeeW = (modelMatrix * sw4).xyz; }`);
  sh.fragmentShader = 'uniform vec4 uSee, uSeeD; varying vec3 vSeeW;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n' + SEE_GL);
}
export function withSee(m) {   // give an existing material the hole (keeps its own onBeforeCompile)
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); seeThrough(sh); };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|see';
  return m;
}
const cache = new Map();
export function toon(color = 0xffffff, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!opts.unique && cache.has(key)) return cache.get(key);
  const { unique, see, ...rest } = opts;
  // THE LAST BREATH: smooth (Lambert) shading instead of cel bands, so the world matches the realistic people
  const plain = !rest.map && !rest.transparent && !rest.emissive && !rest.vertexColors && !opts.clean;
  const m = LOW_GFX ? new THREE.MeshLambertMaterial({ color, ...rest })
    : plain ? grimyPBR(color, rest)                                     // weathered: grime, bumps, a muted colour
    : new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, ...rest });
  if (see) withSee(m);   // a building or a tree: cut away in the isometric view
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
function pbrTex(name, srgb) {   // Poly Haven CC0 photo materials (assets/tex/pbr): colour, and normal xy + roughness packed in one file
  const t = TL.load(`assets/tex/pbr/${name}.webp`);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const SURF = LOW_GFX
  ? { tGrass: { value: realTex('grass') }, tDirt: { value: realTex('dirt') }, tAsph: { value: realTex('asphalt') }, tDust: { value: realTex('dust') }, tConc: { value: realTex('concrete') } }
  : { tGrass: { value: pbrTex('grass', true) }, tDirt: { value: pbrTex('dirt', true) }, tAsph: { value: pbrTex('asphalt', true) }, tDust: { value: pbrTex('hardpan', true) }, tConc: { value: pbrTex('concrete', true) },
      nGrass: { value: pbrTex('grass_nr') }, nDirt: { value: pbrTex('dirt_nr') }, nAsph: { value: pbrTex('asphalt_nr') }, nDust: { value: pbrTex('hardpan_nr') }, nConc: { value: pbrTex('concrete_nr') } };
export function grimy(color) {   // with a colour: a plain coloured surface with the same grime (walls: cut away in the isometric view)
  if (!LOW_GFX) return withSee(grimyPBR(color));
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
  return withSee(m);
}

// PC: the same weathered concrete, projected from three sides, now with its bumps (normal map) and how rough it is
function grimyPBR(color, extra = {}) {
  const m = new THREE.MeshStandardMaterial(color === undefined ? { vertexColors: true, roughness: 1, metalness: 0, ...extra } : { color, roughness: 1, metalness: 0, ...extra });
  m.onBeforeCompile = sh => {
    sh.uniforms.tConc = SURF.tConc; sh.uniforms.nConc = SURF.nConc;
    sh.vertexShader = 'varying vec3 vGW2; varying vec3 vGN2;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vGW2 = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN2 = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = 'uniform sampler2D tConc, nConc; varying vec3 vGW2; varying vec3 vGN2;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 tw = abs(vGN2); tw = pow(tw, vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
        vec3 tp = vGW2 / 3.2;
        vec4 nX = texture2D(nConc, tp.zy), nY = texture2D(nConc, tp.xz), nZ = texture2D(nConc, tp.xy);
        { float g = dot(texture2D(tConc, tp.zy).rgb, vec3(.333)) * tw.x + dot(texture2D(tConc, tp.xz).rgb, vec3(.333)) * tw.y + dot(texture2D(tConc, tp.xy).rgb, vec3(.333)) * tw.z;
          diffuseColor.rgb *= mix(1.0, g / 0.55, 0.7);
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, 0.72); }`)   // paint faded by years of ash and sun
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(0.55 + (nX.b * tw.x + nY.b * tw.y + nZ.b * tw.z) * 0.5, 0.6, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 a = (nX.rg * 2.0 - 1.0) * 0.9, b = (nY.rg * 2.0 - 1.0) * 0.9, c = (nZ.rg * 2.0 - 1.0) * 0.9;   // whiteout-style blend of the three projections
          vec3 nw = normalize(vGN2 + vec3(0.0, a.y, a.x) * tw.x + vec3(b.x, 0.0, b.y) * tw.y + vec3(c.x, c.y, 0.0) * tw.z);
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`);
  };
  m.customProgramCacheKey = () => 'grimy-pbr1';
  return m;
}

export function groundMaterial() {
  if (!LOW_GFX) return groundPBR();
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

// PC tower fronts: the walls are plain boxes; this paints floors of windows onto them. Every window is different:
// black and broken, boarded up, dirty glass that catches the sky, or (rarely) a lamp still burning. Ledges at
// every floor, soot streaks running down from the windows, a ground floor of shopfronts and shutters.
export function facadeMaterial(cityY = 0) {
  const m = grimyPBR();
  const base = m.onBeforeCompile;
  m.onBeforeCompile = sh => {
    base(sh);
    sh.uniforms.uCityY = { value: cityY };
    sh.fragmentShader = 'uniform float uCityY;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fWin = 0.0, fEdge = 0.0, fLedge = 0.0, fLit = 0.0, fGlass = 0.0; vec2 fT = vec2(0.0);
        if (abs(vGN2.y) < 0.5) {
          float u = abs(vGN2.x) > 0.5 ? vGW2.z : vGW2.x, v = vGW2.y - uCityY;
          float fl = floor(v / 3.4), bay = floor(u / 3.0);
          vec2 c = vec2(fract(u / 3.0), fract(v / 3.4));
          float hsh = fract(sin(dot(vec2(fl, bay), vec2(12.9898, 78.233)) + floor(vGW2.x * 0.05) * 3.1 + floor(vGW2.z * 0.05) * 1.7) * 43758.5453);
          vec2 lo = fl < 0.5 ? vec2(0.06, 0.04) : vec2(0.2, 0.28), hi = fl < 0.5 ? vec2(0.94, 0.8) : vec2(0.8, 0.8);   // shopfronts at street level
          vec2 in1 = smoothstep(lo, lo + 0.015, c) * (1.0 - smoothstep(hi - 0.015, hi, c));
          fWin = in1.x * in1.y;
          vec2 e = smoothstep(lo - 0.05, lo, c) * (1.0 - smoothstep(hi, hi + 0.05, c));
          fEdge = e.x * e.y - fWin;                                                   // the frame around each window
          fT = vec2(c.x < lo.x + 0.05 ? -1.0 : c.x > hi.x - 0.05 ? 1.0 : 0.0, c.y < lo.y + 0.05 ? -1.0 : c.y > hi.y - 0.05 ? 1.0 : 0.0);
          fLedge = smoothstep(0.0, 0.02, c.y) * (1.0 - smoothstep(0.06, 0.08, c.y));     // floor slab
          float streak = (1.0 - smoothstep(0.0, 0.9, abs(c.x - 0.5) * 2.0 - 0.3)) * smoothstep(lo.y + 0.02, 0.0, c.y) * (0.35 + 0.65 * fract(hsh * 7.3));
          diffuseColor.rgb *= 1.0 - 0.32 * streak;                                    // soot washed down from the window above
          diffuseColor.rgb *= 1.0 + fLedge * 0.18 - fEdge * 0.12;
          if (fWin > 0.0) {
            vec3 wc;
            if (fl < 0.5) wc = hsh < 0.5 ? vec3(0.28, 0.27, 0.25) * (0.7 + 0.3 * step(0.5, fract(c.y * 14.0))) : vec3(0.03);   // rolled-down shutter, or a gaping shopfront
            else if (hsh < 0.42) wc = vec3(0.025, 0.024, 0.022);                                 // dark, glass gone
            else if (hsh < 0.56) wc = vec3(0.32, 0.24, 0.17) * (0.8 + 0.2 * step(0.5, fract(c.y * 9.0)));   // boarded up
            else if (hsh < 0.985) { wc = vec3(0.07, 0.08, 0.085); fGlass = 1.0; }                 // dirty glass
            else { wc = vec3(0.9, 0.55, 0.25); fLit = 1.0; }                                     // someone still has a lamp
            diffuseColor.rgb = mix(diffuseColor.rgb, wc, fWin);
          }
        }`)
      .replace('roughnessFactor = clamp(0.55 + (nX.b * tw.x + nY.b * tw.y + nZ.b * tw.z) * 0.5, 0.6, 1.0);',
        'roughnessFactor = mix(clamp(0.55 + (nX.b * tw.x + nY.b * tw.y + nZ.b * tw.z) * 0.5, 0.6, 1.0), 0.25, fGlass * fWin);')
      .replace('normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }', `{   // the window frames and ledges catch the light: tilt the normal at their edges
            vec3 tU = abs(vGN2.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
            nw = normalize(nw + (tU * fT.x + vec3(0.0, 1.0, 0.0) * fT.y) * fEdge * 0.9 + vec3(0.0, 0.6, 0.0) * fLedge); }
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.55, 0.22) * fLit * fWin * 1.4;`);
  };
  m.customProgramCacheKey = () => 'facade1';
  return m;
}

// PC ground: ash, dirt, asphalt and cracked hardpan photo materials blended by the 'surf' weights, with their
// bumps and roughness; the old colour patches and cloud shadows stay
function groundPBR() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, groundFx.uniforms, SURF);
    sh.vertexShader = 'attribute vec4 surf; varying vec4 vSurf; varying vec3 vGW; varying vec3 vGN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vSurf = surf; vGN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'uniform sampler2D tGrass, tDirt, tAsph, tDust, nGrass, nDirt, nAsph, nDust; varying vec4 vSurf; varying vec3 vGW; varying vec3 vGN;\n' + NOISE + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        mat2 R = mat2(0.8, -0.6, 0.6, 0.8); float mx = gn(vGW.xz * 0.05);
        vec4 wS = vSurf / max(0.001, vSurf.x + vSurf.y + vSurf.z + vSurf.w); float cover = clamp(vSurf.x + vSurf.y + vSurf.z + vSurf.w, 0.0, 1.0);
        #define S(t, k) mix(texture2D(t, vGW.xz / k), texture2D(t, R * vGW.xz / (k * 2.7)), mx)
        vec4 nrm = S(nGrass, 4.0) * wS.x + S(nDirt, 3.0) * wS.y + S(nAsph, 4.0) * wS.z + S(nDust, 5.0) * wS.w;
        { vec3 tex = S(tGrass, 4.0).rgb * wS.x + S(tDirt, 3.0).rgb * wS.y + S(tAsph, 4.0).rgb * wS.z + S(tDust, 5.0).rgb * wS.w;
          float vl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          if (uPatch > 0.5) { float a = gn(vGW.xz * 0.035) * 0.6 + gn(vGW.xz * 0.11) * 0.4; tex *= mix(0.86, 1.08, a); }   // large light and dark patches break the tiling
          diffuseColor.rgb = mix(diffuseColor.rgb, tex * (0.6 + vl * 0.9), 0.9 * cover); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.95, clamp(nrm.b * 1.05, 0.55, 1.0), cover);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 t = (nrm.rg * 2.0 - 1.0) * 1.1 * cover; vec3 gw = normalize(vGN);
          normal = normalize((viewMatrix * vec4(normalize(gw + vec3(t.x, 0.0, -t.y)), 0.0)).xyz); }`)
      .replace('#include <opaque_fragment>', CLOUD_OUT);
  };
  m.customProgramCacheKey = () => 'ground-pbr1';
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
        ink: { value: new THREE.Color(0x2a2440) }, night: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) }, vig: { value: 0.3 }, inkAmt: { value: 0 }, time: { value: 0 }, aoAmt: { value: 0 }
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform float near; uniform float far;
        uniform vec2 px; uniform vec3 ink; uniform float night; uniform vec3 tint; uniform float vig; uniform float inkAmt; uniform float time; uniform float aoAmt; varying vec2 vUv;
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
          if (aoAmt > 0.0 && D < 90.0) {   // screen-space ambient occlusion from the depth buffer: darker corners, contact shadows
            float r = clamp(1.4 / D, 0.0025, 0.04), ao = 0.0;
            for (int i = 0; i < 10; i++) { float a = float(i) * 2.39996 + fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5) * 6.283;
              float rr = r * (0.3 + 0.7 * fract(float(i) * 0.618));
              float ds = lin(vUv + vec2(cos(a), sin(a)) * rr * vec2(px.y / px.x, 1.0));
              float dd = D - ds; ao += smoothstep(0.02, 0.35, dd) * (1.0 - smoothstep(0.8, 2.4, dd)); }
            col *= 1.0 - aoAmt * 0.55 * (ao / 10.0) * (1.0 - smoothstep(40.0, 90.0, D)); }
          col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 0.7);                                       // muted, Zomboid-like: colour is quiet
          col *= mix(vec3(0.9, 0.97, 1.05), vec3(1.05, 1.0, 0.93), smoothstep(0.08, 0.6, l));   // cool shadows, warm light
          col *= tint;                                                   // time-of-day grade
          col = mix(col, vec3(0.72, 0.75, 0.77) * (1.0 - night * 0.7), smoothstep(30.0, 220.0, D) * 0.16);   // summer haze in the distance
          col = mix(col, ink * (0.75 + night * 0.5), inkAmt * edge * mix(0.85, 0.55, smoothstep(6.0, 30.0, D)));
          col += (fract(sin(dot(vUv * 913.0 + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.024 * (0.3 + 0.7 * smoothstep(0.02, 0.4, l));   // film grain, finer in the dark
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
  const cMat = new THREE.MeshToonMaterial({ color: 0xa09484, gradientMap: gradient, fog: false, emissive: 0x6a5e52, emissiveIntensity: 0.5, transparent: true, opacity: LOW_GFX ? 1 : 0 });   // PC: no cartoon clouds, the haze is the sky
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
  scene.add(clouds); clouds.visible = LOW_GFX;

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

