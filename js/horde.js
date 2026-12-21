/*
  HORDE NIGHTS + CREW ORDERS
  • Every 4th night (from day 4) the dead come for your home: the house where you last slept (ashford.js),
    or an old faction base from an older save. A warning at 18:00,
    then three waves at 21:00, 22:30 and midnight, bigger and nastier as the days go by.
    - If you're there: fight. Hold until dawn with the base standing and everyone gets rewarded.
    - If you're away: your guards and your walls, traps and towers decide it by themselves.
  • Supply runs: send a member out for a few hours. They come back with things their skill finds —
    and sometimes hurt. Brave and loyal people come back with more; nobody is safe out there.
*/
import { G } from './state.js';
import { LOCATIONS } from './locations.js';
import { spawnZombie, zombies } from './zombies.js';
import { npcs, removeNPC } from './npc.js';
import { toast, showChoice, esc } from './ui.js';
import { members, spawnMember } from './factions.js';
import { person, bond, say, SKILLS } from './survivors.js';
import { diff } from './difficulty.js';

const S = () => (G.save.horde ||= { nights: 0, held: 0, lost: 0 });
const day = () => G.save.world.day;
const absH = () => G.save.world.day * 24 + G.save.world.hour;
const base = () => {
  const id = G.save.factions?.player?.base, l = id && LOCATIONS.find(l => l.id === id); if (l) return l;
  const h = G.home?.(); return h ? { x: h.x, z: h.z, r: 9, name: 'your house', home: true } : null;
};
const mineMembers = () => G.save.factions?.player?.members || [];
const hordeDay = d => d >= 4 && d % 4 === 0;
const DEF = { wall: 1, stonewall: 2.5, gate: 2.5, barricade: 1.2, door: 0.8, spikes: 1.5, tower: 3, torch: 0.2 };

