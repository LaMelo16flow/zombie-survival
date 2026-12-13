import { G } from './state.js';
import { setAirApi } from './items.js';
import { toast } from './ui.js';
import { LOCATIONS } from './locations.js';
import { sfx } from './audio.js';

/*
  AIR — THE LAST BREATH. Breathable air is the most valuable thing left.
  Every place has an air level:  0 clean (sealed shelters, Greyhaven, rain-washed pockets)
                                 1 thin  (most of the wilds)
                                 2 toxic (the Ruins, burning industry)
  An ash storm makes the outside one level worse. Being indoors makes it one level better.
  Your mask needs a filter for thin air; toxic air also wears filters fast. An oxygen tank works anywhere.
  The Air meter (0–100) drains when the air is worse than your gear can handle. At 0 you start to suffocate.
*/
export const AIR_ZONES = [];          // { x, z, r, level }  — filled by the map (map.js); nearest matching zone wins
export const SEALED = [];             // { x, z, r } — places with their own air (clean whatever the weather)
export function addAirZone(x, z, r, level) { AIR_ZONES.push({ x, z, r, level }); }
export function addSealed(x, z, r) { SEALED.push({ x, z, r }); }

const FILTER_LIFE = 240, TANK_LIFE = 180;   // seconds of use in thin air / anywhere
const LABEL = ['Clean air', 'Thin air', 'Toxic air', 'Poison air'];

function gear() {
  const p = G.save.player; p.air ||= { filter: 0, tank: 0 }; return p.air;
}
export function airLevelAt(x, z, y) {
  if (G.airOverride != null) return G.airOverride;                 // story scenes (the shelter) set this
  for (const s of SEALED) if (Math.hypot(x - s.x, z - s.z) < s.r) return 0;
  let lvl = 1, best = 1e9;
  for (const a of AIR_ZONES) { const d = Math.hypot(x - a.x, z - a.z); if (d < a.r && d - a.r < best) { best = d - a.r; lvl = a.level; } }
  if ((G.weather?.ash || 0) > 0.6) lvl += 1;
  if ((G.weather?.rain || 0) > 0.5) lvl -= 1;
  if (G.indoors) lvl -= 1;
  return Math.max(0, Math.min(3, lvl));
}

export const airApi = {
  fit(kind) {
    const a = gear();
    if (!G.save.inv.mask) { toast('You need a gas mask first.'); G.save.inv[kind] = (G.save.inv[kind] || 0) + 1; return; }
    if (kind === 'filter') a.filter = FILTER_LIFE; else a.tank = TANK_LIFE;
  },
  status() { const a = gear(); return { mask: !!G.save.inv.mask, filter: a.filter / FILTER_LIFE, tank: a.tank / TANK_LIFE, zone: G.airZone || 0 }; }
};
setAirApi(airApi);

let warnT = 0, gaspT = 0, lastZone = -1;
export const airSystem = {
  init() {
    const st = G.save.stats; st.air ??= 100;
    // the map's air: toxic ruins and air plant, clean high ground at Station Kilo, sealed Greyhaven and Glasshouse
    if (!AIR_ZONES.length) {
      const L = id => LOCATIONS.find(l => l.id === id);
      addAirZone(0, 0, 300, 2);
      const f = L('fort'); if (f) addAirZone(f.x, f.z, 130, 2);
      const k = L('tower'); if (k) addAirZone(k.x, k.z, 80, 0);
      for (const id of ['haven', 'lab']) { const p = L(id); if (p) addSealed(p.x, p.z, p.r + 6); }
    }
    const inv = G.save.inv; if (inv.mask === undefined) { inv.mask = 1; inv.filter = 2; gear().filter = FILTER_LIFE; }   // until the story hands them over in Shelter 9
    G.airLevelAt = airLevelAt; G.air = airApi;
  },
  update(dt) {
    if (G.dead || G.paused) return;
    const st = G.save.stats, a = gear(), inv = G.save.inv, P = G.player.pos;
    if (G.driving) { st.air = Math.min(100, st.air + dt * 4); return; }   // cars keep a little air sealed in
    const lvl = airLevelAt(P.x, P.z, P.y); G.airZone = lvl;
    const mask = !!inv.mask, filt = mask && a.filter > 0, tank = mask && a.tank > 0;
    let drain = 0;
    if (lvl === 0) drain = -10;                                        // breathe freely, refill
    else if (tank) { a.tank = Math.max(0, a.tank - dt); drain = -2; }
    else if (lvl === 1) { if (filt) { a.filter = Math.max(0, a.filter - dt); drain = -1; } else drain = 1.6; }
    else if (lvl === 2) { if (filt) { a.filter = Math.max(0, a.filter - dt * 3); drain = 0.8; } else drain = 6; }
    else { if (filt) { a.filter = Math.max(0, a.filter - dt * 4); drain = 3; } else drain = 9; }
    st.air = Math.max(0, Math.min(100, st.air - drain * dt));
    // tell the player when the air changes, and when their gear runs out
    if (lvl !== lastZone) { if (lastZone >= 0 && lvl > lastZone) toast(`<b>${LABEL[lvl]}</b> — ${lvl >= 2 ? (tank ? 'your tank is on.' : filt ? 'your filter won\'t last long.' : 'get a mask on or get out!') : filt ? 'your filter is working.' : 'you need a mask filter here.'}`, 2.6); lastZone = lvl; }
    if (filt && a.filter <= 0) { if (inv.filter > 0) { inv.filter--; a.filter = FILTER_LIFE; toast('Filter used up — you fit a fresh one.', 2); G.sfx?.filter?.(); } else toast('Your mask filter is used up.', 2.5); }
    warnT -= dt;
    if (st.air < 25 && drain > 0 && warnT <= 0) { warnT = 6; toast(st.air <= 0 ? 'You can\'t breathe! Find clean air.' : 'Air running low…', 2.2); }
    // suffocating
    if (st.air <= 0) {
      G.player.hurt?.(dt * 7, 'air');
      gaspT -= dt; if (gaspT <= 0) { gaspT = 1.3; sfx.hurt?.(); }
    }
    document.body.classList.toggle('air-low', st.air < 20);
    // the visor: on while you wear the mask; it fogs as air runs low and cracks when you're badly hurt
    const vb = document.body, hpF = st.hp / st.maxHp;
    vb.classList.toggle('masked', !!inv.mask && lvl > 0);   // you only pull the mask on where the air is bad
    const fog = Math.max(0, Math.min(1, (35 - st.air) / 35)), crack = Math.max(0, Math.min(1, (0.35 - hpF) / 0.25));
    if (Math.abs((this._fog ?? -1) - fog) > 0.02) { this._fog = fog; vb.style.setProperty('--fog', fog.toFixed(2)); }
    if (Math.abs((this._crack ?? -1) - crack) > 0.02) { this._crack = crack; vb.style.setProperty('--crack', crack.toFixed(2)); }
  }
};
