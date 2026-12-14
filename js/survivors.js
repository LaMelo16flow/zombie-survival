/*
  SURVIVORS — every survivor is a real person who remembers you.
  • Personality: courage (brave / cautious / hot-headed: how they fight and when they run),
    heart (kind / greedy / cheerful / grim / quiet: how they talk and what they approve of),
    a skill (medic, mechanic, hunter, cook, builder, scout), something they love and something they hate.
  • Bond: talk, give gifts, help them and keep your word. Stranger → Acquaintance → Friend → Trusted → Loyal.
    They notice what you do: robbing someone, sharing food or killing a leader changes how they see you.
  • Their camp: bring materials and their camp grows (shelter → fire & stash → walls → workshop).
    A walled camp is a safe place, and a finished one trades with you.
  • Their story: three personal quests each, unlocked as the bond grows.
  • Joining you: Friends can be recruited. They fight by their personality, make things every day
    with their skill (for you, your base stockpile or their camp) and speak up in the field.
*/
import * as THREE from '../lib/three.module.min.js';
import { G } from './state.js';
import { setTalk } from './characters.js';
import { pressed } from './input.js';
import { LOCATIONS } from './locations.js';
import { addInteractable, removeInteractable } from './interact.js';
import { spawnNPC, removeNPC, npcs, npcVariety } from './npc.js';
import { heightAt, addCircle, addOBox, WATER, blockedAt, withTop } from './world.js';
import { toast, showChoice, showHub, closeModal, esc } from './ui.js';
import { toon } from './style.js';
import { addFlag, addSmoke, addFire } from './props.js';
import { zombies } from './zombies.js';
import { LINES } from './lines.js';
import { karma, changeRep, members, maxMembers, recruitPerson, dismissMember, setMemberMode } from './factions.js';

/* ---------- Personality data ---------- */
export const COURAGE = {
  brave:    { label: 'Brave',      nerve: 0.18, dmg: 1.1,  about: 'stands their ground' },
  cautious: { label: 'Cautious',   nerve: 0.5,  dmg: 0.95, about: 'pulls back early' },
  hothead:  { label: 'Hot-headed', nerve: 0.25, dmg: 1.3,  about: 'hits hard, thinks later' }
};
export const HEART = {
  kind:     { label: 'Kind',     chat: 5, gift: 1 },
  greedy:   { label: 'Greedy',   chat: 3, gift: 1.4 },
  cheerful: { label: 'Cheerful', chat: 7, gift: 1 },
  grim:     { label: 'Grim',     chat: 4, gift: 1.1 },
  quiet:    { label: 'Quiet',    chat: 3, gift: 1.3 }
};
export const SKILLS = {
  medic:    { label: 'Medic',    makes: { meds: 1 },           does: 'patches you up in a fight and makes medicine' },
  mechanic: { label: 'Mechanic', makes: { scrap: 2 },          does: 'salvages scrap every day' },
  hunter:   { label: 'Hunter',   makes: { food: 2 },           does: 'brings back food every day' },
  cook:     { label: 'Cook',     makes: { food: 1, water: 1 }, does: 'turns scraps into meals and clean water' },
  builder:  { label: 'Builder',  makes: { wood: 3 },           does: 'chops and stacks wood every day' },
  scout:    { label: 'Scout',    makes: { ammo: 3 },           does: 'finds ammo and knows the roads' }
};
const GOODS = ['food', 'water', 'meds', 'ammo', 'scrap', 'wood', 'cloth', 'fuel'];
const GOOD_NAME = { food: 'food', water: 'water', meds: 'medicine', ammo: 'ammo', scrap: 'scrap', wood: 'wood', cloth: 'cloth', fuel: 'fuel' };
const BACKSTORY = {
  medic: ['was an emergency nurse at St. Agnes until the night it fell.', 'was a vet. "Dogs, people — stitches are stitches."'],
  mechanic: ['ran a garage on Route 4 and can fix anything with an engine.', 'drove trucks for twenty years and knows every road in the county.'],
  hunter: ['grew up hunting in the pines with their grandfather.', 'was a park ranger and knows where the animals drink.'],
  cook: ['ran a diner and still hums while cooking over a tin can.', 'was a school cook who fed four hundred kids a day.'],
  builder: ['was a carpenter who built half the houses in Ashford Southside.', 'was a roofer — not scared of heights or hard work.'],
  scout: ['was a courier who knows every shortcut in the region.', 'ran cross-country. Nobody outruns the dead like they do.']
};
const PLIGHT = ['is hiding behind a car, clutching an empty water bottle.', 'is limping — a bad fall, they swear, not a bite.',
  'is scavenging alone and looks like they have not slept in days.', 'lost their group to a horde last night.',
  'is sitting by a cold fire, staring at nothing.', 'is sharpening a stick and watching the treeline.'];
const NAMES = { f: ['Ada', 'Cleo', 'Esi', 'Grace', 'Ines', 'Lena', 'Nadia', 'Paz', 'Rosa', 'Tara', 'Vera', 'Yara', 'Amara', 'Diane', 'Mei', 'Zuri', 'Hana', 'Lucia'],
                m: ['Bram', 'Dimitri', 'Felix', 'Hugo', 'Jonah', 'Kofi', 'Malik', 'Omar', 'Samuel', 'Uche', 'Wes', 'Zane', 'Boris', 'Chidi', 'Eko', 'Rafael', 'Theo', 'Ivan'] };

export const TIERS = [[0, 'Stranger'], [15, 'Acquaintance'], [35, 'Friend'], [60, 'Trusted'], [85, 'Loyal']];
export const tierOf = b => { let t = 0; TIERS.forEach(([v], i) => { if (b >= v) t = i; }); return t; };
export const tierName = p => p.bond < 0 ? 'Distrustful' : TIERS[tierOf(p.bond)][1];

