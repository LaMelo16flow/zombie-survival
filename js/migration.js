import { G } from './state.js';
import { spawnZombie } from './zombies.js';
import { toast } from './ui.js';
import { diff } from './difficulty.js';

/* ---------- Migrations: loud things pull the dead ----------
  Every loud noise (a gunshot, breaking glass, the generator, the helicopter) adds to the "heat" of that spot,
  and the heat fades over time. When it builds past a line, a crowd forms 110–150 m away and walks to where
  the noise came from. A count at the top of the screen shows how many are coming, and from where, until they're
  dead or they've arrived and spread out. At most one crowd a game day. An open Route 4 gate (fence.js) brings them
  more often. */

let heat = 0, hx = 0, hz = 0, crowd = null, hud = null;
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const dirOf = (dx, dz) => DIRS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];   // north is -z
const S = () => G.save.world.migr ||= { last: 0 };

function start() {
  const d = G.save.world.day, n = Math.round(Math.min(40, 10 + d * 1.5) * diff('horde')), a = Math.random() * Math.PI * 2, dist = 110 + Math.random() * 40;
  const cx = hx + Math.sin(a) * dist, cz = hz + Math.cos(a) * dist, list = [];
  for (let i = 0; i < n; i++) {
    const x = cx + (Math.random() - 0.5) * 18, z = cz + (Math.random() - 0.5) * 18;
    const zb = spawnZombie(x, z, Math.random() < 0.85 ? 'walker' : 'crawler', { state: 'search' });
    zb.lastSeen = { x: hx + (Math.random() - 0.5) * 8, z: hz + (Math.random() - 0.5) * 8 }; zb.searchT = 600; zb.migr = true; list.push(zb);
  }
  crowd = { list, x: hx, z: hz, t: 0 }; S().last = d; heat = 0;
  toast(`A crowd of the dead is moving. ${n} of them, from the ${dirOf(cx - G.player.pos.x, cz - G.player.pos.z)}. They heard you.`, 4);
}
function drawHud() {
  if (!hud) { hud = document.createElement('div'); hud.id = 'migr'; hud.setAttribute('role', 'status'); document.getElementById('hud').appendChild(hud); }
  if (!crowd) { hud.hidden = true; return; }
  const alive = crowd.list.filter(z => z.alive); if (!alive.length) { hud.hidden = true; return; }
  let mx = 0, mz = 0; for (const z of alive) { mx += z.pos.x; mz += z.pos.z; } mx /= alive.length; mz /= alive.length;
  const P = G.player.pos, d = Math.hypot(mx - P.x, mz - P.z);
  hud.hidden = false; hud.textContent = `${alive.length} coming · ${dirOf(mx - P.x, mz - P.z)} · ${Math.round(d)} m`;
  hud.classList.toggle('close', d < 40);
}
let hudT = 0;
export const migrationSystem = {
  init() {
    G.on('noise', n => {
      if (n.soft || n.r < 20 || crowd) return;
      const w = n.r / 20; hx = (hx * heat + n.x * w) / (heat + w); hz = (hz * heat + n.z * w) / (heat + w); heat += w;
    });
    G.migration = { heat: () => heat, crowd: () => crowd, start: () => { hx = G.player.pos.x; hz = G.player.pos.z; start(); } };
  },
  update(dt) {
    if (G.dead || !G.save.ab) return;
    heat = Math.max(0, heat - dt * 0.15);
    const line = G.fence?.gateState('r4') === 'open' ? 10 : 14;
    if (!crowd && heat > line && G.save.world.day > S().last && G.save.world.day >= 3) start();
    if (crowd) {
      crowd.t += dt;
      const alive = crowd.list.filter(z => z.alive);
      const there = alive.filter(z => Math.hypot(z.pos.x - crowd.x, z.pos.z - crowd.z) < 15).length;
      if (!alive.length || crowd.t > 360 || (there > alive.length * 0.6 && crowd.t > 60)) { for (const z of alive) { z.migr = false; z.searchT = 10; } crowd = null; }
    }
    if ((hudT -= dt) <= 0) { hudT = 0.3; drawHud(); }
  }
};
