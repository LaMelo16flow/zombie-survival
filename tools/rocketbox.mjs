// Convert a Microsoft Rocketbox avatar (MIT licence, github.com/microsoft/Microsoft-Rocketbox) into a game model.
//
//   node tools/rocketbox.mjs <avatar folder> assets/chars/<name>.json
//
// Needs: three@0.170 in /tmp/fbx/node_modules (for FBXLoader/GLTFExporter), Playwright, a local server on :8790
// serving /tmp/fbx, and the avatar folder linked under /tmp/fbx/rb. The FBX is loaded with three.js's FBXLoader
// in a browser page, given small JPEG/PNG textures, cut down to the face shapes the game uses, and exported to
// glTF; tools/rocketbox-pack.py then makes the face shapes sparse and adds VRM-style bone names so js/vrm.js
// can dress the puppet with it.
import { chromium } from '/tmp/pwnode/node_modules/playwright-core/index.mjs';
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';

const [dir, out] = process.argv.slice(2);
const name = path.basename(dir), tmp = `/tmp/fbx/conv/${name}`; fs.mkdirSync(tmp, { recursive: true });
// textures: colour maps only, 1024 px (head 1024, body 1024, hair/lashes PNG 512)
execFileSync('python3', ['-c', `
import os,sys
from PIL import Image
d,o=sys.argv[1],sys.argv[2]
for f in sorted(os.listdir(d+'/Textures')):          # <material>_color[_variant].tga -> <material>.jpg/png (first variant)
    if '_color' not in f or not f.endswith('.tga'): continue
    base=f.split('_color')[0]
    if os.path.exists(o+'/'+base+'.jpg') or os.path.exists(o+'/'+base+'.png'): continue
    im=Image.open(d+'/Textures/'+f); s=1024 if ('body' in f or 'head' in f) else 512; im.thumbnail((s,s),Image.LANCZOS)
    if im.mode=='RGBA' and im.getchannel('A').getextrema()[0] < 250: im.save(o+'/'+base+'.png',optimize=True)
    else: im.convert('RGB').save(o+'/'+base+'.jpg',quality=88)
`, dir, tmp]);
const fbx = fs.existsSync(`${dir}/Export/${name}_facial.fbx`) ? `${name}_facial.fbx` : `${name}.fbx`;
fs.rmSync(`/tmp/fbx/conv/${name}/src.fbx`, { force: true }); fs.copyFileSync(`${dir}/Export/${fbx}`, `${tmp}/src.fbx`);

// the face shapes the game's expressions use (ARKit / FACS names in Rocketbox)
const KEEP = ['AK_09_EyeBlinkLeft', 'AK_10_EyeBlinkRight', 'AU_04_BrowLowerer', 'AU_09_NoseWrinkler', 'AK_46_MouthStretchLeft', 'AK_47_MouthStretchRight',
  'AK_03_BrowInnerUp', 'AU_44_Squint', 'AK_30_MouthFrownLeft', 'AK_31_MouthFrownRight', 'AK_44_MouthSmileLeft', 'AK_45_MouthSmileRight', 'AU_06_CheekRaiser',
  'AK_21_EyeWideLeft', 'AK_22_EyeWideRight', 'AK_25_JawOpen', 'AA_VI_13_O'];

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:8790/view.html'); await p.waitForFunction(() => window.ready);
const glb = await p.evaluate(async ([base, KEEP]) => {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const o = await new FBXLoader().loadAsync(base + 'src.fbx');
  const tl = new THREE.TextureLoader(), tex = async f => { try { const t = await tl.loadAsync(base + f); t.flipY = true; t.colorSpace = THREE.SRGBColorSpace; return t; } catch { return null; } };
  const files = {};
  const names = new Set(); o.traverse(c => { if (c.isMesh) for (const m of [c.material].flat()) names.add(m.name); });
  for (const n of names) files[n] = (await tex(n + '.jpg')) || (await tex(n + '.png'));
  // the face bones' rest pose has the jaw open and brows down; the file's first animation frame holds the neutral face
  const FACE_BONE = /Eye|Jaw|Lip|Mouth|Tongue|Masseter|Caninus|Cheek|brow|Nose/i;
  if (o.animations[0]) {
    const clip = o.animations[0].clone(); clip.tracks = clip.tracks.filter(t => FACE_BONE.test(t.name.split('.')[0]));
    const mx = new THREE.AnimationMixer(o); mx.clipAction(clip).play(); mx.update(0); mx.stopAllAction();
    window.__faceTracks = clip.tracks.length;
  }
  o.animations = [];
  o.traverse(c => {
    if (!c.isMesh) return;
    c.material = [c.material].flat().map(m => {
      const cut = /opacity/.test(m.name);
      const n = new THREE.MeshStandardMaterial({ name: m.name, map: files[m.name] || null, roughness: 0.85, metalness: 0,
        transparent: false, alphaTest: cut ? 0.5 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide });
      return n;
    });
    if (c.material.length === 1) c.material = c.material[0];
    const g = c.geometry;
    if (g.morphAttributes.position) {
      const dict = c.morphTargetDictionary, keep = KEEP.map(n => Object.keys(dict).find(k => k.endsWith('.' + n) || k === n)).filter(Boolean);
      g.morphAttributes.position = keep.map(k => g.morphAttributes.position[dict[k]]);
      delete g.morphAttributes.normal;
      c.morphTargetDictionary = Object.fromEntries(keep.map((k, i) => [k.replace(/^.*\./, ''), i]));
      c.morphTargetInfluences = keep.map(() => 0);
    }
  });
  // metres, facing -Z (like VRM 0.x)
  o.scale.setScalar(0.01); o.rotation.y = Math.PI; o.updateMatrixWorld(true);
  const s = new THREE.Scene(); s.add(o);
  const ab = await new GLTFExporter().parseAsync(s, { binary: true, onlyVisible: false });
  return Array.from(new Uint8Array(ab));
}, [`/conv/${name}/`, KEEP]);
await b.close();
fs.writeFileSync(`${tmp}/model.glb`, Buffer.from(glb));
execFileSync('python3', ['tools/rocketbox-pack.py', `${tmp}/model.glb`, out], { stdio: 'inherit' });
