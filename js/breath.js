import { G } from './state.js';
import { LOCATIONS } from './locations.js';
import { FACTIONS } from './factions.js';
import { wear, undress, isReal } from './vrm.js';
import { spawnNPC, npcs } from './npc.js';
import { spawnZombie, zombies, hitZombie } from './zombies.js';
import { addInteractable } from './interact.js';
import { heightAt } from './world.js';
import { findPath } from './nav.js';
import { toast, showChoice, showModal, closeModal, showHub, esc } from './ui.js';
import { installChapters, sideGoal, chaptersInit, chaptersUpdate, scene } from './chapters.js';

/*
  THE LAST BREATH — the story (docs/STORY.md). Prologue, Chapter 1 "The Stranger", Chapter 2 "The Living".
  The story is a list of steps. Each step has a goal (gold beacon + mission line), runs once when it
  starts, and moves on when its condition is met. Choices are saved as flags; people remember them
  (people.<id>.trust and .memory) so later chapters can react.
*/
const S = () => G.save.lb;
const flag = (k, v = true) => { S().flags[k] = v; };
const has = k => !!S().flags[k];
const L = id => LOCATIONS.find(l => l.id === id);
const P = () => G.player.pos;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function log(text) { S().log.push({ day: G.save.world.day, text }); }
function remember(who, what, trust = 0) { const p = S().people[who] ||= { trust: 0, memory: [] }; p.trust += trust; p.memory.push({ day: G.save.world.day, what }); }

// the people of the first chapters (model = a Rocketbox person from assets/chars)
const CAST = {
  elias: { name: 'Elias', real: 'rb-male-adult-09', build: 'm', weapon: 'machete' },
  mara:  { name: 'Mara Voss', real: 'rb-female-adult-04', build: 'f', leads: 'haven' },
  ted:   { name: 'Ted Brandt', real: 'rb-male-adult-13', build: 'm' },
  imani: { name: 'Dr. Imani Okoye', real: 'rb-medical-female-01', build: 'f' },
  jun:   { name: 'Jun', real: 'rb-male-01', build: 'm' }
};
const live = {};
// Elias leads you to Greyhaven's gate along a real path (round the buildings), and waits when you fall behind
function routeElias(n) {
  const H = haven(), r = findPath(n.pos.x, n.pos.z, H.x - 36, H.z);
  n.route = { pts: r.pts, i: 0, speed: 4.4, wait: (m, dP) => dP > 12 && dist(P(), H) > dist(m.pos, H) };   // only waits when you're behind him
}
function person(id, x, z, role = 'escort') {
  if (live[id]?.alive) return live[id];
  const c = CAST[id];
  const lead = c.leads && FACTIONS[c.leads].npc;   // Mara, Hale and Rook lead factions: the story takes over the faction's own leader
  if (lead?.alive) {
    lead.story = id; if (x != null) { lead.pos.set(x, heightAt(x, z), z); lead.home = { x, z }; }
    if (isReal() && c.real && !lead.lbDressed) { lead.lbDressed = true; try { undress(lead.mesh); } catch {} wear(lead.mesh, c.real).catch(() => {}); }
    if (lead.talk && !lead.talk.lb) { const was = lead.talk.enabled; lead.talk.enabled = () => was() && !(G.save.lb && TALK[id]?.()); lead.talk.lb = true; }
    addInteractable({ getPos: () => lead.pos, r: 2.4, enabled: () => lead.alive && !!G.save.lb && !!TALK[id]?.(), label: () => `Talk to ${c.name}`, action: () => TALK[id]() && TALK[id]()() });
    return (live[id] = lead);
  }
  if (c.leads) return null;   // a leader who is dead or gone: the story carries on without them
  const n = spawnNPC({ name: c.name, role, faction: c.faction === undefined ? 'haven' : c.faction || undefined, real: c.real, realStyle: c.style, build: c.build, weapon: c.weapon, x, z, hp: id === 'elias' ? 260 : c.hp || 120 });
  n.story = id; n.mode = 'stay'; n.home = { x, z };
  addInteractable({ getPos: () => n.pos, r: 2.4, enabled: () => n.alive && !!G.save.lb && !!TALK[id]?.(), label: () => `Talk to ${c.name}`, action: () => TALK[id]() && TALK[id]()() });
  return (live[id] = n);
}
const say = (id, title, text, choices) => { const n = live[id]; if (n) G.cinematic?.focus(n); else G.cinematic?.narrate(); showChoice(title, text, choices, { lock: true }); G.voice?.lines(id, text); };   // the people in the box speak their lines

