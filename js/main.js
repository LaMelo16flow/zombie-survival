import * as THREE from '../lib/three.module.min.js';
import { G, VERSION, newSave } from './state.js';
import { RGBELoader } from '../lib/RGBELoader.js';
import { buildRealProps } from './realprops.js';
import { initInput, endFrame, input, trigger, pollPad } from './input.js';
import { buildTerrain, buildForest, waterUniforms, G_grass, updateCulling, nearGrass, blockedAt, inWater, wallBetween, heightAt } from './world.js';
import { settings, initSettings, trackFrame, openGameSettings, quality } from './settings.js';
import { tutorialSystem } from './tutorial.js';
import { initInstall } from './install.js';
import { regionSystem } from './regions.js';
import { townTrees } from './town.js';
import { registerCountryFlats, countryAvoid, countryTrees } from './country.js';
import { initView } from './view.js';
import { combatSystem } from './combat.js';
import { defenseSystem } from './defenses.js';
import { propSystem } from './props.js';
import { Outline, createSky, LOW_GFX } from './style.js';
import { createPlayer, updatePlayer } from './player.js';
import { initHUD, updateHUD, uiSystem, banner } from './ui.js';
import { interactSystem } from './interact.js';
import { npcSystem } from './npc.js';
import { survivorSystem } from './survivors.js';
import { hordeSystem } from './horde.js';
import { cinematic } from './cinematic.js';
import { initVoice } from './voice.js';
import { effectsSystem } from './effects.js';
import { weatherSystem } from './weather.js';
import { buildingSystem } from './building.js';
import { vehicleSystem } from './vehicles.js';
import { craftingSystem } from './crafting.js';
import { gatherSystem } from './gather.js';
import { fellingSystem } from './felling.js';
import { animalSystem } from './animals.js';
import { creationSystem, creations } from './creations.js';
import { characterSystem, openCreator, animatePreview, PERKS } from './character.js';
import { pzSystem, startProfile } from './pz.js';
import { containerSystem } from './containers.js';
import { decaySystem } from './decay.js';
import { hotbarSystem } from './hotbar.js';
import { chapter5System } from './chapter5.js';
import { fenceSystem } from './fence.js';
import { migrationSystem } from './migration.js';
import { ashfordSystem, newStory } from './ashford.js';
import { compassSystem } from './compass.js';
import { wheelSystem, WHEEL_SLOW } from './wheel.js';
import { missionSystem } from './missions.js';
import { eventsSystem } from './events.js';
import { sfx, unlock } from './audio.js';
import { storageSystem, loadLocal, takeBootSave, clearLocal, saveLocal } from './storage.js';
import { registerFlats, buildLocations, locationSystem, nearLocation } from './locations.js';
import { dayNight } from './daynight.js';
import { survival } from './survival.js';
import { isoFrame } from './iso.js';
import { zombieSystem } from './zombies.js';
import { meleeSystem } from './melee.js';

const canvas = document.getElementById('game');
document.getElementById('ver').textContent = 'v' + VERSION;
fetch('build.txt').then(r => r.ok ? r.text() : '').then(t => { if (t && t.length < 40) document.getElementById('ver').textContent = `v${VERSION} (${t.trim()})`; }).catch(() => {});

