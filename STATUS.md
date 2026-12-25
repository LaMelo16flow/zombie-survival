# Status

Read this first. Last updated: 2026-12-25.

## Now

- THE LAST BREATH: branch `the-last-breath`, stages 1 to 3 of the game plan are done (2026-12-20)
- Dead Ground: branch `main`, version 0.51, 2026-12-10

## Done on THE LAST BREATH

- Creations from My workplace: `models/workplace/` list and places, read by `js/creations.js`, no code needed to add one (the list is empty). "Try it" starts the game beside one
- Isometric camera and muted look
- Air system removed
- Moodles, injuries and the incurable infection
- Containers, weight, skill books, noise, sneaking, decay, water and power going off
- The Ashford County story, with radio, TV, notes and a trail to follow
- Hotbar and building placement in the isometric view
- Stage 1, a clean base: new title screen, creator fixed, old story texts removed, `docs/STORY.md` and `README.md` rewritten
- Stage 2, the first day: six goals that teach by doing, only slow zombies until your first fight, tips rewritten for the isometric game
- Stage 3, horde nights at your home: the house where you last slept, boards count, no sleeping through it
- Chapter 6, the fence: a fence round the town, gates on every road (cut, seal or leave), the gap, the Army band recording, the Route 4 choice (`js/fence.js`). Crowds drawn by noise with a count on screen (`js/migration.js`)
- Chapter 5, the courthouse: starts when the water goes off, 7 goals, hand pump, generator, the Open / Closed / Trading / Alone choice (`js/chapter5.js`, building in `js/town.js`)
- Tests that pass: `tools/playtest.mjs`, `tools/storytest.mjs` (new) and `tools/mechanics.mjs`. Run `mechanics` in parts, for example `node tools/mechanics.mjs URL craft,guns`: all of it takes about 20 minutes without a graphics card

- 2026-12-20: plan for chapters 5–6 and beyond written in `docs/STORY.md` (4c), from Melo's bible. Nothing coded yet, no tests run
- 2026-12-20: plan for chapters 5 to 8, from Melo's bible, in `docs/CHAPTERS-PLAN.md`. Approved by Melo, nothing coded
- 2026-12-20: chapters plan rewritten for Ashford (no air, no factions, no Greyhaven/Blackmoor): courthouse or farm, the fence, no rescue. Notes only, no code change

## Next

- Owner: try the new preview on a real PC. Only low graphics was tested
- Owner's choices: special zombies or mostly normal ones, the ending, voices or text only
- No separate repository: the owner chose on 2026-12-20 to keep THE LAST BREATH on this branch
- Next: chapter 7 (the ones who remember), from `docs/CHAPTERS-PLAN.md`

## History

| Date | Change |
|---|---|
| 2026-12-25 | Creations from My workplace: things, friends and enemies at 14 places, with Try it |
| 2026-12-20 | Chapter 6: the fence round the town, gates, the gap, the Route 4 choice; crowds drawn by noise |
| 2026-12-20 | Chapter 5: the courthouse, from the water going off to the Open / Closed / Trading / Alone choice |
| 2026-12-20 | Stages 2 and 3: the first day, horde nights at your home, beds in town; chapter 5 = the courthouse |
| 2026-12-20 | Stage 1 of the game plan: title, creator, texts, documents and tests for Ashford |
| 2026-12-20 | Planned chapters 5 to 8 (notes only, no code change) |
| 2026-12-20 | Chapters 5 to 8 plan rewritten for Ashford (notes only, no code change) |
| 2026-12-19 | Added `CLAUDE.md` and this file |
| 2026-12-20 | Planned chapters 5–6 and beyond in `docs/STORY.md` (notes only, no code change) |
