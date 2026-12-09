# Dead Ground — 3D Zombie Survival

An open-world zombie survival game that runs in the browser (PC and iPhone), built with Three.js.
Every decision changes where the story goes. Create your own faction, recruit survivors, explore.

**Play:** Dead Ground is moving to itch.io (page coming soon). To build the upload: `python3 tools/build-itch.py` → `dist/deadground-<version>-itch.zip`, uploaded as an HTML game played in the browser.

**Windows:** `python3 tools/build-windows.py` → `dist/DeadGround-<version>-windows.zip`. Unzip it and run `DeadGround.exe`; saves stay on the computer.

**Install on iPhone:** open the game in Safari → Share → **Add to Home Screen**. It runs full screen and works offline after the first load (where the host allows it). (On Android/desktop Chrome, use the **Install the app** button on the title screen.)

**Developers:** after adding or renaming game files, run `python3 tools-make-sw.py` so the offline cache includes them (the cache name follows the version in `js/state.js`). Before every push, run the automated playtest: `node tools/playtest.mjs` (instructions at the top of the file).

## Controls
| | PC | iPhone |
|---|---|---|
| Move | WASD | left thumb |
| Look | mouse (click to lock) | drag right side |
| Sprint | Shift | push stick to the edge |
| Jump / vault / climb | Space | Jump |
| Melee (light combo) | F / left click | big orange button |
| Heavy attack (light, light, heavy = special) | H / middle click | Heavy |
| Shoot | R / right click | SHOOT |
| Dodge roll | Ctrl | Roll |
| Block (perfect block staggers) | hold V | Block |
| Use / search | E | hand button (lights up when there is something to use) |
| Backpack | I | hub |
| Map | M | hub |
| Your faction | Q | hub |
| Follow / hold position | G | hub |
| Journal (goals + your decisions) | J | hub |
| Hub (backpack, crafting, build, map, missions, faction, skills, journal, save & settings) | Tab | grid button (top right) |
| Pause / save / load | P | hub → Save & settings |
| Build mode (Z category, 1-7 pick, T rotate, F place, X remove) | B | hub |
| Crafting | C | hub |
| Skills | K | hub |
| Missions | O | hub |
| Drive: get in/out · gas/brake · steer · horn | E · W/S · A/D · F | USE · stick · HIT |

## Build log
Full development notes for each version: [DEVLOG.md](DEVLOG.md)

