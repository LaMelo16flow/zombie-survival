/*
  SURVIVOR STORIES — small events that come out of the people you know, every choice with a cost.
  • A quarrel: two of your members fall out over food. Take a side, share, or stay out of it.
  • A knock in the night: a stranger with a bloody bandage begs to come inside your base or a camp.
  • A shakedown: Ash Walkers lean on a camp you helped build. Pay, fight, or look away.
  • A grave: after someone in your crew dies, the others gather. Say a few words, or keep moving.
  • A keepsake: a Loyal survivor gives you something that was theirs.
  At most one a day, never two of the same kind in a row. Everything goes in the journal.
*/
import { G } from './state.js';
import { LOCATIONS } from './locations.js';
import { npcs, removeNPC } from './npc.js';
import { spawnZombie } from './zombies.js';
import { toast, showChoice, esc } from './ui.js';
import { members, karma, changeRep, relation, spawnRaiders, FACTIONS } from './factions.js';
import { people, person, bond, say, tierName, makeStranger } from './survivors.js';

const S = () => (G.save.people.stories ||= { last: null, day: 0, raid: null, graves: [], knockDay: 0, keepsakes: [] });
const day = () => G.save.world.day;
const log = t => G.story?.log?.(t);
const pick = a => a[Math.floor(Math.random() * a.length)];
const npcOf = p => npcs.find(n => n.pid === p.id && n.alive);
const crew = () => members().map(n => ({ n, p: person(n.pid) })).filter(x => x.p);
const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r;
function tell(title, text, choices, focusN) {
  if (focusN) G.cinematic?.focus(focusN); else G.cinematic?.narrate();
  showChoice(title, text, choices);
}