/* ---------- Their camps ---------- */
const OUTPOST = [
  { name: 'Shelter',          cost: { wood: 4, cloth: 2 },          tier: 1, does: 'a dry place to sleep' },
  { name: 'Fire and stash',   cost: { wood: 3, scrap: 2 },          tier: 1, does: 'they start gathering, and share it with you' },
  { name: 'Wall',             cost: { wood: 8, scrap: 4 },          tier: 2, does: 'the Burned can\'t rise inside; a safe place' },
  { name: 'Workshop & garden', cost: { scrap: 6, wood: 4, fuel: 1 }, tier: 2, does: 'doubles what they make and opens trading' }
];

/* ---------- State ---------- */
const S = () => (G.save.people ||= { list: [], seeded: false });
export const people = () => S().list;
export const person = id => S().list.find(p => p.id === id);
const day = () => G.save.world.day;
const has = cost => Object.entries(cost).every(([k, v]) => (G.save.inv[k] || 0) >= v);
const pay = cost => { for (const [k, v] of Object.entries(cost)) G.save.inv[k] -= v; };
const costText = cost => Object.entries(cost).map(([k, v]) => `${v} ${GOOD_NAME[k] || k}`).join(', ');
const pick = a => a[Math.floor(Math.random() * a.length)];
const live = new Map();          // person id → their NPC this session
export const liveNpc = id => live.get(id);
const camps = new Map();         // person id → camp meshes
const flames = [];

// someone new who turns up (story events); they settle where they are
export function makeStranger(x, z, bondV = 0) { const p = makePerson({ x, z, bond: bondV, met: true }); spawnPerson(p); return p; }
function makePerson(o = {}) {
  const sex = o.sex || (Math.random() < 0.5 ? 'f' : 'm');
  const skill = o.skill || pick(Object.keys(SKILLS));
  const likes = pick(GOODS); let dislikes = pick(GOODS); while (dislikes === likes) dislikes = pick(GOODS);
  const used = new Set(people().map(p => p.name));
  const pool = NAMES[sex].filter(n => !used.has(n));
  const p = {
    id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e5).toString(36),
    name: o.name || pick(pool.length ? pool : NAMES[sex]), sex,
    courage: o.courage || pick(Object.keys(COURAGE)), heart: o.heart || pick(Object.keys(HEART)), skill, likes, dislikes,
    look: { build: sex, outfit: pick(['jacket', 'hoodie', 'tee', 'vest', 'coat']), headwear: Math.random() < 0.3 ? pick(['cap', 'beanie']) : 'none', hairStyle: sex === 'f' ? pick(['long', 'ponytail', 'bun', 'curly', 'short']) : pick(['spiky', 'short', 'buzz', 'curly']), shirt: pick([0x6b6b5a, 0x7a5a3a, 0x3a5a7a, 0x8a7a5a, 0x5a3a4a, 0x3a6a5a]) },
    weapon: o.weapon !== undefined ? o.weapon : pick(['bat', 'bat', null, 'pistol']),
    story: pick(BACKSTORY[skill]), plight: pick(PLIGHT), bond: o.bond ?? 0, met: !!o.met, known: {},
    hx: o.x, hz: o.z, out: 0, stash: {}, q: 0, qId: null, chatDay: 0, chats: 0, giftDay: 0, gifts: 0, afraid: 0,
    member: !!o.member, dead: false, perk: false
  };
  S().list.push(p);
  return p;
}
// an open, dry spot for a camp: outside the place, away from walls and water
function campSpot(L) {
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * 6.28, d = L.r + 10 + Math.random() * 16, x = L.x + Math.sin(a) * d, z = L.z + Math.cos(a) * d;
    let ok = heightAt(x, z) > WATER + 1;
    for (let k = 0; ok && k < 12; k++) { const b = k / 12 * 6.28; if (blockedAt(x + Math.sin(b) * 8, z + Math.cos(b) * 8, 1.5) || blockedAt(x, z, 2) || heightAt(x + Math.sin(b) * 8, z + Math.cos(b) * 8) < WATER + 0.6) ok = false; }
    if (ok && !people().some(p => Math.hypot(p.hx - x, p.hz - z) < 22)) return [x, z];
  }
  return dryAround(L.x, L.z, L.r + 20);
}
const dryAround = (x, z, r) => { for (let i = 0; i < 20; i++) { const a = Math.random() * 6.28, d = Math.random() * r, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (heightAt(px, pz) > WATER + 0.8) return [px, pz]; } return [x, z]; };

/* ---------- Bond ---------- */
export function bond(p, d, quiet = false) {
  const before = tierOf(p.bond);
  p.bond = Math.max(-100, Math.min(100, Math.round(p.bond + d)));
  const after = tierOf(p.bond);
  if (!quiet && d) toast(`${d > 0 ? '💛' : '💔'} ${esc(p.name)} ${d > 0 ? '+' : ''}${Math.round(d)}` + (after !== before ? ` — now <b>${TIERS[after][1]}</b>` : ''), 2.4);
  if (after > before) G.emit('bondUp', p, TIERS[after][1]);
  if (p.member && p.bond < 10) leaveYou(p);
}