- **v0.1** — 3D open world (1 km²), third-person character, camera, PC + touch controls
- **v0.2** — zombies (walker, runner, brute), melee + guns, health/food/water/stamina, day–night cycle (night = more, faster zombies), flashlight, death screen
- **v0.3** — 10 places to explore (town, gas station, farm, hospital, military fort, mall, lab, 3 faction camps), walk-in buildings, lootable crates that refill, backpack (eat/drink/heal), map with discovery, hordes guarding dangerous places
- **v0.4** — factions: create your own (name, colour, belief), recruit survivors who follow and fight, claim a base (safe zone, daily food/water from guards, sleep), 3 rival factions (Riverside Haven, Iron Wolves, Order of the Signal) with leaders, guards, trading, reputation and alliances; hostile factions attack you
- **v0.5** — branching story: 9 decision events (the radio, Dr. Okafor, the armory, the faction war, the Signal, Helix Lab, the cure, raids, sieges), faction side-jobs, karma, journal, and 5 endings (The Cure, Warlord, A New Dawn, The Signal's Choir, Lone Survivor)
- **v0.6** — saving: autosave on the device every 30 s, plus Save/Load to GitHub (`saves/<slot>.json` in this repo, one commit per save), title screen Continue / Load, pause menu
- **v0.7** — anime cel-shaded graphics: toon shading, ink outlines (post-process), painted sky with sun, puffy clouds and stars, sunrise/sunset colours and blue anime nights, lakes with foam and glints (you can swim), round and pine trees, grass and flowers, brighter buildings
- **v0.8** — anime characters: big heads with anime eyes and shine, 5 hairstyles, scarves, backpacks, sneakers, faction bandanas; zombies with glowing red eyes, torn sleeves, blood stains and a lurching walk (4 looks per type); new weapon models; blood bursts, impact stars, camera shake; melee soft lock-on
- **v0.9** — anime menus & HUD: comic-style title screen, slanted HP/food/water/stamina bars with damage trail, portrait with health ring, clock with sun/moon, rotating minimap (zombies, people, lakes), painted world map, cinematic place/day banners, visual-novel dialog boxes (number keys pick choices), backpack item cards, floating damage numbers, restyled touch buttons
- **v0.10** — sound & atmosphere: live-synthesised music (calm pads by day, darker at night, drums kick in when zombies chase you), swings, hits, gunshots, footsteps (splashes in water), zombie groans from the left/right, pickups, rain, wind, thunder, night crickets; weather (clear, cloudy, rain, storm with lightning, fog) that changes over time — rain and fog make zombies see less; fireflies on clear nights; music/sound toggles in the pause menu
- **v0.11** — base building: walls (snap together), doors, spike traps, campfires (light + healing), beds (sleep), workbench (craft ammo, meds, machete, pistol, rifle), storage boxes; zombies claw through walls and doors, so defend and rebuild; everything you build is saved (and to GitHub)
- **v0.12** — vehicles: 8 cars and pickup trucks around the map, arcade driving with suspension tilt and headlights, engine sound, fuel (fuel cans + the gas station pump), crash damage, wrecks you can repair with scrap, run over zombies; vehicle position, fuel and damage are saved
- **v0.13** — crafting tiers: gather wood (trees), stone/metal (rocks), berries & herbs (bushes), lake water; new materials (cloth, leather, metal, bone, rope…); crafting menu with Workbench / Campfire / Forge stations; tier 1–3 weapons (bone spear, crossbow + bolts, machete, fire axe, pistol, shotgun, rifle, katana), armour (leather 15%, riot 30%, military 45%), bandages, herbal remedies, medkits, cooking (meat, stews, boiled water); equip gear in the backpack
- **v0.14** — hunting: deer and rabbits (run away), boars (charge), wolf packs (hunt at night); butcher bodies for raw meat, hide and bone; new builds: snare (catches rabbits overnight), hunting stand (climb up — zombies can't reach you), tanning rack (hide → leather), smokehouse (jerky)
- **v0.15** — more base buildings, sorted into Defense / Survival / Crafting / Hunting: stone walls, metal gates, barricades, watchtower (climb up, zombies can't reach), torch posts, garden plots (plant seeds → vegetables in 2 days), rain collectors (daily water, more when it rains)
- **v0.16** — explorable buildings: Pine Hollow houses now have rooms and furniture to search (beds, fridges, shelves, sofas); three new two-storey places with real stairs — Kessler County Police (lockers with guns and riot gear), Hillside Apartments, Pine Valley School; upper floors and roofs hide while you're inside
- **v0.17** — new zombies: screamers (call the horde), exploders (blow up when close or killed), armoured riot zombies (only heavy hits get through), crawlers; bosses with health bars: The Colonel at Fort Kessler (charges, ground slams, calls soldiers) and Patient Zero at Helix Lab (teleports, spits acid, calls runners) — big rewards, and killing Patient Zero weakens every zombie
- **v0.18** — character creator (name, skin, hairstyle and colour, jacket, trousers, live 3D preview) with 5 backgrounds (Fighter, Scavenger, Medic, Hunter, Mechanic) that give a starting kit and bonus; XP and levels (+5 max health each) from kills, bosses, hunting, gathering, crafting, building, exploring; skill tree with 6 skills in Combat / Survival / Crafting
- **v0.19** — missions: 3-part story chains from each faction leader (Haven: medicine run → rescue the lost scout → defend the Haven; Iron Wolves: fuel → riot zombies → take Fort Kessler; Order: screamers → the old radio → Patient Zero), side missions from survivors (clear hordes, hunt, deliver, rescue + escort a friend who then joins you), tracked mission with a gold beacon, minimap star and HUD tracker; story chapters (Outbreak → Factions at War → The Source → The Last Signal) and 2 new endings (Evacuation, The New World)
- **v0.20** — polish: parked cars are solid; settings menu (graphics Auto/Low/Medium/High — Auto lowers quality by itself if it runs slowly; ink outlines on/off; look sensitivity; invert look; FPS counter; tutorial on/off); step-by-step tips for new players
- **v0.21** — UI/UX redesign, clean modern style: minimal HUD (health ring around your portrait, small food/water/stamina rings, stamina hides when full), one Hub for every menu (backpack, crafting, build, map, missions, faction, skills, journal, save & settings), story choices as a bottom sheet, iPhone thumb cluster with a big attack button and a Use button that lights up when something is nearby, new title screen, Rubik font
- **v0.22** — install as an app: home-screen icon, full-screen app mode, works offline (service worker caches the whole game), "Install the app" button (Chrome prompt, or iPhone Add to Home Screen steps), update notice when a new version is ready
- **v0.23** — bigger world (1 km² → 3.2 km²): Kessler City in the east (road grid, towers, more zombies, the best loot, downtown department store, gun shop, offices), the Frozen North (snowy peaks, falling snow, frozen zombies, ski lodge, radar station, and the cold — keep warm with armour, a fire or a car), the Drowned Marsh in the south-west (flooded bog, thick fog, drowned zombies, bayou shacks, old mill); 7 new places, 5 more vehicles, region banners, warmth ring, camera stops at tall walls
- **v0.24** — view adapted per device: PC over-the-shoulder camera with mouse-wheel zoom, phone (sideways) wider view, closer camera and a smaller HUD, tablet in between, ultra-wide fix, "turn your phone sideways" screen, keyboard keys shown in the hub on PC; vehicles: you can't be hurt inside a car — every hit damages the car instead (if it breaks you climb out unhurt), crashes only damage the car, and the car you drive is solid so zombies surround it and claw at it
- **v0.25** — NPCs protect themselves: survivors run from zombies toward a safe camp (and swing back if cornered), everyone dodges some hits and flinches when struck, fighters hit and step back, shooters keep their distance, badly hurt or outnumbered people retreat (your members back to you), they bandage up in a fight and heal when it's quiet, and they also react to attacking wolves and boars
- **v0.26** — smarter zombies: they walk around walls, houses, trees and cars instead of getting stuck; spread out to surround you; one that spots you wakes the pack around it; noise (gunshots, fights) draws them to where it came from; they go to the last place they saw you and search around; runners lunge the last few metres; they claw at the car you're in
- **v0.27** — combat feel: dodge roll with invincibility frames, block (hits from the front mostly stopped; a perfect block staggers the attacker), 3-hit melee combos, zombies stagger when hit (big ones only from heavy hits), hit-stop on heavy hits and kills, aim assist for guns (stronger on touch) and a crosshair that turns red when a shot would land
- **v0.28** — performance for the bigger world: trees, grass, rocks and bushes split into map tiles that are only drawn near you (≈88% fewer triangles), lower-poly leaves, water only drawn where there is water, every place's walls/props/furniture merged into one mesh and hidden when far away, clouds baked into one mesh, far zombies think less often and aren't drawn past the fog, only nearby zombies cast shadows, far vehicles hidden (≈40% fewer draw calls)
- **v0.29** — lifelike animation: characters now have knees and elbows; a real walk/run cycle (knees bend on the swing, hips bob and sway, shoulders counter-rotate, arms swing with bent elbows, forward lean when sprinting, lean into turns), idle breathing, weight shifting and glancing around, weapon-specific attacks with wind-up, strike and follow-through (punches alternate, spear thrusts, katana/machete slashes, bat/axe two-handed swings), two-handed rifle/shotgun/crossbow aiming and one-handed pistol, guard pose, tucked dodge roll, hit flinch, swimming strokes; zombies shamble with a stiff dragging leg, lolling head and reaching arms
- **v0.30** — living world and real defences: trees and grass sway in the wind (harder in storms), flags wave over camps and your base, the mill wheel turns, the radar dish sweeps, smoke rises from camps and the ski lodge; every house and building door can be boarded up (3 wood) — zombies must claw through the planks, which splinter as they break, and you can repair or remove them; faction camps now have solid post walls, a gate that closes when zombies come or at night and opens for friends, watchtowers with armed lookouts who shoot zombies (and you, if the faction is hostile), spike traps, torches at night, an alarm bell, guards who patrol the walls and rally to the gate, and a gate that can be broken and gets repaired
- **v0.30.1** — playtest fix: loading a save that has a claimed base no longer crashes on start (the base flag was built before the flag system was ready)
- **v0.31** — survivors are people: each has a name, a personality (brave / cautious / hot-headed in a fight; kind / greedy / cheerful / grim / quiet at heart), a skill (medic, mechanic, hunter, cook, builder, scout), something they love and something they hate. Build a bond (Stranger → Acquaintance → Friend → Trusted → Loyal) by talking every day, giving gifts and helping; three personal quests each; help build their camp in four stages (shelter, fire & stash, wall — a safe place, workshop & garden — trading); recruit Friends, who fight by their personality, make things every day with their skill (for you, your base stockpile or their camp), speak up in the field, patch you up if they're medics, approve or disapprove of what you do — and leave if the bond breaks. New People screen (L)
- **v0.32** — cinematic conversations: talking to a survivor, a member or a faction leader cuts to a film shot (letterbox bars, HUD hidden, over-the-shoulder camera on the speaker that slowly pushes in, the two of you facing each other, the speaker's head moving as they talk); story moments get a slow orbit while a narrator reads. Voice acting system: every dialogue line can have a recorded voice (ElevenLabs) — 10 survivor voices by personality, the three faction leaders and a narrator; barks are quieter with distance. Settings: Voices on/off, Cinematic conversations on/off
- **v0.33** — the voices are in: 244 recorded lines (ElevenLabs) — 10 survivor voices (a woman and a man for each personality), Mara, Kane and Brother Elias, and a narrator for the story moments. Clips are cut from one take per actor and checked against a word-timed transcript
- **v0.34** — playtest fixes: the camera no longer clips through house roofs and walls; zombies and people between the camera and you turn see-through; cars stop at deep water and parked cars are pulled out of lakes. Full notes in DEVLOG.md
- **v0.35** — survivor stories: quarrels in your crew, a bitten stranger knocking at night, Wolves shaking down a camp you built, graves for the fallen, keepsakes from Loyal friends; two new endings (Found Family, Nobody Left)
- **v0.36** — horde nights every 4th night from day 4 (three growing waves on your base; guards and defences hold it if you're away); supply runs: send a member out for loot from their skill, with some risk
- **v0.37** — your crew keep their own clothes with your colours as a bandana; blood moon on horde nights; name tags over people you've met; fixes: a crash when the story wipes out a faction, and dialogue choices that could fire twice
- **v0.38** — Fortnite-style movement: jump (Space / JUMP), vault low obstacles, climb onto cars and crates, stand on things, smoother collision that no longer gets stuck in corners; softer toon shading and thinner outlines; roll moved to Ctrl
- **v0.39** — brand-new original characters with normal proportions: rounded bodies, hands with fingers, sneakers; faces that blink, talk and frown; outfits (jacket, hoodie, vest, tee, coat), caps, beanies, helmets, more hairstyles; zombies in torn clothes; new creator options (body, outfit, headwear, shoes)
- **v0.40** — characters pass 2: one smooth sculpted head, new eyes with coloured irises and lash lines, nose, lips and ears; deeper chest, real shoulders, fuller legs; baked soft shading and clothing details; relaxed natural standing pose instead of a mannequin stance
- **v0.41** — smoother animation: every pose blends into the next, lean when speeding up or stopping, head leads turns, jump stretches, tucks and reaches through the arc, softer landings; fixed arm directions in aiming, jumping and climbing poses
- **v0.42** — world & graphics: dense swaying grass around you, sculpted trees, mossy rocks; time-of-day colour grade, sharper shadows, softer flashlight; houses with windows, pitched roofs and chimneys, detailed wrecked cars, street lamps, power lines and picket fences; dust puffs, blood pools, scorch marks, campfires, rain splashes
- **v0.44** — new menus: one frame for every menu with your level and XP, weapon cards with stat bars and tiers, recipe cards that show what's missing; menu keys open, switch and close tabs, Escape closes pause; bigger hospital horde
- **v0.43** — combat: light combos with finishers, heavy attacks (HEAVY button / H), weapon move sets, specials (light-light-heavy), shove, plunge, roll counter, slow-motion finishers; zombies telegraph attacks, grab you (mash to escape), runners dodge, brutes charge, armoured zombies block with shields
- **v0.46** — four difficulty levels (Story, Normal, Hard, Nightmare) with death penalties (get back up, last save, lose half your supplies, permadeath); phones: ground split into tiles (22% fewer triangles), closer shadows, floating joystick with a dead zone, no more stuck buttons, bigger text and rings
- **v0.47** — spitter zombie; reworked screamer, riot and crawler; sledgehammer and workbench upgrades; better shotgun, crossbow and spear; Blackwater Prison and Harvest Hollow; walk-in mall and fort HQ; four place quests; Chapter 5 with two new endings; buildings, NPCs and 3D animals redone; minimap fixed; Windows app; gameplay play-test of every mechanic
- **v0.48** — animated animals (deer, stag, wolf, fox: walk, gallop, graze, attack, die), easier hunting with attack warnings; solid furniture, fences, mailboxes and bins for you, zombies and animals; NPCs stroll, work and sit on sofas, beds and camp benches; smoother walk and harder-hitting light attacks; buildings with big damage instead of clutter, detailed and burnt-out cars; supply drops and crow flocks
- **v0.49** — survivor rescues and roaming hordes on the minimap; a five-step guided start for new games; weapon hit sounds, blood on walls and limbs that come off; footsteps that match the ground, lurking-danger music and a heartbeat; closer camera indoors, furnished upper floors with solid furniture; tents and camp life at the camps, guards on patrol; Auto quality now really lowers on slow phones; Windows app with an icon and a smaller zip
- **v0.50** — anime "manga panel" UI (paper panels, ink borders, slanted buttons, new fonts that work offline); HUD bars with icons and a health number; crafting says what's missing; HUD size, left-handed controls and screen-shake settings; whole-body attack animations with crescent slash trails, a leap strike and executions; anime faces and hair; a 1:45 trailer
- **v0.45** — difficulty levels (Easy / Normal / Hard: damage, zombie health and numbers, hunger and thirst, loot, horde nights; pick it in the creator, change it in Settings), story choices fit a sideways phone with a "More choices" tag when needed, controls help fixed (Space jump, Ctrl roll, H heavy, Tab hub), itch.io build script, automated playtest

## Saving to GitHub
1. Create a fine-grained token: github.com → Settings → Developer settings → Personal access tokens → Fine-grained tokens → *Generate new token*.
   - Repository access: **Only select repositories** → this repo
   - Permissions → Repository → **Contents: Read and write**
2. In the game: title screen → **GitHub storage** (or pause → GitHub settings). Owner and repo fill in automatically on GitHub Pages; paste the token.
3. Pause → **Save to GitHub**. Each save is a commit to `saves/<slot>.json` — your full world, faction, members and decisions.

The token is kept only in that browser's local storage and is only sent to `api.github.com`.

## How decisions change the game
Every story choice sets flags, shifts faction reputation, can wipe out or arm whole factions, changes zombie strength/numbers, and unlocks different endings. Your journal (J) records every decision.