/* ---------- The events ---------- */
const EVENTS = {
  quarrel: {
    when: () => { const c = crew(); return c.length >= 2 && c.some(x => x.p.heart === 'greedy' || x.p.courage === 'hothead'); },
    run() {
      const c = crew(), b = c.find(x => x.p.heart === 'greedy' || x.p.courage === 'hothead'), a = pick(c.filter(x => x !== b));
      const A = a.p, B = b.p;
      say(A, 'disapprove', a.n);
      tell(`${esc(A.name)} and ${esc(B.name)}`, `${esc(A.name)} caught ${esc(B.name)} hiding food from the rest of the group. Voices are rising, and everyone is looking at you.`, [
        { label: `Side with ${esc(A.name)}`, note: `${esc(B.name)} won't like it`, fn: () => { bond(A, 8); bond(B, -12); log(`Sided with ${A.name} when ${B.name} hid food.`); } },
        { label: `Side with ${esc(B.name)}`, note: `${esc(A.name)} won't like it`, fn: () => { bond(B, 8); bond(A, -12); log(`Sided with ${B.name} over the hidden food.`); } },
        { label: 'Share it out evenly', note: 'Costs 2 food', disabled: (G.save.inv.food || 0) < 2, fn: () => { G.save.inv.food -= 2; bond(A, 3); bond(B, 3); karma(1); log('Settled a quarrel by sharing food.'); } },
        { label: 'Stay out of it', fn: () => { bond(A, -4, true); bond(B, -4, true); toast('They both go quiet. Nobody is happy.'); log(`Stayed out of ${A.name} and ${B.name}'s quarrel.`); } }
      ], a.n);
    }
  },
  knock: {
    night: true,
    when: () => { const P = G.player.pos, base = G.save.factions.player?.base && LOCATIONS.find(l => l.id === G.save.factions.player.base);
      return (base && near(P, base, base.r + 20)) || people().some(p => p.out >= 2 && !p.dead && near(P, { x: p.hx, z: p.hz }, 25)); },
    run() {
      const P = G.player.pos, bitten = Math.random() < 0.4, kindOnes = crew().filter(x => x.p.heart === 'kind');
      const comeIn = () => {
        if (bitten) {
          toast('Halfway through the night, the stranger stops breathing — and then gets up.', 4);
          setTimeout(() => { spawnZombie(P.x + 3, P.z + 2, 'runner', { state: 'chase' }); }, 2500);
          log('Let a stranger in for the night. They had been bitten.');
        } else {
          const s = makeStranger(P.x + 3, P.z + 3, 35); toast(`<b>${esc(s.name)}</b> sleeps by the fire and wakes up grateful.`, 3.5); karma(2);
          for (const x of kindOnes) bond(x.p, 3, true);
          log(`Gave a stranger, ${s.name}, shelter for the night.`);
        }
      };
      tell('A knock in the night', 'Someone stumbles out of the dark, hands raised, begging to come inside. Their forearm is wrapped in a rag soaked with blood. "Please. It was a fence. Just a fence."', [
        { label: 'Let them in', fn: comeIn },
        { label: 'Check the wound first', note: 'Costs 1 medicine', disabled: (G.save.inv.meds || 0) < 1, fn: () => {
          G.save.inv.meds--;
          if (!bitten) return showChoice('A knock in the night', 'Under the rag: a clean cut from rusty wire. You clean it and wrap it properly.', [{ label: 'Bring them in', fn: comeIn }]);
          showChoice('A knock in the night', 'Under the rag: a bite. Teeth marks, already black at the edges. They see your face and start to cry.', [
            { label: 'Send them away', fn: () => { log('Turned away a bitten stranger.'); toast('They walk back into the dark.'); } },
            { label: 'End it quietly', note: 'Before they turn', fn: () => { karma(-1); for (const x of crew()) bond(x.p, x.p.heart === 'grim' ? 3 : x.p.heart === 'kind' ? -4 : 0, true); log('Ended a bitten stranger before they turned.'); toast('It is very quiet afterwards.'); } }
          ]);
        } },
        { label: 'Turn them away', note: 'Not tonight', fn: () => { for (const x of kindOnes) { bond(x.p, -5); say(x.p, 'disapprove', x.n); } log('Turned a stranger away at night.'); } }
      ]);
    }
  },
  shakedown: {
    when: () => !G.save.factions.destroyed.includes('wolves') && relation('wolves') !== 'ally' && !S().raid && people().some(p => p.out >= 2 && !p.dead && !p.member),
    run() {
      const p = pick(people().filter(q => q.out >= 2 && !q.dead && !q.member));
      const n = npcOf(p); if (n) say(p, 'quest_offer', n);
      tell(`${esc(p.name)}'s camp`, `${esc(p.name)} runs up to you, out of breath. Ash Walkers are at the camp you helped build. They want 6 scrap by tomorrow — or they take everything.`, [
        { label: 'Pay for them', note: '6 scrap', disabled: (G.save.inv.scrap || 0) < 6, fn: () => { G.save.inv.scrap -= 6; bond(p, 15); changeRep('wolves', 3, true); log(`Paid the Ash Walkers to leave ${p.name}'s camp alone.`); } },
        { label: 'Fight them off', note: 'Raiders wait at the camp — go before tomorrow', fn: () => startRaid(p) },
        { label: 'Not my problem', fn: () => { bond(p, -20); p.stash = {}; for (const x of crew()) bond(x.p, x.p.heart === 'greedy' ? 2 : -3, true); log(`Let the Ash Walkers rob ${p.name}'s camp.`); } }
      ], n);
    }
  },
  grave: {
    when: () => S().graves.some(g => !g.done),
    run() {
      const g = S().graves.find(x => !x.done); g.done = true;
      const c = crew(); const speaker = c.find(x => x.p.bond >= 15) || c[0];
      tell(`For ${esc(g.name)}`, `The crew gathers by a fresh grave for ${esc(g.name)}. Nobody wants to be the first to speak.`, [
        { label: 'Say a few words', fn: () => { for (const x of crew()) bond(x.p, x.p.heart === 'grim' ? 2 : 4, true); karma(1); toast('Someone starts to cry. Someone else laughs at an old story. It helps.', 4); log(`Said goodbye to ${g.name}.`); } },
        { label: 'Keep moving', note: 'The dead don\'t wait', fn: () => { for (const x of crew()) bond(x.p, x.p.heart === 'grim' ? 2 : x.p.heart === 'kind' ? -4 : -1, true); log(`Kept moving after ${g.name} died.`); } }
      ], speaker?.n);
    }
  },
  keepsake: {
    when: () => people().some(p => p.bond >= 85 && !p.dead && !S().keepsakes.includes(p.id)),
    run() {
      const p = people().find(q => q.bond >= 85 && !q.dead && !S().keepsakes.includes(q.id)); S().keepsakes.push(p.id);
      const n = npcOf(p); if (n) say(p, 'greet2', n);
      const st = G.save.stats;
      tell(esc(p.name), `${esc(p.name)} presses something into your hand — a worn charm on a string. "I had it before all this. I want you to have it."`, [
        { label: 'Wear it', note: '+10 max health, for good', fn: () => { st.maxHp += 10; st.hp += 10; log(`${p.name} gave you their lucky charm.`); } }
      ], n);
    }
  }
};