/* ---------- Voice + speech bubbles ---------- */
let layer;
const bubbles = [];
export function line(p, key) { return LINES[p.heart]?.[key] || ''; }
export function say(p, key, n = live.get(p.id) || npcOf(p)) {
  const text = line(p, key); if (!text) return '';
  G.voice?.speak(p, key, n);
  if (n && n.alive) bubble(n, text);
  return text;
}
function bubble(n, text) {
  setTalk(n.mesh, Math.min(4, 0.6 + text.length * 0.05));
  for (const b of bubbles.filter(b => b.n === n)) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
  const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text; layer.appendChild(el);
  bubbles.push({ n, el, t: 2.2 + text.length * 0.045 });
}
const v3 = new THREE.Vector3();
// name tags over people you've met, when you're close and nothing is happening
const tags = new Map();
function updateTags() {
  const P = G.player.pos, show = !G.paused && !document.body.classList.contains('cine');
  const seen = new Set(), placed = [];
  if (show) for (const n of npcs) {
    if (!n.pid || !n.alive || !n.mesh.visible) continue;
    const p = person(n.pid); if (!p?.met) continue;
    const d = Math.hypot(n.pos.x - P.x, n.pos.z - P.z); if (d > 10 || nearbyDanger(n) || bubbles.some(b => b.n === n)) continue;
    v3.set(n.pos.x, n.pos.y + 2.15, n.pos.z).project(G.camera);
    if (v3.z >= 1 || Math.abs(v3.x) > 1 || Math.abs(v3.y) > 1) continue;
    let el = tags.get(n);
    if (!el) { el = document.createElement('div'); el.className = 'nametag'; layer.appendChild(el); tags.set(n, el); }
    el.innerHTML = `${esc(p.name)} <i>${tierName(p)}</i>`;
    const x = (v3.x + 1) / 2 * innerWidth; let y = (1 - v3.y) / 2 * innerHeight;
    while (placed.some(q => Math.abs(q.x - x) < 70 && Math.abs(q.y - y) < 15)) y -= 15;   // stack tags that would overlap
    placed.push({ x, y });
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.style.opacity = Math.min(1, (10 - d) / 3); seen.add(n);
  }
  for (const [n, el] of tags) if (!seen.has(n)) { el.remove(); tags.delete(n); }
}
function updateBubbles(dt) {
  updateTags();
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.t -= dt;
    const far = Math.hypot(b.n.pos.x - G.player.pos.x, b.n.pos.z - G.player.pos.z) > 40;
    if (b.t <= 0 || !b.n.alive || far) { b.el.remove(); bubbles.splice(i, 1); continue; }
    v3.set(b.n.pos.x, b.n.pos.y + 2.35, b.n.pos.z).project(G.camera);
    const on = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && !G.paused;
    b.el.style.display = on ? '' : 'none';
    if (on) { b.el.style.left = ((v3.x + 1) / 2 * innerWidth) + 'px'; b.el.style.top = ((1 - v3.y) / 2 * innerHeight) + 'px'; b.el.style.opacity = Math.min(1, b.t * 2); }
  }
}

/* ---------- People in the world ---------- */
const npcOf = p => npcs.find(n => n.pid === p.id && n.alive);
export function applyPersonality(n, p) {
  n.pid = p.id; n.nerve = COURAGE[p.courage].nerve; n.dmgMul = COURAGE[p.courage].dmg * (p.bond >= 60 ? 1.15 : 1);
  if (p.bond >= 60) { n.maxHp = Math.round(n.maxHp * 1.3); n.hp = Math.min(n.hp * 1.3, n.maxHp); }
}
// people saved before v0.39 get an outfit once, and keep it
export function fillLook(p) {
  const L = p.look || (p.look = {});
  if (!L.outfit) { L.outfit = pick(['jacket', 'hoodie', 'tee', 'vest', 'coat']); L.build = p.sex || 'm'; L.headwear = Math.random() < 0.3 ? pick(['cap', 'beanie']) : 'none'; }
  if (!L.age) Object.assign(L, npcVariety(L, L.build || p.sex || 'm'));   // v0.47: age, build, beard, hair — saved, so they look the same next time
  return L;
}
function spawnPerson(p) {
  if (p.dead || p.member || npcOf(p)) return;
  fillLook(p);
  const n = spawnNPC({ name: p.name, role: 'wanderer', ...p.look, x: p.hx + (Math.random() - 0.5) * 2, z: p.hz + (Math.random() - 0.5) * 2, weapon: p.weapon });
  applyPersonality(n, p);
  n.home = { x: p.hx, z: p.hz };
  n.talk = addInteractable({ getPos: () => n.pos, r: 2.4, enabled: () => n.alive && n.role === 'wanderer',
    label: () => p.met ? `Talk to ${p.name} · ${tierName(p)}` : 'Talk to the survivor', action: () => talk(p, n) });
  live.set(p.id, n);
  return n;
}
// Called by factions.js for every member it spawns (adopts old members that have no personality yet).
export function attachMember(n) {
  const d = n.data; let p = d.pid && person(d.pid);
  if (!p) { p = makePerson({ name: d.name, bond: d.special ? 50 : 40, met: true, member: true, weapon: d.weapon }); d.pid = p.id; p.known = { story: 1, likes: 1, courage: 1 }; }
  p.member = true;
  applyPersonality(n, p);
  n.talk = addInteractable({ getPos: () => n.pos, r: 2, lowPriority: true, enabled: () => n.alive && n.role === 'member' && !nearbyDanger(n),
    label: () => `Talk to ${p.name} · ${tierName(p)}`, action: () => talkMember(p, n) });
  live.set(p.id, n);
}
const nearbyDanger = n => zombies.some(z => z.alive && Math.hypot(z.pos.x - n.pos.x, z.pos.z - n.pos.z) < 10);

/* ---------- Talking ---------- */
function header(p) {
  const chips = [p.known.courage && COURAGE[p.courage].label, p.known.heart !== 0 && HEART[p.heart].label, p.known.story && SKILLS[p.skill].label].filter(Boolean)
    .map(t => `<span class="chip">${t}</span>`).join('');
  const pct = Math.max(0, p.bond);
  return `${esc(p.name)} <span class="tier">${tierName(p)}</span>
    <div class="bond"><i style="width:${pct}%"></i>${TIERS.slice(1).map(([v]) => `<b style="left:${v}%"></b>`).join('')}</div>${chips ? `<div class="chips">${chips}</div>` : ''}`;
}
function knownLine(p) {
  const out = [];
  if (p.known.story) out.push(`Before: ${esc(p.name)} ${p.story}`);
  if (p.known.likes) out.push(`Loves: ${GOOD_NAME[p.likes]}` + (p.known.dislikes ? ` · Hates: ${GOOD_NAME[p.dislikes]}` : ''));
  if (p.out) out.push(`Camp: ${OUTPOST.slice(0, p.out).map(o => o.name.toLowerCase()).join(', ')}`);
  return out.length ? `<small style="opacity:.75">${out.join('<br>')}</small>` : '';
}
const greetKey = p => p.bond >= 60 ? 'greet2' : p.bond >= 35 ? 'greet1' : 'greet0';