/* ---------- the prologue: the broadcast over the dying city ---------- */
const BROADCAST = [
  ['', 'Year zero.'],
  ['EMERGENCY BROADCAST', 'Remain indoors. Preserve oxygen.'],
  ['EMERGENCY BROADCAST', 'Do not approach exposed individuals.'],
  ['', 'Over two weeks the sky turned orange. Then the air began to fail.'],
  ['', 'The cities went quiet. The people who breathed it… changed.'],
  ['EMERGENCY BROADCAST', 'Remain indoors. Preserve— … —oxygen. Do not appr— …'],
  ['', 'Two years later.']
];
let cine = null;
function prologue() {
  G.save.lb.prologue = true;
  G.save.world.weather = { state: 'clear', until: 24 * 2 + 12 }; Object.assign(G.weather || {}, { overcast: 0, fog: 0, ash: 0.15, rain: 0, state: 'clear' });   // a clear (orange) first day
  document.body.classList.add('cine', 'lb-pro');
  let el = document.getElementById('lb-cap'); if (!el) { el = document.createElement('div'); el.id = 'lb-cap'; document.body.appendChild(el); }
  cine = { t: 0, i: -1, el };
  let sk = document.getElementById('lb-skip'); if (!sk) { sk = document.createElement('button'); sk.id = 'lb-skip'; sk.className = 'small'; sk.textContent = 'Skip'; document.body.appendChild(sk); }
  sk.hidden = false; sk.onclick = () => { if (cine) { cine.t = 4.2 * BROADCAST.length + 3.2; G.voice?.stopSeq(); } };
}
function prologueTick(dt) {
  cine.t += dt; const per = 4.2, i = Math.floor(cine.t / per);
  // a slow flight over the ruins of Ashford
  const a = 0.6 + cine.t * 0.025, cam = G.camera;
  cam.position.set(Math.sin(a) * (170 - cine.t * 2), 60 - cine.t * 0.9, Math.cos(a) * (170 - cine.t * 2)); cam.lookAt(0, 20, 0);
  if (i !== cine.i && i < BROADCAST.length) { cine.i = i; const [k, t] = BROADCAST[i]; cine.el.innerHTML = `${k ? `<small>${k}</small>` : ''}<span>${t}</span>`; cine.el.className = 'on' + (k ? ' radio' : ''); G.sfx?.ui?.(); G.voice?.say(k ? 'lb_broadcast' : 'lb_narrator', t); }
  if (cine.t > per * BROADCAST.length) {
    cine.el.innerHTML = '<b>THE LAST BREATH</b>'; cine.el.className = 'on title';
    if (cine.t > per * BROADCAST.length + 4) { cine.el.className = ''; document.getElementById('lb-skip').hidden = true; document.body.classList.remove('cine', 'lb-pro'); cine = null; start('wake'); }
  }
}

