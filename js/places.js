import { G } from './state.js';
import { LOCATIONS } from './locations.js';
import { changeRep, karma, relation, addSpecialMember } from './factions.js';
import { spawnNPC } from './npc.js';
import { addInteractable } from './interact.js';
import { showChoice, toast, esc } from './ui.js';

/*
  PLACE QUESTS (v0.47) — someone is waiting at four places. Talk to them for a mission; when it's done,
  you decide what happens next. Each choice changes reputations, karma and what you get.

  Harrow End     — Ruth Calloway: crawlers in the corn → who gets the harvest?
  Blackmoor Works  — Officer Dana Price: clear the yard → what about the living prisoners in Cell Block C?
  The Ashford Galleria      — Dev: find the generator fuse → light the mall, give it to Haven, or sell it to the Ash Walkers?
  The Great Air Plant       — Sgt. Mike Okoye: kill the riot squad → who gets the armoury?
*/
const loc = id => LOCATIONS.find(l => l.id === id);
const Q = () => (G.save.places = G.save.places || {});
const st = id => (Q()[id] = Q()[id] || { stage: 0 });   // 0 not met, 1 mission running, 2 deciding, 3 done
const give = r => { const inv = G.save.inv, got = []; for (const [k, v] of Object.entries(r)) { inv[k] = (inv[k] || 0) + v; got.push(`${v} ${k}`); } return got.join(', '); };
const own = (list, k) => { const inv = G.save.inv; inv[list] = inv[list] || []; if (!inv[list].includes(k)) inv[list].push(k); };
const log = t => G.story?.log?.(t);
const gone = f => relation(f) === 'gone';

