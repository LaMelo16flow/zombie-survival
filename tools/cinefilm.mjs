// Films THE LAST BREATH's cut-scenes one after another on a stepped clock (30 fps): JPEG frames per scene, plus cues.json
// (which narration line and music cue starts on which frame) so tools/cinefilm-mix.sh can lay the sound under it.
//   python3 -m http.server 8765 &   then   node tools/cinefilm.mjs <out folder> [every Nth frame, 1 = film] [scene,scene,...]
// Scenes: prologue wake elias gate end2 run courtyard council wreck camp kilo over glass end4 ('all'); then the frame rate (default 30)
import { chromium } from 'playwright-core';
import fs from 'fs';
const base = process.env.URL || 'http://localhost:8765/', OUT = process.argv[2] || '/tmp/cinefilm', EVERY = +(process.argv[3] || 1);
const ONLY = process.argv[4] && process.argv[4] !== 'all' ? new Set(process.argv[4].split(',')) : null, FPS = +(process.argv[5] || 30);
fs.mkdirSync(OUT, { recursive: true });
const VIRTUAL = `(()=>{let vt=performance.now(); const q=[]; const realNow=performance.now.bind(performance);
window.__virtual=false; performance.now=()=>window.__virtual?vt:realNow();
const rAF=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=cb=>{ if(window.__virtual){q.push(cb);return 1;} return rAF(t=>cb(performance.now())); };
window.__goVirtual=()=>{vt=realNow(); window.__virtual=true;};
window.__frame=0;
window.__step=(n,ms)=>{ms=ms||1000/30; for(let i=0;i<n;i++){vt+=ms; window.__frame++; const c=q.splice(0); for(const f of c){ try{ f(vt); }catch(e){ console.error('FRAME ERROR '+e.message+' | '+String(e.stack).split(String.fromCharCode(10)).slice(1,5).join(' | ')); } } } };
try{localStorage.setItem('deadground.settings',JSON.stringify({quality:'high',tips:false}))}catch(e){}})();`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errs = []; page.on('pageerror', e => errs.push('ERR ' + e.message)); page.on('console', m => { if (/FRAME ERROR|system error|scene |shot /.test(m.text())) { errs.push(m.text().slice(0, 300)); console.log('  ' + m.text().slice(0, 300)); } });
await page.addInitScript(VIRTUAL);
const js = (f, a) => page.evaluate(f, a);
const draw = on => js(on => { if (!G.__r) { G.__r = G.renderer.render.bind(G.renderer); G.__o = G.outline.render.bind(G.outline); } G.renderer.render = on ? G.__r : () => {}; G.outline.render = on ? G.__o : () => {}; }, on);
const step = n => js(n => __step(n), n);
const inScene = () => js(() => document.body.classList.contains('lb-pro'));
const t0 = Date.now(), log = (...a) => console.log(`  [${((Date.now() - t0) / 60000).toFixed(1)}m]`, ...a);