export function talk(p, n) {
  if (p.afraid > day()) { say(p, 'robbed', n); return toast(`${esc(p.name)} backs away from you.`); }
  if (n.role === 'member') return talkMember(p, n);
  const first = !p.met; p.met = true;
  const quote = say(p, greetKey(p), n);
  const mine = G.save.factions.player, inv = G.save.inv, t = tierOf(p.bond);
  const choices = [chatChoice(p, n), giftChoice(p, n)];
  if (p.bond < 15 && inv.food >= 1 && inv.water >= 1) choices.push({ label: 'Share food and water', note: 'Costs 1 food, 1 water', fn: () => {
    inv.food--; inv.water--; karma(2); changeRep('haven', 4, true); bond(p, 12); p.plight = 'is eating, slowly, for the first time in days.';
    witness('kind', n, p); say(p, 'gift_ok', n); talk(p, n);
  } });
  if (false && p.out < 4) {   // Ashford: no camps
    const s = OUTPOST[p.out];
    choices.push({ label: `Help build their camp: ${s.name}`, note: t < s.tier ? `They need to trust you more (${TIERS[s.tier][1]})` : `${costText(s.cost)} — ${s.does}`,
      disabled: t < s.tier || !has(s.cost), fn: () => { pay(s.cost); buildStage(p); } });
  }
  const stashN = Object.values(p.stash).reduce((a, b) => a + b, 0);
  if (p.out >= 2) choices.push({ label: 'Collect your share of their stash', note: stashN ? costText(p.stash) : 'Empty — come back tomorrow', disabled: !stashN, fn: () => {
    for (const [k, v] of Object.entries(p.stash)) inv[k] = (inv[k] || 0) + v; toast(`You take ${costText(p.stash)}.`); p.stash = {}; talk(p, n);
  } });
  if (p.out >= 4) {
    const give = { [p.likes]: 2 }, get = Object.fromEntries(Object.entries(SKILLS[p.skill].makes).map(([k, v]) => [k, v * 2]));
    choices.push({ label: `Trade: ${costText(give)} → ${costText(get)}`, disabled: !has(give), fn: () => { pay(give); for (const [k, v] of Object.entries(get)) inv[k] = (inv[k] || 0) + v; bond(p, 2, true); toast('Deal.'); talk(p, n); } });
  }
  choices.push({ label: mine ? `Ask them to join ${esc(mine.name)}` : 'Ask them to join you',
    note: !mine ? 'Found your faction first (Faction menu)' : t < 2 ? `Needs Friend (bond ${p.bond}/35)` : members().length >= maxMembers() ? 'Your group is full — claim a base for more room' : 'They\'ll fight with you and work for you',
    disabled: !mine || members().length >= maxMembers(), fn: () => askToJoin(p, n) });
  choices.push({ label: 'Rob them', note: 'Take what they have — they, and others, will remember', fn: () => rob(p, n) });
  const odd = G.missions?.wandererChoice(n); if (odd) { odd.label = odd.label === 'Do you need help?' ? 'Any odd jobs going?' : odd.label; choices.push(odd); }
  choices.push({ label: 'Leave' });
  G.cinematic?.focus(n);
  showChoice(header(p), `${first ? `${esc(p.name)} ${p.plight}<br><br>` : ''}"${quote}"<br>${knownLine(p)}`, choices);
}

function chatChoice(p, n) {
  const done = p.chatDay === day();
  return { label: 'Talk for a while', note: done ? 'You already talked today' : 'Get to know them', disabled: done, fn: () => {
    p.chatDay = day(); p.chats++;
    let extra = '';
    if (!p.known.story) { p.known.story = 1; extra = `${esc(p.name)} ${p.story}<br><small>${SKILLS[p.skill].label}: ${SKILLS[p.skill].does}.</small>`; }
    else if (!p.known.likes) { p.known.likes = 1; extra = `They'd do anything for some <b>${GOOD_NAME[p.likes]}</b>.`; }
    else if (!p.known.courage) { p.known.courage = 1; extra = `In a fight they're <b>${COURAGE[p.courage].label.toLowerCase()}</b> — ${COURAGE[p.courage].about}.`; }
    else if (!p.known.dislikes) { p.known.dislikes = 1; extra = `Whatever you do, don't bring them <b>${GOOD_NAME[p.dislikes]}</b>.`; }
    else if (p.skill === 'scout') { const L = LOCATIONS.find(l => !G.save.world.discovered.includes(l.id)); if (L) { G.save.world.discovered.push(L.id); extra = `They mark <b>${L.name}</b> on your map.`; } }
    const q = say(p, 'chat' + (p.chats % 3), n);
    bond(p, HEART[p.heart].chat);
    showChoice(header(p), `"${q}"${extra ? `<br><br>${extra}` : ''}`, [{ label: 'Back', fn: () => talk(p, n) }, { label: 'Leave' }]);
  } };
}
function giftChoice(p, n, back = () => talk(p, n)) {
  if (p.giftDay !== day()) { p.giftDay = day(); p.gifts = 0; }
  const inv = G.save.inv, any = GOODS.some(k => (inv[k] || 0) >= 1);
  return { label: 'Give a gift', note: p.gifts >= 3 ? 'That\'s enough for today' : any ? (p.known.likes ? `They love ${GOOD_NAME[p.likes]}` : 'Find out what they love by talking') : 'You have nothing to give',
    disabled: p.gifts >= 3 || !any, fn: () => showChoice(header(p), 'What do you give?', [
      ...GOODS.filter(k => (inv[k] || 0) >= 1).map(k => ({ label: `1 ${GOOD_NAME[k]}`, note: `You have ${inv[k]}`, fn: () => {
        inv[k]--; p.gifts++;
        const key = k === p.likes ? 'gift_love' : k === p.dislikes ? 'gift_bad' : 'gift_ok';
        const d = (key === 'gift_love' ? 14 : key === 'gift_bad' ? -5 : 6) * (key === 'gift_bad' ? 1 : HEART[p.heart].gift);
        if (key === 'gift_love') p.known.likes = 1; if (key === 'gift_bad') p.known.dislikes = 1;
        const q = say(p, key, n); bond(p, d);
        showChoice(header(p), `"${q}"`, [{ label: 'Back', fn: back }, { label: 'Leave' }]);
      } })),
      { label: 'Back', fn: back }
    ]) };
}