const QUESTS = {
  hollow: {
    giver: { name: 'Ruth Calloway', shirt: 0x6b8f4a, outfit: 'vest', build: 'f', hair: 0xd8d2c4, dx: -2, dz: 12 },
    hello: `"You're not with the Ash Walkers? Good. I'm Ruth. This was a farm town before. Now crawlers lie in the corn and grab anyone who goes out to the fields. Clear them out and I'll make it worth your while."`,
    mission: { title: 'Crawlers in the corn', desc: 'Ruth needs the fields of Harrow End cleared of crawlers.', type: 'clear', at: 'hollow', count: 10, kinds: ['crawler', 'crawler', 'walker'], reward: { food: 3, seeds: 3 }, xp: 180 },
    after: `Ruth wipes her hands. <i>"The fields are clear. Now the hard part: the Ash Walkers came by last week. They want a third of everything we grow, or they burn it. What do I do?"</i>`,
    choices: () => [
      { label: 'Pay the Ash Walkers their share', note: 'The Ash Walkers like you; Haven doesn\'t', disabled: gone('wolves'), fn: () => { changeRep('wolves', 15); changeRep('haven', -5); log('Told Ruth to pay the Ash Walkers their share of the harvest.'); toast('+' + give({ food: 4 }), 2); } },
      { label: 'Keep the harvest for Harrow End', note: 'The Ash Walkers won\'t be happy', fn: () => { changeRep('wolves', -15); karma(1); G.save.story.flags.hollowFree = true; log('Helped Harrow End keep its harvest from the Ash Walkers.'); toast('+' + give({ seeds: 6, veg: 4 }), 2); } },
      { label: 'Send the harvest to Greyhaven', note: 'Haven will remember', disabled: gone('haven'), fn: () => { changeRep('haven', 15); changeRep('wolves', -5); log('Sent Harrow End\'s harvest to Greyhaven.'); toast('+' + give({ meds: 2, food: 2 }), 2); } }
    ]
  },
  prison: {
    giver: { name: 'Officer Dana Price', shirt: 0x2a3550, outfit: 'vest', build: 'f', headwear: 'cap', hatColor: 0x2a3550, dx: 22, dz: 24, weapon: 'pistol' },
    hello: `"Stay back! ...You're alive. Okay. I'm Price, I was a guard here. The inmates turned when the lockdown failed. The yard is full of them. Help me clear it and we can get into the armoury."`,
    mission: { title: 'Lockdown', desc: 'Clear the inmates out of Blackmoor Works\'s yard.', type: 'clear', at: 'prison', count: 12, kinds: ['inmate', 'inmate', 'inmate', 'runner'], reward: { ammo: 12, meds: 1 }, xp: 240 },
    after: `Price leans on the gate, breathing hard. <i>"There's something I didn't tell you. Four men are still alive, locked in Cell Block C. Two of them were in here for good reasons. The armoury key is on my belt. Your call."</i>`,
    choices: () => [
      { label: 'Free the prisoners', note: 'Two of them want to join you', fn: () => { karma(2); log('Freed the last living prisoners of Blackmoor.'); let n = 0; for (const name of ['Marcus Bell', 'Tomás Reyes']) if (addSpecialMember(name, null, 'bat')) n++; toast(n ? `${n} former prisoners join you.` : 'They thank you and walk off into the woods. (Found a faction to recruit people like them.)', 3); } },
      { label: 'Leave them locked up and take the armoury', note: 'Riot gear and ammo', fn: () => { karma(-2); own('ownedArmor', 'riot'); log('Left the prisoners locked in and emptied the armoury.'); toast('+ Riot gear, ' + give({ ammo: 20 }), 2.5); } },
      { label: 'Make the prison your base', note: 'Strong walls; Price stays as your guard', disabled: !G.save.factions.player || !!G.save.factions.player.base, fn: () => {
        const mine = G.save.factions.player; mine.base = 'prison'; if (!G.save.world.discovered.includes('prison')) G.save.world.discovered.push('prison');
        addSpecialMember('Dana Price', null, 'pistol'); log(`Made Blackmoor Works the home of ${mine.name}.`); toast(`<b>Blackmoor Works</b> is now ${esc(mine.name)}'s base.`, 3); } }
    ]
  },
  mall: {
    giver: { name: 'Dev', shirt: 0xe8a598, outfit: 'hoodie', build: 'm', headwear: 'beanie', dx: 0, dz: 8 },
    hello: `"Psst! Up here! ...I've been living in the mall since it happened. The generator still works, but the fuse is in the security office somewhere inside. If you find it we'd have lights. Real lights."`,
    mission: { title: 'Last sale', desc: 'Find the generator fuse inside the Ashford Galleria for Dev.', type: 'goto', at: 'mall', item: 'the generator fuse', reward: { food: 2, water: 2 }, xp: 160 },
    after: `Dev turns the fuse over in his hands. <i>"So... with this the mall lights up and every survivor for miles will know someone's here. Haven could run their water pumps with it. Or the Ash Walkers would pay a lot. What do we do?"</i>`,
    choices: () => [
      { label: 'Light up the mall', note: 'A beacon for survivors', fn: () => { karma(1); G.save.story.flags.mallLit = true; log('Turned the lights back on in the Ashford Galleria.'); toast('The Ashford Galleria glows in the dark. ' + give({ food: 3, water: 3 }), 2.5); } },
      { label: 'Give the fuse to Greyhaven', note: 'Their pumps will run again', disabled: gone('haven'), fn: () => { changeRep('haven', 15); log('Gave the mall\'s generator fuse to Greyhaven.'); toast('+' + give({ meds: 2, water: 4 }), 2); } },
      { label: 'Sell it to the Ash Walkers', note: 'They pay in bullets', disabled: gone('wolves'), fn: () => { changeRep('wolves', 10); karma(-1); log('Sold the mall\'s generator fuse to the Ash Walkers.'); toast('+' + give({ ammo: 15 }), 2); } }
    ]
  },
  fort: {
    giver: { name: 'Sgt. Mike Okoye', shirt: 0x5d6b47, outfit: 'vest', build: 'm', headwear: 'helmet', hatColor: 0x3d4630, dx: -6, dz: 14, weapon: 'rifle' },
    hello: `"Hold it. ...Sergeant Okoye, the Great Air Plant. What's left of it. The riot squad turned during the evacuation and they still guard the armoury. Take down four of them and the armoury is open."`,
    mission: { title: 'Dead man\'s switch', desc: 'Kill 4 riot zombies for Sgt. Okoye so the armoury at the Great Air Plant can be opened.', type: 'kill', kind: 'armored', count: 4, reward: { ammo: 15 }, xp: 220 },
    after: `Okoye punches in the code and the armoury door hisses open. <i>"Rifles, armour, ammo. Too much for one person. Greyhaven has kids to protect. The Ash Walkers will take it by force sooner or later. Who gets it?"</i>`,
    choices: () => [
      { label: 'Arm Greyhaven', note: 'Haven can defend itself', disabled: gone('haven'), fn: () => { changeRep('haven', 20); changeRep('wolves', -10); karma(1); log('Gave the Great Air Plant\'s armoury to Greyhaven.'); toast('+' + give({ ammo: 10, meds: 1 }), 2); } },
      { label: 'Hand it to the Ash Walkers', note: 'They\'ll owe you', disabled: gone('wolves'), fn: () => { changeRep('wolves', 20); changeRep('haven', -10); log('Handed the Great Air Plant\'s armoury to the Ash Walkers.'); toast('+' + give({ ammo: 30 }), 2); } },
      { label: 'Keep it', note: 'Military armour for you', fn: () => { karma(-1); own('ownedArmor', 'military'); log('Kept the Great Air Plant\'s armoury.'); toast('+ Military armour, ' + give({ ammo: 20 }), 2.5); } }
    ]
  }
};