await page.goto(base + '?nosw');
await page.waitForFunction(() => window.G && document.getElementById('btn-new'), null, { timeout: 120000 }); await page.waitForTimeout(1500);
await js(() => __goVirtual());   // the title screen stops drawing: swiftshader is slow
const click = sel => js(sel => document.querySelector(sel)?.click(), sel);
await click('#btn-new'); await step(2); await page.waitForSelector('#cc-go', { state: 'attached' }); await page.waitForTimeout(3000); await step(2);
await click('[data-tab="story"]'); await step(1); await click('[data-diff="story"]'); await step(1);
await click('#cc-go');
await draw(false);
for (let i = 0; i < 600 && !(await inScene()); i++) { await step(1); await page.waitForTimeout(100); }
log('prologue ready; letting models and textures load');
await page.waitForTimeout(25000);
// the sound: every narration line and music cue, with the frame it starts on
await js(async () => {
  const V = await import('./js/voice.js'); window.__cues = []; window.__Z = await import('./js/zombies.js');
  const say = G.voice.say; G.voice.say = (voice, text) => { const r = say(voice, text); if (r !== null) __cues.push({ f: __frame, kind: 'voice', file: `audio/voice/${voice}/${V.hash(V.norm(text))}.mp3`, text }); return r; };
  const cue = G.music.cue; G.music.cue = (name, o) => { __cues.push({ f: __frame, kind: 'music', name }); return cue(name, o); };
  setInterval(() => { const s = G.save.stats; s.hp = s.maxHp; s.air = 100; s.hunger = s.thirst = 95; }, 400);   // the tool teleports through toxic air
});
// Frames are read straight off the WebGL canvas (a page screenshot costs seconds in swiftshader) and laid under the
// page's own overlay (letterbox bars and captions), which is screenshotted only when it changes.
// swiftshader can't afford the film pass's 4x MSAA and screen-space AO at 30 fps: the capture turns both off (the grade,
// dust haze, grain and vignette stay)
await js(() => { const o = G.outline; o.rt.dispose(); o.rt.samples = 0; o.mat.uniforms.aoAmt.value = 0; });
await js(() => {
  window.__ov = null;
  window.__ovKey = () => { const c = document.getElementById('lb-cap'); return document.body.classList.contains('cine') + '|' + (c ? c.className + c.innerHTML : ''); };   // (other body classes blink)
  window.__compose = () => { const gl = G.renderer.domElement, c = window.__cc || (window.__cc = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })), x = c.getContext('2d');
    x.drawImage(gl, 0, 0, 1280, 720); if (__ov) x.drawImage(__ov, 0, 0, 1280, 720); return c.toDataURL('image/jpeg', 0.92).slice(23); };
  window.__redraw = () => { (G.settings?.outlines !== false ? G.__o : G.__r)(G.scene, G.camera); return __compose(); };
});
let ovKey = null;
async function overlay() {   // the DOM on its own: no canvas, no page background, no Skip button
  await js(() => { G.renderer.domElement.style.visibility = 'hidden'; document.documentElement.style.background = document.body.style.background = 'transparent'; const k = document.getElementById('lb-skip'); if (k) k.style.display = 'none'; });
  await page.waitForTimeout(450);   // CSS fades run on the real clock
  const png = await page.screenshot({ type: 'png', omitBackground: true });
  await js(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); window.__ov = im; G.renderer.domElement.style.visibility = ''; }, png.toString('base64'));
  ovKey = await js(() => __ovKey());
}
let n = 0;
const scenes = [];
async function film(name, maxSec = 40) {
  const want = !ONLY || ONLY.has(name);
  for (let i = 0; i < 90 && !(await inScene()); i++) await step(1);
  if (!(await inScene())) { log('NO SCENE for', name); return; }
  const f0 = await js(() => __frame), dir = `${OUT}/${String(scenes.length).padStart(2, '0')}_${name}`;
  if (want) fs.mkdirSync(dir, { recursive: true });
  let k = 0;
  let drawing = false;
  while (k < maxSec * FPS) {
    const grab = want && k > 0 && k % EVERY === 0;   // (frame 0 can still show the HUD)
    if (grab !== drawing) { await draw(grab); drawing = grab; }
    const tf = Date.now(), r = await js(([grab, ms]) => { const a = __Z.zombies.filter(z => z.alive).length; __step(1, ms); const b = __Z.zombies.filter(z => z.alive).length;   // a Burned falls: a blade hit in the mix
      for (let i = b; i < a; i++) __cues.push({ f: __frame, kind: 'kill' }); const on = document.body.classList.contains('lb-pro'); G.outline.mat.uniforms.aoAmt.value = 0;
      return { on, key: __ovKey(), img: on && grab ? __compose() : null }; }, [grab, 1000 / FPS]);
    if (!r.on) break;
    if (process.env.TIMING && k < 40) console.log('  t', k, Date.now() - tf, r.key !== ovKey ? 'overlay' : '');
    if (grab) {
      let img = r.img; if (r.key !== ovKey) { await overlay(); img = await js(() => __redraw()); }
      fs.writeFileSync(`${dir}/${String(k).padStart(5, '0')}.jpg`, Buffer.from(img, 'base64'));
    }
    k++;
  }
  await draw(false);
  scenes.push({ name, f0, frames: k, dir: want ? dir : null }); log(name, k, 'frames');
  fs.writeFileSync(`${OUT}/cues.json`, JSON.stringify({ fps: FPS, scenes, cues: await js(() => __cues) }, null, 1));   // after every scene, so a stopped run keeps its sound
  await step(20);
}
const closeModal = () => js(() => { for (let i = 0; i < 4; i++) { const b = document.querySelector('#modal:not(.hidden) [data-c="0"]'); if (b) b.click(); } document.getElementById('modal')?.classList.add('hidden'); G.paused = false; });
const L = id => js(async id => { const l = (await import('./js/locations.js')).LOCATIONS.find(l => l.id === id); return { x: l.x, z: l.z }; }, id);
const go = (x, z) => js(async ([x, z]) => { const W = await import('./js/world.js'); const P = G.player.pos; P.x = x; P.z = z; P.y = W.heightAt(x, z) + 0.2; G.player.vy = 0; }, [x, z]);
const next = id => js(id => G.lbNext(id), id);
const killAll = () => js(async () => { const Z = await import('./js/zombies.js'); for (const z of Z.zombies) if (z.alive) Z.hitZombie(z, 99999, z.pos.x, z.pos.z, 1); });