/* ---------- Personal quests ---------- */
const QUEST_TIER = [1, 2, 3];
function nearPlace(p, prefer) {
  const list = LOCATIONS.filter(l => !l.faction && Math.hypot(l.x - p.hx, l.z - p.hz) > 30).sort((a, b) => Math.hypot(a.x - p.hx, a.z - p.hz) - Math.hypot(b.x - p.hx, b.z - p.hz));
  return (prefer && LOCATIONS.find(l => l.id === prefer)) || list[Math.floor(Math.random() * Math.min(3, list.length))];
}
function questFor(p) {
  const s = p.q, home = { x: p.hx, z: p.hz }, L = nearPlace(p, { medic: 'hospital', mechanic: 'gas' }[p.skill] && s === 1 ? { medic: 'hospital', mechanic: 'gas' }[p.skill] : null);
  const fetch = (needs, title, desc) => ({ title, desc, type: 'fetch', needs, giverXZ: home });
  const Q = {
    medic: [fetch({ cloth: 3 }, 'Clean bandages', `${p.name} needs 3 cloth to make bandages for the wounded.`),
      { title: 'The medical bag', desc: `${p.name} left a medical bag at ${L.name}. Bring it back.`, type: 'goto', at: L.id, item: 'the medical bag' },
      { title: 'Safe passage', desc: `Wounded survivors are trapped at ${L.name}. Clear the horde so ${p.name} can reach them.`, type: 'clear', at: L.id, count: 10, kinds: ['walker', 'runner', 'brute', 'crawler'] }],
    mechanic: [fetch({ scrap: 4 }, 'Spare parts', `${p.name} needs 4 scrap to fix a generator.`),
      { title: 'The toolbox', desc: `${p.name}'s toolbox is still at ${L.name}.`, type: 'goto', at: L.id, item: 'the red toolbox' },
      { title: 'Heavy hitters', desc: `Two brutes wrecked ${p.name}'s garage. Put them down.`, type: 'kill', kind: 'brute', count: 2 }],
    hunter: [{ title: 'Venison', desc: `Help ${p.name} hunt 2 deer for the winter.`, type: 'hunt', kind: 'deer', count: 2 },
      { title: 'The pack', desc: `Wolves took ${p.name}'s dog. Hunt 3 wolves.`, type: 'hunt', kind: 'wolf', count: 3 },
      { title: 'Old antlers', desc: `A huge stag keeps charging at ${p.name}'s fence. Hunt 2 stags.`, type: 'hunt', kind: 'stag', count: 2 }],
    cook: [fetch({ water: 3 }, 'Clean water', `${p.name} needs 3 water to start a stew.`),
      { title: 'Fox pelts', desc: `Hunt 3 foxes for ${p.name}'s winter coat.`, type: 'hunt', kind: 'fox', count: 3 },
      fetch({ food: 4 }, 'A real feast', `${p.name} wants to cook a feast for everyone still alive nearby. Bring 4 food.`)],
    builder: [fetch({ wood: 6 }, 'Fresh timber', `${p.name} needs 6 wood to repair a roof.`),
      { title: 'The tool belt', desc: `${p.name}'s tool belt is somewhere at ${L.name}.`, type: 'goto', at: L.id, item: 'the tool belt' },
      { title: 'Clear the site', desc: `${p.name} wants to build at ${L.name}, but the dead got there first.`, type: 'clear', at: L.id, count: 10, kinds: ['walker', 'walker', 'runner', 'armored'] }],
    scout: [{ title: 'Fast ones', desc: `Runners have been chasing ${p.name} for days. Kill 6.`, type: 'kill', kind: 'runner', count: 6 },
      { title: 'The map case', desc: `${p.name} dropped a map case full of notes at ${L.name}.`, type: 'goto', at: L.id, item: 'the map case' },
      { title: 'An old friend', desc: `${p.name}'s old friend is trapped at ${L.name}. Bring them back to ${p.name}'s camp.`, type: 'rescue', at: L.id, name: pick(NAMES[Math.random() < 0.5 ? 'f' : 'm']), backXZ: home, recruit: false, friendOf: p.id }]
  };
  const m = { ...Q[p.skill][s], pid: p.id, giver: p.name, xp: 120 + s * 60, reward: [{ ammo: 4, food: 2 }, { meds: 2, ammo: 6 }, { meds: 3, ammo: 10, scrap: 6 }][s], bondGain: [12, 15, 20][s] };
  return m;
}
function questChoice(p, n, back = () => talk(p, n)) {
  const act = G.save.missions?.active?.find(m => m.id === p.qId);
  if (p.qId && !act) p.qId = null;      // failed (rescue died) — can ask again
  if (act) {
    if (act.type === 'fetch') return { label: `Give ${costText(act.needs)}`, note: act.title, disabled: !has(act.needs), fn: () => { pay(act.needs); G.missions.complete(act); } };
    return { label: `Their request: ${act.title}`, note: 'In progress — see Missions', disabled: true };
  }
  if (p.q >= 3) return { label: 'Their story', note: 'You helped with everything they asked', disabled: true };
  const need = QUEST_TIER[p.q];
  return { label: p.q ? 'Ask what else they need' : 'Ask about their troubles', note: tierOf(p.bond) < need ? `Needs ${TIERS[need][1]} (bond ${TIERS[need][0]})` : `Personal quest ${p.q + 1}/3`,
    disabled: tierOf(p.bond) < need, fn: () => {
      const m = questFor(p), q = say(p, 'quest_offer', n);
      showChoice(header(p), `"${q}"<br><br><b>${m.title}</b> — ${m.desc}`, [
        { label: 'I\'ll do it', fn: () => { G.missions.start(m); p.qId = m.id; } }, { label: 'Not now', fn: back }]);
    } };
}
function onMissionDone(m) {
  const p = m.pid && person(m.pid); if (!p) return;
  p.q++; p.qId = null;
  bond(p, m.bondGain || 12);
  say(p, 'quest_done');
  if (p.q >= 3 && !p.perk) { p.perk = true; toast(`⭐ <b>${esc(p.name)}</b> trusts you completely — they now make twice as much every day.`, 4); }
  if (m.friendOf) {   // the rescued friend stays near their friend's camp
    const [x, z] = dryAround(p.hx, p.hz, 6), f = makePerson({ name: m.name, x, z, bond: 30, met: true });
    f.known.story = 1; spawnPerson(f); toast(`<b>${esc(m.name)}</b> settles in near ${esc(p.name)}'s camp.`, 3);
  }
}

