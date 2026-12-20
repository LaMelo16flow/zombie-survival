# Status

Read this first. Last updated: 2026-12-20.

## Now

- THE LAST BREATH: branch `the-last-breath`, stage 1 of the game plan is done (2026-12-20)
- Dead Ground: branch `main`, version 0.51, 2026-12-10

## Done on THE LAST BREATH

- Isometric camera and muted look
- Air system removed
- Moodles, injuries and the incurable infection
- Containers, weight, skill books, noise, sneaking, decay, water and power going off
- The Ashford County story, with radio, TV, notes and a trail to follow
- Hotbar and building placement in the isometric view
- Stage 1, a clean base: new title screen, creator fixed, old story texts removed, `docs/STORY.md` and `README.md` rewritten
- Tests that pass: `tools/playtest.mjs`, `tools/storytest.mjs` (new) and `tools/mechanics.mjs`. Run `mechanics` in parts, for example `node tools/mechanics.mjs URL craft,guns`: all of it takes about 20 minutes without a graphics card

- 2026-12-20: plan for chapters 5–6 and beyond written in `docs/STORY.md` (4c), from Melo's bible. Nothing coded yet, no tests run
- 2026-12-20: plan for chapters 5 to 8, from Melo's bible, in `docs/CHAPTERS-PLAN.md`. Approved by Melo, nothing coded

## Next

- Owner's choice first: the chapters plan uses air and factions, the game now has neither. Rewrite the plan for Ashford, or go back to the earlier story?
- Melo's calls if that plan is used: does Blackmoor replace Greyhaven as home? the player's backstory, who the Warning Voice is
- Stage 2, the first day: the first 20 minutes teach by doing, clear first goals, fair early fights
- Stage 3: horde nights still need a faction base, so they never happen now
- Owner: try the new preview on a real PC. Only low graphics was tested
- Owner's choices: special zombies or mostly normal ones, the ending, voices or text only
- The owner wanted THE LAST BREATH in its own new repository, `the-last-breath`. It was not found on 2026-12-19, so the work is still in this branch
- Build chapter 5 (Blackmoor Works, a home of your own) from STORY.md 4c, then chapter 6 (the War of the Breath)
- Melo's calls needed: does Blackmoor replace Greyhaven as home? the player's backstory, who the Warning Voice is

## History

| Date | Change |
|---|---|
| 2026-12-20 | Stage 1 of the game plan: title, creator, texts, documents and tests for Ashford |
| 2026-12-20 | Planned chapters 5 to 8 (notes only, no code change) |
| 2026-12-19 | Added `CLAUDE.md` and this file |
| 2026-12-20 | Planned chapters 5–6 and beyond in `docs/STORY.md` (notes only, no code change) |