function initRenderer() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });   // laptops with two graphics chips use the faster one
  renderer.setPixelRatio(Math.min(devicePixelRatio, ('ontouchstart' in window) ? 1.25 : 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  G.renderer = renderer;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xb4bcc0, 70, 320);   // a pale summer haze (daynight.js takes over in the game)
  G.scene = scene;
  G.sky = createSky(scene);
  G.water = waterUniforms;
  G.outline = new Outline(renderer);

  G.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 1100);

  // PC: light from a real overcast sky (Poly Haven CC0 HDRI) fills the shadows softly; one strong warm key light (the sun)
  G.hemi = new THREE.HemisphereLight(0xdff2ff, 0x4a5a2a, LOW_GFX ? 0.9 : 0.25);
  scene.add(G.hemi);
  if (!LOW_GFX) {
    const pm = new THREE.PMREMGenerator(renderer);
    new RGBELoader().load('assets/hdri/overcast_1k.hdr', t => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = pm.fromEquirectangular(t).texture; t.dispose(); pm.dispose(); });
    scene.environmentIntensity = 0.55;
  }
  const sun = new THREE.DirectionalLight(0xfff1d6, LOW_GFX ? 1.6 : 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(('ontouchstart' in window) ? 1024 : 2048, ('ontouchstart' in window) ? 1024 : 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 });
  scene.add(sun, sun.target);
  G.sun = sun;

  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    G.outline.setSize();

  });
}

function buildWorld() {
  registerFlats(); registerCountryFlats();
  buildTerrain(G.scene);
  buildForest(G.scene, (x, z) => nearLocation(x, z, 6) || countryAvoid(x, z), [...townTrees(), ...countryTrees()]);
  buildLocations(G.scene);
}

function startGame(save) {
  G.save = save;
  for (const k of ['mask', 'filter', 'tank']) delete save.inv[k];   // the air system is gone (no masks, filters or tanks)
  delete save.stats.air; if (save.player) delete save.player.air;
  document.getElementById('title').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  createPlayer();
  G.systems = [combatSystem, weatherSystem, dayNight, survival, zombieSystem, meleeSystem, interactSystem, locationSystem, npcSystem, storageSystem, effectsSystem, buildingSystem, vehicleSystem, craftingSystem, gatherSystem, fellingSystem, animalSystem, creationSystem, characterSystem, pzSystem, containerSystem, decaySystem, missionSystem, eventsSystem, regionSystem, defenseSystem, propSystem, survivorSystem, hordeSystem, tutorialSystem, ashfordSystem, chapter5System, fenceSystem, migrationSystem, compassSystem, wheelSystem, hotbarSystem, uiSystem];
  for (const s of G.systems) s.init?.();
  if (!LOW_GFX && !G.propsBuilt) { G.propsBuilt = true; buildRealProps(G.scene); }   // PC: real street props, placed by the world builders (loads in the background)
  initHUD();
  input.enabled = true;
  G.running = true;
}

let last = performance.now();
const seenErr = new Set();
function loop(now) {
  requestAnimationFrame(loop);
  const cap = settings.fpsCap; if (cap && now - last < 1000 / cap - 2) return;   // frame limit (Settings → Graphics): less heat and fan noise on laptops
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  pollPad();                                              // controller (also works menus)
  isoFrame();                                             // isometric view: cursor, the see-through hole
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.06; }   // a split-second freeze on heavy hits
  if (G.slowmo > 0) { G.slowmo -= dt; dt *= 0.3; }
  if (G.wheelOpen) dt *= WHEEL_SLOW;                      // the survival wheel slows time to a crawl       // finisher slow motion (counted in real time)
  if (G.camera && G.view && (G.fovPunch > 0 || G._fovP)) { const fp = G.fovPunch || 0; G.camera.fov = G.view.fov - fp * 9; G.camera.updateProjectionMatrix(); G._fovP = fp > 0; G.fovPunch = Math.max(0, fp - dt * 3); }   // finisher zoom-in
  if (G.running && !G.paused && !G.dead) {
    G.time += dt;
    updatePlayer(dt);
    for (const s of G.systems) {   // one broken system must not stop the others (the story, missions, saving)
      try { s.update(dt); }
      catch (e) { const k = e.message + (e.stack || '').split('\n')[1]; if (!seenErr.has(k)) { seenErr.add(k); console.error('system error:', e); } }
    }
    // keep the shadow camera around the player
    const p = G.player.pos;
    G.sun.position.copy(p).addScaledVector(G.sunDir, 100); G.sun.target.position.copy(p);
    updateHUD(dt);
  }
  endFrame();
  if (G.running && G.creating) animatePreview(dt);   // v0.51: the wardrobe at camp
  if (!G.running && G.creating) { G.time += dt; G.sky.update(G.camera, dt); animatePreview(dt); }
  else if (!G.running) { G.time += dt; G.sky.update(G.camera, dt); G.water.time.value += dt; G.camera.position.set(Math.sin(G.time * 0.03) * 150, 75, Math.cos(G.time * 0.03) * 150); G.camera.lookAt(0, 22, 0); }   // behind the title picture (assets/title.jpg)
  updateCulling(dt, G.camera.position, G.scene.fog.far, G.drawScale || 1);
  if (G.player) nearGrass.update(G.player.pos.x, G.player.pos.z);
  trackFrame(dt);
  cinematic.update(dt);
  if (settings.outlines && quality() !== 'low') G.outline.render(G.scene, G.camera); else G.renderer.render(G.scene, G.camera);   // Low skips the film pass (a full-screen shader)
}