const live = {};   // place → NPC (only this session)
function talk(id) {
  const q = QUESTS[id], s = st(id), n = live[id];
  if (s.stage === 0) return showChoice(q.giver.name, q.hello, [
    { label: 'I\'ll do it', fn: () => { s.stage = 1; G.missions.start({ ...q.mission, place: id, giver: q.giver.name }); G.emit?.('placeQuest', id); } },
    { label: 'Not now' }]);
  if (s.stage === 1) return showChoice(q.giver.name, `"${q.mission.desc}"`, [{ label: 'On it' }]);
  if (s.stage === 2) return decide(id);
  showChoice(q.giver.name, `"I won't forget what you did here."`, [{ label: 'Take care' }]);
  if (n) n.rot = Math.atan2(G.player.pos.x - n.pos.x, G.player.pos.z - n.pos.z);
}
function decide(id) {
  const q = QUESTS[id], s = st(id);
  s.stage = 2;
  showChoice(q.giver.name, q.after, q.choices().map(c => ({ ...c, fn: () => { s.stage = 3; s.choice = c.label; c.fn?.(); } })), { lock: true });
}

export const placesSystem = {
  init() {
    G.places = { QUESTS, talk, decide };
    G.on('missionDone', m => { if (m.place && QUESTS[m.place]) setTimeout(() => { G.lockModal = false; decide(m.place); }, 2400); });
  },
  update() {
    const P = G.player.pos;
    for (const id of Object.keys(QUESTS)) {
      const L = loc(id), g = QUESTS[id].giver, d = Math.hypot(P.x - L.x, P.z - L.z);
      if (d < L.r + 70 && !live[id]) {
        const n = spawnNPC({ name: g.name, role: 'escort', shirt: g.shirt, outfit: g.outfit, build: g.build, headwear: g.headwear, hat: undefined, hair: g.hair,
          x: L.x + g.dx, z: L.z + g.dz, weapon: g.weapon, hp: 400 });
        n.mode = 'idle'; n.questGiver = id; live[id] = n;
        n.inter = addInteractable({ getPos: () => n.pos, r: 2.6, enabled: () => n.alive, label: () => `Talk to ${g.name}${st(id).stage === 0 ? ' (quest)' : st(id).stage === 2 ? ' (decide)' : ''}`, action: () => talk(id) });
      }
    }
  }
};
