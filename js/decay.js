import { G } from './state.js';
import { toast, banner } from './ui.js';

/* ---------- The county winds down (Project Zomboid style) ----------
  - The water stops on a day between 7 and 14, the power on a day between 10 and 20 (rolled once per game).
    After that the taps are dry, fridges warm up, TVs and radios on the mains go quiet.
  - Fresh food rots: in your bag in a couple of days, slower in a fridge while the power is on.
    Canned food keeps. */

const ROT = { rawmeat: 0.05, meat: 0.035, stew: 0.035, veg: 0.025, berries: 0.05 };   // chance per item, per game hour
export const PERISH = Object.keys(ROT);
const W = () => G.save.world;
export const hasPower = () => W().day < (W().cut?.power ?? 99);
export const hasWater = () => W().day < (W().cut?.water ?? 99);
const fridgeIds = () => (W().fridges ||= {});

// how much of a fresh food a container still holds when you first open it, from how long it's sat there
export function freshness(type) {
  const d = W().day, cut = W().cut || { power: 99 };
  if (type === 'fridge') return d < cut.power ? 1 : Math.max(0, 1 - (d - cut.power) / 3);
  return Math.max(0, 1 - (d - 1) / 5);
}
function rotStack(n, p) { let lost = 0; for (let i = 0; i < n; i++) if (Math.random() < p) lost++; return lost; }

let lastHour = -1;
export const decaySystem = {
  init() {
    const w = W();
    w.cut ||= { water: 7 + Math.floor(Math.random() * 8), power: 10 + Math.floor(Math.random() * 11) };
    w.utilities ??= { water: hasWater(), power: hasPower() };
    G.hasPower = hasPower; G.hasWater = hasWater; G.freshness = freshness; G.markFridge = id => { fridgeIds()[id] = 1; };
    lastHour = Math.floor(w.hour ?? 0);
  },
  update() {
    const w = W(), h = Math.floor(w.hour ?? 0);
    // the power and water going off
    const u = w.utilities;
    if (u.water && !hasWater()) { u.water = false; banner('THE WATER IS OFF', 'THE TAPS ARE DRY', 3.5); toast('The taps cough and stop. Fill what you can from rain and rivers.', 4); G.emit('utility', 'water'); }
    if (u.power && !hasPower()) { u.power = false; banner('THE POWER IS OUT', 'FRIDGES WILL WARM UP', 3.5); toast('The lights die all over town. Fresh food won\'t keep now.', 4); G.emit('utility', 'power'); }
    if (h === lastHour) return;
    lastHour = h;
    // one game hour went by: fresh food rots
    const inv = G.save.inv; let lost = 0;
    for (const k of PERISH) if (inv[k] > 0) { const n = rotStack(inv[k], ROT[k]); inv[k] -= n; lost += n; }
    if (lost) toast(lost === 1 ? 'Something in your bag has gone off. You throw it away.' : `${lost} things in your bag have gone off. You throw them away.`, 2.4);
    const cold = hasPower(), fr = fridgeIds();
    for (const [id, c] of Object.entries(w.cont || {})) {
      const m = fr[id] && cold ? 0.15 : 1;
      for (const k of PERISH) if (c[k] > 0) c[k] -= rotStack(c[k], ROT[k] * m);
    }
  }
};