/* ---------- Joining you ---------- */
function askToJoin(p, n) {
  if (tierOf(p.bond) < 2) { const q = say(p, 'recruit_no', n); return showChoice(header(p), `"${q}"`, [{ label: 'Back', fn: () => talk(p, n) }]); }
  const q = say(p, 'recruit_yes', n);
  const go = stay => { removeInteractable(n.talk); live.delete(p.id); p.member = true; recruitPerson(n, p, stay ? { x: p.hx, z: p.hz } : null); karma(1); };
  if (p.out >= 2) showChoice(header(p), `"${q}"<br><br>Should ${esc(p.name)} come with you, or keep running their camp for your faction?`, [
    { label: 'Come with me', fn: () => go(false) }, { label: 'Run the camp for us', note: 'They guard it and add what they make to it', fn: () => go(true) }]);
  else { showChoice(header(p), `"${q}"`, [{ label: 'Welcome aboard', fn: () => go(false) }]); }
}
export function leaveYou(p) {
  const n = npcOf(p); p.member = false;
  if (n) { say(p, 'leave', n); p.hx = n.pos.x; p.hz = n.pos.z; removeInteractable(n.talk); dismissMember(n); }
  toast(`💔 <b>${esc(p.name)}</b> has left your faction.`, 3.5);
  setTimeout(() => spawnPerson(p), 1500);
}

function talkMember(p, n) {
  const quote = say(p, greetKey(p), n);
  const choices = [chatChoice(p, n), giftChoice(p, n, () => talkMember(p, n)), questChoice(p, n, () => talkMember(p, n)),
    { label: n.mode === 'follow' ? 'Hold this position' : 'Follow me', fn: () => setMemberMode(n, n.mode === 'follow' ? 'guard' : 'follow') }];
  choices.push({ label: 'Go on a supply run', note: `About 6 hours. ${SKILLS[p.skill].label}s bring back ${Object.keys(SKILLS[p.skill].makes).map(k => GOOD_NAME[k]).join(' and ')}, plus scrap. There is some risk.`, fn: () => G.crewOrders?.sendOnRun(n) });
  if (p.out >= 2) choices.push({ label: 'Go back and run your camp', note: 'They guard it and add what they make to it', fn: () => { setMemberMode(n, 'guard', { x: p.hx, z: p.hz }); n.data.camp = p.id; } });
  choices.push({ label: 'Part ways', note: 'They leave your faction', fn: () => { bond(p, -10, true); leaveYou(p); } }, { label: 'Leave' });
  G.cinematic?.focus(n);
  showChoice(header(p), `"${quote}"<br>${knownLine(p)}<br><small style="opacity:.75">${SKILLS[p.skill].label}: ${SKILLS[p.skill].does}${p.perk ? ' (×2)' : ''}.</small>`, choices);
}

/* ---------- Choices have witnesses ---------- */
function witnesses(at, except) {
  return people().filter(q => q !== except && !q.dead && q.met).map(q => ({ q, n: npcOf(q) }))
    .filter(({ q, n }) => n && (q.member || Math.hypot(n.pos.x - at.x, n.pos.z - at.z) < 45));
}
function witness(kindOfAct, n, victim) {
  for (const { q, n: wn } of witnesses(n.pos, victim)) {
    if (kindOfAct === 'cruel') {
      if (q.heart === 'greedy') { bond(q, 4); say(q, 'approve', wn); }
      else { bond(q, q.heart === 'kind' || q.heart === 'cheerful' ? -10 : -5); say(q, 'disapprove', wn); }
    } else if (kindOfAct === 'kind') {
      if (q.heart === 'greedy') { bond(q, -2, true); say(q, 'disapprove', wn); }
      else { bond(q, q.heart === 'kind' ? 5 : 2, true); if (q.heart === 'kind' || q.heart === 'cheerful') say(q, 'approve', wn); }
    }
  }
}
function rob(p, n) {
  const inv = G.save.inv;
  inv.scrap += 1 + Math.floor(Math.random() * 3); inv.ammo += Math.floor(Math.random() * 4); inv.food += 1;
  for (const [k, v] of Object.entries(p.stash)) inv[k] = (inv[k] || 0) + v; p.stash = {};
  karma(-3); changeRep('wolves', 5); changeRep('haven', -6);
  S().robbed = (S().robbed || 0) + 1;
  bond(p, -60); p.afraid = day() + 3; say(p, 'robbed', n);
  witness('cruel', n, p);
  toast(`You take ${esc(p.name)}'s supplies. They run.`); n.role = 'gone'; n.home = { x: n.pos.x + 80, z: n.pos.z + 80 }; live.delete(p.id);
  setTimeout(() => { removeInteractable(n.talk); removeNPC(n); }, 15000);
  G.emit('robbed', n);
}

