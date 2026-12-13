import { G } from './state.js';
import { clamp } from './util.js';
import { toast, showHub, esc } from './ui.js';
import { sfx } from './audio.js';
import { zombies } from './zombies.js';
import { pressed, addTouchButton } from './input.js';

/* ---------- v0.51: Project Zomboid-style survival ----------
  - Occupations: your job before the outbreak. Sets starting skills, a starting kit and a matching outfit,
    and gives or costs trait points.
  - Traits: good ones cost points, bad ones give points back. The total must not go below zero.
  - Skills that level by use (0–10): you get better at what you actually do.
  - Moodles: small status icons (hungry, thirsty, tired, panicked, wet, bleeding, in pain, sick, exhausted),
    1–4 levels each, that change how you play.
  - Body injuries: zombie hits can scratch, cut or bite a body part. Wounds bleed until bandaged and heal
    over time; bites and cuts can infect you. The Health screen shows a body map and treats wounds. */

// ---------- Skills by use ----------
export const SKILLS = {
  blade:    { name: 'Blade', desc: '+5% damage with machete, katana and spear per level' },
  blunt:    { name: 'Blunt & axe', desc: '+5% damage with bat, sledgehammer, axe and fists per level' },
  aiming:   { name: 'Aiming', desc: '+5% gun and crossbow damage per level' },
  fitness:  { name: 'Fitness', desc: '-4% stamina used per level' },
  sneaking: { name: 'Sneaking', desc: 'The Burned notice you 4% later per level' },
  carpentry:{ name: 'Carpentry', desc: '+8% health for things you build per level' },
  cooking:  { name: 'Cooking', desc: '+6% from food per level' },
  firstaid: { name: 'First aid', desc: '+8% healing and faster wound healing per level' },
  foraging: { name: 'Foraging', desc: '+6% from gathering and hunting per level' },
  scavenging: { name: 'Scavenging', desc: 'More finds in houses and shops' },
};
const BLADES = new Set(['machete', 'katana', 'spear']);
const xpNeed = lv => Math.round(60 * Math.pow(lv + 1, 1.6));

// ---------- Occupations ----------
// pts: trait points the job gives (+) or costs (-). person: the outfit (a Rocketbox person) it suggests.
export const OCCUPATIONS = {
  unemployed: { name: 'Unemployed', pts: 8, desc: 'No head start, plenty of points for traits.', skills: {}, kit: inv => { inv.food += 1; } },
  police:     { name: 'Police officer', pts: -4, desc: 'Aiming 3, Sneaking 1. Starts with a pistol and bullets.', person: 'rb-police-male-01', skills: { aiming: 3, sneaking: 1 },
    kit: inv => { inv.ownedGuns.push('pistol'); inv.gun = 'pistol'; inv.ammo = (inv.ammo || 0) + 24; } },
  firefighter:{ name: 'Firefighter', pts: 0, desc: 'Fitness 2, Blunt & axe 1. Starts with a fire axe.', person: 'rb-fire-male-01', skills: { fitness: 2, blunt: 1 },
    kit: inv => { inv.ownedMelee.push('axe'); inv.melee = 'axe'; } },
  nurse:      { name: 'Nurse', pts: 2, desc: 'First aid 3. Starts with medkits and bandages.', person: 'rb-medical-female-01', skills: { firstaid: 3 },
    kit: inv => { inv.meds += 2; inv.bandage = (inv.bandage || 0) + 4; } },
  builder:    { name: 'Construction worker', pts: 0, desc: 'Carpentry 3, Blunt & axe 1. Starts with wood and scrap.', person: 'rb-construction-male-01', skills: { carpentry: 3, blunt: 1 },
    kit: inv => { inv.wood += 12; inv.scrap += 8; } },
  soldier:    { name: 'Soldier', pts: -6, desc: 'Aiming 2, Fitness 2, Blade 1. Starts with a machete and armour.', person: 'rb-military-male-01', skills: { aiming: 2, fitness: 2, blade: 1 },
    kit: inv => { inv.ownedMelee.push('machete'); inv.melee = 'machete'; inv.armor = 'leather'; } },
  chef:       { name: 'Chef', pts: 0, desc: 'Cooking 3, Blade 1. Starts with food.', skills: { cooking: 3, blade: 1 }, kit: inv => { inv.food += 4; inv.water += 2; } },
  hunter:     { name: 'Hunter', pts: -4, desc: 'Aiming 1, Foraging 3, Sneaking 1. Starts with a crossbow.', skills: { aiming: 1, foraging: 3, sneaking: 1 },
    kit: inv => { inv.ownedGuns.push('crossbow'); inv.gun = 'crossbow'; inv.bolts = (inv.bolts || 0) + 12; } },
  burglar:    { name: 'Burglar', pts: -6, desc: 'Sneaking 3, Scavenging 3.', skills: { sneaking: 3, scavenging: 3 }, kit: inv => { inv.scrap += 4; } },
  athlete:    { name: 'Fitness instructor', pts: -4, desc: 'Fitness 4.', skills: { fitness: 4 }, kit: inv => { inv.water += 3; } },
};

