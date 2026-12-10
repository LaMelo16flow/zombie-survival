// Motion-capture clips from Microsoft Rocketbox (MIT) for the realistic people: idle, walk, run, sprint, crouch,
// injured / drunk walks for zombies. Same 3ds Max Biped skeleton as the people, so clips play on them directly.
//
//   node tools/rocketbox-clips.mjs <Rocketbox Assets/Animations folder> assets/chars/clips.json
//
// Needs the same setup as tools/rocketbox.mjs (three@0.170 in /tmp/fbx, server on :8790 serving /tmp/fbx).
// Keeps body bones only (no fingers or face), rotation for every bone and position for the pelvis, at 30 fps,
// in place (the walk-forward motion is removed: the game moves the character itself).
import { chromium } from '/tmp/pwnode/node_modules/playwright-core/index.mjs';
import fs from 'fs';

const [dir, out] = process.argv.slice(2);
const CLIPS = {   // game name: [male file, female file]
  idle: ['all_animations_max_motextr_static/m_idle_neutral_01', 'all_animations_max_motextr_static/f_idle_neutral_01'],
  walk: ['all_animations_max_motextr_xy/m_walk_neutral', 'all_animations_max_motextr_xy/f_walk_neutral'],
  run: ['all_animations_max_motextr_xy/m_run_neutral', 'all_animations_max_motextr_xy/f_run_neutral'],
  sprint: ['all_animations_max_motextr_xy/m_run_fast_01', 'all_animations_max_motextr_xy/f_run_fast_01'],
  crouch: ['all_animations_max_motextr_static/m_crouch_idle', 'all_animations_max_motextr_static/f_crouch_idle'],
  shamble: ['all_animations_max_motextr_xy/m_walk_drunk', 'all_animations_max_motextr_xy/f_walk_injured'],
  lurch: ['all_animations_max_motextr_xy/m_run_injured', 'all_animations_max_motextr_xy/f_walk_injured'],
};
fs.mkdirSync('/tmp/fbx/clips', { recursive: true });
for (const [m, f] of Object.values(CLIPS)) for (const c of [m, f]) fs.copyFileSync(`${dir}/${c}.max.fbx`, `/tmp/fbx/clips/${c.split('/')[1]}.fbx`);

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:8790/view.html'); await p.waitForFunction(() => window.ready);
const result = {};
for (const [name, files] of Object.entries(CLIPS)) {
  result[name] = [];
  for (const file of files) {
    const clip = await p.evaluate(async (file) => {
      const o = await new FBXLoader().loadAsync('/clips/' + file + '.fbx'); const a = o.animations[0];
      const BODY = /^Bip01(_(Pelvis|Spine\d?|Neck\d?|Head|[LR]_(Clavicle|UpperArm|Forearm|Hand|Thigh|Calf|Foot|Toe0)))?$/;
      const FPS = 30, n = Math.max(2, Math.round(a.duration * FPS) + 1), times = Array.from({ length: n }, (_, i) => +(i / FPS).toFixed(4));
      const tracks = [];
      for (const t of a.tracks) {
        const [bone, prop] = t.name.split('.');
        if (!BODY.test(bone)) continue;
        if (prop === 'quaternion' || (prop === 'position' && (bone === 'Bip01' || bone === 'Bip01_Pelvis'))) {
          const interp = t.createInterpolant(), vals = [];
          for (const tm of times) { const v = interp.evaluate(Math.min(tm, a.duration)); for (const x of v) vals.push(+x.toFixed(prop === 'position' ? 2 : 4)); }
          tracks.push({ n: bone, p: prop === 'quaternion' ? 'q' : 'p', v: vals });
        }
      }
      // in place: the body keeps its bounce and sway, not the distance walked (remove the drift on the two
      // flat axes; the up axis is the one holding the hip height)
      for (const pt of tracks.filter(t => t.p === 'p')) {
        const up = 1;   // FBXLoader gives Y-up
        const N = pt.v.length / 3;
        for (const k of [0, 1, 2]) { if (k === up && pt.n === 'Bip01') continue; const a0 = pt.v[k], a1 = pt.v[(N - 1) * 3 + k];
          for (let i = 0; i < N; i++) pt.v[i * 3 + k] = +(pt.v[i * 3 + k] - a0 - (a1 - a0) * i / (N - 1)).toFixed(2); }
        pt.up = up;
      }
      return { file, duration: +a.duration.toFixed(3), fps: FPS, frames: n, tracks };
    }, file.split('/')[1]);
    result[name].push(clip);
    const pt = clip.tracks.find(t => t.n === 'Bip01' && t.p === 'p'); const last = pt ? [pt.up, Math.min(...pt.v.filter((_, i) => i % 3 === pt.up)), Math.max(...pt.v.filter((_, i) => i % 3 === pt.up))] : [];
    console.log(name, clip.file, clip.duration + 's', clip.tracks.length, 'tracks', 'root up-axis, min, max', last.join(','));
  }
}
await b.close();
fs.writeFileSync(out, JSON.stringify(result));
console.log(out, (fs.statSync(out).size / 1e6).toFixed(2), 'MB');