/* ---------- the steps ---------- */
const shelter = () => L('shelter'), haven = () => L('haven');
let ambushT = 0;
const STEPS = {
  // CHAPTER 1 — THE STRANGER
  wake: { goal: 'The air is failing. Search the lockers in the dormitory.', target: () => ({ x: shelter().x + 7.6, z: shelter().z + 3 }),
    start() {
      const s = G.shelterSpot; G.player.pos.set(s.bed.x, heightAt(s.bed.x, s.bed.z) + 0.2, s.bed.z); G.player.camYaw = 0;
      G.airOverride = has('plantFixed') ? 0 : 1; G.save.stats.air = Math.min(G.save.stats.air, 55);
      scene(shelter(), [
        { from: [-4.2, 2.7, 5.6], to: [-5.6, 2.2, 4.6], look: [-7.5, 0.6, 3.2], dur: 5, small: 'CHAPTER 1: THE STRANGER', cap: 'Shelter 9. The fans have stopped. A red light blinks somewhere down the corridor.' },
        { from: [3, 2.6, 0.5], to: [0, 2.4, 1.5], look: [-7.5, 0.8, 3.2], dur: 4.5, cap: 'The other cots are empty. Whoever slept here left in a hurry, and you can\'t remember how you got here.' }
      ], () => { G.banner?.('The Stranger', 'CHAPTER 1', 4); toast('An alarm beeps. The air tastes thin. Your <b>Air</b> bar is falling.', 4); });
    },
    on: { looted: e => e.id?.startsWith('shelter9') && 'gear', shelter: e => e.what === 'door' ? leaveEarly() : e.what === 'radio' ? (toast('First find something to breathe through. Search the lockers.', 3), null) : null } },
  gear: { goal: 'Find out what happened. Use the radio in the control room.', target: () => ({ x: shelter().x + 6.6, z: shelter().z - 5.6 }),
    start() {
      const inv = G.save.inv; inv.mask = 1; inv.filter = (inv.filter || 0) + 1; inv.food = (inv.food || 0) + 1; inv.cloth = (inv.cloth || 0) + 1; inv.scrap = (inv.scrap || 0) + 1; G.air.fit('filter');   // cloth and scrap: enough for one of the jobs in Greyhaven
      say(null, 'A locker', `Someone left in a hurry. A <b>gas mask</b> with a cracked visor, a <b>filter</b>, a flashlight, a can of food, a rag and a bit of scrap metal. Taped inside the door, a note:<br><br>
        <i>"Plant failing. We waited as long as we could. If you wake up, the radio still works. I'm sorry. R."</i>`,
        [{ label: 'Put the mask on', note: 'A filter lets you breathe thin air for a while', fn: () => { log('Woke up alone in Shelter 9 and found a mask.'); toast('Mask on. A fitted filter stops thin air from draining your Air.', 3); } }]);
    },
    on: { shelter: e => e.what === 'radio' ? 'radio' : e.what === 'door' ? leaveEarly() : null } },
  radio: { goal: 'Decide what to do about the shelter\'s air plant.', target: () => ({ x: shelter().x - 6.6, z: shelter().z - 4 }),
    start() {
      say(null, 'The radio', `Static. You turn the dial until two voices come through.<br><br>
        A woman, calm and tired: <i>"…this is Haven Station, Greyhaven. We have air. Follow the river road east. If you can hear this, you're not alone."</i><br><br>
        Then another, closer, clipped: <i>"Do not trust Haven. <b>They know what happened.</b>"</i><br><br>The second voice cuts out.`,
        [{ label: 'Try to restart the air plant first', note: 'Costs time and air. If it works, Shelter 9 stays a safe place', fn: () => { tryPlant(); } },
         { label: 'Leave now', note: 'Open the blast door and go', fn: () => { flag('plantLeft'); log('Left Shelter 9 without restarting the air plant.'); next('door'); } }]);
      log('Heard Greyhaven on the radio, and a voice warning not to trust them.');
    },
    on: { shelter: e => e.what === 'plant' ? (tryPlant(), null) : e.what === 'door' ? 'outside' : null } },
  door: { goal: 'Open the blast door.', target: () => ({ x: shelter().x, z: shelter().z - 6 }),
    on: { shelter: e => e.what === 'door' && 'outside' } },
  outside: { goal: 'Head east to Greyhaven. Stay out of the toxic air as much as you can.', target: () => ({ x: haven().x - 30, z: haven().z }),
    start() {
      G.shelterDoor?.open(); G.airOverride = null; G.sfx?.whoosh?.();
      G.banner?.('The Ruins of Ashford', 'TWO YEARS AFTER', 4);
      toast('The ruins are <b>toxic air</b>: your filter wears out fast. Keep moving.', 4);
      ambushT = 0;
    },
    tick(dt) { if (dist(P(), shelter()) > 55) return 'ambush'; } },
  ambush: { goal: 'The Burned! Survive.', target: () => null,
    start() {
      const p = P(), a = G.player.rot;
      for (let i = 0; i < 6; i++) { const b = a + (i - 2.5) * 0.5; spawnZombie(p.x + Math.sin(b) * 16, p.z + Math.cos(b) * 16, 'walker', { state: 'chase' }); }
      S().runner = spawnZombie(p.x - Math.sin(a) * 22, p.z - Math.cos(a) * 22, 'runner', { state: 'chase' }) ? true : false;
      toast('Too many of them. Fight or run, but the one behind you is faster than you.', 3);
    },
    tick(dt) { ambushT += dt; const st = G.save.stats; if (ambushT > 18 || st.hp < st.maxHp * 0.55) return 'elias'; } },
  elias: { goal: 'Talk to the stranger.', target: () => live.elias?.pos,
    start() {
      const p = P(), n = person('elias', p.x + 3, p.z + 2);
      G.save.stats.hp = Math.max(G.save.stats.hp, 25);
      let k = 0; for (const z of zombies) if (z.alive && dist(z.pos, p) < 30) setTimeout(() => z.alive && hitZombie(z, 9999, n.pos.x, n.pos.z, 6), 300 + (k++) * 280);   // he cuts through them
      const a = G.player.rot;
      scene(p, [
        { from: [Math.sin(a) * 3, 0.6, Math.cos(a) * 3], to: [Math.sin(a) * 4, 0.9, Math.cos(a) * 4], look: [3, 2.4, 2], dur: 3.5, cap: 'A figure drops from the wreck above you.' },
        { from: [9, 4, -6], to: [6, 3, 8], look: [2, 1, 1], dur: 4.5, cap: 'He goes through the Burned fast and quiet, like he\'s done this many times before.' }
      ], () => meetElias());
    } },
  escort: { goal: 'Follow Elias to Greyhaven.', target: () => live.elias?.pos,
    start() { const n = live.elias; if (n) { n.mode = 'stay'; routeElias(n); } },
    tick(dt) {
      const n = live.elias, p = P(), H = haven();
      if (n) {
        if (!n.route || n.route.i >= n.route.pts.length && dist(n.pos, H) > 50) routeElias(n);
        if (dist(n.pos, p) > 40) { const x = p.x + 3, z = p.z + 2; n.pos.set(x, heightAt(x, z), z); routeElias(n); }   // you ran off ahead: he catches up and finds a new way
      }
      if (dist(p, H) < 45) { if (n) n.route = null; return 'gate'; }
    } },
  // CHAPTER 2 — THE LIVING
  gate: { goal: 'Speak to the woman at the gate.', target: () => live.mara?.pos,
    start() { G.music?.cue('hope');
      const H = haven(); S().ch = 2;
      person('mara', H.x - 26, H.z + 2); person('ted', H.x - 22, H.z + 6); person('imani', H.x - 22, H.z - 3); person('jun', H.x - 4, H.z - 14);
      if (live.elias) live.elias.home = { x: H.x - 24, z: H.z - 1 };
      scene(H, [
        { from: [-80, 30, -50], to: [-60, 18, -20], look: [0, 3, 0], dur: 5.5, small: 'CHAPTER 2: THE LIVING', cap: 'Greyhaven. Forty people, one air scrubber, and a wall made of shipping containers.' },
        { from: [-40, 3, 6], to: [-34, 2.4, 4], look: [-26, 1.6, 2], dur: 4.5, cap: 'Someone on the wall has been watching you since the river road. She\'s waiting at the gate.' }
      ], () => G.banner?.('The Living', 'CHAPTER 2', 4));
    } },
  settle: { goal: 'Earn your air: help two people in Greyhaven.', target: () => { const id = ['imani', 'ted', 'scrubber'].find(j => !S().jobs[j]); return id === 'scrubber' ? G.havenScrubber : live[id]?.pos; },
    tick() { if (Object.values(S().jobs).filter(Boolean).length >= 2) return 'anna'; } },
  anna: { goal: 'Elias wants a word.', target: () => live.elias?.pos },
  ration: { goal: 'The air ration meeting. Find Mara.', target: () => live.mara?.pos },
  warning: { goal: 'Jun is waving you over to the radio.', target: () => live.jun?.pos },
  end2: { goal: 'A run to St. Agnes Hospital is being planned. Rest, gear up, and talk to Elias when you\'re ready.', target: () => live.elias?.pos,
    start() { log('Chapter 2 ends. Elias is planning a run to St. Agnes Hospital.');
      scene(haven(), [
        { from: [-10, 9, 22], to: [-4, 6, 14], look: [0, 1.5, 0], dur: 5, small: 'END OF CHAPTER 2', cap: 'That night Greyhaven argues about air. You can hear it from the other side of the wall.' },
        { from: [-30, 2.2, 3], to: [-27, 1.9, 1.5], look: [-24, 1.2, -1], dur: 5, cap: has('promisedAnna') ? 'Elias sits on his own, sharpening his machete. You made him a promise, and he hasn\'t forgotten it.' : 'Elias sits on his own, sharpening his machete. He\'s going to St. Agnes soon, with you or without you.' }
      ], () => G.banner?.('To be continued', 'END OF CHAPTER 2', 5)); } }
};

