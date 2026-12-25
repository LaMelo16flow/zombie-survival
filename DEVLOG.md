# Dead Ground — dev log

How the game is built, one version at a time. Each entry says what changed, why, how it was tested, and what is still open.
The README keeps the one-line version list; this file is the full story.

Every round follows the same loop: **playtest → pick the biggest problems → change → test in the browser → write this entry → push.**

---

## Creations from My workplace (2026-12-25)

**Why:** the owner makes pictures and 3D models in My workplace and wants them in the game without anyone writing code.

**Changed**
- `js/creations.js` reads `models/workplace/list.json` (what is in the game) and `places.json` (14 places in Ashford County). Kinds: thing (solid), friend (walks about, runs when hurt), enemy (hunts you). The list is empty for now.
- Moving creations use the animal system (`addMadeKind` in `js/animals.js`): zombies, hits and damage already work with it. Nothing to butcher; a killed one comes back later.
- "Try it": when `window.__try = { name }` is set, a new game starts beside that creation and nothing else hostile from the list appears.
- `js/install.js` no longer stops the game in a locked frame. The Windows build includes `models/`.

**Tested:** a chest, a stag and a hound in the park and a box at home, on a PC screen and in a locked phone-size frame; `playtest.mjs` and `storytest.mjs` pass. Not tested on a real phone or PC.

---

## Chapter 6 — The Fence, and crowds that come for noise (2026-12-20)

**Why:** the story talked about the quarantine fence, but there wasn't one, and loud things didn't really cost you anything.