// ---------- Traits ----------
// cost > 0: a good trait (costs points); cost < 0: a bad trait (gives points). no: traits it can't be taken with.
export const TRAITS = {
  strong:      { name: 'Strong', cost: 4, desc: '+15% melee damage', no: ['weak'] },
  athletic:    { name: 'Athletic', cost: 6, desc: 'Sprinting uses 25% less stamina', no: ['unfit'] },
  fastlearner: { name: 'Fast learner', cost: 6, desc: '+30% skill XP', no: ['slowlearner'] },
  keen:        { name: 'Keen hearing', cost: 4, desc: 'The Burned within 18 m show as a warning', no: [] },
  lucky:       { name: 'Lucky', cost: 4, desc: 'More finds when looting', no: [] },
  outdoorsman: { name: 'Outdoorsman', cost: 2, desc: 'Never gets wet or cold from rain', no: [] },
  thickskin:   { name: 'Thick skinned', cost: 6, desc: 'Hits wound you 40% less often', no: ['thinskin'] },
  brave:       { name: 'Brave', cost: 4, desc: 'Panics half as much', no: ['cowardly'] },
  fasthealer:  { name: 'Fast healer', cost: 4, desc: 'Wounds heal 50% faster', no: ['slowhealer'] },
  lighteater:  { name: 'Light eater', cost: 2, desc: 'Gets hungry 20% slower', no: ['hearty'] },
  wakeful:     { name: 'Wakeful', cost: 2, desc: 'Gets tired 30% slower', no: ['restless'] },
  weak:        { name: 'Weak', cost: -4, desc: '-15% melee damage', no: ['strong'] },
  unfit:       { name: 'Out of shape', cost: -6, desc: 'Sprinting uses 30% more stamina', no: ['athletic'] },
  slowlearner: { name: 'Slow learner', cost: -6, desc: '-30% skill XP', no: ['fastlearner'] },
  shortsight:  { name: 'Short-sighted', cost: -2, desc: '-10% gun damage', no: [] },
  cowardly:    { name: 'Cowardly', cost: -4, desc: 'Panics much more easily', no: ['brave'] },
  slowhealer:  { name: 'Slow healer', cost: -4, desc: 'Wounds heal 40% slower', no: ['fasthealer'] },
  thinskin:    { name: 'Thin skinned', cost: -6, desc: 'Hits wound you 40% more often', no: ['thickskin'] },
  hearty:      { name: 'Hearty appetite', cost: -4, desc: 'Gets hungry 25% faster', no: ['lighteater'] },
  restless:    { name: 'Restless sleeper', cost: -2, desc: 'Gets tired 30% faster', no: ['wakeful'] },
  sickly:      { name: 'Prone to illness', cost: -4, desc: 'Wounds infect 50% more often', no: [] },
  clumsy:      { name: 'Clumsy', cost: -2, desc: 'The Burned notice you 15% sooner', no: [] },
};
export const traitPoints = (occ, traits) => (OCCUPATIONS[occ]?.pts || 0) - traits.reduce((s, t) => s + (TRAITS[t]?.cost || 0), 0);
const has = t => (G.save?.player?.traits || []).includes(t);