// the blast door before the radio: you can leave, you just miss the radio (and, without the locker, the mask)
function leaveEarly() {
  if (!G.save.inv.mask) toast('You step out without a mask. The air outside will drain you fast: find a mask or filters.', 5);
  flag('leftEarly'); log('Left Shelter 9 before hearing the radio.'); return 'outside';
}
function tryPlant() {
  if (has('plantFixed') || has('plantTried')) return;
  flag('plantTried');
  G.save.stats.air = Math.max(5, G.save.stats.air - 25);
  const ok = (G.save.inv.scrap || 0) >= 1 || Math.random() < 0.6;
  if (ok) { flag('plantFixed'); G.airOverride = 0; if (G.shelterLight) G.shelterLight.color.set(0xffe0b0); log('Restarted Shelter 9\'s air plant. The shelter is a safe place again.');
    say(null, 'The air plant', 'You strip the clogged intake, bang the relay until it catches, and the fans spin up. Clean air hisses through the vents. Shelter 9 can breathe again, and you can come back here come back.',
      [{ label: 'Good. Now the door.', fn: () => next('door') }]); }
  else { log('Tried to restart Shelter 9\'s air plant and failed.');
    say(null, 'The air plant', 'Sparks, a smell of burnt wiring, then nothing. You used up precious air for it. The plant is dead.', [{ label: 'Get out while you still can', fn: () => next('door') }]); }
}

