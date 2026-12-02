import { G } from './state.js';

/*
  DIFFICULTY — Easy / Normal / Hard. Chosen when you make your survivor, changeable any time in Settings.
  It is part of the save (G.save.difficulty), so a save keeps its difficulty on every device.
  Every value is a multiplier on the Normal game; Normal is exactly the game as it was before v0.45.
*/
export const DIFFICULTY = {
  easy: {
    name: 'Easy', desc: 'For the story. Zombies hit softer, food lasts longer, more loot, smaller hordes.',
    dmgTaken: 0.6, zHp: 0.8, density: 0.7, drain: 0.7, regen: 1.5, loot: 1.4, horde: 0.6, hordeKinds: 4
  },
  normal: {
    name: 'Normal', desc: 'The game as it is meant to be played.',
    dmgTaken: 1, zHp: 1, density: 1, drain: 1, regen: 1, loot: 1, horde: 1, hordeKinds: 0
  },
  hard: {
    name: 'Hard', desc: 'For veterans. Zombies hit harder and take more hits, more of them, hunger bites, loot is scarce, hordes are huge.',
    dmgTaken: 1.35, zHp: 1.25, density: 1.3, drain: 1.3, regen: 0.6, loot: 0.7, horde: 1.4, hordeKinds: -3
  }
};

// diff('loot') → the multiplier for the current save (Normal if anything is missing)
export function diff(key) {
  const d = DIFFICULTY[G.save?.difficulty] || DIFFICULTY.normal;
  return d[key] ?? DIFFICULTY.normal[key];
}

// Scale a loot count: keeps whole numbers fair by rounding at random (1.4 × 1 = 1 or 2, 40% of the time 2).
export function scaleCount(n) {
  if (n <= 0) return n;
  const x = n * diff('loot');
  return Math.max(0, Math.floor(x) + (Math.random() < x - Math.floor(x) ? 1 : 0));
}