**Changed**
- **The quarantine fence** runs around the town of Ashford, 262 m out from the centre. The farms, Camp Rourke and everything else in the county are outside it (Melo's choice).
- **Gates:** there's a gate on every road through the fence. Each one is chained shut, but its side door hangs open, so you can walk through and a car can't.
- **Choices at every gate:** cut the chain (cars and crowds get through), seal it with 2 wood or 2 scrap (nothing gets through), or leave it.
- **The gap:** a torn stretch on the east side.
- **Chapter 6** starts after the courthouse choice, or on day 16. It has three goals:
  1. See the Route 4 checkpoint.
  2. Radio out on the Army band. Only a recording answers (Melo's choice).
  3. Decide the Route 4 gate: the road out is open, it's closed, or the fence stays whole.
- The first time you step outside the fence, the game tells you.
- **Crowds:** loud noises build up where they happen. That means gunshots, breaking glass, the generator and the helicopter, but not footsteps. Past a line, a crowd of the dead (10 to 40, growing with the days) forms 110 to 150 m away and walks there.
  - A count at the top of the screen shows how many are coming, from which way and how far.
  - At most one crowd a game day, from day 3. An open Route 4 gate brings them sooner. The fence holds them like anything else.
- Fixed: a zombie spotting you could throw an error when its alert sound was missing.

**Tests:** `playtest.mjs` and `storytest.mjs` pass. `mechanics.mjs` passes the move, drive, world and base parts. The drive check failed once and passed on three reruns. A browser test walked through the side door, was stopped by the fence, saw the gap, cut the Route 4 chain and called a crowd.

**Not tested:** driving a car all the way round the fence, or a crowd against a sealed gate played by hand.

---

## Chapter 5 — A Home of Your Own: the county courthouse (2026-12-20)

**Why:** once the water stops, the house can't keep you. Chapter 5 gives you somewhere to go, and a choice about what kind of place it becomes.

**Changed**
- **The Ashford County Courthouse** stands on Main Street, where a row of shops was. It has a courtroom with the judge's bench and pews, a jail with two cots, a break room and a records room. Out back there's a hand pump and a generator. Every other house and cupboard in town is where it was, so older saves still match.
- **It starts when the water goes off** (day 7 to 14). Bill from next door pushes a note into your house. Then seven goals, each with a marker:
  1. Read the note.
  2. Go to the courthouse.
  3. Clear it: six of them are inside.
  4. Board up 4 windows or doors.
  5. Try the hand pump.
  6. Sleep in a cell, which makes the courthouse home.
  7. Choose what kind of place it becomes.
- **The hand pump** gives water without the county water.
- **The generator** runs for a game day on each can of fuel. It lights the lamp over the door and is loud enough to draw zombies.
- Three notes in the records room tell you what the neighbours left behind.
- **The choice (Open, Closed, Trading or Alone)** can't be changed later:
  - *Open:* the lamp stays lit and draws them, horde nights are 25% bigger, and every 2 days strangers leave something in the box by the door.
  - *Closed:* horde nights are 25% smaller and every board counts double.
  - *Trading:* every day at noon a voice on the radio tells you about an untouched cupboard in town, with a marker.
  - *Alone:* horde nights are 40% smaller, the pump fails half the time, and cupboards hold less.
- Your old house stays as it was, with what you left in it. It just isn't home any more.

**Tests:** `playtest.mjs` and `storytest.mjs` pass. `mechanics.mjs` passes the base, night, loot and world parts. A browser test went from the water going off through every goal to the choice, and checked the radio tip's marker.

**Not tested:** playing it by hand from day 1 to the water going off, and a horde night at the courthouse.

---

## Stages 2 and 3 of the game plan — the first day, and horde nights at your house (2026-12-20)

**Why:** a new game dropped you in a house with no idea what to do, and the first zombies could be runners and specials. Horde nights still needed a faction base, so they never came.

**Changed**
- **The first day:** six small goals with a marker on the map: watch the news, find your bag in the wardrobe, find your bat, put down one zombie in the street, board up a window (the planks are in the house) and sleep in your bed.
- Until that first fight only slow zombies (walkers and a few crawlers) roam, and fewer of them. Runners are rarer on days 1 to 5, and screamers and armoured zombies wait until day 3.
- The tips are rewritten for the isometric game: aim with the mouse, sneak with N, Health on U, Board up, the journal. The old "move the mouse to look around" tip could never finish, and it blocked every tip after it.
- **Beds in town:** you can sleep in any bed. The house where you last slept is your home.
- **Horde nights at your home:** every 4th night from day 4, the horde comes to your house at 21:00. Boarded windows and doors count towards holding it. If they get in while you're away, half of what you left in the cupboards is gone. You can't sleep through a horde night, and the sky stays a normal night sky.
- Chapter 5 will be the county courthouse (Melo's choice). Not built yet.

**Tests:** `playtest.mjs` and `storytest.mjs` pass. `mechanics.mjs` passes the base, night, specials and world parts. A browser test walked the six goals, slept in a bed across town (it became home) and started a horde night there.

**Not tested:** the Windows app, a real graphics card, a full horde night played by hand.

---

## Stage 1 of the game plan — a clean base (2026-12-20)

**Why:** the game had moved to the Ashford story, but the tests, the title screen and many texts still belonged to the old story about failing air and factions.

**Changed**
- New title screen: a street in Ashford, taken in the game, with the new story in one line and only the PC keys.
- Character creator: the whole survivor is in the picture again. The isometric camera's long lens had cut off the head. The orange haze is gone too.
- On-screen texts: "the Burned" are now zombies. Text about air, mask filters and founding a faction is gone. Strangers no longer offer to join a faction you cannot found.
- The radio in the Civil Defence Shelter works again. It did nothing after the old story was removed.
- Fixed: opening Build on "Board up" raised an error every frame, so its preview never showed.
- `docs/STORY.md` and `README.md` are rewritten for Ashford.

**Tests**
- `tools/playtest.mjs` and `tools/mechanics.mjs` start the new game. Shooting, climbing and hunting checks use the isometric controls. Checks for factions, faction missions, the old quests and Chapter 5 are removed, because players cannot reach them.
- New `tools/storytest.mjs`: plays the Ashford story from the opening to the Army's last transmission, opens every menu and looks for words of the old story.

**Tested:** all three pass in a browser on low graphics. Not tested: the Windows app and a real graphics card.

**Still open:** horde nights still need a faction base, so they do not happen in a normal game (stage 3). `tools/autoplay.mjs` and `tools/bughunt.mjs` still play the old story. The old faction, quest and story files are still in the code.

---

## v0.51 — Realistic people, a real character creator, Project Zomboid survival

**Why:** Melo asked to make the characters better with Hugging Face, then said he didn't want anime-style characters: everyone should look realistic. Next he asked for a much better character creator, for arms that never go inside the body, and for a clean rig and real animation even after you change the body. The AI-made gear (hats, bags) looked wrong, so he dropped it. Last, he asked for features from Project Zomboid and picked seven: jobs, traits with points, clothing by slot, hair and beard styles, moodles, body injuries, and skills that level by use.

**Realistic people**
- Every person in the game is now a realistic 3D model: you, the survivors and the zombies. They come from Microsoft Rocketbox (MIT licence), a free library of 115 rigged people. The game ships 27 of them, plus four lighter zombie versions for hordes on phones.
- They move with real motion capture from the same library: idle, walk, run and sprint, and a shamble and lurch for zombies. Attacks, blocking, aiming, rolls, swimming and climbing still use the game's own animation on the upper body or the whole body, so combat works as before.
- The arms hang from the model's T-pose and are pushed out from the body by a width profile, so hands no longer go inside the hips or chest.
- Zombies are the same people with dead skin, dirty clothes and blood, made from Hugging Face textures (FLUX.1-schnell).
- Hugging Face also made the scar, dirt and beard textures.
- The old characters are still there: Settings → Characters → Classic (lighter), or `?classic` in the address.

**The character creator**
- A big 3D preview of your survivor. Drag to turn, scroll or pinch to zoom, frame the body or the face, and see them idle, walk, run or in a fighting pose.
- **Person:** pick from 27 people (filter women or men).
- **Clothes:** wear another person's top, trousers or skirt, shoes or hair, piece by piece.
- **Colours:** skin, hair, top, bottom and shoes, or "As made".
- **Body:** height, build, shoulders and head size. These change the model's shape directly, without stretching bones, so the rig stays clean and the animations still fit.
- **Face & marks:** stubble, short or full beard, a scar on the cheek or brow, and dirt.
- **Job, Traits and Name** (new game only).
- "Surprise me" picks a random look.
- A **wardrobe** you can build in camp (6 wood, 2 cloth, 1 scrap) opens the same creator to change your look later.
- On a sideways phone the tabs scroll in one row and the Start button stays on screen.

**Project Zomboid features**
- **Jobs:** Unemployed, Police, Firefighter, Nurse, Builder, Soldier, Chef, Hunter, Burglar, Athlete. Each starts some skills higher, gives a starting kit, and costs or gives trait points.
- **Traits with points:** good traits cost points, bad traits give points (for example Strong +15% melee damage, Keen hearing, Thick skinned, Fast learner). Opposite traits can't be taken together, and you can't start with fewer than 0 points.
- **Moodles:** small icons on the right edge for hungry, thirsty, tired, panic, wet, bleeding, pain, sick and winded, each with four levels.
- **Body injuries:** zombie hits leave a scratch, cut or bite on a body part. Open wounds bleed until bandaged. Bites can infect you. A medkit cures an infection under 60%; above that it only slows it.
- **Health screen** (U, or the Health tab): a body map with each wound, buttons to bandage, and how you feel.
- **Skills that level by use:** Blade, Blunt, Aiming, Fitness, Sneaking, Carpentry, Cooking, First aid, Foraging and Scavenging, levels 0 to 10. You train them by doing them. Levelling up your character now raises your max health by 5 instead of giving skill points.
- Sleep resets tiredness. Rain makes you wet unless you are an Outdoorsman. Panic grows with zombies nearby.

**Attacks**
- Every melee move is now a set of whole-body keyframes (hips, torso, head, both arms, both legs and where the pelvis sits) instead of an arm swing with extras. Heavy weapons play the same keys slower, so they feel heavier.

**Tested**
- `tools/mechanics.mjs` checks 155 rules, and all pass. The XP checks now test the new rules: levelling up raises max health, a blade kill trains the Blade skill, and the skills menu lists all ten skills.
- `tools/playtest.mjs` (menus and screens, PC and iPhone): all checks pass, no console errors.
- I looked at screenshots of the creator (every tab) on a computer and a sideways phone, the game with the realistic cast, the moodles and the Health screen.
- Fixed while testing:
  - Pressing Start while the preview was still dressing did nothing; now the game starts as soon as it's ready.
  - On a sideways phone, Start was cut off below the screen.
  - Wounds and tiredness carried over between test sections, so one section's bleeding made another section's check fail. The test now clears them.

**Known limits**
- Swapping hair between very different heads can leave a small gap or make the hair float.
- The realistic cast makes the download much bigger (about 30 MB or more for one game).
- One check (zombies stay around a rescued survivor) failed once in a full run and never on its own. The test now prints every zombie's state if it fails again.

**Next:** Melo sent THE LAST BREATH story bible. The game will be renamed THE LAST BREATH, with oxygen and masks, an orange sky and ash storms, the Burned instead of zombies, and the new factions and people. Story first, then punchier hits and motion-capture attacks, enterable towns with grid building and barricades, and a first/third-person toggle.

---

## v0.50 — Anime UI, sharper attacks, anime faces, a real trailer

**Why:** Melo said the trailer was too short and asked for a better UI and UX. Then he asked for better attack animations and character design. His choices: a 90 s to 2 min trailer in 16:9; all four UI areas (HUD, phone controls, menus, backpack and crafting) in a bold anime style; new looks for the player, zombies and survivors in a more detailed anime style; and swings that look less stiff, hits that feel stronger, and more moves. All in one release.

Before the UI work I had a research report made on game HUDs, touch controls, anime game interfaces (Persona 5, Zenless Zone Zero, Genshin Impact) and indie trailer structure (Derek Lieu, Steam's trailer guidance). Several things it recommends were already in the game: a floating joystick, tracking each finger separately, sprinting when you push the stick to the edge, and room for the iPhone notch.

**Attacks**
- The swing now starts in the legs. During the wind-up you sink and coil away from the target; on the strike the front foot steps in and the hips drive through. Afterwards the body follows through a little and settles. Before, only the arm moved and the legs stayed planted.
- The blade arrives faster (a sharp ease-out instead of a smooth curve), and the joints snap during the strike instead of being smoothed.
- The swing trail is a thin crescent at the blade tip, thickest in the middle of the swing. Before, it was a large flat white disc.
- Zombies flash white for a moment when hit, like an anime hit flash. Before, they turned solid red.
- **New: Leap strike.** Attack while sprinting and you jump in and chop down, covering about 3 m.
- **New: Execution.** Attack next to a zombie on the ground (a crawler, one that lost a leg, or a staggered one that's nearly dead) and you kneel and finish it. It plays in slow motion.
- These join the moves that were already there: a 3 to 5 hit combo for each weapon type, a heavy attack, a special (light, light, heavy), a shove while blocking, a counter after a roll, and a plunge from a jump.

**Characters**
- Living people have anime eyes:
  - tall whites and a big iris that is darker under the lid
  - two catch-lights
  - a thick upper lash line with a flick at the outer corner
- Noses and mouths are smaller, cheeks are lightly blushed, and heads are a little bigger (anime proportions). Zombies keep their old heads.
- Most hairstyles (short, spiky, long, ponytail, bun, braids) have a fringe of pointed locks and a shine band across the top.
- Survivors carry a pouch on their belt.
- Zombies:
  - blood runs down in drips instead of the old round blobs
  - about 4 in 10 have a bite wound with ribs showing
- The ink outlines are bolder up close, so characters read like cel art; far away they stay thin.

**UI: a "manga panel" look**
- Panels, the hub, crafting and story choices are now white paper with thick ink borders, a halftone dot pattern in the corner and a red tab under each heading.
- Buttons are slanted blocks with a hard shadow.
- There is one accent colour, signal red. Food, water, stamina and health keep their own colours, and each also has its own icon.
- New fonts: Dela Gothic One for headings, big numbers and the logo; M PLUS Rounded 1c for everything you read. Both are free (SIL Open Font License, see `assets/fonts/OFL.txt`).
  - The fonts ship with the game. Before, the font came from Google's servers, so the Windows app showed a fallback font when offline.
- **HUD:**
  - Health is a slanted bar with your health number on it. A lighter "ghost" piece shows what you just lost and drains away after a moment.
  - Food, water, stamina and warmth are thinner bars, each with its own icon. Food and water fade back while they're above 60%.
  - The minimap, hub button, clock, toasts, banners, mission panel and prompts all got the same ink-and-paper style.
- **Phone controls:** ink buttons with a paper ring; the attack button is the red one; the Use button pops when something is in reach.
- **Crafting:**
  - Recipes you can make right now come first, then ones that need a station, then ones you're short on.
  - The button now says what's missing ("Missing 2 Cloth", "Needs Workbench") instead of "Missing items".
  - Each ingredient chip has a ✓ or ✕, so it doesn't rely on colour alone.
- **New settings:** HUD size (Small, Normal, Large), left-handed phone controls (the joystick and buttons swap sides), and screen shake on or off.

**Not done yet** (also in the research, left for another round): left-side tabs and a tap-to-see item card in the backpack, a quick-craft wheel, a colour-blind mode for minimap markers, and a text size option.

**Trailer**
- The new trailer is 1:45, 16:9 at 1920×1080. The v0.49 trailer was 18 seconds, vertical.
- It follows the structure from the research: it opens on combat (blood on a wall, then a horde walking out of the dark), then shows the title, walking into town, a rescue, a combat montage (leap strike, execution, katana, sledgehammer slam, shotgun, spitter), the camps and open world, wildlife, building a base, and a HORDE NIGHT climax. It ends on "PLAY FREE NOW · Browser · iPhone · Windows".
- Alan Ace narrates it in one take: seven short lines, with captions for people watching without sound.
- The music is generated from scratch for the trailer: a hit on each cut of the opening, a slam on the title, a slow build, drums, a faster climax, and a final hit on the end card. It drops under the voice.
- Almost all of the footage is new for this version, with the HUD off. A few world shots (cars, the prison, the town from above, the mall inside) are from earlier versions and don't show any UI.

**Tested**
- `tools/mechanics.mjs` checks 154 rules, and all pass. New checks:
  - attacking while sprinting does a leap strike
  - attacking a zombie on the ground finishes it
  - crafting says "Missing 2 Cloth", and recipes you can make are listed first
  - the health bar shows your health number
  - HUD size and left-handed controls apply at once
- `tools/playtest.mjs` (menus and screens): all 37 checks pass, no console errors.
- I looked at screenshots of every screen on a phone and on a computer: title, character creator, HUD (including at low health), backpack, crafting, Save & settings and the new settings. I also looked at close-ups of faces and frame-by-frame sheets of the machete combo before and after.
- Fixed while testing:
  - In the new look, the Resume button was white text on a white card.
  - A rescue could fall apart before you arrived. If you were far away when it started, the survivor only appeared in the world later and wasn't told to hold out, so the zombies left the circle to chase them. The rescue now keeps the survivor holding out until you get within 25 m.
  - The weapon upgrade screen still said "Missing items"; it now names what's missing too.

---

## v0.49 — Rescues, roaming hordes, a guided start, limbs that come off

**Why:** Melo asked what could be improved. I listed ten things and he said to do all of them: speed on phones, interiors and an indoor camera, gaps in collision, better camps, guard patrols, how fights feel, sound, more goals, a guided start for new players, and a Windows app with an icon and a smaller download.

**More to do**
- **Rescues:** every two or three days, in daylight, a survivor radios for help. A blue circle on the minimap shows where. Seven zombies are circling them (one is a runner). Until you are within 25 m the survivor holds out and the zombies keep circling; then the fight starts. Clear the zombies and walk up, and the survivor likes you a lot more (+30) and you get 80 XP. If you don't come within two days, they move on.
- **Roaming hordes:** every three to five days a horde of 14 to 19 zombies crosses the map. Far away it is a red patch on the minimap with an arrow showing which way it is heading. Within 110 m it turns into real zombies that walk the route together at a slow shuffle. If you get in their way they come for you. Wiping out a horde gives 150 XP.
- Base sieges were already in the game as horde nights, so I left them alone.

**A guided start**
- A brand-new game now walks you through five small goals, each with the gold beacon and a line in the mission panel: search the nearest house, kill a walker (one is placed 24 m ahead), open your backpack, chop a tree, and walk to Riverside Haven. Finishing gives 50 XP.
- Until your first kill, fewer zombies spawn (40% of the usual number), so the first minutes are about learning, not running.
- It waits until the opening story card is closed. Older saves don't get it.

**Fights**
- Each weapon type has its own hit sound: blades slice, the sledgehammer thuds, the spear stabs, fists slap, bullets crack.
- Blood sprays onto a wall when you hit a zombie standing in front of one. The splat sits flat on the wall and fades after 90 seconds.
- A heavy blade hit (machete, axe or katana, 38+ damage) on a zombie below 60% health has a 30% chance to take a limb. Lose an arm and its bite does less damage; lose a leg and it crawls after you. The limb stays on the ground for 40 seconds.

**Sound**
- Footsteps change with the ground: grass, wood indoors and upstairs, hard pavement in the city, snow, and splashing in water.
- The danger music now also rises when zombies are lurking within 22 m, not only when they chase you.
- Below 30% health you hear your heartbeat, faster the lower it gets.

**Interiors and collision**
- Inside a house the camera moves closer and looks down more, so walls stop hiding you.
- Both floors of multi-storey buildings got ceiling lights, a rug, a table with chairs, a toppled chair, papers, a notice board and sometimes a blood smear.
- Furniture upstairs is solid now. Before, only ground-floor furniture was. Each upstairs piece only blocks people on its own floor, so it doesn't make invisible walls in the room below.

**Camps**
- Riverside Haven has six proper ridge tents (flaps, pole, guy ropes, pegs, a bedroll inside), and they are solid.
- Both camps have a cooking pot on a tripod over the fire, a washing line, crates, barrels and firewood.
- **Guards patrol:** each camp guard walks a four-point beat about 6 m around their post and stops at each point for two to four seconds to look around. While testing this I found that a guard whose post moved kept walking the old beat; it now resets when the post moves.

**Phones**
- Auto quality never dropped on slow devices. The frame-time check used the capped game step instead of real time, so it never saw a slow frame. It now uses real time and does switch to Low.
- On Low, animals only animate within 55 m (100 m otherwise), and animals farther than 35 m animate every other frame. The number of crow flocks follows the quality setting (1, 2 or 3).
- The FPS counter and Auto quality already existed before this round; the fix above is what changed.
- **What I couldn't do:** measure real phone speed. The test browser here draws in software at about 3 frames a second, so its numbers say nothing about a real phone. `tools/perf.mjs` runs a phone-sized scene and prints FPS and the quality level, for a check on a real device.

**Windows app**
- `DeadGround.exe` now has the game icon (16 to 256 px), set with resedit, so the build doesn't need Wine.
- The zip only keeps the English language pack for the Electron shell (the game has its own text) and uses maximum compression: 152 MB instead of 168 MB. Most of what's left is Electron itself.

**Fixed while testing**
- A roaming horde ended itself the moment its zombies appeared: the check for "all members dead" ran on the list from before they spawned.
- A severed limb kept the red hit-flash colour.
- The first wall splats floated up to 40 cm in front of the wall and stuck out at an angle when the hit came from the side. They now find the wall's surface and face.

**Tested**
- `tools/mechanics.mjs` now checks 148 rules. New: the guide starts on a new game, keeps zombies down and moves on when you search a house and kill a walker; a rescue puts 7 zombies around the survivor, they stay there, and clearing them saves the survivor; a far horde is only a marker, near you it becomes 14 to 19 zombies that walk the route together, and wiping it out ends it; a big machete hit can cut off a leg and the zombie crawls, a bat hit never does; a guard walks a patrol and stays near the post; upstairs furniture blocks people upstairs but not the room below; inside a house the game knows you're indoors. All pass.
- `tools/playtest.mjs` (menus and screens): all 37 checks pass, no console errors.
- I looked at screenshots of the guide panel, a house and the mall from inside, the Haven tents, wall blood with a crawling zombie, and the rescue and horde markers on the minimap.

**Videos** (not stored in the repo because of their size)
- **Trailer** and **dev log**, narrated by Alan Ace.

---

## v0.48 — Animated animals, things you bump into, NPCs with a routine, supply drops

**Why:** Melo said the animals, characters and AI didn't feel right for hunting, asked for collision with objects, buildings and furniture, and wanted the building decoration and cars reworked. His answers: animals should move their legs, be easier to hunt and have attack animations; walking and running looked stiff, fight moves looked weak, NPCs stood around too much and should sometimes sit; collision for furniture, walls, cars, trees, fences and rocks, for zombies and animals too; buildings with less clutter but more damage; more detailed cars. And overall: polish whatever makes the game boring.

**Animals**
- The Hugging Face models from v0.47 had no bones, so their legs couldn't move. They're replaced with Quaternius' "Ultimate Animated Animal Pack" (CC0, public domain): each animal walks, gallops, grazes, attacks, flinches and dies with its own animation. Licence note in `assets/models/LICENSE.txt`.
- That pack has no boar and no rabbit, so Melo chose to swap them: the **fox** replaces the rabbit (small, fast, runs away) and the **stag** replaces the boar (big, and charges when you get close). Hunt missions from older saves still count the new animals.
- **Easier to hunt:** a deer now notices you at 15 m instead of 24 m and runs at 7.5 instead of 9; a fox notices you at 9 m. The area that counts as a hit on an animal is a third bigger.
- **Attacks you can see coming:** a stag paws and lowers its antlers for almost a second before it charges (and then runs 25% faster), a wolf crouches and growls for half a second, and every bite or ram plays the attack animation.
- The models are stored as base64 inside JSON files and use plain colours, so they load on every host, including the playable page that blocked the v0.47 models.

**Characters**
- Walking has a longer stride, more knee bend and more arm swing, and the head nods with each step.
- Every light hit that lands now freezes the action for a split second and shakes the camera a little. Before, only heavy hits and finishers did.
- **NPCs have a routine** when nothing is going on: they stroll around their spot, work (bent over, hammering), sit down on a sofa, the edge of a bed or a camp bench, or stand and look around. Leaders stay put and quest givers stay close to home. Each faction camp now has three benches.

**Collision**
- Furniture on ground floors (shelves, desks, beds, sofas, fridges, lockers, crates) is solid for you, zombies and animals. You can still search it from the side.
- New: picket fences, mailboxes, bins and the Harvest Hollow field fence are solid too. Walls, wrecked cars, trees, big rocks and palisades already were.

**Buildings and cars**
- **Less clutter:** the thin grime streaks, small weeds and pebble rubble are gone.
- **More damage, easy to read from far away:** scorch marks climbing the front wall (4 in 10 buildings), holes knocked through side walls with the broken pieces piled below (about 1 in 3), front doors boarded up with crossed planks (more than half), ivy on a corner, more windows boarded with three planks, and caved-in roofs with the rafters showing (4 in 10 houses).
- **Cars:** a grille, number plates, side mirrors, door lines and handles, seats you can see through the glass, and cracked or missing windshields. About 1 in 5 wrecks is burnt out: charred paint, no glass, bare rims sitting low.

**More to do: world events**
- **Supply drops:** roughly every two days, in daylight, a plane drops a crate on a parachute 120 to 320 m away. Red smoke rises from it and a red crate icon shows on the minimap. It lands hard, and the noise calls zombies within 70 m. Inside: military, medical and gun-shop supplies. It stays for a day and a half.
- **Crows:** flocks sit in open ground. Walk within 8 m of them (14 m if you sprint) or fire a gun nearby and they burst into the air cawing, and zombies within 30 m come to look.

**Tested**
- `tools/mechanics.mjs` now checks 134 rules. New: furniture is solid and a chasing zombie and a running deer go around it, you can't walk through a tree, a wrecked car or a farm fence, a supply drop lands and gives supplies, crows take off when you come close and the noise sends a zombie to look, and new deer use the animated model. All pass.
- `tools/playtest.mjs` (menus and screens): all 37 checks pass, no console errors.
- The animals load and animate with strict page rules that block `data:` and `blob:` addresses, like the playable page.
- I filmed the walk, run and attack side by side before and after, and looked at the camp to check that NPCs reach the benches and sit.
- Each animal model is merged into one mesh, so an animal costs one draw call instead of seven.

**Videos** (not stored in the repo because of their size)
- **Trailer**, vertical 1080×1920, 18 s: the wild moves, people live, help falls.
- **Dev log**, 1920×1080, 1 min 37 s, narrated by Alan Ace.

---

## v0.47 — Spitters, sledgehammer, a prison and a farm town, Chapter 5, a Windows app

**Why:** Melo asked for one big round: more content, better graphics and atmosphere, fixes for anything I noticed, and a play-test that uses every game mechanic and checks it against the rules. Partway through he added a Windows release, a minimap fix, and better buildings, NPCs and animals.

**Zombies**
- **Spitter (new):** keeps 7 to 12 m away and backs off if you get closer. Every 3 to 4 seconds it lobs acid at the spot where you're standing. The acid leaves a yellow-green puddle for 5 seconds that burns 7 health a second. A dodge roll doesn't protect you from it; walking out does.
- **Screamer:** the scream now sends out a shockwave and shakes the screen. The 5 zombies it calls start 42 to 52 m away, behind the screamer, so you see them coming instead of watching them appear. After screaming it keeps its distance.
- **Riot:** bashes you with its shield from 3 to 7 m (10 damage and a push). When you break its guard, the shield falls to the ground.
- **Crawler:** hidden in the grass until you're within 8 m (not drawn, not on the minimap). If it reaches you it grabs your ankle for 2.4 seconds: you move at 30% speed and can't sprint or roll.
- New **inmate** zombie in an orange jumpsuit, found at the prison.

**Weapons**
- **Sledgehammer (new):** made at the forge (5 metal, 2 wood). Slow, 46 damage, light swings knock zombies back. The heavy attack, Earthshaker, hits everything within 3.5 m and staggers it for a second.
- **Workbench upgrades (new):** an Upgrades tab at the workbench. Each weapon goes up to 3 levels; each level adds 15% damage, and for guns 8% faster firing. Stars on the weapon cards show the level.
- **Shotgun:** 8 pellets of 20 damage. Hits harder under 5 m and weaker past 12 m, pellets that hit the same zombie add up their knockback, and every hit staggers.
- **Crossbow:** bolts now fly through the air, stick in the ground when they miss, and can be picked up again (75% of bolts survive a hit, 90% a miss).
- **Spear:** thrusts reach 1.2 m further and push zombies back.

**Places**
- **Blackwater Prison (new):** walls with a front gate, guard towers, a two-floor cell block, a guard office, a mess hall and a yard. 14 inmates are waiting inside.
- **Harvest Hollow (new):** a small farm town with five farmhouses you can walk into, a general store, two barns, a silo, fields and fences.
- **Eastgate Mall:** now a two-floor building you can walk through, with two side shops and a sign. A screamer is in the crowd.
- **Fort Kessler:** the HQ is a two-floor building with real rooms. Riot zombies guard the base.
- **One side quest per place:** Ruth Calloway at Harvest Hollow, Officer Dana Price at the prison, Dev at the mall and Sgt. Mike Okoye at the fort. Each one has a mission and then a choice with three answers.

**Story: Chapter 5, The Recovery Group**
- Lt. Reyes arrives with a military recovery group. You can help them (this starts Operation Blackwater), stay independent, or treat them as a threat.
- Later they declare a quarantine: comply, resist, or offer a treaty.
- Two new endings: **Under the Flag** and **Free Kessler County** (hold out with a base and at least 3 people until the day they set).

**Graphics and atmosphere**
- The grass has patches of different colour instead of one flat green.
- Cloud shadows drift across the ground and trees (High graphics only).
- Pollen floats in the air during the day (not on Low).

**Buildings, NPCs and animals**
- **Buildings** have a style for each place: farmhouses with porches, brick in the city, concrete at the military base and the prison, shops with awnings. They look abandoned now, with grime, vines, graffiti, smashed windows, rubble, weeds and boards that have fallen off. All of that is merged into one mesh per building, so it costs very little to draw.
- **Base pieces you build** have more detail: stakes and nails on walls, hinges on doors, a headboard on the bed, tools on the workbench, iron bands and a lock on chests, embers in the campfire, sprouts in the garden, moss on stone walls.
- **NPCs:** young, adult and old people, slim and heavy builds, beards, grey hair, and new hairstyles (afro, mohawk, braids, bald). Each faction dresses its own way: Haven in greens and beanies, the Wolves in dark leather with red bandanas, the Order in pale coats with hoods. Idle NPCs shift their weight, cross their arms, stretch and look around, they gesture while talking, and some sit down in the evening.
- **Animals:** the deer, rabbit, boar and wolf are 3D models now. I made a picture of each one with FLUX.1-schnell, turned it into a model with TRELLIS (both free Hugging Face Spaces, Apache-2.0 and MIT), removed the ground shadow that came with them, cut them down to about 190 KB each and lightened the boar so it isn't a black shape. They don't have leg bones, so they rock and bounce as they run. If a model can't load, the old animal shapes are used. Files: `assets/models/deer.json`, `rabbit.json`, `boar.json`, `wolf.json`.
- **Fix after release:** Melo saw the old animals in the game. Two reasons: the playable page blocks loading the model data the way three.js's glTF loader does it (from `data:` addresses), and animals that appeared before a model arrived kept the old look. Each file now holds the mesh and texture as plain base64 that the game turns into a mesh itself, and animals already in the world switch to the model when it arrives. I tested it under the same kind of strict page rules, and the play-test now checks that a new deer uses the 3D model.

**Bugs found by the play-test, now fixed**
- Exploders never exploded when they reached you.
- At the default camera angle, guns missed zombies that were straight ahead. Aim assist now works on the horizontal angle, with some leeway up and down.
- Point-blank shotgun shots missed because the over-the-shoulder camera is off to one side. Under 6 m, the shot now goes where you're facing.
- Blocked hits showed "NaN" instead of BLOCKED or GUARD BREAK.
- **Minimap:** it was mirrored left to right and the arrow pointed backwards. The arrow's tip now points where you're going.

**Windows app (new)**
- `python3 tools/build-windows.py` makes `dist/DeadGround-0.47-windows.zip`. Unzip it and run `DeadGround.exe`. It's the same game in its own window (F11 for full screen).
- Saves stay on the computer, in `%APPDATA%\Dead Ground`. I checked that a save is still there after closing and reopening the app.
- The .exe still has the default Electron icon: setting our icon from Linux needs Wine, which isn't installed here.

**Tested**
- New `tools/mechanics.mjs` plays the game and checks over 110 rules: moving and the minimap, melee, riot shields, blocking and rolling, guns, the special zombies, hunger and thirst, crafting and upgrades, driving, loot, hunting, swimming, climbing, building a base, XP, factions, missions, horde nights, the new places and Chapter 5. All pass.
- `tools/playtest.mjs` (menus and screens): all checks pass, no console errors.
- The Windows app opens to the title screen with no errors (tested as a Linux build of the same app).

**Videos** (not stored in the repo because of their size)
- **Trailer**, vertical 1080×1920, 19 s: new zombies, new weapons, new places, the new chapter.
- **Dev log**, 1920×1080, 2 min: everything above, narrated by Alan Ace.

---

## v0.46 — Four difficulty levels, death penalties, faster and easier on phones

**Why:** Melo picked four levels (Story, Normal, Hard, Nightmare) and wanted difficulty to change zombie damage and health, zombie numbers, hunger, thirst and loot, and what happens when you die. For phones he listed lag, controls that feel bad, and text and buttons that are too small, and asked me to test and improve all of it.

**Difficulty**

| | Story | Normal | Hard | Nightmare |
|---|---|---|---|---|
| Damage you take | ×0.45 | ×1 | ×1.35 | ×1.7 |
| Zombie and boss health | ×0.7 | ×1 | ×1.25 | ×1.5 |
| Zombies on the map | ×0.6 | ×1 | ×1.3 | ×1.5 |
| Hunger and thirst drain | ×0.55 | ×1 | ×1.3 | ×1.5 |
| Health regen when fed | ×2 | ×1 | ×0.6 | ×0.4 |
| Loot | ×1.6 | ×1 | ×0.7 | ×0.5 |
| Horde-night size | ×0.5 | ×1 | ×1.4 | ×1.6 |
| Tough zombies join hordes | 6 days later | as before | 3 days sooner | 5 days sooner |
| When you die | get back up on the spot | start again or load last save | last save, but half your supplies are gone | the save is deleted |

- Story replaces Easy and is gentler than Easy was. Saves made on Easy in v0.45 load as Story.
- **Story death:** "Get back up" puts you back on your feet with at least 60 health, food and water topped up to 40, and 4 seconds where nothing can hurt you.
- **Hard death:** "Last save" halves every supply in the backpack (food, water, medicine, materials, ammo). Weapons and armour are kept.
- **Nightmare death:** only "Start again"; the save on the device is deleted. A save copied to GitHub can still be loaded from there.
- **Nightmare is one way.** In Settings, switching to Nightmare needs a second tap ("Tap again: no way back"), and once a save is on Nightmare the difficulty row is locked.

**Phone speed**
- The ground was one 205,000-triangle mesh, drawn in full every frame even behind you. It's now 64 tiles that share the same vertices, so it looks exactly the same (checked side by side) and the tiles out of view are skipped. This helps on PC too.
- On phones (Medium and Low), sun shadows now cover 30 m around you instead of 45 m, which keeps far objects out of the shadow pass.
- Measured on the phone screen (844×390, Auto graphics, start of a new game): **533,000 → 415,000 triangles a frame (−22%)**, 416 → 405 draw calls.
- I looked at shortening the draw distance but didn't change it: the sky dome and the mission beacons would be cut off.

**Phone controls**
- **Floating joystick:** the stick jumps to where your left thumb lands, so you never start off-centre and lurch sideways. It goes back home when you let go.
- **Dead zone:** small thumb wobble (under 12% of the stick) no longer moves you. Past that, speed ramps up smoothly to full.
- **Stuck buttons fixed:** when iOS cancelled a touch (a notification, an edge swipe), the button stayed pressed, so attack or block could get stuck on. Buttons now let go on a cancelled touch too.

**Phone text**
- Button labels 10 → 12 px, bold, white with a shadow (they were grey and hard to read over grass).
- Hunger and water rings 30 → 38 px, with bigger icons.
- Mission tracker 11 → 13 px, speech bubbles 11 → 13 px, name tags 10 → 12 px, menu tabs 11 → 12 px.

**Tested**
- `tools/playtest.mjs`: 37 checks pass, including 6 new ones: what dying does on each level, supplies halved on Hard, the save deleted on Nightmare, and Easy saves loading as Story.
- Joystick test with real touch events: a touch away from the stick moves the stick there, a 3-pixel wobble gives zero movement, pushing up gives full forward, and letting go stops you and sends the stick home.
- Screenshots: all four death screens, Settings locked on Nightmare, the phone HUD, and the menus at phone size. No console errors.

**Also fixed**
- The backpack showed a stray unstyled line, "Fuel cans0", under the supplies. It was left over from the old menu. Fuel already shows as a tile under Materials when you have some, so the extra line is gone. Spotted while filming.

**Videos** (not stored in the repo because of their size)
- **Trailer**, vertical 1080×1920, 24 s: the four difficulty levels, one beat each.
- **Dev log**, 1920×1080, 1 min 53 s: covers v0.44 (menus) and v0.46.
- Narrator: Alan Ace from the ElevenLabs library, eleven_v4, one take each (about 2,000 credits).

**Still open**
- Real-iPhone frame rate: the test machine has no graphics card, so I can count what's drawn but not time it. Melo: turn on Settings → Show FPS, play 5 minutes on Auto, and send a screenshot.
- Cars in forests (from v0.44): still not reproduced.

**Next — v0.47:** more content.

---

## v0.45 — Difficulty levels, phone story choices, fixes, itch.io build

**Why:** v0.45 was already planned as "phone experience and difficulty levels". Melo picked a difficulty that changes everything (combat, survival, loot and horde nights), chose itch.io to host the game instead of GitHub Pages, and asked for two videos with every version from now on: a short trailer and a longer dev log. The studio audit (Dec 2) also found an out-of-date controls help.

**Changes**
- **Difficulty: Easy / Normal / Hard** (new `js/difficulty.js`). You pick it in the character creator, and you can change it any time in Settings. It's saved with the game, and old saves load as Normal. Normal is exactly the game as it was before.

  | | Easy | Normal | Hard |
  |---|---|---|---|
  | Damage you take | ×0.6 | ×1 | ×1.35 |
  | Zombie and boss health | ×0.8 | ×1 | ×1.25 |
  | Zombies on the map | ×0.7 | ×1 | ×1.3 |
  | Hunger and thirst drain | ×0.7 | ×1 | ×1.3 |
  | Health regen when fed | ×1.5 | ×1 | ×0.6 |
  | Loot (counts, gun/armour/machete chances, ammo) | ×1.4 | ×1 | ×0.7 |
  | Horde-night size (and the cap of 40) | ×0.6 | ×1 | ×1.4 |
  | Tough zombies (brutes, screamers, exploders, armoured) join hordes | 4 days later | as before | 3 days sooner |

  Loot counts are rounded at random, so 1 × 1.4 gives 2 items 40% of the time. When you're away on a horde night, your defences are checked against the scaled horde.
- **Story choices on a sideways phone.** At phone height the choice sheet is tighter (smaller title, text and buttons), so the three Day 1 choices now fit at 844×390. When a choice is still below the edge, the sheet's bottom fades and a **More choices ▾** tag sits on its edge until you scroll to the last choice.
- **Controls help fixed.** The title screen, the README table and the backpack tip still said Space = roll and H = hub. The keys are Space = jump, Ctrl = roll, H = heavy attack and Tab = hub. `js/input.js` also mapped H twice (hub and heavy). Only the second counted, and that's how the help got out of date. The extra entry is gone.
- **Creator fix:** the selected background card showed its description in orange on an orange card, so it couldn't be read. It's now dark text. Spotted while filming.
- **itch.io build:** `python3 tools/build-itch.py` regenerates the offline cache list and writes `dist/deadground-0.45-itch.zip` (302 files, 5.6 MB, only the files the game needs). It stops if the zip would pass itch.io's 1,000-file limit for HTML5 games. `dist/` isn't committed.
- **Automated playtest:** `tools/playtest.mjs` (Playwright + Chrome) plays a new game on a 1366×768 PC screen and an 844×390 iPhone screen. It checks:
  - the creator saves the difficulty
  - every story choice can be reached, and a long dialog on the phone shows "More choices", which goes away once scrolled
  - all ten menu keys open their menu and Escape closes them
  - H no longer opens the hub
  - difficulty can be changed in Settings, and the multipliers go in the right order
  - the game saves, with no console errors

  It exits with an error if anything fails. Run it before every push.

**Tested**
- `tools/playtest.mjs`: all 31 checks pass (20 on the PC screen, 11 on the phone).
- Same scripted fight on Easy and on Hard (frame-stepped capture for the video): on Easy the survivor never dropped below 95 health. On Hard, 8 walkers and a brute (against 4 walkers on Easy) took health down to 22 before a level-up refilled it.
- Screenshots checked: the creator's difficulty row, the Settings row, the Day 1 sheet on the phone (all three choices visible, no tag), and a 6-choice dialog on the phone (tag on the edge, not covering a choice).

**Videos** (not stored in the repo because of their size)
- **Trailer**, vertical 1080×1920, 32 s, for Reels and Shorts.
- **Dev log**, 1920×1080, 1 min 47 s.
- Narrator: "Alan Ace – Deep Cinematic Narrator" from the ElevenLabs library, eleven_v4, about 2,100 characters (two takes of each script, the first take used). This is the narrator for every version video from now on.
- Footage was filmed in headless Chrome with a frame-stepped clock: the game runs one exact 1/30 s step per frame, so it's smooth even without a GPU. The capture script is in the studio workspace, not the repo.

**Not changed / open**
- Real-iPhone frame rate is still unmeasured: the test machine has no GPU. Melo: play 5 minutes with Settings → Show FPS on, and send a screenshot.
- The itch.io page itself: Melo creates it and uploads the zip (Kind of project: HTML; tick "This file will be played in the browser"; viewport 1280×720; fullscreen button; mobile friendly, landscape).
- GitHub saves still work from itch.io, but owner and repo don't fill in by themselves there; type them in once in GitHub storage.

**Next — v0.46:** offline polish, chosen by Melo after playing v0.45.

---

## v0.44 — New menus and menu key fixes

**Why:** Melo asked for a play-test and bug fixes, and said the menus weren't good enough. He told me to look at top games and come up with something better.

**Changes**
- **New menu frame.** Every menu now opens in one frame: your name, level, skill points and XP bar on the left, a tab bar across the top (each tab shows its key), and the clock and a close button on the right.
- **Backpack.** Your melee weapon, gun and armour sit on cards with damage, speed and reach bars, coloured by tier (common, uncommon, rare, epic). Tap another owned weapon on the card to swap. Health, food, water and energy sit along the top, and supplies are a grid of tiles with Eat, Drink, Heal or Use buttons.
- **Crafting.** Recipes are cards grouped by category. Each card shows what it needs, green when you have enough and red when you don't, and the button says "Missing items" until you do.
- **Map.** The map sits next to a legend instead of under it.
- **Menu keys.** Pressing a menu key (I, C, M, O, L, Q, K, J, P) opens that tab, pressing it again closes the menu, and pressing a different one switches tabs. Escape closes any menu, including pause. Before this, L, Q and P did nothing while a menu was open, and the key press that closed a menu sometimes opened it again.
- **Story choices** still can't be skipped with a key; you have to pick an answer.
- **St. Mary's Hospital** now has 10 zombies waiting instead of 7.

**Tested**
- Full system tour: all nine menus open on the right tab and close with their key; pause closes with Escape; build mode, a house interior, driving, getting out, swimming and a night fight all work. No console errors.
- Menus at phone size (844×390): nothing overlaps and the map sits beside its legend.
- Checked all 13 drivable cars and all 26 parked cars for trees or walls around them: none are stuck in a forest.

**Not changed**
- Hoodie shoulders: I tried two tweaks and both looked worse, so they're back to how they were.
- I couldn't reproduce cars spawning in forests. If you've seen one, tell me where.

**Next — v0.45:** phone experience and difficulty levels.

---

## v0.43 — Combat: combos, weapon move sets, special moves, smarter zombies

**Why:** Melo said "the fight is boring." He chose all four fixes: combo chains, weapon move sets, special moves, smarter zombie fights. On phones he chose a separate heavy button.

**Changes**
- **New melee system** (js/melee.js replaces the old one-button swing)
  - **Light attacks** (HIT / F / left click) chain into combos of up to 4–5 moves; the last one is a finisher. Pressing during the second half of a move queues the next one, so combos flow without perfect timing.
  - **Heavy attacks** (new HEAVY button on phones; H or middle click on PC) are slower, hit much harder and break shields.
  - **Light, light, heavy = the weapon's special move.**
  - Attacks step or lunge you toward the target. A soft lock-on turns you to the nearest enemy, and you are committed to a swing (only slight steering).
- **Weapon move sets**

  | Weapon | Combo | Heavy | Special |
  |---|---|---|---|
  | Fists | jab, cross, hook, uppercut | kick | spin kick |
  | Bat | slash, backhand, slash, "Home run" overhead | Smash | Whirlwind spin |
  | Machete | slash, backhand, thrust, Whirlwind | Cleave | Dash slash (lunges about 3 m) |
  | Axe | 2 big swings, "Splitter" | Ground slam (area hit) | Whirlwind |
  | Katana | 5-hit chain ending in a Crescent spin | Cleave | Iaijutsu dash slash (about 4 m) |
  | Spear | thrust, thrust, sweep, "Impale" lunge | 360° Sweep | Charge |

  Faster weapons swing faster. Moves cost a little stamina, heavies more.
- **Special moves**
  - **Shove:** attack while blocking; pushes enemies back and wears down shields.
  - **Plunge:** attack in the air to dive into a ground slam.
  - **Counter:** attack right after a dodge roll for a critical stab.
  - **Slow-motion finisher:** a finisher, heavy, special or counter that kills a staggered enemy, or the last one near you, plays in slow motion with a zoom-in and the move's name on screen.
- **Smarter zombies**
  - **Telegraphed attacks:** zombies raise their arms first (about 0.3 s for runners, 0.45 s for walkers, 0.6 s for brutes). The hit only lands if you are still in reach, so you can read, dodge and punish.
  - **Grabs:** walkers, frozen and drowned zombies can grab you (15% of hits, at most once every 7 s). Mash HIT to break free and throw them back. Fail, and you get bitten (18 damage) while the others hit 30% harder.
  - **Runners** sometimes hop sideways out of a heavy or spin attack they see coming.
  - **Brutes** roar, then charge in a straight line from 6–15 m. It hits hard, knocks you back and leaves a dust trail.
  - **Armoured zombies** carry a riot shield. Light hits from the front bounce off with sparks and you recoil. Heavy hits and shoves wear the guard down until "GUARD BREAK" leaves them staggered, or you can hit them from the side or behind.
- **Feel:** swing trails (gold for heavies and finishers), a hit counter from 3 hits up, move names on screen, a grab struggle bar, a bit of hit-stop and shake on big hits.
- **Tutorial:** a new step explaining combos, heavy and specials.

**Bugs found while building**
- A variable named `move` was declared twice in the animator, so the whole game failed to load. Caught by the first test run.
- After a spin attack the body would unwind backwards as the pose blended back. Turning now takes the short way round.

**Tested** (headless Chrome, scripted fights)
- Bat combo against 4 walkers (trails, counter, finisher pose).
- Light, light, heavy into a Whirlwind.
- Armoured zombie: a light hit was blocked (guard 70 → 59); a heavy broke the guard and staggered it for 1.4 s.
- Grab: broken free with 6 presses.
- A brute charge across 11 m.
- The phone layout with the HEAVY button, and the v0.39 regression scene. No console errors.

**Next:** Melo's call. The four areas he picked (characters, animation, world, combat) are all done.

---

## v0.42 — World & graphics: nature, light, towns, effects

**Why:** third of the four areas Melo picked. He chose all four world parts: trees, grass & nature; lighting & sky; buildings & towns; effects. He also said fighting is boring and asked for combos and fight variants, which is v0.43.

**Changes**
- **Trees, grass & nature**
  - **Dense grass around you:** a patch of grass tufts that follows the player in 6 m cells. Each cell is worked out once and cached. The patch fades out at its edge in the shader, so there is no hard border, and there are bare patches between clumps.
  - **Grass tufts:** four tapered blades each, dark at the root and bright at the tip, swaying in the wind.
  - **Trees:** round trees are built from soft, lumpy, sculpted blobs instead of faceted balls. Pines have ragged, drooping tiers. All trees are shaded darker and cooler underneath, and trunks have a flared root and branches.
  - **Rocks and bushes:** rocks are lumpy with moss on top; bushes use the same soft shapes as the trees.
  - **Ground:** finer colour variation with sun-dried patches and worn soil.
- **Lighting & sky**
  - **Colour grade by time of day:** warm at dawn and dusk, cool blue at night, red-tinted on blood-moon nights. A soft vignette deepens at night and in rain.
  - **Shadows:** sharper on desktop (2048 shadow map), with less shadow acne.
  - **Flashlight:** a wider, soft-edged beam instead of a harsh yellow oval.
- **Buildings & towns**
  - **Every building:** windows with frames, glass with a glint and sills; some boarded up, some with shutters. Also door frames, a step, corner trims and a base plinth.
  - **Roofs:** homes get pitched roofs with gable ends, an overhang, a ridge, vents and usually a chimney. Big buildings get flat roofs with a parapet, AC units and vents.
  - **Wrecked cars:** real car shapes with a hood, trunk, glass cabin and pillars, wheels with hubcaps, bumpers, head- and tail-lights and rust patches. Sometimes they have a flat tyre or a door hanging open.
  - **Pine Hollow streets:** street lamps, power poles with sagging wires, white picket fences with a gate gap in front of each house, mailboxes, bins (some knocked over), barrels and stacks of tyres.
- **Effects**
  - **Dust puffs:** when landing (bigger after a hard landing), sprinting, dodge-rolling, and from car wheels at speed.
  - **Ground marks:** blood pools stay where zombies die and fade after a minute; explosions leave scorch marks and a cloud of smoke.
  - **Fire:** campfires with a stone ring, logs and flickering flames at faction camps and survivor camps, and burning barrels at raider and military bases.
  - **Rain:** little splash rings open on the ground around you.

**Performance**
- Forest scenes are now about 600,000 triangles including the shadow pass, up from 360,000.
- Tree crowns were simplified after the first version measured 740,000.
- Phones get lighter trees and a smaller grass patch (about 2,500 tufts instead of 8,500). The grass is one draw call and casts no shadows.

**Bug found while building**
- The new grass system tried to update on the title screen before the player existed (console error every frame). It now waits for the player.

**Tested** (headless Chrome): before/after shots of a meadow, forest, town, sunset and night; the campfire at Riverside Haven; dust, blood pools and rain splashes; the v0.39 gameplay scene. No console errors.

**Next — v0.43: combos and fight variants.** Melo: "the fight is boring."

---

## Dev log video — the story on v0.41 (Dec 1)

Melo asked for a video of the dev log, play-testing through the story. It's an 8-minute playthrough of all four chapters on v0.41. The game's narrator voice (ElevenLabs, about 4,600 characters) explains what each version added, and on-screen notes name the version behind each feature.

**What it shows, in order:**
- **Opening:** the title card, then the character creator.
- **Chapter 1:**
  - waking up to the radio
  - jumping, vaulting and climbing a car
  - a cinematic talk with Cleo
  - a rainy night walk
  - St. Mary's Hospital and its horde fight
  - a drive that stops at a lake
  - the Fort Kessler armory
- **Chapter 2:**
  - Kane's offer
  - a base with a four-person crew
  - Kofi and Malik's quarrel
  - a blood-moon horde night
- **Chapter 3:** Brother Elias at the radio tower, Helix Lab and Strain Zero, the cure.
- **Chapter 4:**
  - the Colonel and Patient Zero boss fights
  - the Last Signal
  - the A New Dawn ending

**How it was made:** 22 scenes were scripted in headless Chrome (24 fps, 1280x720). Decision screens are held shots with a slow push-in. The music is generated: soft pads, plus a pulse that builds during fights. The video is not stored in the repo because of its size.

**Noticed while filming**
- Special members (like the doctor) wear the faction shirt instead of their own clothes. That's by design, but it looked odd in a crew shot, so the video uses recruited survivors.
- A few takes had to be redone:
  - the hospital horde died in 12 seconds, so waves were added for the shot
  - the drive needed a clear route (the first take crashed through a forest)
  - the horde-night camera was blocked by a parked car
- Possible gameplay follow-ups for v0.43:
  - the hospital horde is small for a "the horde is coming" moment
  - NPC cars spawn in forests

---

## v0.41 — Smoother animation

**Why:** second of the four areas Melo picked (after characters). Poses switched instantly between idle, walking, running, jumping, landing, aiming and attacking, which looked robotic.

**Changes**
- **Pose blending:** each frame works out a target pose, then every joint eases toward it. Switching between idle, walk, run, sprint, jump, land, aim, block and attack no longer snaps.
  - Strikes and hit reactions blend faster so combat stays snappy. Zombies blend a little slower, which suits their shamble.
  - The dodge roll's flip isn't blended (it would spin backwards); after the roll the body eases back upright.
- **Speeding up and stopping:** characters lean forward as they speed up and lean back as they stop. The head stays level when the body leans, and it turns into a turn before the body does.
- **Running:** a little shoulder bounce with each step.
- **Jumping follows the arc:** the game now passes the real vertical speed, not just up or down. You stretch on take-off, tuck the legs at the top, and reach out with the arms while falling.
- **Landing:** deeper knee bend, the head dips and the arms swing out for balance.

**Bugs found**
- **Arm direction (follow-up from v0.40):** the sideways arm rotation was also backwards in many action poses. On a pose sheet of 13 poses:
  - the pistol support hand stuck out sideways instead of cupping the gun
  - the rifle floated in front of the body
  - jump, fall and land arms went inward instead of out
  - the climb pose had the same problem
  Each pose was fixed and checked one by one. The bat wind-up keeps both hands on the bat.

**Tested** (headless Chrome)
- Pose sheet: idle, jump up, apex, fall, land, block, aim rifle, aim pistol, bat wind-up and hit, katana, punch, climb.
- In-game motion capture: idle → walk → sprint → stop → jump → swing, 56 frames (smooth, no pops).
- v0.39/v0.40 in-game scene: no console errors.

**Next:** Melo asked for a video of the dev log, play-testing through the story, with the narrator's voice. After that: v0.42 world & graphics, then v0.43 gameplay & combat.

---

## v0.40 — Characters pass 2: smooth faces, better bodies, natural stance

**Why:** Melo tried v0.39 and said the characters still look off, on all four counts: stiff/robotic, body shape, faces & heads, and too simple/toy-like. He chose to fix the characters first, then animation (v0.41), the world & graphics (v0.42), and gameplay & combat (v0.43).

**Changes**
- **Faces & heads**
  - The head is now one smooth sculpted shape (skull, cheeks, a narrowing jaw and a forward chin) instead of overlapping balls. The overlaps caused patchy light and dark blotches on the face.
  - New eyes: almond-shaped whites, a coloured iris (brown, blue, green or dark), a pupil, a highlight and a dark upper lash line, which also forms the closed lid when blinking.
  - Thicker, shaped brows; a nose with a bridge and nostrils; lips and a hint of teeth; ears with an inner fold. The head is 4% bigger.
- **Body shape**
  - Deeper chest (less flat), a trapezius slope from neck to shoulders so the arms join the body instead of floating, and fuller hips.
  - Fuller thighs and calves, a biceps shape and elbows.
- **Detail (less toy-like)**
  - Soft baked shading in the vertex colours: undersides and folds are darker.
  - Jacket zips, belt loops, back pockets, sleeve folds, knee creases, sneaker tongues and side stripes.
- **Not stiff any more**
  - Standing characters rest their weight on one leg, with the other knee soft, a slight hip and shoulder tilt, elbows bent, palms toward the thighs and a small head tilt.
  - Arms hang clear of the hips in walk and run poses.
  - Zombies reach forward with both arms instead of crossing them.

**Bugs found while building**
- **Arm direction:** the arms' sideways rotation pointed inward. This was hidden with the old narrow torso, but with the new body the arms pressed into the hips and the hands met in front. Fixed for idle, walk, run and zombies.
- **Faceted shading:** the first version of the baked shading recomputed normals on split geometry and made every part look faceted. Fixed by using the original smooth normals.
- **Chest shapes:** they showed through the clothes as bumps, so I removed them.
- **Hats:** caps sat too low and the brows poked through; hair on the sides poked through caps and beanies.
- **Pants seams:** they floated off the leg below the knee as thin hanging lines, so I removed them.

**Performance:** survivors about 13,000–14,000 triangles (few on screen at once). Zombies about 4,400–5,000, still around 1.8× the original v0.38 models, with the same draw calls.

**Tested** (headless Chrome)
- Lineup close-ups of faces, the standing stance, a sprint with a bat and the zombie shamble.
- In game: player, NPCs (hoodie, guard, leader) and zombies, plus a front close-up with the talking mouth.
- Character creator: choices are saved and loaded. No console errors.

**Known issues / next**
- Hoodie shoulders still look a bit round.
- v0.41 is animation: smoother transitions between idle, walk, run and sprint; jump and landing; attacks; turning.

---

## v0.39 — New characters: normal proportions, faces, outfits

**Why:** Melo: "the characters are not yet normal characters like Fortnite." The old models were anime-chibi: a huge head (about a third of the body), stick limbs and box shoes. The goal is original, stylised characters with normal proportions, without copying any Fortnite character.

**Changes**
- **New body, built from scratch:** realistic-ish proportions (the head is about 1/6.5 of the height), a shaped torso (chest, waist, hips), smooth rounded arms and legs, shoulders, knees, hands with four fingers and a thumb, and chunky sneakers with white soles and laces.
- **Two body types:** Broad and Slim.
- **Outfits:** jacket (open, over a tee), hoodie (hood, pocket, drawstrings), tactical vest (pouches, short sleeves), tee, long coat. Plus backpack, scarf, cap, beanie, helmet, and the faction bandana.
- **More hairstyles:** short, swept-up (spiky), curly, long, ponytail, bun, buzz. Long hair and ponytails still show under caps and beanies.
- **Faces that move:** eyes blink, the mouth moves when someone talks (speech bubbles and voiced cutscene lines), brows frown when attacking or hostile, and brows lift with a wince when hurt or scared.
- **Zombies:** torn shirt hems, one bare ripped arm, blood stains, a rip showing skin, sunken glowing eyes, an open jaw with teeth, and messy hair. Armoured zombies now wear a helmet and a vest.
- **Who wears what:** guards mostly wear vests (some with helmets), leaders wear long coats, raiders wear hoodies and jackets with beanies or caps. Survivors get their own outfit, body type and sometimes a hat. People from older saves are given an outfit once and keep it.
- **Character creator:** new Body, Outfit, Headwear and Shoes choices.

**Performance:** the first version had about 4× the triangles of the old models (9,100 vs 2,400 per zombie), too heavy for phone hordes. Zombies now use a lighter version (fewer segments, mitten hands, no laces): about 3,800–4,400 triangles, around 1.6× the old count. Draw calls per character are unchanged (11 for zombies). Survivors are about 10,000 triangles, but there are far fewer of them on screen.

**Bugs found while building**
- Curly hair covered one eye (random curls landed on the face). Curls now use a fixed pattern that keeps the face clear.
- Hair poked through caps and beanies; under a hat only the back, long hair and ponytails are drawn now.

**Tested** (headless Chrome, scripted; new lineup page tools/lineup.html for close-ups)
- Lineup of six survivors and two zombies: standing, walking with a bat, close-ups of faces, hats and hair from the front and back.
- In game: player, three NPCs (hoodie, guard with vest, helmet and rifle, leader in a coat) and two zombies next to each other; talking mouth on the player. No console errors.
- Character creator: Slim + hoodie + cap + ponytail is saved in the player's look and loads into the game.
- v0.38 movement re-checked with the new body (jump arc unchanged at 1.27 m).

**Known issues / next**
- Shoulders can look a little puffy in jackets.
- Animation is still the old procedural set: smoother run, sprint, jump and landing come in v0.40.
- Not yet checked on a real phone for frame rate in a big horde.

---

## v0.38 — Fortnite-style movement & collision, softer look

**Why:** Melo asked for characters and collision "like in Fortnite". Movement felt stiff: you stopped dead at every rock and car, you couldn't jump, you could get stuck in corners, and the shading was harsh. This round fixes how moving feels; new character models (v0.39) and smoother animation (v0.40) come next.

**Changes**
- **Jump** (Space on PC, a new JUMP button on phones). Roll moved to **Ctrl** (still the Roll button on phones). The tutorial teaches it.
- **Vault and climb:** jump at a low obstacle (up to about 1.35 m: fences, crates, rocks) and you vault over it; jump at something taller (up to about 2.35 m: car roofs, walls of crates) and you climb on top.
- **You can stand on things:** cars, wrecks, rocks, crates and props now have a height. You can walk or jump onto them and walk off the edge, and small steps (under 0.55 m) are climbed automatically.
- **Smoother collision:** colliders are checked in every grid cell your body touches, in up to three passes, so you slide along walls and out of corners instead of getting stuck or jittering.
- **Momentum:** you speed up and slow down a little instead of starting and stopping instantly, with less control in the air.
- **Landing:** a short knee bend; a big fall shakes the camera, and a very big fall hurts.
- **Softer look:** smoother toon shading (6 soft steps instead of hard bands), thinner and lighter outlines that fade in the distance, slightly richer colour.

**Bug found while testing**
- Parked cars and wrecks were made of two circles with a gap in the middle, so you could stand inside a car's side and climbing never triggered. They now use one box the shape of the car.

**Tested** (headless Chrome, scripted)
- Jump peaks at 1.27 m and lands cleanly.
- Climbed onto a parked car (height 6.48 → 8.03), then walked off and dropped back to the ground.
- Vaulted a 1 m fence and landed on the far side.
- Pushed into a corner: settles without jitter, walking out works.
- Phone layout: Jump sits next to Roll and above Block without overlapping. No console errors.

**Known issues / next**
- Characters are still the old blocky models: v0.39 brings new rounded characters with faces and outfits.
- You can't climb house walls (too tall on purpose) or ledges higher than 2.35 m.

---

## v0.37 — Look & feel: your crew, blood moons, name tags (+ two bug fixes)

**Why:** in the trailer footage every member wore the same faction shirt, so you couldn't tell your people apart. Horde nights looked like any other night. And it was hard to remember who was who in a crowd.

**Changes**
- **Your crew keep their own clothes** and wear your faction colour as a bandana, so each one is recognisable.
- **Blood moon on horde nights:** from 18:00 the sky and fog turn deep red, the moon glows red, and the combat drums keep playing at half strength all night (more when the dead are on you). It fades out at dawn.
- **Name tags:** people you've met show their name and how they see you (Friend, Trusted…) when you're within 10 m and nothing is attacking. Tags that would overlap stack up.

**Bugs found while testing**
- **Crash when a faction is wiped out by the story** (joining the Wolves' raid on Riverside Haven): its leader's death was treated as *you* killing them (wrong reputation, a "killed the leader" entry with no faction, then a crash). Also, some of that faction's people could survive by "dodging" the wipe-out. Now everyone in a wiped faction dies with it, and none of it counts against you.
- **A dialogue choice could fire twice** if its button was tapped again before the box finished closing (on phones a quick double tap could, for example, recruit the same person twice). Every choice now fires exactly once.

**Tested** (headless Chrome, scripted)
- Recruited two survivors at the Miller Farm base: each keeps their own clothes with a blue bandana; name tags "Paz Friend", "Ada Friend" show and no longer overlap.
- Day 4 at 21:40: blood moon at full strength (red sky, red fog), no console errors.
- The Wolves' raid choice now destroys Riverside Haven without errors.

**Known issues / next**
- The blood moon tint is strong; it may need tuning on phones with darker screens.

---

## v0.36 — Horde nights and supply runs

**Why:** once you had a base, nothing ever threatened it again after the one-time siege in the story. Walls, traps and guards had little purpose, and members could only follow you or stand still.

**Changes**
- **Horde nights** (`js/horde.js`): every 4th night from day 4, once you own a base.
  - 18:00 warning (banner + message): "A horde is gathering. It will hit your base at 21:00."
  - Three waves — 21:00, 22:30 and after midnight — spawned 45–65 m out from three directions and walking to the base. Size grows with the day (6 + 1.2 × day + 3 per wave, max 40); brutes and screamers join from day 8, exploders and armoured zombies from day 12.
  - **If you're there:** fight it out. Alive at dawn = you held: ammo, medicine and scrap from the bodies, and every member's bond goes up.
  - **If you're away:** walls, stone walls, gates, barricades, spike traps, towers and torches around the base add up to a defence score, plus 4 per guard (more for brave or Trusted ones). Beat a sixth of the night's zombies and they hold; if not, half the stockpile is gone, guards are hurt and one may die.
  - The base menu now shows the next horde night.
- **Supply runs:** a new order when you talk to a member. They leave for ~6 hours, then come back with loot from their skill (×1.5 if brave, ×1.5 if Trusted), plus scrap and sometimes food. Risk of coming back hurt: 10 %, less for cautious people, more for hot-heads and at night. People on a run aren't in the world, and a saved game remembers they're away.

**Tested** (headless Chrome, scripted)
- Claimed Miller Farm, recruited two members, sent one on a run: she disappeared, came back after 6 game hours with ammo and scrap and full health.
- Day 4: warning at 18:00, wave 1 at 21:00 (14 zombies walking in from the fields), wave 2 at 22:30, wave 3 after midnight, "Dawn — You held the line" with the loot.
- No console errors.

**Known issues / next**
- The away-from-base outcome was only checked by reading the code path, not by a scripted night.
- Horde zombies don't target walls you built (only doors and gates can be broken), so walls are very strong.

---

## v0.35 — Survivor stories: choices that come from your people

**Why:** after v0.31 every survivor had a personality, but nothing *happened* between them. The game needed moments where the people you collected pull you in different directions.

**Changes**
- New story events (`js/stories.js`), at most one a day, never the same kind twice in a row, all written to the journal:
  - **A quarrel** — one of your members catches another (greedy or hot-headed) hiding food. Take a side (+8 / −12 bond), share it out (2 food, karma +1), or stay out of it (both −4).
  - **A knock in the night** — near your base or a survivor's camp, a stranger with a bloody bandage begs to come in. 40 % of them are bitten. Let them in (a new survivor joins… or turns into a runner at night), spend medicine to check the wound (then send them away or end it quietly — grim members respect it, kind ones don't), or turn them away (kind members disapprove).
  - **A shakedown** — Iron Wolves lean on a camp you helped build. Pay 6 scrap (+15 bond), fight them off (four hostile raiders wait at the camp until tomorrow: win → +20 bond, Wolves −10; don't show up → the camp is emptied, −15), or look away (−20, greedy members approve).
  - **A grave** — the day after a member dies, the crew gathers. Say a few words (everyone's bond up, karma +1) or keep moving (grim approves, kind is hurt).
  - **A keepsake** — a Loyal survivor gives you their lucky charm: +10 max health for good.
- Two new endings: **Found Family** (day 8+, five people at Trusted or better, two walled camps, karma 5+) and **Nobody Left** (day 10+, robbed three or more survivors and nobody trusts you).
- Robberies are now counted, and any NPC can be made hostile on its own (`forceHostile`) — used for the raiders.
- Conversations: if the speaker is right behind you, you turn see-through so you don't block the shot; speech bubbles are hidden during conversations.

**Tested** (headless Chrome, scripted)
- Recruited a greedy and a kind survivor → the quarrel picked the greedy one as the food thief and offered all four choices.
- Grave, keepsake and knock events open with the right text and choices.
- Shakedown → "Fight them off" spawned 4 hostile raiders at the camp; killing them cleared the raid and raised the owner's bond to 20.
- No console errors.

**Known issues / next**
- The stranger at the door is not shown as a person yet (the scene orbits around you).
- Story events have no recorded voice-over (their text includes names); the survivors involved still speak their own recorded lines.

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