function meetElias() {
  say('elias', 'Elias', `He doesn't lower the machete. Thirty, maybe. Mask pushed up, eyes everywhere.<br><br>
    <i>"Don't thank me. You were heading the same way I was, and you were making noise. Who are you? Nobody comes out of the shelters any more."</i>`,
    [{ label: 'Tell the truth: you don\'t remember', note: 'He may trust you later', fn: () => { flag('eliasTruth'); remember('elias', 'told me the truth about not remembering', 10); log('Told Elias the truth: no memory of the days before the seal.');
        say('elias', 'Elias', '<i>"…Huh. Either you\'re honest or you\'re a very bad liar."</i> He lowers the blade an inch. <i>"Greyhaven\'s east. Keep up."</i>', [{ label: 'Follow him', fn: () => next('escort') }]); } },
     { label: 'Lie: say you\'re from another settlement', note: 'He may find out', fn: () => { flag('eliasLie'); remember('elias', 'claimed to be from another settlement', -5); log('Lied to Elias about where you came from.');
        say('elias', 'Elias', '<i>"Which one?"</i> You name a place. He doesn\'t believe you, and he doesn\'t say so. <i>"Fine. Greyhaven\'s east. Walk in front of me."</i>', [{ label: 'Go', fn: () => next('escort') }]); } },
     { label: 'Say nothing', fn: () => { flag('eliasSilent'); remember('elias', 'said nothing when I asked'); log('Said nothing to Elias.');
        say('elias', 'Elias', '<i>"The quiet type. Good. The Burned hear talkers."</i> He turns east. <i>"Come on."</i>', [{ label: 'Follow him', fn: () => next('escort') }]); } }]);
}

