import { G } from './state.js';
import { LOCATIONS } from './locations.js';

/*
  THE LAST BREATH HUD (v5): a compass strip across the top (like Dying Light 2 and The Division 2) with
  N/E/S/W, the objective marker and its distance, and places you have found; and a calm HUD (like
  The Last of Us and Days Gone) that fades away when nothing needs you and comes back the moment it does.
*/
const SPAN = Math.PI * 0.9;    // how much of the horizon the strip shows (162°)
let el, strip, marks = {}, calmT = 0, lastHp = 0, lastAir = 0, lastX = null, lastZ = null, stillT = 0;

function heading() { return G.player.camYaw + Math.PI; }   // the way the camera looks (0 = -z = north on the map)
function bearing(x, z) { const P = G.player.pos; return Math.atan2(x - P.x, z - P.z); }   // same convention as heading(): north (-z) = pi, east (+x) = pi/2
function rel(a) { let d = a - heading(); d = Math.atan2(Math.sin(d), Math.cos(d)); return d; }

function mark(id, cls, html) {
  let m = marks[id]; if (!m) { m = marks[id] = document.createElement('div'); m.className = 'cp-m ' + cls; strip.appendChild(m); }
  if (m._h !== html) { m._h = html; m.innerHTML = html; }
  return m;
}
function place(m, a) {   // the camera's right is a smaller bearing, so it goes to the right of the strip
  const d = rel(a), x = 50 - (d / SPAN) * 100; m.style.left = x + '%'; m.style.opacity = Math.abs(d) > SPAN / 2 ? 0 : 1 - Math.max(0, Math.abs(d) / (SPAN / 2) - 0.75) * 4; }

export const compassSystem = {
  init() {
    el = document.createElement('div'); el.id = 'compass'; el.innerHTML = '<div class="cp-strip"></div><i class="cp-c"></i>';
    document.getElementById('hud').appendChild(el); strip = el.firstChild;
    // the cardinal points and the small ticks between them
    const B = { N: Math.PI, NE: Math.PI * 3 / 4, E: Math.PI / 2, SE: Math.PI / 4, S: 0, SW: -Math.PI / 4, W: -Math.PI / 2, NW: -Math.PI * 3 / 4 };
    for (const k of Object.keys(B)) mark('c' + k, k.length === 1 ? 'cp-card' : 'cp-sub', k)._a = B[k];
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (i % 3) mark('t' + i, 'cp-tick', '')._a = a; }
  },
  update(dt) {
    if (!el) return;
    for (const [id, m] of Object.entries(marks)) if (m._a !== undefined) place(m, m._a);
    // the objective (gold beacon target) with its distance
    const t = G.missionTarget, P = G.player.pos;
    const om = mark('obj', 'cp-obj', t ? `<b></b><span>${Math.round(Math.hypot(t.x - P.x, t.z - P.z))} m</span>` : '');
    om.style.display = t ? '' : 'none'; if (t) place(om, bearing(t.x, t.z));
    // places you have found, within 400 m
    for (const L of LOCATIONS) {
      const known = G.save.world.discovered.includes(L.id), d = Math.hypot(L.x - P.x, L.z - P.z);
      const m = mark('L' + L.id, 'cp-place', `<span>${L.name}</span>`); m.style.display = known && d < 400 && d > L.r ? '' : 'none';
      if (m.style.display === '') place(m, bearing(L.x, L.z));
    }
    // calm HUD: fade when you're safe, full and not fighting; anything that changes brings it back
    const st = G.save.stats, busy = (G.zombieList?.() || []).some(z => z.alive && z.state === 'chase' && Math.hypot(z.pos.x - P.x, z.pos.z - P.z) < 30);
    const changed = Math.abs(st.hp - lastHp) > 0.5 || (st.air ?? 100) < lastAir - 0.5; lastHp = st.hp; lastAir = st.air ?? 100;
    const needs = busy || changed || st.hp < st.maxHp * 0.6 || (st.air ?? 100) < 60 || (G.airZone || 0) > 0 || st.hunger < 35 || st.thirst < 35 || G.indoors === false && G.weather?.ash > 0.6;
    const still = Math.hypot(P.x - (lastX ?? P.x), P.z - (lastZ ?? P.z)) < 0.02; lastX = P.x; lastZ = P.z; stillT = still ? stillT + dt : 0;
    calmT = needs || stillT > 2.5 || G.objectiveFresh > 0 ? 0 : calmT + dt;   // stop walking for a moment and it all comes back (like checking your gear)
    if (G.objectiveFresh > 0) G.objectiveFresh -= dt;
    document.body.classList.toggle('hud-calm', calmT > 6 && !G.settings?.hudAlways);
  }
};