/* ---------- Building their camp ---------- */
const MAT = {};
const mat = c => (MAT[c] ||= toon(c));
function buildStage(p) {
  p.out++; bond(p, 10);
  drawCamp(p);
  say(p, 'outpost');
  toast(`🏕 ${esc(p.name)}'s camp: <b>${OUTPOST[p.out - 1].name}</b> built — ${OUTPOST[p.out - 1].does}.`, 3.5);
  G.emit('outpostBuilt', p);
}
function drawCamp(p) {
  let g = camps.get(p.id);
  if (!g) { g = new THREE.Group(); g.userData.built = 0; g.userData.keep = true; G.scene.add(g); camps.set(p.id, g); }
  const X = p.hx, Z = p.hz, y = (x, z) => heightAt(x, z);
  const put = (geo, c, x, z, h = 0, ry = 0) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y(x, z) + h, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  for (let s = g.userData.built; s < p.out; s++) {
    if (s === 0) {   // shelter: a tarp tent and a bedroll
      put(new THREE.ConeGeometry(1.7, 2.1, 4), 0x5a7a8a, X + 2.4, Z + 1, 1.05, Math.PI / 4); addCircle(X + 2.4, Z + 1, 1.3);
      put(new THREE.BoxGeometry(0.8, 0.15, 1.9), 0x8a4a3a, X + 2.4, Z - 1.2, 0.08);
    }
    if (s === 1) {   // fire ring, crates, smoke
      for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; put(new THREE.DodecahedronGeometry(0.22, 0), 0x77736a, X - 1.5 + Math.sin(a) * 0.6, Z + 1.5 + Math.cos(a) * 0.6, 0.12); }
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), new THREE.MeshBasicMaterial({ color: 0xff9a3a })); f.position.set(X - 1.5, y(X - 1.5, Z + 1.5) + 0.45, Z + 1.5); g.add(f); flames.push(f);
      addSmoke(X - 1.5, y(X - 1.5, Z + 1.5) + 1.2, Z + 1.5, 0.3); addFire(X - 1.5, y(X - 1.5, Z + 1.5), Z + 1.5, 0.8);
      put(new THREE.BoxGeometry(0.9, 0.7, 0.9), 0x8a6342, X - 2.6, Z - 1.8, 0.35, 0.3); put(new THREE.BoxGeometry(0.7, 0.55, 0.7), 0x7a5332, X - 1.6, Z - 2.4, 0.28, 0.8);
      withTop(addCircle(X - 2.2, Z - 2, 0.9), y(X - 2.2, Z - 2) + 0.7);
    }
    if (s === 2) {   // wall ring with a gap toward +z
      const R = 7, N = 18;
      for (let i = 1; i < N; i++) {
        const a = i / N * 6.28, px = X + Math.sin(a) * R, pz = Z + Math.cos(a) * R, w = 2 * Math.PI * R / N * 0.98;
        put(new THREE.BoxGeometry(w, 1.9, 0.35), 0x8a6342, px, pz, 0.85, a);
        put(new THREE.ConeGeometry(0.16, 0.5, 4), 0xa98a6a, px, pz, 2.0);
        withTop(addOBox(px, pz, w, 0.5, a), y(px, pz) + 1.9);
      }
    }
    if (s === 3) {   // workshop bench, garden bed, a flag
      put(new THREE.BoxGeometry(2, 0.12, 0.9), 0x9a7352, X + 3.6, Z - 2.6, 0.9); put(new THREE.BoxGeometry(1.9, 0.85, 0.08), 0x6a4a32, X + 3.6, Z - 3.0, 0.42);
      put(new THREE.BoxGeometry(0.5, 0.3, 0.4), 0x5a6a7a, X + 3.2, Z - 2.6, 1.1); addOBox(X + 3.6, Z - 2.6, 2, 1, 0);
      put(new THREE.BoxGeometry(2.4, 0.3, 1.4), 0x5a3a24, X - 3.4, Z + 3.2, 0.15);
      for (let i = 0; i < 6; i++) put(new THREE.ConeGeometry(0.18, 0.5, 5), 0x4a9a3a, X - 4.3 + (i % 3) * 0.9, Z + 2.8 + Math.floor(i / 3) * 0.8, 0.5);
      addFlag(X + 0.5, Z - 4.5, 0xe0a34a, 5);
    }
  }
  g.userData.built = p.out;
}

/* ---------- The People screen ---------- */
function where(p) {
  const n = npcOf(p);
  if (p.dead) return 'Dead';
  const pos = n ? n.pos : { x: p.hx, z: p.hz };
  const L = LOCATIONS.reduce((b, l) => Math.hypot(l.x - pos.x, l.z - pos.z) < Math.hypot(b.x - pos.x, b.z - pos.z) ? l : b, LOCATIONS[0]);
  const state = p.member ? (n?.mode === 'follow' ? 'With you' : n?.data?.camp ? 'Running their camp' : 'Guarding') : p.out ? 'At their camp' : 'Wandering';
  return `${state} · near ${L.name}`;
}
export function openPeople() {
  const met = people().filter(p => p.met).sort((a, b) => (b.dead ? -999 : b.bond) - (a.dead ? -999 : a.bond));
  const rows = met.map(p => `<div class="row person${p.dead ? ' dead' : ''}"><span><b>${esc(p.name)}</b> <span class="tier">${p.dead ? 'Dead' : tierName(p)}</span>
      <div class="bond"><i style="width:${Math.max(0, p.bond)}%"></i></div>
      <small>${[p.known.courage && COURAGE[p.courage].label, HEART[p.heart].label, p.known.story && SKILLS[p.skill].label].filter(Boolean).join(' · ')}${p.known.likes ? ` · loves ${GOOD_NAME[p.likes]}` : ''}${p.known.dislikes ? `, hates ${GOOD_NAME[p.dislikes]}` : ''}<br>
      ${where(p)} · camp ${p.out}/4 · story ${p.q}/3${p.perk ? ' · ⭐' : ''}</small></span></div>`).join('')
    || '<p style="opacity:.7">You haven\'t met anyone yet. Survivors wander near towns and farms — talk to them.</p>';
  showHub('people', `<div class="panel"><h2>People</h2>
    <p style="font-size:13px;opacity:.75">Only a few people are still alive out here. Talk to them and bring what they love. Friends can join you, and they remember what you do.</p>
    ${rows}<button class="primary" id="pp-close">Close</button></div>`);
  document.getElementById('pp-close').onclick = closeModal;
}