/* what each person says, by step (null = nothing to say right now) */
const TALK = {
  elias: () => {
    const st = S().step;
    if (st === 'escort') return () => say('elias', 'Elias', '<i>"Keep your filter fresh and your voice down. Ask your questions at Greyhaven."</i>', [
      { label: 'What happened to the air?', fn: () => say('elias', 'Elias', '<i>"Nobody knows. Or somebody does and isn\'t saying. The sky went orange, the air thinned out, people burned. That\'s the version everyone tells."</i>', [{ label: 'Keep walking', fn: () => {} }]) },
      { label: 'What are those things?', fn: () => say('elias', 'Elias', '<i>"The Burned. Hollows walk, Runners hunt. If one\'s standing still and watching you, that\'s a Watcher. Don\'t turn your back on it."</i>', [{ label: 'Keep walking', fn: () => {} }]) },
      { label: 'Never mind', fn: () => {} }]);
    if (st === 'anna') return () => say('elias', 'Elias', `He's sharpening the machete without looking at it.<br><br><i>"My sister, Anna. Nineteen. Three months ago she went on a supply run to St. Agnes Hospital with four others. None of them came back. Mara says we can't spare the air to look."</i>`, [
      { label: '"We\'ll find her."', note: 'A promise he will remember', fn: () => { flag('promisedAnna'); remember('elias', 'promised to help find Anna', 15); log('Promised Elias to help find his sister Anna.'); next('ration'); } },
      { label: '"Three months is a long time."', fn: () => { flag('doubtedAnna'); remember('elias', 'said Anna is probably gone', -5); log('Told Elias that three months is a long time.'); next('ration'); } },
      { label: 'Just listen', fn: () => { remember('elias', 'listened about Anna', 5); log('Listened to Elias talk about his sister Anna.'); next('ration'); } }]);
    if (st === 'end2') return () => say('elias', 'Elias', '<i>"St. Agnes. Get your filters, get your strength back. I\'m going with or without Mara\'s blessing."</i>', [
      { label: '"I\'m ready. Let\'s go."', note: 'Starts Chapter 3', fn: () => next('run') }, { label: '"Not yet."', fn: () => {} }]);
    return null;
  },
  mara: () => {
    const st = S().step;
    if (st === 'gate') return () => meetMara();
    if (st === 'ration') return () => rationMeeting();
    return null;
  },
  imani: () => S().step === 'settle' && !S().jobs.imani ? () => say('imani', 'Dr. Imani Okoye', '<i>"New lungs! Welcome. I\'m out of clean dressings. Two pieces of cloth and I can make bandages for the whole yard."</i>', [
    { label: (G.save.inv.cloth || 0) >= 2 ? 'Give her 2 cloth' : 'You need 2 cloth', disabled: (G.save.inv.cloth || 0) < 2, fn: () => { G.save.inv.cloth -= 2; G.save.inv.bandage = (G.save.inv.bandage || 0) + 1; S().jobs.imani = true; remember('imani', 'brought cloth for bandages', 10); log('Brought cloth to Dr. Okoye for bandages.'); toast('Imani gives you a bandage back. "For the next time you bleed."', 3); } },
    { label: 'Later', fn: () => {} }]) : null,
  ted: () => S().step === 'settle' && !S().jobs.ted ? () => say('ted', 'Ted Brandt', '<i>"Every newcomer\'s another mouth and another pair of lungs. You want to earn yours? Two waters for the store."</i>', [
    { label: (G.save.inv.water || 0) >= 2 ? 'Give him 2 water' : 'You need 2 water', disabled: (G.save.inv.water || 0) < 2, fn: () => { G.save.inv.water -= 2; S().jobs.ted = true; remember('ted', 'paid two waters into the store', 8); log('Brought water to Ted\'s store.'); toast('Ted grunts. "Hm. Maybe you\'ll last."', 3); } },
    { label: 'Later', fn: () => {} }]) : null,
  jun: () => S().step === 'warning' ? () => warningVoice() : null
};