initRenderer();
initInput(canvas);
buildWorld();
G.cinematic = cinematic; initVoice();
G.grassMeshes = G_grass; G.trigger = trigger; G.saveNow = saveLocal; G.settings = settings; G.openGameSettings = openGameSettings;
initSettings();
initInstall();
initView();
G.camera.position.set(30, 40, 30); G.camera.lookAt(0, 0, 0);
document.getElementById('btn-new').onclick = () => openCreator(({ name, look, perk, difficulty, occupation, traits }) => {
  clearLocal();
  const s = newSave(name); s.player.look = look; s.difficulty = difficulty || 'normal';
  if (occupation) startProfile(s, occupation, traits || []);          // v0.51: job + traits (realistic creator)
  else { s.player.perk = perk; PERKS[perk].kit(s.inv); }
  newStory(s);
  startGame(s);
});
const local = loadLocal();
const extra = document.getElementById('title-extra');
const btn = (label, fn, cls = '') => { const b = document.createElement('button'); b.textContent = label; b.className = cls; b.onclick = fn; extra.appendChild(b); extra.appendChild(document.createElement('br')); };
if (local) btn(`Continue (day ${local.world.day})`, () => startGame(local), 'primary');
if (!local) document.getElementById('title').classList.add('fresh');
const boot = takeBootSave();
if (boot) startGame(boot);
// "Try it" in My workplace opens the game with window.__try = { name }: a new game starts at once beside that creation. Nothing is saved.
if (window.__try && !boot) {
  const s = newSave('Test'); s.difficulty = 'story'; newStory(s); s.ab.opened = true; startGame(s);
  const wait = setInterval(() => { if (!creationSystem.ready || !G.player) return; clearInterval(wait);
    const c = creations.find(q => q.e.name === window.__try.name); if (!c) return; const far = c.e.kind === 'enemy' ? 19 : 4 + c.tall; let q = null;
    for (let a = 0.8; a < 7.1 && !q; a += 0.4) { const x = c.home.x + Math.sin(a) * far, z = c.home.z + Math.cos(a) * far; if (!blockedAt(x, z, 0.6) && !inWater(x, z) && !wallBetween(x, z, c.home.x, c.home.z, heightAt(x, z) + 1)) q = { x, z }; }
    q = q || { x: c.home.x + 3, z: c.home.z + 3 }; const P = G.player; P.pos.x = q.x; P.pos.z = q.z; P.pos.y = heightAt(q.x, q.z) + 0.2; P.rot = Math.atan2(c.home.x - q.x, c.home.z - q.z); }, 200);
}
G.music?.cue('theme');   // the main theme on the title screen (starts with the first click or key)
requestAnimationFrame(loop);
G.newGame = () => { clearLocal(); location.reload(); };
G.banner = banner; G.sfx = sfx; G.toast = (m, s) => import('./ui.js').then(u => u.toast(m, s));
window.G = G; // handy for debugging in the browser console
