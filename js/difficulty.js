import { G } from './state.js';

/*
  DIFFICULTY — Story / Normal / Hard / Nightmare. Chosen when you make your survivor and changeable in Settings,
  except Nightmare: once a save is on Nightmare it stays there.
  It is part of the save (G.save.difficulty), so a save keeps its difficulty on every device. Saves from v0.45 on 'easy' load as Story.
  Every value is a multiplier on the Normal game; Normal is exactly the game as it was before.
  death: what happens when you die —
    'revive'   get back up where you fell, with 60 health and a few seconds where nothing can hurt you
    'reload'   start again, or go back to the last save (as before)
    'halve'    go back to the last save, but lose half of your supplies
    'permadeath' the save is deleted; only "Start again"
*/
export const DIFFICULTY = {
  story: {
    name: 'Story', desc: 'For the story. The Burned hit soft, food lasts, loot is everywhere, hordes are small. If you fall, you get back up.',
    dmgTaken: 0.45, zHp: 0.7, density: 0.6, drain: 0.55, regen: 2, loot: 1.6, horde: 0.5, hordeKinds: 6, death: 'revive'
  },
  normal: {
    name: 'Normal', desc: 'The game as it is meant to be played. Die and you go back to your last save.',
    dmgTaken: 1, zHp: 1, density: 1, drain: 1, regen: 1, loot: 1, horde: 1, hordeKinds: 0, death: 'reload'
  },
  hard: {
    name: 'Hard', desc: 'For veterans. The Burned hit harder and take more hits, more of them, hunger bites, loot is scarce, hordes are huge. Die and you lose half your supplies.',
    dmgTaken: 1.35, zHp: 1.25, density: 1.3, drain: 1.3, regen: 0.6, loot: 0.7, horde: 1.4, hordeKinds: -3, death: 'halve'
  },
  nightmare: {
    name: 'Nightmare', desc: 'One life. Everything is deadlier and scarcer, and the tough Burned come early. Die and the save is gone. You cannot leave Nightmare once you pick it.',
    dmgTaken: 1.7, zHp: 1.5, density: 1.5, drain: 1.5, regen: 0.4, loot: 0.5, horde: 1.6, hordeKinds: -5, death: 'permadeath'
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