function meetMara() {
  const word = has('eliasTruth') ? 'He told me the truth when lying was easier. I\'ll vouch for him.' : has('eliasLie') ? 'Says he\'s from another settlement. He isn\'t. But he can fight.' : 'Doesn\'t talk much. Fights well.';
  say('mara', 'Mara Voss', `A woman in her fifties with an engineer's hands steps out from the container wall.<br><br>
    <i>"I'm Mara. This is Greyhaven: forty people and one air scrubber. We vote on who comes in."</i><br><br>
    Ted, from the stores: <i>"Another mouth. Another pair of lungs. We can't."</i><br>
    Dr. Okoye: <i>"We were all strangers once, Ted."</i><br>
    Elias: <i>"${word}"</i>`,
    [{ label: 'Ask to stay and work for your air', fn: () => { remember('mara', 'asked to stay and work', 5); vote(); } },
     { label: 'Ask what happened to the air', note: 'Mara looks away for a moment', fn: () => { flag('askedMara'); remember('mara', 'asked what happened to the air'); say('mara', 'Mara Voss', '<i>"…If I knew how to fix it, I would have."</i> It isn\'t quite an answer.', [{ label: 'Ask to stay', fn: vote }]); } }]);
}
function vote() {
  const yes = 2 + (has('eliasTruth') ? 1 : 0) - (has('eliasLie') ? 1 : 0);
  log(`Greyhaven voted to let you in (${yes + 18} to ${22 - yes}).`);
  say('mara', 'The vote', `Hands go up in the yard. It's closer than you'd like.<br><br><i>"You're in,"</i> Mara says. <i>"Air is shared here, so is work. Help where you can."</i>`,
    [{ label: 'Thank her', fn: () => { S().jobs = {}; next('settle'); toast('Help two people: Dr. Okoye, Ted, or fix the scrubber filter (1 scrap).', 4); } }]);
}
function rationMeeting() {
  say('mara', 'The air ration', `Everyone's in the laundry. The scrubber is wearing out.<br><br>
    Ted: <i>"Cut newcomers to half rations until they've been here a month."</i> That includes you.<br>
    Mara: <i>"Everyone shares equally. That's what Greyhaven is."</i><br>
    Elias: <i>"Stop arguing about crumbs. Send a run to St. Agnes. The hospital has an oxygen plant."</i>`,
    [{ label: 'Back Mara: share equally', fn: () => { flag('backedMara'); remember('mara', 'backed equal shares', 10); remember('ted', 'sided against me on the ration', -10); log('Backed Mara: the air is shared equally.'); next('warning'); } },
     { label: 'Back Ted: cut newcomers\' rations', note: 'Even your own', fn: () => { flag('backedTed'); remember('ted', 'took a cut to back me', 15); remember('mara', 'backed cutting rations', -5); log('Backed Ted: newcomers get half rations, you too.'); next('warning'); } },
     { label: 'Back Elias: go to St. Agnes', fn: () => { flag('backedElias'); remember('elias', 'backed the hospital run', 10); remember('mara', 'pushed for a risky run', -5); log('Backed Elias: a run to St. Agnes for the oxygen plant.'); next('warning'); } }]);
}
function warningVoice() {
  say('jun', 'Jun', `A teenager hunched over a stack of salvaged radios.<br><br>
    <i>"There it is again."</i> The clipped voice: <i>"…Haven. They know what happened. Ask Mara Voss what she built before the sky went orange."</i><br><br>
    <i>"It's closer than last week,"</i> Jun whispers. <i>"Should I tell Mara?"</i>`,
    [{ label: 'Tell Mara', fn: () => { flag('warnTold'); remember('mara', 'told me about the warning broadcast', 5); log('Told Mara about the warning voice.'); next('end2'); } },
     { label: 'Keep it between you and Jun', note: 'A secret is a kind of power', fn: () => { flag('warnKept'); remember('jun', 'kept the broadcast secret with me', 10); log('Kept the warning voice secret with Jun.'); next('end2'); } },
     { label: 'Ask Elias what he thinks', fn: () => { flag('warnElias'); remember('elias', 'came to me about the broadcast', 10); log('Told Elias about the warning voice.'); next('end2'); } }]);
}

/* ---------- later chapters (js/chapters.js) plug into the same steps, people and talk tables ---------- */
const API = { S, flag, has, L, P, dist, log, remember, person, say, live, CAST, TALK, STEPS, next: id => next(id), setGoal: () => setGoal(), haven: () => haven() };
installChapters(API);

/* ---------- running the steps ---------- */
function start(id) { S().step = id; const st = STEPS[id]; st.start?.(); setGoal(); G.checkpoint?.(); }   // every new objective is a checkpoint
function next(id) { start(id); }
const CHAPTERS = { 1: 'Chapter 1 — The Stranger', 2: 'Chapter 2 — The Living', 3: 'Chapter 3 — The Price of Trust', 4: 'Chapter 4 — The Four Powers' };
let lastGoalText = '';
function setGoal() {
  const side = sideGoal(), st = STEPS[S().step];   // a side story you chose to chase first (the missing convoy) takes the beacon
  const g = side || (st && { text: typeof st.goal === 'function' ? st.goal() : st.goal, target: st.target });
  G.guide = g ? { title: side?.title || CHAPTERS[S().ch] || CHAPTERS[1], text: g.text, target: () => { const t = g.target?.(); return t ? { x: t.x, z: t.z } : null; } } : null;
  if (g && g.text !== lastGoalText) { lastGoalText = g.text; G.objectiveFresh = 10; }   // a new objective: the HUD shows it for a while
}

