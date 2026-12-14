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
  - Moodles: status tiles down the right of the screen, 1–4 levels each, that change how you play
    (aim, damage, speed, stamina, healing).
  - Body injuries: scratches, lacerations, bites, deep wounds, fractures and burns on body parts.
    Rags stop bleeding but get dirty; sterile bandages stay clean longer; disinfectant cures an infected wound;
    deep wounds need stitches and fractures a splint.
  - The Burned infection: a bite always carries it, a laceration about 1 in 4, a scratch about 1 in 14.
    Nothing cures it. Queasy, then nausea, then fever over 2–3 days, then you die and get back up as one of them. */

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
  const pz = p.pz ||= { skills: {}, xp: {}, wounds: [], wet: 0, panic: 0 };
  st.fatigue ??= 0; pz.burned ??= 0; pz.stress ??= 0; pz.bored ??= 0; pz.sad ??= 0; pz.temp ??= 0;
  if (pz.infection !== undefined) { delete pz.infection; for (const w of pz.wounds) { w.band = w.bandaged ? 'clean' : null; delete w.bandaged; w.bd = 0; w.inf = 0; } }   // older saves
  return pz;
}
export function startProfile(save, occ, traits) {
  save.player.occupation = occ; save.player.traits = traits;
  save.player.pz = { skills: { ...(OCCUPATIONS[occ]?.skills || {}) }, xp: {}, wounds: [], wet: 0, panic: 0, burned: 0, stress: 0, bored: 0, sad: 0, temp: 0 };
  OCCUPATIONS[occ]?.kit?.(save.inv);
}
export const skillLevel = id => (G.save?.player?.pz?.skills || {})[id] || 0;
export function addSkillXP(id, n) {
  const pz = P(); if (!SKILLS[id]) return;
  n *= (has('fastlearner') ? 1.3 : has('slowlearner') ? 0.7 : 1) * (1 - 0.1 * moodles().unhappy);
  pz.xp[id] = (pz.xp[id] || 0) + n;
  let lv = pz.skills[id] || 0;
  while (lv < 10 && pz.xp[id] >= xpNeed(lv)) { pz.xp[id] -= xpNeed(lv); lv++; pz.skills[id] = lv; toast(`<b>${SKILLS[id].name}</b> is now level ${lv}`, 2.2); sfx.pickup?.(); }
}

// One multiplier for the rest of the game (on top of the older skill ranks)
export function pzMul(type, extra) {
  if (!G.save?.player) return 1;
  const L = skillLevel;
  switch (type) {
    case 'melee': { const w = extra || G.save.inv.melee || 'fists', m = moodles();
      return (1 + 0.05 * (BLADES.has(w) ? L('blade') : L('blunt'))) * (has('strong') ? 1.15 : has('weak') ? 0.85 : 1) * (1 - m.panic * 0.04) * (1 - m.tired * 0.06) * (1 - m.pain * 0.05)
        * (m.hungry >= 3 ? 0.85 : 1) * (brokenArm() ? 0.7 : 1); }
    case 'ranged': { const m = moodles();
      return (1 + 0.05 * L('aiming')) * (has('shortsight') ? 0.9 : 1) * (1 - m.panic * 0.08) * (1 - m.stressed * 0.06) * (1 - m.tired * 0.05) * (1 - m.pain * 0.05) * (1 - m.cold * 0.04) * (brokenArm() ? 0.75 : 1); }
    case 'gather': case 'hunt': return 1 + 0.06 * L('foraging');
    case 'heal': return 1 + 0.08 * L('firstaid');
    case 'food': return 1 + 0.06 * L('cooking');
    case 'loot': return 1 + 0.05 * L('scavenging') + (has('lucky') ? 0.25 : 0);
    case 'build': return 1 + 0.08 * L('carpentry');
    case 'stamina': { const m = moodles(); return (1 - 0.04 * L('fitness')) * (has('athletic') ? 0.75 : has('unfit') ? 1.3 : 1) * (1 + m.panic * 0.08) * (1 + m.pain * 0.05) * (1 + m.hot * 0.1) * (1 + m.heavy * 0.15); }
    case 'thirst': return 1 + moodles().hot * 0.2;
    case 'regen': { const m = moodles(); return (1 - m.unhappy * 0.1) * (m.thirsty >= 3 || m.hungry >= 3 ? 0.6 : 1) * (1 - m.cold * 0.1); }
    case 'stealth': return (1 - 0.04 * L('sneaking')) * (has('clumsy') ? 1.15 : 1);
    case 'hunger': return (has('lighteater') ? 0.8 : has('hearty') ? 1.25 : 1) * (1 + moodles().cold * 0.1);
  }
  return 1;
}

