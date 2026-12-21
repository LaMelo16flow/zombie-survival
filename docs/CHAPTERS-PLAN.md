# Plan for chapters 5 to 8 (Ashford)

Rewritten 2026-12-20 for the Ashford story, by the owner's call (a): no air system, no factions, Ashford County
instead of Greyhaven and Blackmoor. The old plan (air, filters, the Burned, the factions) was section 4c of
`docs/STORY.md`; it lives in the git history: `git show dd3192c:docs/CHAPTERS-PLAN.md`.

Rules from `docs/STORY.md` still bind: realistic people, no quest giver, the story comes by radio, TV and notes,
a bite always infects, text only for character lines, and the game opens with "Nobody came for Ashford."

## Where the chapters start

Chapters 1 to 4 are the game now: the house, the first days, the notes around town, and the optional trail to
St. Agnes, the Glasshouse and Camp Rourke (`docs/STORY.md`). Chapter 5 picks up when that trail is finished, or when
the player decides to stop following it. Nothing here is coded yet.

### Chapter 5 — A Home of Your Own

- **Why the player moves:** the water stops on a day between 7 and 14 and the power between 10 and 20. What is left in
  the house, and the house itself, do not last. The house is not a home, it is a place you were in.
- **Built 2026-12-20** (`js/chapter5.js`): starts when the water goes off; the old house stays and keeps what you left.
- **The place:** Melo chose **the county courthouse** (2026-12-20). The two ideas were:
  - *The county courthouse* on the town square: heavy doors, a jail, a records room full of the trail, and a roof you
    can see the whole town from.
  - *A farm outside the fence* on the Route 4 road: a well, a barn, fuel for the generator, and a long, quiet road
    nobody walks any more.
- **The first week:** clear it, put up doors and boards, find water and fuel, learn what the neighbours left.
- **What kind of place it becomes** — one choice at the end, remembered by everything after it:
  - *Open:* you leave the door open and the light on. Strangers come, and so do the dead.
  - *Closed:* boards, silence, no light after dark. Safer, and nobody else is alive behind it with you.
  - *Trading:* you keep the radio on and answer. You learn where the town keeps things, and who is still out there.
  - *Alone:* no rules but yours, the shortest supplies, and the most quiet.
- **The wanderers:** a few people move through Ashford on their own, as `docs/STORY.md` says. They knock, they take,
  they argue, they leave, they die or turn. Nobody joins a camp and nobody follows you because you asked.
- **Open (Melo):** which place, and whether the house stays reachable after you move.

### Chapter 6 — The Fence

- **Built 2026-12-20** (`js/fence.js`, `js/migration.js`): the fence runs round the town; only a recording answers on the Army band.
- **The trigger:** the Army pulls back to Camp Rourke on day 7 and the quarantine fence is left with nobody on it.
  The radio says the fence is the safe side; the world does not agree. Private Danny Coates' note and the truck
  driver's log (`js/ashford-text.js`) already point here.
- **The player's part, all of it optional and all of it yours:**
  - Go through the gap in the fence and see what is outside the town
  - Cut the fence away from your home, so nothing walks in on the road
  - Keep it whole, and let whoever is left on the other side believe it still works
  - Radio out on the Army band and find who answers
- **The migration:** every loud thing pulls the dead, and the helicopter on days 4 to 7 is the worst of them. A big
  fight, a fired shot, a burning barrel: the game shows the count coming, so the player can see it.
- **Endings of the chapter:** the road out is open, or the road out is closed and you stay. Both are allowed.

### Chapter 7 — The Ones Who Remember

- The last documents of the trail, if the player stopped short: the Glasshouse records, Phil's notebook, the transfer
  sheet for the three patients taken from St. Agnes on June 29.
- Two names go round the town and mean nothing yet: Project EDEN, and the Warning Voice that repeats one name.
- A survivor met in Chapter 5 or 6 can carry a piece of this in their bag, or in their head.

### Chapter 8 — The Last of Ashford

- Nothing is found. No plant, no city, no rescue: `docs/STORY.md` is clear that nobody came for Ashford.
- The chapter is the sum of the choices: who lived in your home, whether the fence stands, what you left on the radio,
  what you know about where it started.
- The ending is the one line the game already opens with, earned rather than told: how long you lasted, and what you
  gave up to get there.

## Rules kept for every chapter

- No character is needed to go on: if a wanderer dies, turns or leaves, the story finds another way
- Missions the player ignores resolve on their own (already true for the Missing Convoy)
- The world moves without the player: water, power, decay and the horde all keep their own clocks
- Text only for character lines; no voice recording yet

## Open (for Melo)

- Mostly normal zombies, or keep the special ones (spitters, exploders, screamers, brutes)?
- Is "no rescue" the final ending?
- Recorded voices for TV and radio, or text only?