// ---------- Save data ----------
function P() {
  const p = G.save.player, st = G.save.stats;
  p.pz ||= { skills: {}, xp: {}, wounds: [], infection: 0, wet: 0, panic: 0 };
  st.fatigue ??= 0;
  return p.pz;
}
export function startProfile(save, occ, traits) {
  save.player.occupation = occ; save.player.traits = traits;
  save.player.pz = { skills: { ...(OCCUPATIONS[occ]?.skills || {}) }, xp: {}, wounds: [], infection: 0, wet: 0, panic: 0 };
  OCCUPATIONS[occ]?.kit?.(save.inv);
}
export const skillLevel = id => (G.save?.player?.pz?.skills || {})[id] || 0;
export function addSkillXP(id, n) {
  const pz = P(); if (!SKILLS[id]) return;
  n *= has('fastlearner') ? 1.3 : has('slowlearner') ? 0.7 : 1;
  pz.xp[id] = (pz.xp[id] || 0) + n;
  let lv = pz.skills[id] || 0;
  while (lv < 10 && pz.xp[id] >= xpNeed(lv)) { pz.xp[id] -= xpNeed(lv); lv++; pz.skills[id] = lv; toast(`<b>${SKILLS[id].name}</b> is now level ${lv}`, 2.2); sfx.pickup?.(); }
}

// One multiplier for the rest of the game (on top of the older skill ranks)
export function pzMul(type, extra) {
  if (!G.save?.player) return 1;
  const L = skillLevel;
  switch (type) {
    case 'melee': { const w = extra || G.save.inv.melee || 'fists'; return (1 + 0.05 * (BLADES.has(w) ? L('blade') : L('blunt'))) * (has('strong') ? 1.15 : has('weak') ? 0.85 : 1) * (1 - panicLevel() * 0.04); }
    case 'ranged': return (1 + 0.05 * L('aiming')) * (has('shortsight') ? 0.9 : 1) * (1 - panicLevel() * 0.08);
    case 'gather': case 'hunt': return 1 + 0.06 * L('foraging');
    case 'heal': return 1 + 0.08 * L('firstaid');
    case 'food': return 1 + 0.06 * L('cooking');
    case 'loot': return 1 + 0.05 * L('scavenging') + (has('lucky') ? 0.25 : 0);
    case 'build': return 1 + 0.08 * L('carpentry');
    case 'stamina': return (1 - 0.04 * L('fitness')) * (has('athletic') ? 0.75 : has('unfit') ? 1.3 : 1) * (1 + panicLevel() * 0.08) * (1 + painLevel() * 0.05);
    case 'stealth': return (1 - 0.04 * L('sneaking')) * (has('clumsy') ? 1.15 : 1);
    case 'hunger': return has('lighteater') ? 0.8 : has('hearty') ? 1.25 : 1;
  }
  return 1;
}

// ---------- Body injuries ----------
export const PARTS = { head: 'Head', torso: 'Torso', armL: 'Left arm', armR: 'Right arm', handL: 'Left hand', handR: 'Right hand', legL: 'Left leg', legR: 'Right leg' };
const PART_W = [['armL', 0.2], ['armR', 0.2], ['handL', 0.12], ['handR', 0.12], ['torso', 0.2], ['head', 0.06], ['legL', 0.05], ['legR', 0.05]];
const WOUND = {   // bleed: health lost per second until bandaged; heal: seconds to heal; infect: chance to infect
  scratch: { name: 'Scratch', bleed: 0.05, heal: 300, infect: 0.07 },
  cut:     { name: 'Laceration', bleed: 0.14, heal: 600, infect: 0.2 },
  bite:    { name: 'Bite', bleed: 0.2, heal: 900, infect: 0.5 },
};
function pickPart() { let r = Math.random(); for (const [p, w] of PART_W) { if ((r -= w) <= 0) return p; } return 'torso'; }
export function onHurt(dmg, from) {
  if (from !== 'zombie' || dmg < 3) return;
  const pz = P(), armor = { none: 0, leather: 0.25, riot: 0.45, military: 0.6 }[G.save.inv.armor || 'none'] || 0;
  const chance = Math.min(0.8, 0.1 + dmg / 80) * (1 - armor) * (has('thickskin') ? 0.6 : has('thinskin') ? 1.4 : 1);
  if (Math.random() > chance) return;
  const r = Math.random(), type = r < 0.55 ? 'scratch' : r < 0.85 ? 'cut' : 'bite', part = pickPart();
  pz.wounds.push({ part, type, t: 0, bandaged: false });
  const inf = WOUND[type].infect * (has('sickly') ? 1.5 : 1) * (G.save.world?.mods?.infect ?? 1);
  if (Math.random() < inf) pz.infection = Math.max(pz.infection, 1);
  toast(`<b>${WOUND[type].name}</b> on your ${PARTS[part].toLowerCase()}${type === 'bite' ? '!' : ''} Open Health to bandage it.`, 2.4);
}
export function bandage(i) {
  const pz = P(), inv = G.save.inv, w = pz.wounds[i]; if (!w || w.bandaged) return false;
  if ((inv.bandage || 0) < 1 && (inv.cloth || 0) < 2) { toast('You need a bandage (or 2 cloth to tie one).'); return false; }
  if ((inv.bandage || 0) >= 1) inv.bandage--; else inv.cloth -= 2;
  w.bandaged = true; addSkillXP('firstaid', 15); sfx.pickup?.(); return true;
}
export function treatInfection() {
  const pz = P(), inv = G.save.inv;
  if (!pz.infection) return toast('You are not infected.');
  if ((inv.meds || 0) < 1) return toast('You need a medkit.');
  if (pz.infection > 60) { inv.meds--; pz.infection = Math.max(1, pz.infection - 15); addSkillXP('firstaid', 20); return toast('The medkit slows it down, but the infection is deep.'); }
  inv.meds--; pz.infection = 0; addSkillXP('firstaid', 25); toast('Infection cleaned out.');
}