// ---------- Body injuries ----------
export const PARTS = { head: 'Head', torso: 'Torso', armL: 'Left arm', armR: 'Right arm', handL: 'Left hand', handR: 'Right hand', legL: 'Left leg', legR: 'Right leg' };
const PART_W = [['armL', 0.2], ['armR', 0.2], ['handL', 0.12], ['handR', 0.12], ['torso', 0.2], ['head', 0.06], ['legL', 0.05], ['legR', 0.05]];
// bleed: health lost per second while open; heal: seconds to heal (bandaged); dirty: chance it gets infected;
// burned: chance it carries the Burned infection; pain: how much it hurts
export const WOUND = {
  scratch:  { name: 'Scratch', bleed: 0.05, heal: 300, dirty: 0.1, burned: 0.07, pain: 0.5 },
  cut:      { name: 'Laceration', bleed: 0.14, heal: 600, dirty: 0.2, burned: 0.25, pain: 1 },
  bite:     { name: 'Bite', bleed: 0.2, heal: 900, dirty: 0.3, burned: 1, pain: 1.5 },
  deep:     { name: 'Deep wound', bleed: 0.32, heal: 1200, dirty: 0.25, burned: 0, pain: 2, stitch: true },
  fracture: { name: 'Fracture', bleed: 0, heal: 2400, dirty: 0, burned: 0, pain: 2.5, splint: true },
  burn:     { name: 'Burn', bleed: 0, heal: 900, dirty: 0.3, burned: 0, pain: 1.5 },
};
const BAND = { rag: { name: 'Rag', dirtyIn: 240 }, clean: { name: 'Sterile bandage', dirtyIn: 720 } };
function pickPart(legs) { if (legs) return Math.random() < 0.5 ? 'legL' : 'legR'; let r = Math.random(); for (const [p, w] of PART_W) { if ((r -= w) <= 0) return p; } return 'torso'; }
export function addWound(type, part = pickPart(type === 'fracture'), quiet = false) {
  const pz = P(), W = WOUND[type], w = { part, type, t: 0, band: null, bd: 0, inf: 0, clean: false, stitched: false, splint: false };
  pz.wounds.push(w);
  if (Math.random() < W.dirty * (has('sickly') ? 1.5 : 1)) w.inf = 0.01;               // a dirty wound: it gets infected unless you clean it
  if (Math.random() < W.burned * (G.save.world?.mods?.infect ?? 1) && !pz.burned) {        // the Burned infection: nothing cures it
    pz.burned = 0.01; pz.burnRate = 100 / (1440 + Math.random() * 720);                     // 2–3 game days (a day is 12 minutes)
  }
  if (!quiet) toast(`<b>${W.name}</b> on your ${PARTS[part].toLowerCase()}${type === 'bite' ? '!' : '.'} ${W.bleed ? 'It\'s bleeding.' : ''} Open Health (H) to treat it.`, 2.6);
  return w;
}
export function onHurt(dmg, from) {
  const armor = { none: 0, leather: 0.25, riot: 0.45, military: 0.6 }[G.save.inv.armor || 'none'] || 0, skin = has('thickskin') ? 0.6 : has('thinskin') ? 1.4 : 1;
  if (from === 'zombie') {
    if (dmg < 3) return;
    const chance = Math.min(0.8, 0.1 + dmg / 80) * (1 - armor) * skin;
    if (Math.random() > chance) return;
    const r = Math.random(); addWound(r < 0.55 ? 'scratch' : r < 0.85 ? 'cut' : 'bite');
  } else if (from === 'glass') addWound(Math.random() < 0.3 ? 'deep' : 'cut', Math.random() < 0.5 ? (Math.random() < 0.5 ? 'handL' : 'handR') : pickPart());
  else if (from === 'raider' && dmg >= 6) { if (Math.random() < 0.5 * (1 - armor)) addWound(Math.random() < 0.6 ? 'deep' : 'cut'); }
  else if (from === 'wolf' && dmg >= 4) { if (Math.random() < 0.5 * skin) addWound(Math.random() < 0.7 ? 'cut' : 'deep'); }
  else if (from === 'fall' && dmg >= 12) { if (Math.random() < Math.min(0.9, dmg / 40)) addWound('fracture'); }
  else if ((from === 'crash' || from === 'explosion') && dmg >= 15) { if (Math.random() < dmg / 60) addWound(Math.random() < 0.5 ? 'fracture' : 'deep'); }
  else if (from === 'fire' || from === 'acid') { if (Math.random() < 0.05) addWound('burn'); }
}
const brokenArm = () => (G.save?.player?.pz?.wounds || []).some(w => w.type === 'fracture' && /arm|hand/.test(w.part));
const brokenLeg = () => (G.save?.player?.pz?.wounds || []).find(w => w.type === 'fracture' && /leg/.test(w.part));
// treatments: what each needs from your bag
export const TREAT = {
  rag:      { label: 'Rag', need: { cloth: 1 }, ok: w => !w.band && WOUND[w.type].bleed > 0 },
  bandage:  { label: 'Bandage', need: { bandage: 1 }, ok: w => !w.band && WOUND[w.type].bleed > 0 || w.type === 'burn' && !w.band },
  change:   { label: 'Change dressing', need: w => (G.save.inv.bandage || 0) > 0 ? { bandage: 1 } : { cloth: 1 }, ok: w => w.band && w.bd > 0.4 },
  clean:    { label: 'Disinfect', need: { disinfect: 1 }, ok: w => !w.clean && WOUND[w.type].dirty > 0 },
  stitch:   { label: 'Stitch', need: { suture: 1 }, ok: w => WOUND[w.type].stitch && !w.stitched },
  splint:   { label: 'Splint', need: { splint: 1 }, ok: w => WOUND[w.type].splint && !w.splint },
};
export function treat(i, kind) {
  const pz = P(), inv = G.save.inv, w = pz.wounds[i], T = TREAT[kind]; if (!w || !T?.ok(w)) return false;
  const need = typeof T.need === 'function' ? T.need(w) : T.need;
  for (const [k, n] of Object.entries(need)) if ((inv[k] || 0) < n) { toast(`You need ${n} ${k === 'cloth' ? 'cloth (a rag)' : k === 'disinfect' ? 'disinfectant' : k === 'suture' ? 'suture needle and thread' : k}.`); return false; }
  for (const [k, n] of Object.entries(need)) inv[k] -= n;
  const fa = skillLevel('firstaid');
  if (kind === 'rag' || kind === 'bandage' || kind === 'change') { w.band = need.bandage ? 'clean' : 'rag'; w.bd = 0; }
  if (kind === 'clean') { w.clean = true; w.inf = 0; G.save.stats.hp = Math.max(1, G.save.stats.hp - 1); }   // it stings
  if (kind === 'stitch') { w.stitched = true; if (Math.random() > 0.5 + fa * 0.08) { G.save.stats.hp = Math.max(1, G.save.stats.hp - 4); toast('Your hands shake. It hurts, but it holds.', 2); } }
  if (kind === 'splint') w.splint = true;
  addSkillXP('firstaid', { rag: 8, bandage: 12, change: 6, clean: 10, stitch: 30, splint: 20 }[kind]); sfx.pickup?.(); return true;
}
// the wheel's quick bandage: the worst open, bleeding wound
export function bandage() {
  const pz = P(), inv = G.save.inv; let best = -1, bb = 0;
  pz.wounds.forEach((w, i) => { const b = !w.band ? WOUND[w.type].bleed : 0; if (b > bb) { bb = b; best = i; } });
  if (best < 0) return false;
  return treat(best, (inv.bandage || 0) > 0 ? 'bandage' : 'rag');
}
function woundBleed(w) {
  const W = WOUND[w.type]; if (!W.bleed) return 0;
  const left = Math.max(0.25, 1 - w.t / W.heal);
  if (w.band) return W.stitch && !w.stitched ? W.bleed * 0.4 * left : 0;   // a deep wound bleeds through a dressing until it's stitched
  return W.bleed * left;
}
const bleedRate = () => P().wounds.reduce((s, w) => s + woundBleed(w), 0);
const woundPain = w => WOUND[w.type].pain * (1 - w.t / WOUND[w.type].heal) * (w.type === 'fracture' && !w.splint ? 1.4 : 1) + (w.inf > 0.3 ? 1 : 0);