function openJournal() {
  const rows = S().log.slice().reverse().map(e => `<div class="row"><span>Day ${e.day}</span><span style="text-align:right;max-width:75%">${e.text}</span></div>`).join('') || '<p>Nothing yet.</p>';
  const ppl = Object.entries(S().people).map(([id, p]) => `<div class="row"><span>${CAST[id]?.name || id}</span><span>${p.trust > 9 ? 'trusts you' : p.trust < -4 ? 'wary of you' : 'unsure of you'}</span></div>`).join('');
  const st = STEPS[S().step], now = st ? (typeof st.goal === 'function' ? st.goal() : st.goal) : '', side = sideGoal();
  showHub('journal', `<div class="panel"><h2>Journal — ${(CHAPTERS[S().ch] || CHAPTERS[1]).replace(' — ', ': ')}</h2>
    <h3>Now</h3><p>${now}</p>${side ? `<h3>${side.title}</h3><p>${side.text}</p>` : ''}${ppl ? `<h3>People</h3>${ppl}` : ''}<h3>What you did</h3>${rows}
    <button class="primary" id="j-close">Close</button></div>`);
  document.getElementById('j-close').onclick = closeModal;
}

export function newStory(save) { const sh = LOCATIONS.find(l => l.id === 'shelter'); save.player.x = sh.x - 7.5; save.player.z = sh.z + 3.2;   // on a cot in Shelter 9
  save.lb = { ch: 1, step: null, flags: {}, people: {}, log: [], jobs: {}, prologue: false }; save.guide = { i: 99 };
  save.world.regions = ['city']; }   // you wake up in Ashford's ruins: no first-visit XP for the city, or a new game starts at Level 2

export const breathSystem = {
  init() {
    if (G.save.world.shelterOpen) G.shelterDoor?.open();
    if (!G.save.lb) return;
    G.openJournal = openJournal;
    G.lbNext = id => next(id);   // for tools/storytest34.mjs (jump to a chapter)
    G.calmStart = () => !!G.save.lb && ['wake', 'gear', 'radio', 'door', 'outside', 'elias', 'escort', null].includes(S().step);   // fewer Burned until you reach Greyhaven
    for (const ev of ['looted', 'shelter']) G.on(ev, e => { if (!G.save.lb) return; const st = STEPS[S().step], h = st?.on?.[ev]; if (!h) return; const nx = h(e || {}); if (nx) next(nx); });
    // the scrubber job at Greyhaven
    if (G.havenScrubber) addInteractable({ x: G.havenScrubber.x, z: G.havenScrubber.z, r: 3, enabled: () => !!G.save.lb && S().step === 'settle' && !S().jobs.scrubber,
      label: () => (G.save.inv.scrap || 0) >= 1 ? 'Fix the scrubber filter (1 scrap)' : 'The scrubber filter is clogged (needs 1 scrap)',
      action: () => { if ((G.save.inv.scrap || 0) < 1) return toast('You need 1 scrap.'); G.save.inv.scrap--; S().jobs.scrubber = true; remember('mara', 'fixed the scrubber filter', 10); log('Fixed the clogged filter on Greyhaven\'s air scrubber.'); toast('The scrubber\'s hum smooths out. Mara nods from across the yard.', 3); } });
    if (S().step) {   // a loaded game: bring the people back and the goal
      const H = haven();
      if (['escort'].includes(S().step)) person('elias', P().x + 2, P().z + 2);
      if (S().ch >= 2) { person('elias', H.x - 24, H.z - 1); person('mara', H.x - 26, H.z + 2); person('ted', H.x - 22, H.z + 6); person('imani', H.x - 22, H.z - 3); person('jun', H.x - 4, H.z - 14); }
      if (['wake', 'gear', 'radio', 'door'].includes(S().step)) G.airOverride = has('plantFixed') ? 0 : 1;
      chaptersInit();
      setGoal();
    } else setTimeout(prologue, 600);
  },
  update(dt) {
    if (!G.save.lb) return;
    if (cine) { prologueTick(dt); const s = G.shelterSpot; if (s) G.player.pos.set(s.bed.x, heightAt(s.bed.x, s.bed.z) + 0.2, s.bed.z); return; }
    // Shelter 9 keeps its own air once the plant runs again
    if (has('plantFixed') && S().step && !['wake', 'gear', 'radio', 'door'].includes(S().step)) { const sh = shelter(); G.airOverride = dist(P(), sh) < 9 ? 0 : null; }
    if (chaptersUpdate(dt)) return;   // a cut-scene is playing
    const st = STEPS[S().step]; if (!st?.tick) return;
    const nx = st.tick(dt); if (nx) next(nx);
  }
};
