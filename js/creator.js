import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { makeHuman, animateHuman, giveWeapon } from './characters.js';
import { heightAt } from './world.js';
import { input } from './input.js';
import { showModal, closeModal, esc } from './ui.js';
import { DIFFICULTY } from './difficulty.js';
import { wear, styleHuman, OUTFIT_SLOTS, BEARD_STYLES } from './vrm.js';
import { OCCUPATIONS, TRAITS, traitPoints } from './pz.js';

/* ---------- Character creator for realistic people (v0.51) ----------
  A big live preview (drag to turn, wheel or pinch to zoom, Body / Face framing, Idle / Walk / Run / Fight to see the
  look moving) and a side panel: Person, Colours, Body, Marks, and on a new game Story (name, background, difficulty).
  The same screen opens from a wardrobe at camp, where it changes the look of the survivor you already have.
  The look is saved as look.real = { person, colors, shape, marks } (see js/vrm.js). */
let people = null;
const loadPeople = () => (people ||= fetch('assets/chars/people.json').then(r => r.json()));
const SWATCH = {
  skin: ['#f3d2b8', '#e2b48e', '#c88f62', '#a5704a', '#7f5236', '#57392a', '#3b261c'],
  hair: ['#15120f', '#3b2a1e', '#6b4a2f', '#a7773f', '#d9b26a', '#b8b8b0', '#8a2f24', '#2b3f6e'],
  top: ['#e9e4da', '#2a2a2e', '#7a1f1f', '#2a4a7a', '#3e5a34', '#6b5a3a', '#c9a23a', '#d7699a'],
  bottom: ['#22252b', '#2f3e55', '#4d4434', '#5a5f4a', '#7a6a50', '#e9e4da'],
  shoes: ['#1b1b1d', '#e9e4da', '#5a3a24', '#7a1f1f', '#2a4a7a'],
};
const SLOT_NAMES = { skin: 'Skin', hair: 'Hair', top: 'Top', bottom: 'Trousers / skirt', shoes: 'Shoes' };
const SHAPE = [['height', 'Height', 0.9, 1.1], ['build', 'Build', 0.8, 1.3], ['shoulders', 'Shoulders', 0.9, 1.15], ['head', 'Head size', 0.92, 1.08]];
const SHAPE_ENDS = { height: ['Short', 'Tall'], build: ['Slim', 'Heavy'], shoulders: ['Narrow', 'Broad'], head: ['Small', 'Large'] };