// ---------- Moodles ----------
const MOODLES = {
  hungry:  { name: 'Hungry', icon: 'M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2-2 7 0 9v9', tips: ['Peckish', 'Hungry', 'Very hungry', 'Starving'] },
  thirsty: { name: 'Thirsty', icon: 'M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z', tips: ['A bit thirsty', 'Thirsty', 'Very thirsty', 'Parched'] },
  tired:   { name: 'Tired', icon: 'M20 15A8 8 0 1 1 9 4a7 7 0 0 0 11 11z', tips: ['Drowsy', 'Tired', 'Very tired', 'Ridiculously tired'] },
  panic:   { name: 'Panic', icon: 'M12 3v11M12 18v3', tips: ['Anxious', 'Panicky', 'Very panicky', 'Extreme panic'] },
  wet:     { name: 'Wet', icon: 'M4 12a8 8 0 0 1 16 0zM12 12v7a2 2 0 0 1-4 0', tips: ['Damp', 'Wet', 'Soaking', 'Drenched'] },
  bleeding:{ name: 'Bleeding', icon: 'M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12zM9 15h6', tips: ['Bleeding', 'Bleeding badly', 'Bleeding heavily', 'Severe bleeding'] },
  pain:    { name: 'Pain', icon: 'M13 2 5 14h6l-1 8 8-12h-6z', tips: ['Minor pain', 'Pain', 'Severe pain', 'Agony'] },
  sick:    { name: 'Sick', icon: 'M9 3h6v9a4 4 0 1 1-6 0zM12 8v8', tips: ['Queasy', 'Nauseous', 'Sick', 'Fever'] },
  winded:  { name: 'Exhausted', icon: 'M5 20c3-3 4-7 4-11M15 20c-3-3-4-7-4-11M9 9a3 3 0 0 1 6 0', tips: ['Winded', 'Out of breath', 'Exhausted', 'Collapsing'] },
};
const lvl = (v, a, b, c, d) => v >= d ? 4 : v >= c ? 3 : v >= b ? 2 : v >= a ? 1 : 0;
export function panicLevel() { return lvl(G.save?.player?.pz?.panic || 0, 20, 45, 70, 90); }
function bleedRate() { const pz = P(); return pz.wounds.reduce((s, w) => s + (w.bandaged ? 0 : WOUND[w.type].bleed * Math.max(0.25, 1 - w.t / WOUND[w.type].heal)), 0); }
export function painLevel() { const pz = P(); return Math.min(4, Math.ceil(pz.wounds.reduce((s, w) => s + { scratch: 0.5, cut: 1, bite: 1.5 }[w.type] * (1 - w.t / WOUND[w.type].heal), 0))); }
export function moodles() {
  const s = G.save.stats, pz = P(), b = bleedRate();
  return {
    hungry: lvl(100 - s.hunger, 50, 70, 85, 97), thirsty: lvl(100 - s.thirst, 50, 70, 85, 97), tired: lvl(s.fatigue, 50, 70, 85, 95),
    panic: panicLevel(), wet: lvl(pz.wet, 15, 40, 70, 90), bleeding: b > 0 ? Math.min(4, Math.ceil(b / 0.12)) : 0,
    pain: painLevel(), sick: lvl(pz.infection, 1, 30, 60, 85), winded: lvl(100 - s.stamina, 60, 75, 88, 97),
  };
}
function drawMoodles() {
  let el = document.getElementById('moodles');
  if (!el) { el = document.createElement('div'); el.id = 'moodles'; el.setAttribute('aria-label', 'Status'); document.getElementById('hud')?.appendChild(el) || document.body.appendChild(el); }
  const m = moodles(), key = JSON.stringify(m); if (el.dataset.k === key) return; el.dataset.k = key;
  const worst = Object.entries(m).filter(([, v]) => v >= 4)[0]?.[0];   // only the worst one says its name (several names overlapped)
  el.innerHTML = Object.entries(m).filter(([, v]) => v > 0).map(([k, v]) => `<div class="moodle l${v}${k === worst ? ' say' : ''}" title="${MOODLES[k].tips[v - 1]}" role="img" aria-label="${MOODLES[k].tips[v - 1]}">
    <svg viewBox="0 0 24 24"><path d="${MOODLES[k].icon}"/></svg><i>${'▴'.repeat(v)}</i><span>${MOODLES[k].tips[v - 1]}</span></div>`).join('');
}