// ---------- Moodles ----------
// each: name, icon (a 24x24 stroke path), the words for levels 1–4, and good: true for the green ones
const MOODLES = {
  hungry:  { icon: 'M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2-2 7 0 9v9', tips: ['Peckish', 'Hungry', 'Very hungry', 'Starving'] },
  thirsty: { icon: 'M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z', tips: ['Slightly thirsty', 'Thirsty', 'Very thirsty', 'Dying of thirst'] },
  tired:   { icon: 'M20 15A8 8 0 1 1 9 4a7 7 0 0 0 11 11z', tips: ['Drowsy', 'Tired', 'Very tired', 'Ridiculously tired'] },
  winded:  { icon: 'M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3', tips: ['Moderate exertion', 'High exertion', 'Excessive exertion', 'Exhausted'] },
  panic:   { icon: 'M12 3v11M12 18v3', tips: ['Slight panic', 'Panic', 'Strong panic', 'Extreme panic'] },
  stressed:{ icon: 'M4 12h3l2-5 3 10 3-8 2 3h3', tips: ['Anxious', 'Agitated', 'Stressed', 'Nervous wreck'] },
  bored:   { icon: 'M5 12h14M7 8h.01M17 8h.01M8 16h8', tips: ['Bored', 'Very bored', 'Extremely bored', 'Bored to tears'] },
  unhappy: { icon: 'M8 9h.01M16 9h.01M8 17c2-2 6-2 8 0M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', tips: ['Sad', 'Unhappy', 'Depressed', 'Severely depressed'] },
  wet:     { icon: 'M4 12a8 8 0 0 1 16 0zM12 12v7a2 2 0 0 1-4 0', tips: ['Damp', 'Wet', 'Soaking', 'Drenched'] },
  cold:    { icon: 'M12 2v20M4 7l16 10M20 7 4 17', tips: ['Chilly', 'Cold', 'Very cold', 'Freezing'] },
  hot:     { icon: 'M12 3v10M9 16a3 3 0 1 0 6 0c0-1-1-2-1.5-2.5V3h-3v10.5C10 14 9 15 9 16z', tips: ['Warm', 'Hot', 'Overheated', 'Heat stroke'] },
  heavy:   { icon: 'M5 20h14l-2-11H7zM9 9V7a3 3 0 0 1 6 0v2', tips: ['Heavy load', 'Very heavy load', 'Extremely heavy load', 'Overloaded'] },
  bleeding:{ icon: 'M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12zM9 15h6', tips: ['Bleeding', 'Bleeding badly', 'Bleeding heavily', 'Severe bleeding'] },
  pain:    { icon: 'M13 2 5 14h6l-1 8 8-12h-6z', tips: ['Minor pain', 'Pain', 'Severe pain', 'Agony'] },
  injured: { icon: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z', tips: ['Slightly injured', 'Injured', 'Seriously injured', 'Critically injured'] },
  sick:    { icon: 'M9 3h6v9a4 4 0 1 1-6 0zM12 8v8', tips: ['Queasy', 'Nauseous', 'Sick', 'Fever'] },
};
const lvl = (v, a, b, c, d) => v >= d ? 4 : v >= c ? 3 : v >= b ? 2 : v >= a ? 1 : 0;
export function panicLevel() { return lvl(G.save?.player?.pz?.panic || 0, 20, 45, 70, 90); }
export function painLevel() { return Math.min(4, Math.ceil(P().wounds.reduce((s, w) => s + woundPain(w), 0))); }
let mCache = null, mT = -1;
export function moodles() {
  if (!G.save?.player) return Object.fromEntries(Object.keys(MOODLES).map(k => [k, 0]));
  if (mCache && mT === G.time) return mCache;                   // asked many times a frame (damage, speed): work it out once
  const s = G.save.stats, pz = P(), b = bleedRate(), infW = pz.wounds.reduce((m, w) => Math.max(m, w.inf), 0);
  mT = G.time; return mCache = {
    hungry: lvl(100 - s.hunger, 50, 70, 85, 97), thirsty: lvl(100 - s.thirst, 50, 70, 85, 97), tired: lvl(s.fatigue, 50, 70, 85, 95),
    winded: lvl(100 - s.stamina, 60, 75, 88, 97), panic: panicLevel(), stressed: lvl(pz.stress, 25, 50, 70, 90),
    bored: lvl(pz.bored, 30, 55, 75, 92), unhappy: lvl(pz.sad, 25, 50, 70, 90), wet: lvl(pz.wet, 15, 40, 70, 90),
    cold: lvl(-pz.temp, 15, 30, 45, 60), hot: lvl(pz.temp, 25, 40, 55, 70), heavy: lvl(G.pzLoad?.() || 0, 1, 1.25, 1.5, 1.75),
    bleeding: b > 0 ? Math.min(4, Math.ceil(b / 0.12)) : 0, pain: painLevel(), injured: lvl(100 - 100 * s.hp / s.maxHp, 25, 50, 70, 85),
    sick: Math.max(lvl(pz.burned, 20, 45, 70, 88), infW > 0.3 ? (infW > 0.7 ? 2 : 1) : 0),
  };
}
// how fast you move, from everything that weighs on you (survival.js uses it)
export function pzSpeed() {
  const m = moodles(), leg = brokenLeg();
  return (leg ? (leg.splint ? 0.8 : 0.6) : 1) * (m.tired >= 3 ? 0.9 : 1) * (1 - Math.max(0, m.cold - 1) * 0.05) * (m.pain >= 3 ? 0.9 : 1) * (1 - m.heavy * 0.1) * (m.injured >= 3 ? 0.9 : 1);
}
function drawMoodles() {
  let el = document.getElementById('moodles');
  if (!el) { el = document.createElement('div'); el.id = 'moodles'; el.setAttribute('aria-label', 'Status'); document.getElementById('hud')?.appendChild(el) || document.body.appendChild(el); }
  const m = moodles(), key = JSON.stringify(m); if (el.dataset.k === key) return; el.dataset.k = key;
  el.innerHTML = Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="moodle l${v}" title="${MOODLES[k].tips[v - 1]}" role="img" aria-label="${MOODLES[k].tips[v - 1]}">
    <svg viewBox="0 0 24 24"><path d="${MOODLES[k].icon}"/></svg><i>${'▴'.repeat(v)}</i><span>${MOODLES[k].tips[v - 1]}</span></div>`).join('');
}

// ---------- Health screen ----------
const NEEDS = { cloth: 'Cloth', bandage: 'Bandages', disinfect: 'Disinfectant', suture: 'Suture needles', splint: 'Splints', meds: 'Medkits' };
function woundState(w) {
  const W = WOUND[w.type], bits = [];
  if (w.band) bits.push((w.bd > 0.6 ? 'Dirty ' : '') + BAND[w.band].name.toLowerCase());
  else if (W.bleed) bits.push('Bleeding');
  if (W.stitch) bits.push(w.stitched ? 'Stitched' : 'Needs stitches');
  if (W.splint) bits.push(w.splint ? 'Splinted' : 'Needs a splint');
  if (w.inf > 0.3) bits.push('<b style="color:var(--bad)">Infected</b>'); else if (w.clean) bits.push('Clean');
  const t = bits.join(' · ') + ` · ${Math.round(100 * w.t / W.heal)}% healed`; return t[0].toUpperCase() + t.slice(1);
}
export function openHealth() {
  const pz = P(), inv = G.save.inv, s = G.save.stats;
  const byPart = Object.fromEntries(Object.keys(PARTS).map(k => [k, pz.wounds.filter(w => w.part === k)]));
  const fill = k => byPart[k].length ? (byPart[k].some(w => woundBleed(w) > 0 || w.inf > 0.3) ? 'var(--red)' : byPart[k].some(w => w.type === 'fracture') ? '#c89a4a' : 'var(--paper2)') : 'transparent';
  const body = `<svg class="pz-body" viewBox="0 0 120 220" aria-hidden="true">
    <circle cx="60" cy="22" r="16" style="fill:${fill('head')}"/><rect x="40" y="42" width="40" height="66" rx="8" style="fill:${fill('torso')}"/>
    <rect x="20" y="44" width="16" height="56" rx="7" style="fill:${fill('armR')}"/><rect x="84" y="44" width="16" height="56" rx="7" style="fill:${fill('armL')}"/>
    <circle cx="28" cy="110" r="8" style="fill:${fill('handR')}"/><circle cx="92" cy="110" r="8" style="fill:${fill('handL')}"/>
    <rect x="42" y="112" width="16" height="96" rx="7" style="fill:${fill('legR')}"/><rect x="62" y="112" width="16" height="96" rx="7" style="fill:${fill('legL')}"/></svg>`;
  const list = pz.wounds.length ? pz.wounds.map((w, i) => `<div class="pz-wound"><span><b>${WOUND[w.type].name}</b> · ${PARTS[w.part]}<small>${woundState(w)}</small></span>
      <span class="pz-acts">${Object.entries(TREAT).filter(([, T]) => T.ok(w)).map(([k, T]) => `<button class="small" data-treat="${i}:${k}">${T.label}</button>`).join('')}</span></div>`).join('') : '<p>No wounds.</p>';
  const m = moodles(), active = Object.entries(m).filter(([, v]) => v);
  showHub('health', `<div class="panel pz-health"><h2>Health</h2>
    <div class="pz-cols">${body}<div class="pz-side">
      <p><b>${Math.round(s.hp)}</b> / ${s.maxHp} health</p>
      ${list}
      <p class="pz-supplies">${Object.entries(NEEDS).map(([k, n]) => `${n}: ${inv[k] || 0}`).join(' · ')}</p>
      <h3>How you feel</h3>${active.length ? active.map(([k, v]) => `<p>${MOODLES[k].tips[v - 1]}</p>`).join('') : '<p>Fine.</p>'}
    </div></div></div>`);
  document.querySelectorAll('[data-treat]').forEach(b => b.onclick = () => { const [i, k] = b.dataset.treat.split(':'); treat(+i, k); openHealth(); });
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
let hudT = 0, sightT = 0, near = 0, stillT = 0, lastX = 0, lastZ = 0;
const hour = () => G.save.world.hour ?? 12;
export const pzSystem = {
  init() {
    G.openHealth = openHealth; G.pzMul = pzMul; G.addSkillXP = addSkillXP; G.pzSpeed = pzSpeed; G.addWound = addWound; G.moodles = moodles;
    addTouchButton('HEALTH', 'health', true);
    const fun = n => { const pz = P(); pz.bored = Math.max(0, pz.bored - n); pz.sad = Math.max(0, pz.sad - n * 0.4); };
    G.entertain = fun;                                     // TV, radio, books and magazines (the story and items call this)
    G.on('gathered', () => addSkillXP('foraging', 4));
    G.on('butchered', () => addSkillXP('foraging', 10));
    G.on('built', () => addSkillXP('carpentry', 12));
    G.on('looted', () => { addSkillXP('scavenging', 6); fun(3); });
    G.on('ate', k => { const pz = P(); if (['stew', 'meat', 'jerky'].includes(k)) pz.sad = Math.max(0, pz.sad - 15); });
    G.on('crafted', r => { if (/stew|meat|jerky|cook|smoke/i.test(r?.name || '')) addSkillXP('cooking', 15); });
    G.on('zombieKilled', zb => { fun(4); if (zb.byPlayer === 'gun') addSkillXP('aiming', 10); else if (zb.byPlayer) addSkillXP(BLADES.has(G.save.inv.melee) ? 'blade' : 'blunt', 10); });
  },
  update(dt) {
    if (pressed('health')) openHealth();
    if (G.dead) return;
    const s = G.save.stats, pz = P(), Pl = G.player, W = G.weather || {};
    const indoors = !!(Pl.indoors || G.indoors || G.inInterior), sheltered = G.driving || indoors;
    // tiredness: about 25 minutes awake to "tired"; a bed (Sleep) resets it
    s.fatigue = clamp(s.fatigue + dt * 0.055 * (has('wakeful') ? 0.7 : has('restless') ? 1.3 : 1) * (pz.wet > 40 ? 1.2 : 1) * (pz.burned > 45 ? 1.5 : 1), 0, 100);
    if (s.fatigue > 90 && Math.random() < dt * 0.05) toast('You are exhausted. Find a bed and sleep.', 1.5);
    // wet in the rain unless indoors or in a car; dries slowly
    if ((W.rain || 0) > 0.2 && !sheltered && !has('outdoorsman')) pz.wet = clamp(pz.wet + dt * 2.2 * W.rain, 0, 100);
    else pz.wet = clamp(pz.wet - dt * (sheltered ? 1.5 : 0.6), 0, 100);
    // body temperature: cool nights, hot afternoons, sprinting, wet clothes, the rain; a fire warms you
    const h = hour(), night = h < 5.5 || h > 21, noon = h > 12 && h < 17;
    let target = (night && !sheltered ? -22 : 0) + (noon && !sheltered ? 14 : 0) + (Pl.sprinting ? 30 : 0) - pz.wet * 0.45 - (!sheltered ? (W.rain || 0) * 10 + (W.wind || 0) * 5 : 0)
      + ((G.save.inv.armor || 'none') === 'military' ? 8 : 0) + (G.nearStation?.('fire') ? 35 : 0) + (pz.burned > 70 ? 30 : 0);   // a fever burns
    pz.temp += (target - pz.temp) * Math.min(1, dt * 0.02);
    if (pz.temp < -58) G.player.hurt?.(dt * 0.4, 'cold');
    // panic: zombies close by, low health; stress builds while you panic and fades when you're safe
    if ((sightT -= dt) <= 0) { sightT = 0.5; const p = Pl.pos; near = 0; for (const z of zombies) if (z.alive && Math.hypot(z.pos.x - p.x, z.pos.z - p.z) < 12) near++;
      if (has('keen')) { const close = zombies.some(z => z.alive && Math.hypot(z.pos.x - p.x, z.pos.z - p.z) < 18); document.body.classList.toggle('pz-keen', close); } }
    const panicT = Math.max(pz.stress * 0.3, Math.min(100, near * 18 + (s.hp < 30 ? 25 : 0)) * (has('brave') ? 0.5 : has('cowardly') ? 1.6 : 1));
    pz.panic += (panicT - pz.panic) * Math.min(1, dt * (panicT > pz.panic ? 0.8 : 0.15));
    pz.stress = clamp(pz.stress + dt * ((pz.panic > 45 ? 0.6 : 0) + (pz.burned > 20 ? 0.08 : 0) + (painLevel() >= 2 ? 0.03 : 0) - (pz.panic < 20 ? 0.06 : 0)), 0, 100);
    // boredom: standing about, worse indoors; unhappiness follows boredom, pain, being soaked and the fever
    const moved = Math.hypot(Pl.pos.x - lastX, Pl.pos.z - lastZ); lastX = Pl.pos.x; lastZ = Pl.pos.z; stillT = moved < 0.01 ? stillT + dt : 0;
    if (!G.cine && !G.paused) pz.bored = clamp(pz.bored + dt * (stillT > 4 ? (indoors ? 0.22 : 0.1) : indoors ? 0.04 : 0.015) - (near ? dt * 0.3 : 0), 0, 100);
    pz.sad = clamp(pz.sad + dt * ((pz.bored > 55 ? 0.05 : 0) + (pz.wet > 40 ? 0.02 : 0) + (painLevel() >= 2 ? 0.02 : 0) + (pz.burned > 45 ? 0.05 : 0) - (pz.bored < 20 ? 0.01 : 0)), 0, 100);
    // wounds: dressings get dirty, dirty wounds go bad, everything heals in time
    const heal = (1 + 0.08 * skillLevel('firstaid')) * (has('fasthealer') ? 1.5 : has('slowhealer') ? 0.6 : 1) * pzMul('regen');
    for (const w of pz.wounds) {
      const Wd = WOUND[w.type];
      if (w.band) w.bd = Math.min(1, w.bd + dt / BAND[w.band].dirtyIn);
      if (!w.clean && Wd.dirty && w.band && w.bd > 0.6 && !w.inf && Math.random() < dt * 0.004) w.inf = 0.01;   // a dirty dressing on an open wound
      if (w.inf > 0) w.inf = Math.min(1, w.inf + dt / 300);
      let r = Wd.splint ? (w.splint ? 1.5 : 0.4) : Wd.stitch && !w.stitched ? 0.3 : w.band ? 1.6 : Wd.bleed ? 0.5 : 1;
      if (w.inf > 0.3) r = 0;                                                     // an infected wound won't heal until it's disinfected
      w.t += dt * r * heal;
      if (w.inf >= 1) G.player.hurt?.(dt * 0.05, 'infection');
    }
    pz.wounds = pz.wounds.filter(w => w.t < WOUND[w.type].heal);
    const b = bleedRate(); if (b > 0) G.player.hurt?.(b * dt, 'bleeding');
    // the Burned infection: no cure. Queasy, nausea, fever, then you turn.
    if (pz.burned > 0) {
      const was = pz.burned; pz.burned = Math.min(100, pz.burned + dt * (pz.burnRate || 0.055));
      if (was < 20 && pz.burned >= 20) toast('You feel queasy.', 2.5);
      if (was < 45 && pz.burned >= 45) toast('Your stomach turns. You feel hot.', 2.5);
      if (was < 70 && pz.burned >= 70) toast('A fever. Your skin is burning.', 3);
      if (pz.burned > 80) { s.hunger = Math.max(0, s.hunger - dt * 0.1); s.thirst = Math.max(0, s.thirst - dt * 0.15); }
      if (pz.burned > 88) G.player.hurt?.(dt * 0.25, 'infection');
      if (pz.burned >= 100) G.player.hurt?.(9999, 'turned');
    }
    // sneaking: XP for moving near zombies that haven't noticed you
    if (near && Pl.moving && !Pl.sprinting && !zombies.some(z => z.alive && z.state === 'chase')) addSkillXP('sneaking', dt * 0.6);
    if (Pl.sprinting) addSkillXP('fitness', dt * 0.5);
    if ((hudT -= dt) <= 0) { hudT = 0.25; drawMoodles(); }
  }
};