await film('prologue', 60);
await film('wake', 30); await closeModal();
// Chapter 1: out of the shelter, the ambush, Elias
const sh = await L('shelter');
await js(() => G.shelterDoor?.open()); await go(sh.x + 6, sh.z - 70); await next('outside'); await step(30); await next('ambush'); await step(45);
await next('elias'); await film('elias'); await step(10); await closeModal(); await step(10); await closeModal();
// Chapter 2
const H = await L('haven');
await killAll(); await go(H.x - 42, H.z + 1); await js(() => { G.save.lb.ch = 2; }); await next('gate'); await film('gate'); await closeModal();
await js(() => { G.save.lb.flags.promisedAnna = true; }); await next('end2'); await film('end2'); await closeModal();
// Chapter 3
await go(H.x - 30, H.z - 2); await next('run'); await film('run'); await closeModal();
const Ho = await L('hospital'); await go(Ho.x - 10, Ho.z + 48); await next('courtyard'); await film('courtyard'); await killAll(); await closeModal();
// Chapter 3 ends with Nell, Dane and the regulator; Chapter 4
await js(() => { Object.assign(G.save.lb.flags, { tookRegulator: true, nellGreyhaven: true, daneGreyhaven: true, truthHospital: true, annaAtGlasshouse: true }); G.save.lb.toldElias = true; });
await go(H.x - 46, H.z); await js(() => { G.lbScenes.chaptersInit(); }); await step(20); await next('council'); await film('council'); await closeModal();
// the convoy
await js(() => G.lbScenes.startConvoy(true)); await step(5); await go(-470 + 12, 280 - 12); await film('wreck'); await closeModal();
await go(-540 + 20, 190 + 30); await film('camp'); await closeModal(); await go(-540 + 60, 190 + 60); await step(10);
// the four powers
await next('powers'); await step(10);
for (const [id, loc] of [['kilo', 'tower'], ['over', 'steel'], ['glass', 'lab']]) { const l = await L(loc); await go(l.x + 40, l.z + 40); await film(id); await closeModal(); await go(H.x - 46, H.z); await step(15); }
await go(H.x - 40, H.z + 2); await step(10); await js(() => G.lbScenes.end4('order')); await film('end4', 45); await closeModal();

const cues = await js(() => __cues);
fs.writeFileSync(`${OUT}/cues.json`, JSON.stringify({ fps: FPS, scenes, cues }, null, 1));
log('done.', errs.length ? `${errs.length} errors` : 'no errors'); if (errs.length) console.log(errs.slice(0, 12).join('\n'));
await browser.close();