/* ---------- System ---------- */
let medicCd = 0, barkT = 8, wasFighting = new Set();
export const survivorSystem = {
  init() {
    G.people = { attachMember, person, people, say, talk, openPeople, bond, tierName, bubbles };
    G.openPeople = openPeople;
    layer = document.createElement('div'); layer.id = 'bubbles'; document.body.appendChild(layer);
    const s = S();
    if (!s.seeded) {
      s.seeded = true;
      const spots = LOCATIONS.filter(l => !l.faction && l.x > -500 && l.x < 500 && l.z > -500 && l.z < 500);
      for (let i = 0; i < 4; i++) { const L = spots[(i * 5 + 2) % spots.length], [x, z] = campSpot(L); makePerson({ x, z }); }   // Ashford: only a few people are still alive out there
    }
    for (const p of people()) { if (p.out) drawCamp(p); spawnPerson(p); }
    // safe places: walled camps
    const safeP = G.safePlaces, isSafe = G.isSafe;
    G.safePlaces = () => [...(safeP?.() || []), ...people().filter(p => p.out >= 3 && !p.dead).map(p => ({ x: p.hx, z: p.hz }))];
    G.isSafe = (x, z) => isSafe?.(x, z) || people().some(p => p.out >= 3 && Math.hypot(x - p.hx, z - p.hz) < 14);

    G.on('missionDone', onMissionDone);
    G.on('newDay', () => {
      const inv = G.save.inv, mine = G.save.factions.player, found = {};
      for (const p of people()) {
        if (p.dead) continue;
        const n = npcOf(p), k = (p.perk ? 2 : 1) * (p.out >= 4 ? 2 : 1);
        const makes = Object.entries(SKILLS[p.skill].makes).map(([g, v]) => [g, v * k]);
        if (p.member && n) {
          const d = n.data; bond(p, 1, true);
          if (d.camp || (!mine?.base && d.mode === 'guard')) for (const [g, v] of makes) p.stash[g] = (p.stash[g] || 0) + v;
          else if (d.atBase && mine?.base) for (const [g, v] of makes) mine.stock[g] = (mine.stock[g] || 0) + v;
          else for (const [g, v] of makes) { inv[g] = (inv[g] || 0) + v; found[g] = (found[g] || 0) + v; }
        } else if (!p.member && p.out >= 2) for (const [g, v] of makes) p.stash[g] = Math.min(20, (p.stash[g] || 0) + Math.ceil(v / 2));
        if (!p.member) spawnPerson(p);
      }
      if (Object.keys(found).length) toast(`🎒 Your crew brought back ${costText(found)}.`, 3.5);
      // a new face appears every day
      if (people().filter(p => !p.dead && !p.member).length < 22) {
        const P = G.player.pos, a = Math.random() * 6.28, [x, z] = dryAround(P.x + Math.sin(a) * 60, P.z + Math.cos(a) * 60, 10);
        spawnPerson(makePerson({ x, z }));
      }
    });
    G.on('npcDied', n => {
      const p = n.pid && person(n.pid); if (!p) return;
      p.dead = true; p.member = false;
      for (const { q, n: wn } of witnesses(n.pos, p)) if (q.bond >= 15) say(q, 'grief', wn);
      if (p.met) G.story?.log?.(`${p.name} died.`);
    });
    G.on('leaderKilled', () => { for (const p of people()) if (p.member && !p.dead) bond(p, p.heart === 'kind' ? -6 : p.courage === 'hothead' ? 3 : -1, true); });
  },
  update(dt) {
    if (pressed('people')) openPeople();
    updateBubbles(dt);
    for (const f of flames) { f.scale.y = 0.8 + Math.sin(G.time * 13 + f.id) * 0.15 + Math.random() * 0.1; f.scale.x = f.scale.z = 0.9 + Math.sin(G.time * 9) * 0.08; }
    if (G.paused) return;
    // the crew speaks up: fight start, getting hurt, idle chatter
    barkT -= dt; medicCd -= dt;
    for (const n of members()) {
      const p = person(n.pid); if (!p) continue;
      const fighting = nearbyDanger(n);
      if (fighting && !wasFighting.has(n) && Math.random() < 0.6) say(p, 'combat', n);
      fighting ? wasFighting.add(n) : wasFighting.delete(n);
      if (n.hp < n.maxHp * 0.35 && G.time - n.lastHit < 0.2 && (n.hurtSaid || 0) < G.time - 20) { n.hurtSaid = G.time; say(p, 'hurt', n); }
      // a medic patches you up when you're badly hurt
      const st = G.save.stats, dP = Math.hypot(n.pos.x - G.player.pos.x, n.pos.z - G.player.pos.z);
      if (p.skill === 'medic' && medicCd <= 0 && st.hp < st.maxHp * 0.4 && dP < 9 && !G.dead) {
        medicCd = p.bond >= 60 ? 30 : 60; st.hp = Math.min(st.maxHp, st.hp + 30); toast(`🩹 ${esc(p.name)} patches you up.`, 2);
      }
    }
    if (barkT <= 0) {
      barkT = 25 + Math.random() * 40;
      const crew = members().filter(n => n.mode === 'follow' && !nearbyDanger(n));
      if (crew.length) { const n = pick(crew), p = person(n.pid); if (p) say(p, Math.random() < 0.5 ? 'idle0' : 'idle1', n); }
    }
  }
};