/* ---------- Horde nights ---------- */
let wave = 0, waveZ = [];
function size(n) { const d = day(), m = diff('horde') * (base()?.home ? G.placeMods?.horde() ?? 1 : 1); return Math.min(Math.round(40 * m), Math.round((6 + d * 1.2 + n * 3) * m)); }   // the courthouse choice (chapter5.js) changes it
function kinds() {
  const d = day() - diff('hordeKinds'), k = ['walker', 'walker', 'runner', 'crawler'];
  if (d >= 8) k.push('brute', 'screamer'); if (d >= 12) k.push('exploder', 'armored'); if (d >= 16) k.push('brute', 'armored');
  return k;
}
function spawnWave(b, n) {
  const P = G.player.pos, here = Math.hypot(P.x - b.x, P.z - b.z) < b.r + 90;
  wave = n;
  G.banner?.(`Wave ${n} of 3`, 'HORDE NIGHT', 2.5); G.sfx?.scream?.(b.x, b.z);
  if (!here) return;                       // you're away: tonight is decided at dawn
  const N = size(n), K = kinds(), a0 = Math.random() * 6.28;
  for (let i = 0; i < N; i++) {
    const a = a0 + (i % 3) * 2.1 + (Math.random() - 0.5) * 0.7, r = b.r + 45 + Math.random() * 20;
    const zb = spawnZombie(b.x + Math.sin(a) * r, b.z + Math.cos(a) * r, K[Math.floor(Math.random() * K.length)], {});
    zb.state = 'search'; zb.lastSeen = { x: b.x + (Math.random() - 0.5) * 8, z: b.z + (Math.random() - 0.5) * 8 }; zb.searchT = 120; zb.horde = true;
    waveZ.push(zb);
  }
}
function defenseScore(b) {
  let s = 0;
  for (const d of G.save.builds || []) if (Math.hypot(d.x - b.x, d.z - b.z) < b.r + 30) s += DEF[d.type] || 0;
  if (b.home) s += (G.boardsNear?.(b.x, b.z, Math.max(14, b.r || 0)) || 0) * 1.5 * (G.placeMods?.boards() ?? 1);   // boarded windows and doors on your house
  for (const m of mineMembers()) if (m.mode === 'guard' && m.atBase) { const p = m.pid && person(m.pid); s += 4 + (p?.courage === 'brave' ? 2 : 0) + (p?.bond >= 60 ? 2 : 0); }
  return s;
}
function dawn() {
  const s = S(), b = base(); if (!b || !s.active) return;
  s.active = false; wave = 0;
  const P = G.player.pos, here = Math.hypot(P.x - b.x, P.z - b.z) < b.r + 90, mine = G.save.factions?.player;
  const guards = members().filter(n => n.data.atBase && n.data.mode === 'guard');
  let held;
  if (here || s.fought) held = !G.dead;
  else held = defenseScore(b) >= (size(1) + size(2) + size(3)) / 6;
  if (held) {
    s.held++;
    const loot = { ammo: 6 + day(), meds: 1 + Math.floor(day() / 8), scrap: 4 };
    for (const [k, v] of Object.entries(loot)) G.save.inv[k] = (G.save.inv[k] || 0) + v;
    for (const n of members()) { const p = person(n.pid); if (p) bond(p, here ? 4 : 2, true); }
    const speaker = guards[0] || members()[0], p = speaker && person(speaker.pid); if (p) say(p, 'approve', speaker);
    showChoice('Dawn', `${here ? 'You held the line.' : 'Your people held the line without you.'} The dead lie in heaps outside ${esc(b.name)}, and everyone is still here.<br><br>In the bodies you find ${loot.ammo} ammo, ${loot.meds} medicine and ${loot.scrap} scrap.`, [{ label: 'We made it' }]);
    G.story?.log?.(`Held ${b.name} through horde night ${s.nights}.`);
  } else {
    s.lost++;
    if (b.home) {   // they got into the house: what you left in its cupboards is torn apart, half of it gone
      for (const s of G.townSpots?.() || []) if (Math.hypot(s.x - b.x, s.z - b.z) < 12) { const c = G.save.world.cont?.[s.id]; if (c) for (const k of Object.keys(c)) c[k] = Math.floor(c[k] / 2); }
    } else if (mine?.stock) { const st = mine.stock; for (const k of Object.keys(st)) st[k] = Math.floor(st[k] / 2); }
    let fallen = null;
    for (const n of guards) { n.hp = Math.max(10, n.hp - 45); n.data.hp = n.hp; if (!fallen && Math.random() < 0.15) fallen = n; }
    if (fallen) fallen.hurt(9999);
    showChoice('Dawn', b.home ? `They got into ${esc(b.name)} in the night. Half of what you left in the cupboards is gone.` : `The walls of ${esc(b.name)} didn't hold. Half the stockpile is gone and your guards are hurt.${fallen ? ` <b>${esc(fallen.name)}</b> didn't make it.` : ''}<br><br><small>More walls, traps, towers and guards make the next horde night easier.</small>`, [{ label: 'Rebuild' }]);
    G.story?.log?.(`${b.name} was overrun on horde night ${s.nights}.`);
  }
  waveZ = [];
}

/* ---------- Supply runs ---------- */
const RUN_HOURS = 6;
export function sendOnRun(n) {
  const d = n.data, p = person(n.pid);
  d.away = { until: absH() + RUN_HOURS };
  say(p, 'recruit_yes', n);
  n.talk && (n.talk.enabled = () => false);
  removeNPC(n);
  toast(`<b>${esc(p?.name || d.name)}</b> heads out on a supply run. Back in about ${RUN_HOURS} hours.`, 3);
}
function returnFromRun(d) {
  const p = d.pid && person(d.pid); delete d.away;
  const P = G.player.pos; d.x = P.x + 2; d.z = P.z + 2;
  const risk = 0.1 + (p?.courage === 'cautious' ? -0.05 : p?.courage === 'hothead' ? 0.05 : 0) + (G.save.world.hour >= 20 || G.save.world.hour < 6 ? 0.08 : 0);
  const k = 1 + (p?.courage === 'brave' ? 0.5 : 0) + (p?.bond >= 60 ? 0.5 : 0), got = {};
  const makes = SKILLS[p?.skill || 'scout'].makes;
  for (const [g, v] of Object.entries(makes)) got[g] = Math.round(v * 2 * k);
  got.scrap = (got.scrap || 0) + 1 + Math.floor(Math.random() * 3);
  if (Math.random() < 0.5) got.food = (got.food || 0) + 1;
  for (const [g, v] of Object.entries(got)) G.save.inv[g] = (G.save.inv[g] || 0) + v;
  const hurt = Math.random() < risk;
  if (hurt) d.hp = Math.max(15, (d.hp || 100) - 50);
  const n = spawnMember(d);
  if (p) { say(p, hurt ? 'hurt' : 'quest_done', n); bond(p, 2, true); }
  toast(`<b>${esc(p?.name || d.name)}</b> is back${hurt ? ', hurt,' : ''} with ${Object.entries(got).map(([g, v]) => `${v} ${g}`).join(', ')}.`, 4);
}

/* ---------- System ---------- */
let checkT = 1;
export const hordeSystem = {
  init() {
    S();
    G.crewOrders = { sendOnRun };
    // blood moon: the sky turns red on horde nights (0…1)
    G.bloodMoon = () => {
      const b = base(); if (!b || b.home) return 0; const h = G.save.world.hour, s = S();   // no red sky over Ashford: just a normal night
      if (hordeDay(day()) && h >= 18) return Math.min(1, (h - 18) / 2);
      if (s.active && h < 6) return h < 5 ? 1 : 6 - h;
      return 0;
    };
    G.hordeNight = { isTonight: () => hordeDay(day()), wave: () => wave, awake: () => !!base() && ((hordeDay(day()) && G.save.world.hour >= 18) || S().active), force: () => { S().warned = day(); S().active = true; S().nights++; spawnWave(base(), 1); } };
  },
  update(dt) {
    checkT -= dt; if (checkT > 0) return; checkT = 1;
    const s = S(), h = G.save.world.hour, b = base(), mine = G.save.factions?.player;
    // people out on supply runs come back
    if (mine) for (const d of mine.members) if (d.away && absH() >= d.away.until) returnFromRun(d);
    if (!b || G.paused) return;
    if (hordeDay(day()) && h >= 18 && h < 21 && s.warned !== day()) {
      s.warned = day();
      G.banner?.('Tonight at 21:00', 'HORDE NIGHT', 4);
      toast(b.home ? `A horde is gathering. It will reach <b>your house</b> at 21:00. Board the windows and doors, or be somewhere else tonight.` : `🧟 A horde is gathering. It will hit <b>${esc(b.name)}</b> at 21:00. Build walls, set traps, post guards.`, 6);
    }
    if (hordeDay(day()) && h >= 21 && !s.active && s.started !== day()) { s.started = day(); s.active = true; s.nights++; s.fought = false; spawnWave(b, 1); }
    const nightOf = s.active ? s.started : null;
    if (s.active) {
      if (wave === 1 && h >= 22.5) spawnWave(b, 2);
      if (wave === 2 && (h >= 24 || h < 6) && day() > nightOf) spawnWave(b, 3);
      if (Math.hypot(G.player.pos.x - b.x, G.player.pos.z - b.z) < b.r + 90 && waveZ.some(z => z.alive)) s.fought = true;
      if (day() > nightOf && h >= 6) dawn();
    }
  }
};