/* ---------- The shakedown: raiders wait at the camp ---------- */
function startRaid(p) {
  const raiders = spawnRaiders('wolves', p.hx + 8, p.hz + 6, 4);
  for (const r of raiders) { r.forceHostile = true; r.home = { x: p.hx, z: p.hz }; }
  S().raid = { pid: p.id, until: day() + 1 };
  raidNPCs = raiders;
  toast(`The Ash Walkers are waiting at ${esc(p.name)}'s camp. ${'\u{1F5E1}'}`, 3);
  log(`Went to fight the Ash Walkers at ${p.name}'s camp.`);
}
let raidNPCs = [];
function checkRaid() {
  const r = S().raid; if (!r) return;
  const p = person(r.pid);
  if (!p || p.dead) { S().raid = null; return; }
  if (raidNPCs.length && raidNPCs.every(n => !n.alive)) {
    S().raid = null; raidNPCs = []; bond(p, 20); changeRep('wolves', -10);
    const n = npcOf(p); if (n) say(p, 'quest_done', n);
    toast(`You drove the Ash Walkers off ${esc(p.name)}'s camp.`, 3.5); log(`Drove the Ash Walkers away from ${p.name}'s camp.`);
  } else if (day() > r.until) {
    S().raid = null; for (const n of raidNPCs) if (n.alive) removeNPC(n); raidNPCs = [];
    p.stash = {}; bond(p, -15); toast(`You never came. The Ash Walkers emptied ${esc(p.name)}'s camp.`, 4); log(`The Ash Walkers robbed ${p.name}'s camp while you were away.`);
  }
}

/* ---------- System ---------- */
function tryEvent(night) {
  const s = S();
  const ok = Object.entries(EVENTS).filter(([k, E]) => !!E.night === night && k !== s.last && E.when());
  if (!ok.length) return false;
  const [k, E] = pick(ok); s.last = k; s.day = day(); E.run(); return true;
}
let checkT = 3;
export const storiesSystem = {
  init() {
    S();
    G.on('newDay', () => { if (S().day < day() && Math.random() < 0.6) setTimeout(() => !G.paused && tryEvent(false), 4000); });
    G.on('npcDied', n => { const p = n.pid && person(n.pid); if (p && n.role === 'member') S().graves.push({ name: p.name, day: day() }); });
  },
  update(dt) {
    if (G.paused || G.dead) return;
    checkT -= dt; if (checkT > 0) return; checkT = 2;
    checkRaid();
    const h = G.save.world.hour;
    if ((h >= 21 || h < 4) && S().knockDay < day() && S().day < day() && Math.random() < 0.08) { S().knockDay = day(); tryEvent(true); }
  }
};
G.storyEvents = EVENTS;   // for testing
