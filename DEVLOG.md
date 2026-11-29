# Dead Ground — dev log

How the game is built, one version at a time. Each entry says what changed, why, how it was tested, and what is still open.
The README keeps the one-line version list; this file is the full story.

Every round follows the same loop: **playtest → pick the biggest problems → change → test in the browser → write this entry → push.**

---

## v0.34 — Playtest fixes: camera, roofs, cars and water

**Playtest findings** (from filming the trailers)
- In fights next to a house, the bottom half of the screen turned into a flat green wall.
- One car spawned in the lake by Pine Hollow; cars could drive slowly into deep water and float there.
- Big zombies standing between the camera and you could hide what was happening.

**Investigation**
- I first thought the green wall was a brute zombie in front of the lens. A ray cast from the camera showed it was the **roof of a house**: the camera sat just above the roof slab and looked down through it at you. Ordinary houses never told the camera how tall they were, so the "don't go through buildings" check ignored them.

**Changes**
- **Camera vs houses:** house walls now carry their height, and every roof is registered as a *slab* that only the camera treats as solid (people and zombies still walk underneath and through doors). The camera pulls in instead of clipping through walls and roofs.
- **See-through characters:** any zombie or person standing between the camera and you turns see-through (22 % opacity, no shadow) until they move out of the way.
- **Deep water stops cars:** the front of the car checks the depth ahead; deep water stops it at the shore with a "Too deep to drive through" message. Shallow water still slows you down, and a car that is already in water can always drive *out*.
- **Cars are pulled out of lakes:** any parked car found in water (a bad spawn or an old save) is moved to the nearest dry ground when the game loads.

**Tested** (headless Chrome, scripted)
- Fight next to the Pine Hollow house with a brute between camera and player: the view is clear, the brute is see-through.
- Drove the lake car forward for 8 s: it now starts on dry land, stops at the shoreline (ground 4.6, water level 5) and shows the message.
- No console errors.

**Known issues / next**
- Interiors of two-storey buildings use their own colliders; the camera inside them was not re-tested this round.

---

## Earlier versions (summary)

| Version | What it added |
|---|---|
| v0.1–v0.3 | 3D open world, third-person controls (PC + touch), zombies, combat, survival stats, day/night, 10 places to explore |
| v0.4–v0.6 | Factions (create your own, recruit, claim a base), the branching story (9 decision events, endings), saving to the device and to GitHub |
| v0.7–v0.10 | Anime cel-shaded look, anime characters, comic-style menus, synthesised music and sound |
| v0.11–v0.17 | Base building, vehicles, crafting tiers, hunting, more buildings, explorable interiors, new zombie types |
| v0.18–v0.22 | Character creator, missions, polish & settings, the clean modern UI redesign, install as an app (offline) |
| v0.23–v0.29 | Bigger world (3.2 km²) with Kessler City, per-device camera, NPCs that protect themselves, smarter zombies, combat feel, performance, lifelike animation |
| v0.30 | Living world (wind, flags, smoke, mill, radar), door barricades, real faction camp defences (gates, watchtowers, sentries, traps) |
| v0.30.1 | Fix: loading a save with a claimed base crashed |
| v0.31 | Survivors are people: personalities, bonds, their own camps, personal quests, recruits with skills, witnesses who judge your choices |
| v0.32 | Cinematic conversations (letterbox, over-the-shoulder camera) and the voice system |
| v0.33 | 244 recorded voice lines (ElevenLabs): 10 survivor voices, the three leaders, a narrator |