// ---------- Health screen ----------
export function openHealth() {
  const pz = P(), inv = G.save.inv, s = G.save.stats;
  const byPart = Object.fromEntries(Object.keys(PARTS).map(k => [k, pz.wounds.filter(w => w.part === k)]));
  const fill = k => byPart[k].length ? (byPart[k].some(w => !w.bandaged) ? 'var(--signal)' : 'var(--paper2)') : 'transparent';
  const body = `<svg class="pz-body" viewBox="0 0 120 220" aria-hidden="true">
    <circle cx="60" cy="22" r="16" style="fill:${fill('head')}"/><rect x="40" y="42" width="40" height="66" rx="8" style="fill:${fill('torso')}"/>
    <rect x="20" y="44" width="16" height="56" rx="7" style="fill:${fill('armR')}"/><rect x="84" y="44" width="16" height="56" rx="7" style="fill:${fill('armL')}"/>
    <circle cx="28" cy="110" r="8" style="fill:${fill('handR')}"/><circle cx="92" cy="110" r="8" style="fill:${fill('handL')}"/>
    <rect x="42" y="112" width="16" height="96" rx="7" style="fill:${fill('legR')}"/><rect x="62" y="112" width="16" height="96" rx="7" style="fill:${fill('legL')}"/></svg>`;
  const list = pz.wounds.length ? pz.wounds.map((w, i) => `<div class="pz-wound"><span><b>${WOUND[w.type].name}</b> · ${PARTS[w.part]}<small>${w.bandaged ? 'Bandaged, healing' : 'Bleeding'} · ${Math.round(100 * w.t / WOUND[w.type].heal)}% healed</small></span>
      ${w.bandaged ? '' : `<button class="small" data-bandage="${i}">Bandage</button>`}</div>`).join('') : '<p>No wounds.</p>';
  const m = moodles(), active = Object.entries(m).filter(([, v]) => v);
  showHub('health', `<div class="panel pz-health"><h2>Health</h2>
    <div class="pz-cols">${body}<div class="pz-side">
      <p><b>${Math.round(s.hp)}</b> / ${s.maxHp} health${pz.infection ? ` · <b style="color:var(--bad)">Infected (${Math.round(pz.infection)}%)</b>` : ''}</p>
      ${list}
      ${pz.infection ? `<button id="pz-cure" class="primary">Treat infection (1 medkit)</button>` : ''}
      <p class="pz-supplies">Bandages: ${inv.bandage || 0} · Cloth: ${inv.cloth || 0} · Medkits: ${inv.meds || 0}</p>
      <h3>How you feel</h3>${active.length ? active.map(([k, v]) => `<p>${MOODLES[k].tips[v - 1]}</p>`).join('') : '<p>Fine.</p>'}
    </div></div></div>`);
  document.querySelectorAll('[data-bandage]').forEach(b => b.onclick = () => { bandage(+b.dataset.bandage); openHealth(); });
  document.getElementById('pz-cure')?.addEventListener('click', () => { treatInfection(); openHealth(); });
}