let C = null;   // the open creator
export function openRealCreator(onDone, opts = {}) {
  const wardrobe = !!opts.wardrobe, PERKS = opts.perks || {};
  const start = opts.look?.real;
  const R = { person: start?.person || 'rb-male-01', colors: { ...(start?.colors || {}) }, shape: { height: 1, build: 1, shoulders: 1, head: 1, ...(start?.shape || {}) }, marks: { scar: null, dirt: 0, beard: null, ...(start?.marks || {}) }, outfit: { ...(start?.outfit || {}) } };
  let slot = 'top';
  let name = opts.name || '', perk = 'fighter', difficulty = 'normal', tab = 'person', filter = 'all', occ = 'unemployed', traits = [];
  G.creating = true; input.enabled = false; document.exitPointerLock?.(); document.body.classList.add('creating');   // hides the touch controls behind it
  document.getElementById('title')?.classList.add('hidden');
  const at = wardrobe ? G.player.pos.clone() : new THREE.Vector3(150, 0, 330);   // south-east of town, with Ashford in the haze behind you
  at.y = heightAt(at.x, at.z);
  if (wardrobe && G.player.mesh) G.player.mesh.visible = false;
  C = { R, at, yaw: wardrobe ? G.player.rot + Math.PI : 0.35, dist: 2.9, distT: 2.9, ty: 0.95, tyT: 0.95, pose: 'idle', fightT: 0, h: null, token: 0, busy: false };

  // a soft light from the camera side, so faces and colours read whatever the time of day
  const key = new THREE.DirectionalLight(0xfff4e8, 1.6); G.scene.add(key, key.target); C.key = key;
  // ---- the preview figure ----
  const rebuild = async () => {
    const tok = ++C.token; C.busy = true; render();
    const list = await loadPeople(), info = list.find(p => p.id === R.person) || list[0];
    const h = makeHuman({ build: info.build }); h.position.copy(at); h.rotation.y = C.yaw; G.scene.add(h);
    giveWeapon(h, 'machete');
    await wear(h, R.person, null, { colors: R.colors, shape: R.shape, marks: R.marks, outfit: R.outfit });
    if (tok !== C?.token) { G.scene.remove(h); return; }       // a newer choice won
    if (C.h) G.scene.remove(C.h);
    C.h = h; C.busy = false; await render();
    if (C.goWhenDressed) { C.goWhenDressed = false; document.getElementById('cc-go')?.click(); }
  };
  const restyle = async () => { if (C.h) await styleHuman(C.h, { person: R.person, colors: R.colors, marks: R.marks }); };   // colours, scars, dirt, beard: no rebuild needed

  // ---- the panel ----
  const swatches = slot => `<div class="cc-sws">${[null, ...SWATCH[slot]].map(c => `<button class="cc-sw ${R.colors[slot] === c || (!c && R.colors[slot] == null) ? 'on' : ''}" data-col="${slot}" data-v="${c || ''}" ${c ? `style="--c:${c}"` : ''} aria-label="${c ? SLOT_NAMES[slot] + ' ' + c : 'As made'}">${c ? '' : '<span>As made</span>'}</button>`).join('')}</div>`;
  const tabs = [['person', 'Person'], ['clothes', 'Clothes'], ['colours', 'Colours'], ['body', 'Body'], ['marks', 'Face & marks'], ...(wardrobe ? [] : [['job', 'Job'], ['traits', 'Traits'], ['story', 'Name']])];
  const pts = () => traitPoints(occ, traits);
  const body = async () => {
    if (tab === 'person') {
      const list = (await loadPeople()).filter(p => filter === 'all' || p.build === filter);
      return `<div class="tabs cc-filter">${[['all', 'Everyone'], ['f', 'Women'], ['m', 'Men']].map(([v, t]) => `<button class="small ${filter === v ? 'on' : ''}" data-filter="${v}">${t}</button>`).join('')}</div>
        <div class="cc-people">${list.map(p => `<button class="cc-person ${p.id === R.person ? 'on' : ''}" data-person="${p.id}" aria-label="${p.group} ${p.build === 'f' ? 'woman' : 'man'}"><img alt="" src="data:image/jpeg;base64,${p.thumb}"></button>`).join('')}</div>`;
    }
    if (tab === 'clothes') {
      const list = await loadPeople();
      return `<p class="cc-note">Wear another person's clothes or hair, piece by piece.</p>
        <div class="tabs">${Object.entries(OUTFIT_SLOTS).map(([k, t]) => `<button class="small ${slot === k ? 'on' : ''}" data-slot="${k}">${t}${R.outfit[k] ? ' •' : ''}</button>`).join('')}</div>
        <div class="cc-people"><button class="cc-person cc-own ${!R.outfit[slot] ? 'on' : ''}" data-wearfrom=""><span>Own</span></button>${list.filter(p => p.id !== R.person).map(p => `<button class="cc-person ${R.outfit[slot] === p.id ? 'on' : ''}" data-wearfrom="${p.id}" aria-label="${OUTFIT_SLOTS[slot]} from ${p.group} ${p.build === 'f' ? 'woman' : 'man'}"><img alt="" src="data:image/jpeg;base64,${p.thumb}"></button>`).join('')}</div>`;
    }
    if (tab === 'colours') return Object.keys(SWATCH).map(s => `<label>${SLOT_NAMES[s]}</label>${swatches(s)}`).join('');
    if (tab === 'body') return SHAPE.map(([k, t, lo, hi]) => `<label class="cc-slider">${t}<input type="range" data-shape="${k}" min="${lo}" max="${hi}" step="0.01" value="${R.shape[k]}"><span class="cc-ends"><i>${SHAPE_ENDS[k][0]}</i><i>${SHAPE_ENDS[k][1]}</i></span></label>`).join('') + `<button class="small" id="cc-shape-reset">Reset body</button>`;
    if (tab === 'marks') return `<label>Beard</label><div class="tabs">${[[null, 'None'], ...Object.entries(BEARD_STYLES)].map(([v, t]) => `<button class="small ${R.marks.beard === v ? 'on' : ''}" data-beard="${v ?? ''}">${t}</button>`).join('')}</div>
      <label>Scar</label><div class="tabs">${[[null, 'None'], ['cheek', 'Cheek'], ['brow', 'Brow']].map(([v, t]) => `<button class="small ${R.marks.scar === v ? 'on' : ''}" data-scar="${v ?? ''}">${t}</button>`).join('')}</div>
      <label class="cc-slider">Dirt and grime<input type="range" id="cc-dirt" min="0" max="1" step="0.05" value="${R.marks.dirt}"><span class="cc-ends"><i>Clean</i><i>Filthy</i></span></label>`;
    if (tab === 'job') return `<p class="cc-note">Your job before the outbreak: starting skills, a starting kit, and trait points it gives (+) or costs (−).</p>
      <div class="choices cc-jobs">${Object.entries(OCCUPATIONS).map(([id, o]) => `<button data-occ="${id}" class="${id === occ ? 'on' : ''}"><span><b>${o.name}</b> <em class="cc-pts ${o.pts >= 0 ? 'plus' : 'minus'}">${o.pts > 0 ? '+' : ''}${o.pts}</em><small>${o.desc}${o.person ? ' Comes with the uniform.' : ''}</small></span></button>`).join('')}</div>`;
    if (tab === 'traits') {
      const row = ([id, t]) => { const on = traits.includes(id), blocked = !on && traits.some(x => t.no.includes(x) || TRAITS[x].no.includes(id));
        return `<button class="cc-trait ${on ? 'on' : ''}" data-trait="${id}" ${blocked ? 'disabled' : ''} aria-pressed="${on}"><span><b>${t.name}</b><small>${t.desc}</small></span><em class="cc-pts ${t.cost < 0 ? 'plus' : 'minus'}">${t.cost < 0 ? '+' : '−'}${Math.abs(t.cost)}</em></button>`; };
      return `<p class="cc-points ${pts() < 0 ? 'bad' : ''}">Points left: <b>${pts()}</b> <small>(${OCCUPATIONS[occ].name} ${OCCUPATIONS[occ].pts >= 0 ? '+' : ''}${OCCUPATIONS[occ].pts})</small></p>
        <h3>Good traits <small>cost points</small></h3><div class="cc-traits">${Object.entries(TRAITS).filter(([, t]) => t.cost > 0).map(row).join('')}</div>
        <h3>Bad traits <small>give points</small></h3><div class="cc-traits">${Object.entries(TRAITS).filter(([, t]) => t.cost < 0).map(row).join('')}</div>`;
    }
    return `<label>Name<input id="cc-name" maxlength="20" placeholder="LaMelo" value="${esc(name)}"></label>
      <label>Difficulty</label><div class="tabs">${Object.entries(DIFFICULTY).map(([id, d]) => `<button class="small ${id === difficulty ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}</div>
      <p class="cc-note">${DIFFICULTY[difficulty].desc}${difficulty === 'nightmare' ? '' : ' You can change it later in Settings.'}</p>`;
  };
  const render = async () => {
    if (!C) return;
    const inner = await body(); if (!C) return;
    const keepScroll = document.querySelector('.cc-body')?.scrollTop || 0;
    showModal(`<div class="cc-view" aria-hidden="true">
        <div class="cc-tools">${[['body', 'Body'], ['face', 'Face']].map(([v, t]) => `<button class="small" data-frame="${v}">${t}</button>`).join('')}
          <span class="cc-gap"></span>${[['idle', 'Idle'], ['walk', 'Walk'], ['run', 'Run'], ['fight', 'Fight']].map(([v, t]) => `<button class="small ${C.pose === v ? 'on' : ''}" data-pose="${v}">${t}</button>`).join('')}</div>
        <p class="cc-hint">${C.busy ? 'Dressing…' : 'Drag to turn · scroll or pinch to zoom'}</p></div>
      <div class="panel cc-panel"><h2>${wardrobe ? 'Wardrobe' : 'Your survivor'}</h2>
        <div class="tabs cc-tabs" role="tablist">${tabs.map(([v, t]) => `<button class="small ${tab === v ? 'on' : ''}" role="tab" aria-selected="${tab === v}" data-tab="${v}">${t}</button>`).join('')}</div>
        <div class="cc-body">${inner}</div>
        <div class="cc-foot"><button id="cc-random">Surprise me</button><button id="cc-back">${wardrobe ? 'Cancel' : 'Back'}</button><button class="primary" id="cc-go">${wardrobe ? 'Keep this look' : 'Start surviving'}</button></div></div>`, 'creator-v2');
    G.paused = !wardrobe ? false : true;
    const m = document.getElementById('modal'), q = s => m.querySelectorAll(s);
    m.querySelector('.cc-body').scrollTop = keepScroll;
    { const tb = m.querySelector('.cc-tabs'), on = tb.querySelector('.on'); if (on && tb.scrollWidth > tb.clientWidth) tb.scrollLeft = on.offsetLeft - tb.offsetLeft - 8; }   // sideways phone: keep the open tab in view
    q('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
    q('[data-filter]').forEach(b => b.onclick = () => { filter = b.dataset.filter; render(); });
    q('[data-person]').forEach(b => b.onclick = () => { R.person = b.dataset.person; R.colors = {}; R.outfit = {}; rebuild(); });
    q('[data-col]').forEach(b => b.onclick = () => { R.colors[b.dataset.col] = b.dataset.v || null; restyle(); render(); });
    q('[data-shape]').forEach(i => { i.oninput = () => { R.shape[i.dataset.shape] = +i.value; }; i.onchange = () => rebuild(); });
    q('[data-slot]').forEach(b => b.onclick = () => { slot = b.dataset.slot; render(); });
    q('[data-wearfrom]').forEach(b => b.onclick = () => { R.outfit[slot] = b.dataset.wearfrom || null; rebuild(); });
    q('[data-beard]').forEach(b => b.onclick = () => { R.marks.beard = b.dataset.beard || null; restyle(); render(); });
    q('[data-scar]').forEach(b => b.onclick = () => { R.marks.scar = b.dataset.scar || null; restyle(); render(); });
    const dirt = m.querySelector('#cc-dirt'); if (dirt) { dirt.oninput = () => { R.marks.dirt = +dirt.value; }; dirt.onchange = () => restyle(); }
    m.querySelector('#cc-shape-reset')?.addEventListener('click', () => { Object.assign(R.shape, { height: 1, build: 1, shoulders: 1, head: 1 }); rebuild(); });
    q('[data-occ]').forEach(b => b.onclick = () => { occ = b.dataset.occ; const o = OCCUPATIONS[occ]; render(); if (o.person && o.person !== R.person) { R.person = o.person; R.colors = {}; rebuild(); } });
    q('[data-trait]').forEach(b => b.onclick = () => { const id = b.dataset.trait; traits = traits.includes(id) ? traits.filter(x => x !== id) : [...traits, id]; render(); });
    q('[data-diff]').forEach(b => b.onclick = () => { difficulty = b.dataset.diff; render(); });
    const nm = m.querySelector('#cc-name'); if (nm) nm.oninput = e => { name = e.target.value; };
    q('[data-frame]').forEach(b => b.onclick = () => { const f = b.dataset.frame === 'face'; C.distT = f ? 1.05 : 2.9; C.tyT = f ? 1.6 : 0.95; });
    q('[data-pose]').forEach(b => b.onclick = () => { C.pose = b.dataset.pose; render(); });
    m.querySelector('#cc-random').onclick = async () => {
      const list = (await loadPeople()).filter(p => filter === 'all' || p.build === filter); const pick = a => a[Math.floor(Math.random() * a.length)];
      R.person = pick(list).id; R.colors = Math.random() < 0.6 ? { top: pick(SWATCH.top), bottom: pick(SWATCH.bottom) } : {};
      if (Math.random() < 0.3) R.colors.hair = pick(SWATCH.hair);
      R.shape = { height: 0.95 + Math.random() * 0.1, build: 0.85 + Math.random() * 0.35, shoulders: 0.95 + Math.random() * 0.12, head: 1 };
      R.marks = { scar: Math.random() < 0.25 ? pick(['cheek', 'brow']) : null, dirt: Math.random() < 0.4 ? +(Math.random() * 0.6).toFixed(2) : 0, beard: pick(list).build === 'm' && Math.random() < 0.4 ? pick(Object.keys(BEARD_STYLES)) : null };
      R.outfit = Math.random() < 0.5 ? { top: pick(list).id } : {}; if (Math.random() < 0.3) R.outfit.bottom = pick(list).id;
      rebuild();
    };
    m.querySelector('#cc-back').onclick = () => { close(); if (!wardrobe) document.getElementById('title')?.classList.remove('hidden'); opts.onCancel?.(); };
    m.querySelector('#cc-go').onclick = () => {
      if (C.busy) { C.goWhenDressed = true; return; }   // still dressing: go as soon as the preview is ready
      if (!wardrobe && pts() < 0) { tab = 'traits'; render(); return; }    // too many good traits
      const real = JSON.parse(JSON.stringify(R)), build = (people || []).find?.(p => p.id === R.person)?.build;
      close();
      onDone({ name: name.trim() || 'Survivor', look: { ...(opts.look || {}), build: build || 'm', real }, perk, difficulty, occupation: wardrobe ? undefined : occ, traits });
    };
  };
  // ---- turning and zooming the preview ----
  const cv = G.renderer.domElement; let drag = null, pinch = null;
  const down = e => { if (!C) return; if (e.pointerType === 'touch' && pinch) return; drag = { x: e.clientX, id: e.pointerId }; };
  const move = e => { if (drag && e.pointerId === drag.id) { C.yaw += (e.clientX - drag.x) * 0.01; drag.x = e.clientX; } };
  const up = () => { drag = null; };
  const wheel = e => { if (!C) return; C.distT = Math.min(5, Math.max(0.9, C.distT * (e.deltaY > 0 ? 1.1 : 0.9))); C.tyT = C.distT < 1.6 ? 1.6 : 0.95; e.preventDefault(); };
  const touches = e => { if (e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) { C.distT = Math.min(5, Math.max(0.9, C.distT * pinch / d)); C.tyT = C.distT < 1.6 ? 1.6 : 0.95; } pinch = d; drag = null; } else pinch = null; };
  cv.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
  cv.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('touchmove', touches, { passive: true });
  const close = () => {
    cv.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    cv.removeEventListener('wheel', wheel); cv.removeEventListener('touchmove', touches);
    if (C?.h) G.scene.remove(C.h);
    if (C?.key) { G.scene.remove(C.key, C.key.target); C.key.dispose(); }
    C = null; G.creating = false; closeModal(); if (G.view) { G.camera.fov = G.view.fov; G.camera.updateProjectionMatrix(); }   // back to the game's lens
    document.body.classList.remove('creating');
    if (wardrobe) { if (G.player.mesh) G.player.mesh.visible = true; input.enabled = true; G.paused = false; }
  };
  rebuild(); render();
}

/* Called every frame while the creator is open (title screen or wardrobe). */
export function animateRealPreview(dt) {
  if (!C) return;
  const h = C.h, sp = { idle: 0, walk: 0.35, run: 0.75, fight: 0.15 }[C.pose];
  if (h) {
    h.rotation.y = C.yaw;
    let o = {};
    if (C.pose === 'fight') { C.fightT = (C.fightT + dt / 0.55) % 3; const k = Math.floor(C.fightT), t = C.fightT - k; o = { move: { pose: ['slashR', 'slashL', 'overhead'][k], t, hit: 0.45, two: false } }; }
    animateHuman(h, dt, sp, o);
  }
  // camera: in front of the figure, the figure left of the panel (desktop) or above the sheet (phone)
  C.dist += (C.distT - C.dist) * Math.min(1, dt * 6); C.ty += (C.tyT - C.ty) * Math.min(1, dt * 6);
  const narrow = innerWidth < 760, cam = G.camera, a = C.at;
  const side = narrow ? 0 : C.dist * 0.32, lift = narrow ? -C.dist * 0.22 : 0;
  const fov = narrow ? 60 : 40;   // the game's isometric lens is far too long for a portrait (it cut the head off)
  if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  const back = C.dist * Math.tan(Math.PI / 6) / Math.tan(fov * Math.PI / 360);   // same framing as a 60 degree lens, whatever the lens
  cam.position.set(a.x + side, a.y + C.ty + 0.1 + C.dist * 0.05, a.z + back);
  cam.lookAt(a.x + side, a.y + C.ty + lift, a.z);
  if (C.key) { C.key.position.set(a.x + 2, a.y + 3, a.z + 4); C.key.target.position.set(a.x, a.y + 1, a.z); }
}