// ---------- Skills screen ----------
export function skillsHTML() {
  const pz = P(), occ = OCCUPATIONS[G.save.player.occupation], tr = G.save.player.traits || [];
  return `${occ ? `<p><b>${occ.name}</b>${tr.length ? ' · ' + tr.map(t => TRAITS[t]?.name).filter(Boolean).join(', ') : ''}</p>` : ''}
    <div class="pz-skills">${Object.entries(SKILLS).map(([id, k]) => { const lv = pz.skills[id] || 0, x = pz.xp[id] || 0;
      return `<div class="pz-skill"><span><b>${k.name}</b> <small>${k.desc}</small></span><div class="pz-pips" aria-label="level ${lv} of 10">${Array.from({ length: 10 }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
        ${lv < 10 ? `<div class="pz-xp"><i style="width:${Math.round(100 * x / xpNeed(lv))}%"></i></div>` : ''}</div>`; }).join('')}</div>`;
}

// ---------- The system ----------
let hudT = 0, sightT = 0, near = 0;
export const pzSystem = {
  init() {
    G.openHealth = openHealth; G.pzMul = pzMul; G.addSkillXP = addSkillXP;
    addTouchButton('HEALTH', 'health', true);
    G.on('gathered', () => addSkillXP('foraging', 4));
    G.on('butchered', () => addSkillXP('foraging', 10));
    G.on('built', () => addSkillXP('carpentry', 12));
    G.on('looted', () => addSkillXP('scavenging', 6));
    G.on('crafted', r => { if (/stew|meat|jerky|cook|smoke/i.test(r?.name || '')) addSkillXP('cooking', 15); });
    G.on('zombieKilled', zb => { if (zb.byPlayer === 'gun') addSkillXP('aiming', 10); else if (zb.byPlayer) addSkillXP(BLADES.has(G.save.inv.melee) ? 'blade' : 'blunt', 10); });
  },
  update(dt) {
    if (pressed('health')) openHealth();
    const s = G.save.stats, pz = P(), Pl = G.player, W = G.weather || {};
    // tiredness: about 25 minutes awake to "tired"; a bed (Sleep) resets it
    s.fatigue = clamp(s.fatigue + dt * 0.055 * (has('wakeful') ? 0.7 : has('restless') ? 1.3 : 1) * (pz.wet > 40 ? 1.2 : 1), 0, 100);
    if (s.fatigue > 90 && Math.random() < dt * 0.05) toast('You are exhausted. Find a bed and sleep.', 1.5);
    // wet in the rain unless indoors or in a car; dries slowly
    const sheltered = G.driving || Pl.indoors || G.inInterior;
    if ((W.rain || 0) > 0.2 && !sheltered && !has('outdoorsman')) pz.wet = clamp(pz.wet + dt * 2.2 * W.rain, 0, 100);
    else pz.wet = clamp(pz.wet - dt * (sheltered ? 1.5 : 0.6), 0, 100);
    // panic: zombies close by, low health; calms down when safe
    if ((sightT -= dt) <= 0) { sightT = 0.5; const p = Pl.pos; near = 0; for (const z of zombies) if (z.alive && Math.hypot(z.pos.x - p.x, z.pos.z - p.z) < 12) near++;
      if (has('keen')) { const close = zombies.some(z => z.alive && Math.hypot(z.pos.x - p.x, z.pos.z - p.z) < 18); document.body.classList.toggle('pz-keen', close); } }
    const panicT = Math.min(100, near * 18 + (s.hp < 30 ? 25 : 0)) * (has('brave') ? 0.5 : has('cowardly') ? 1.6 : 1);
    pz.panic += (panicT - pz.panic) * Math.min(1, dt * (panicT > pz.panic ? 0.8 : 0.15));
    // wounds: bleed, heal
    const heal = (1 + 0.08 * skillLevel('firstaid')) * (has('fasthealer') ? 1.5 : has('slowhealer') ? 0.6 : 1);
    for (const w of pz.wounds) w.t += dt * (w.bandaged ? 1.6 : 0.5) * heal;
    pz.wounds = pz.wounds.filter(w => w.t < WOUND[w.type].heal);
    const b = bleedRate(); if (b > 0) { G.player.hurt?.(b * dt, 'bleeding'); }
    // infection grows; at the top it takes your health
    if (pz.infection > 0) { pz.infection = Math.min(100, pz.infection + dt * 0.035); if (pz.infection > 70) G.player.hurt?.(dt * 0.15 * (pz.infection - 70) / 30, 'infection'); }
    // sneaking: XP for moving near zombies that haven't noticed you
    if (near && Pl.moving && !Pl.sprinting && !zombies.some(z => z.alive && z.state === 'chase')) addSkillXP('sneaking', dt * 0.6);
    if (Pl.sprinting) addSkillXP('fitness', dt * 0.5);
    if ((hudT -= dt) <= 0) { hudT = 0.25; drawMoodles(); }
  }
};
