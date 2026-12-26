# Development log

Newest state first. Read this and [GAME_SPEC.md](GAME_SPEC.md) to continue; nothing else is needed.

## Where the project stands (26 December 2026)

| Milestone | State |
|---|---|
| 0 Setup | Done |
| 1 Playable FPS foundation | Done, acceptance test passes with real input (`tools/playthrough.ts`) |
| 2 Satisfying combat | Built and tested by machine. No playtest result has been reported |
| 3 Extraction loop | Done, acceptance test passes with real input (`tools/loop.ts`) |
| 4 Full District Zero | Done, acceptance test passes with real input (`tools/crossing.ts`, `tools/district.ts`) |
| 5 Progression | Done. A bot opens the Industrial Zone from a new save by really playing (`tools/career.ts`); screens and stations pass with real input (`tools/progress.ts`) |

Milestones 3 to 5 began because the user asked for them, without feedback on the gunplay or the loop. The playtest list below is still open and covers Milestones 2 to 5.

Story contracts open the Industrial Zone. The Underground Facility stays locked until the second half of the story (Milestone 6); Settings, Test, "Open every zone" opens both.

Branch `blackout-district-zero`. The game is marked `planned` in `experiment.json`, so the hub does not link to it, and it is not part of `build:static`.

## Implemented and tested

"Tested" means an automated test, or a script playing the real game with key and mouse events.

- **Movement:** walk, run, sprint with stamina, crouch, jump, vault, lean, weight.
- **Weapons:** rifle, SMG, pump shotgun, pistol. Recoil patterns, spread by stance and movement, aiming, tactical and empty reloads with individual magazines, shell-by-shell loading, fire modes, magazine check, inspection, pickup and switching. Bullets land within 0.1 pixel of the sights at 8 m.
- **Damage:** hit zones, vest and helmet durability, bleeding, bandage, medkit, suppression, penetration by material, and a cap so no single shot kills from full health.
- **District Zero:** Forest Outskirts, Downtown, Industrial Zone and Underground Facility on one map, joined by streets, metro stairs and a working goods lift. No loading between them. Locked zones are closed off by a yard gate, a metro shutter and an unpowered lift.
- **Factions:** Hollow Road, Ashline and Meridian Containment, each with its own look, voice, weapons, patrol habits and territory. They fight each other where they meet.
- **Heavy tier:** thick plates in front, a bare back, slow to turn, a long reload.
- **Alarms:** by radio or at a wall panel. Killing the caller or cutting the panel stops it. Reinforcements arrive out of sight and are limited per zone.
- **Ways out:** three to six per deployment, always at least one open from the start (counted over 400 deployments). Others need power, a key or money.
- **Weather and time of day:** dusk, morning, overcast, rain, fog and night, fixed for each deployment. They change what enemies see and hear. The flashlight helps you see and gives you away.
- **Documents:** 20, five in each zone, kept in the archive even after death.
- **Enemies:** Guard, Soldier and Heavy tiers. Sight builds up over time and needs a clear line. Hearing uses the same events the player hears. They patrol, search, take cover, peek, flank, advance one at a time under covering fire, retreat, reload and call out what they are doing.
- **Extraction loop:** main menu, hideout, contract board, stash and loadout, supplier, deployment by one of three entries, objective, loot, a ten-second countdown at one of three open ways out, results, rewards. Dying or abandoning costs the loadout and nothing else. A free kit is always there.
- **Contracts:** recover intelligence, retrieve supplies, eliminate an officer, search a facility, investigate a signal. Generated for all four zones, three risk levels, with optional goals and three clients. In the last check, 60 of 60 random deployments could be finished by the bot with its health kept up. The check before that found one bad spot in 48, since moved.
- **Inventory:** grid with stacking, turning, drag and drop, worn slots, weight, item details, lootable containers and bodies. The game keeps running while it is open.
- **Saving:** in the browser, with a version, a checksum and a backup copy. A damaged save falls back to the backup. Closing the page during a deployment gives the loadout back. Export and import as a file.
- **Downtown:** flats, shops, records office, garage, relief lot, courtyard, streets. About 100 containers. Tests check that every one, and every patrol point, entry and exit, can be reached.
- **Level:** the yard, with armoury, firing lane, two-storey registry, depot with mezzanine, checkpoint and containers. Doors and breakable glass.
- **Interface:** title, pause, settings (controls, keys, view, graphics, sound; saved in the browser), death screen that explains the cause, contextual HUD, captions. Menus checked at 1024×640, 1920×1080 and 2560×1080.
- **Rendering:** baked light, one shadowed sun, HDR with bloom, dynamic resolution.

## Implemented, not judged

These run without errors, but only a person can say whether they are good. They are the playtest list.

- Whether the loop makes you want to go again: length of a deployment, value of loot, prices, contract pay
- Whether each zone feels different, and whether night and the Underground Facility are dark enough but not too dark
- Whether fights between factions are fun to stumble into or just confusing
- How the inventory handles in practice
- How each weapon feels: recoil, weight, aiming speed, and whether the four really differ in use
- Difficulty and fairness, and whether fights stay fun
- How everything sounds. No one has listened yet; tests only prove that sounds exist, differ and do not clip
- Mouse feel, view sway and comfort over a longer session

## Not tested

- Firefox and Safari (only Edge was used), high-refresh monitors
- Any computer other than this one
- Export and import of saves through the real file dialogs (the format itself is tested)
- Economy past the opening of the Industrial Zone

## Incomplete by design

The second half of the story and the way into the Underground Facility, grenades, two more primaries, Elite tier, bosses, two objective types and achievements (Milestone 6).

## Realism trial (after Milestone 4)

Photographed surfaces and scanned props, tried on Downtown first. Source files come from Poly Haven (CC0) with `tools/fetch-assets.ts` into `assets-raw/` (ignored by Git); `tools/build-assets.ts` turns them into `public/assets` (19 MB with the gun, arms and wrecks, committed).

- **Surfaces, in every zone:** asphalt, pavement, brick, green plaster, corrugated iron, containers. All walls got rain streaks and splashed dirt in the shader.
- **Scanned props, Downtown only** (`SCANNED` in `src/render/world.ts`): barriers, barrels, crates, tyres, roof units, weeds, covered cars, plus bags, boxes, manholes and shutters that only dress the street. Colliders are unchanged. The simple models still exist for the light bake.
- **Tried and dropped:** the photographed concrete wall looked flatter than the generated one.
- **Cost:** a still view takes 3 to 7 ms uncapped at 1080p Medium, up to about 2 ms more than before. All four zones walked at 60 fps with no frame over 20 ms, and so did 45 s of fighting. Loading was 13.4 s before and 14 to 15 s after in the same test.
- `tools/street.ts <folder>` photographs fixed views and measures them, for comparisons.
- **Vesk-9 and arms** (`src/render/rig.ts`, files made by `tools/build-hands.ts`): a skinned model with recorded movements for idle, draw, inspect, both reloads, sprint and firing. The clips are stretched so the magazine and bolt move exactly when `handling.ts` says so (`tests/hands.test.ts`). Recoil, sway and aiming still come from the view model's springs, and the gun is held still against the clip while aiming or firing so the sights stay true. Inspecting it takes 5.8 s, the others 3.4 s.
- **Wrecks:** searchable Downtown cars are open sedans in five faded colours; crashed cars stand on the main street. Doors, bonnets and boots are closed because the colliders do not cover open ones.
- `tools/hands.ts <folder> [weapon] [group,...] [outside]` photographs any weapon and the arms at chosen moments of every movement.
- **The same arms everywhere else** (`src/render/arms.ts`): rifle, shotgun, pistol, healing and eating. A hold is a point, the way the palm presses and the way the fingers point (`HOLDS` in `weapons.ts`, `LOOSE` in `viewmodel.ts`). The fingers then close until they touch simple shapes around the grip, the index finger is put on the trigger, and the elbow is solved. Magazines and shells move rigidly with the hand. The old simple hands are gone.
- **Changed with it:** the shotgun now tips its loading port towards the player while loading. A bandage stays on the forearm as it is wound. Food is visible in the hand (bar or tin). The rifle and pistol no longer snap at the end of a reload.
- `tools/motion.ts [weapon,...]` plays real reloads and healing and fails when a hand jumps in view. `tests/arms.test.ts` checks that no finger bone sinks into what it holds.
- **Checked with the arms on every weapon:** 71 of 71 automated tests; `playthrough.ts`, `features.ts`, `loop.ts`, `district.ts` and `motion.ts` pass with real input; `crossing.ts` was not repeated. Placing both arms takes 0.2 ms a frame. 45 s of Downtown fighting at 1080p Medium averaged 60 fps with one slow frame of 67 ms. A run straight after other heavy checks gave 57 fps, so measure on a quiet computer and run `loop.ts` by itself: it stalled once beside three other checks.
- **Mismatch, on purpose for now:** those three guns are still simple shapes. Dropped, carried by enemies and in the inventory, the Vesk-9 is still the simple model.
- **Checked with the new gun and cars:** 67 of 67 automated tests; `features.ts`, `loop.ts` and `crossing.ts` pass with real input. 1080p Medium: 60 fps in every zone, worst frame 33 ms (1 of 1,478 in Downtown); 45 s of Downtown fighting averaged 60 fps with one slow frame of 49 ms. The release build loads in 13.9 s.
- **Fixed on the way:** a click while loading shotgun shells stopped the loading but did not fire. One click now does both. The old check passed by luck.
- **Known:** the crashed car's open rear door reaches past its collider, so the player can walk through it.
- **Next:** better models for the other three guns, then enemies, trees, sandbags and vans.

## Readability and guidance (26 December 2026)

From an audit against the game-studio checklist. Dev server and tools now use port 5190.

- **Dark rooms:** a faint fill light (`uFill`, amounts in `FILL` in `src/render/world.ts`) keeps the shapes of unlit rooms by day. Much weaker at night and underground, so the flashlight still matters. Enemies do not see by it.
- **First deployment:** `src/ui/coach.ts` gives one tip at a time: board, blast door, goal, flashlight, searching, medkit, leaving. Silent from the second deployment on.
- **Calmer screen:** arriving shows only the main goal and its sign; Tab shows optional goals and every way out. The goal sign stays at the edge of the view when its place is out of sight.
- **Inventory** no longer cuts off a pocket column at 1024×600. The flashlight key is in the title's list.
- **Checked:** 73 of 73 automated tests; `playthrough`, `features`, `loop`, `district` and `built` pass; 60 fps with no frame over 20 ms in 45 s Downtown at 1080p Medium. `crossing.ts` not repeated. The searching tip was not seen in the running game. Whether the tips help is for a person to judge.
- **Still open from the audit:** recorded sound, voices and music; enemy, tree, sandbag and vehicle models; controller support; first load of about 12 s; no human playtest.

## Placeholders

- **Enemy voices** are synthesised speech-like sounds. Captions carry the meaning.
- Weapons, enemies and most props are simple modelled shapes. Exceptions: the first-person arms, the Vesk-9 in first person, and the scanned props Downtown.

## Known problems

- Starting takes about 11 s: sounds, textures, Downtown and shaders are all made while loading.
- Beginning a deployment costs one frame of about 50 ms, behind the cover.
- The bot leaves the Underground Facility alive in 3 of 48 runs with the starting kit. It is a crude player, but this zone may be too hard until Milestone 5 brings better equipment.
- Enemies do not use the lift, so nobody follows through it.
- The build is one 1,040 kB script (319 kB compressed), most of it three.js.

## Performance

Target: 60 fps average at 1920×1080 on Medium with a GTX 1650, Ryzen 5 5500U and 16 GB. Measured on that hardware in Edge, resolution scaling off, with a bot playing.

**All four zones (Milestone 4)**

One walk through every zone with real input, hostiles active, 1080p Medium at 60 Hz. No loading screen on the way.

| Leg | Average | 99th percentile | Worst | Over 20 ms |
|---|---|---|---|---|
| Forest to Downtown | 60 fps | 17.2 ms | 17 ms | 0 of 1,168 |
| Through Downtown | 60 fps | 17.2 ms | 17 ms | 0 of 1,477 |
| Industrial Zone | 60 fps | 17.3 ms | 18 ms | 0 of 592 |
| Lift down | 60 fps | 17.2 ms | 18 ms | 0 of 520 |
| Underground Facility | 60 fps | 17.2 ms | 17 ms | 0 of 1,021 |
| Metro stairs to Downtown | 60 fps | 17.2 ms | 18 ms | 0 of 295 |

That run was at night. A minute of the bot fighting in random zones: 60 fps, 2 of 3,486 frames over 20 ms, both at the start of a new deployment. Memory about 290 MB. High and Low quality were not measured in the new zones, and no ten-minute run was made.

**Downtown (Milestone 3)**

| Run | Average | Median / 99th percentile frame | Slow frames |
|---|---|---|---|
| Medium, 60 seconds at 60 Hz | 60 fps | 16.7 / 17.3 ms | 1 of 3,601 over 20 ms, worst 50 ms |
| High, 25 seconds at 60 Hz | 60 fps | 16.7 / 17.3 ms | 1 of 1,500 over 20 ms, worst 33 ms |

Script time is 3.1 ms (median) per frame and memory about 165 MB. Without a frame limit the browser's graphics queue fills up and single frames take over 50 ms; that does not happen at 60 Hz. No ten-minute run was made Downtown.

**The yard (Milestone 2)**

| Run | Average | Median / 99th percentile frame | Slow frames |
|---|---|---|---|
| Medium, 10 minutes at 60 Hz | 60 fps | 16.7 / 17.1 ms | 19 of 35,660 over 20 ms, 5 over 33 ms, worst 233 ms |
| High, 20 seconds at 60 Hz | 60 fps | 16.7 / 17.1 ms | None over 20 ms |
| Medium, 15 seconds, no frame limit | about 280 fps | 2.6 / 19.7 ms | |
| Low (1280×720), 15 seconds, no frame limit | about 270 fps | 3.4 / 7.7 ms | |

- The ten-minute run had 7 restarts, 52 kills, 629 shots and no console errors. Memory went from 92 to 126 MB.
- A restart takes 35–58 ms, which explains some of the slow frames. The single 233 ms frame is not explained.
- Script time is 2.2 ms (median) per frame. The simulation alone averages about 0.1 ms.
- The production build reached the title screen in 6.8 s on its first start with an empty browser profile.

## Decisions

- **Browser instead of Unreal**, at the user's request. Section 2 of the spec was rewritten; everything else still applies.
- **The simulation knows nothing about the browser.** All rules run headless, so ten minutes of combat test in a few seconds.
- **One event stream** drives effects, sound and enemy hearing, so the player can trust their ears.
- **No asset files.** Nothing to license or download, and the game stays small.
- **Light is baked** because real-time global light would not fit the target hardware.
- **A few enemies fire at once, and fewer aim well.** The limits per zone are in `ZONES` in `src/data/contracts.ts`. The first burst at an unaware player is a warning.
- **Only one or two squads answer a shot.** The others hold their posts, or the whole zone would arrive.
- **The whole district is loaded once,** before the first deployment, and hidden by zone and distance. That is simpler than streaming and needs no loading later.
- **A simple supplier in Milestone 3.** Money needs a use. Stock and prices are fixed; the full economy is Milestone 5.
- **A deployment works on a copy of the loadout.** The save keeps what the player left with until the outcome is booked, so a crash costs nothing.
- **Ways out near the entry stay shut,** so every deployment crosses the map.
- **Squads never start in view of the entry.**
- **Clear air indoors, and eyes that adapt further,** because the flashlight comes in Milestone 4.
- **Ammunition is an estimate** by default; an exact counter is a setting.

## Tuning changes

| Change | Why | Effect |
|---|---|---|
| "Advance" must end at least 3 m nearer, one member at a time, with a squadmate covering | It chose the nearest cover, usually where the enemy already stood | Ground gained per advance: median 0.0 m to 6.3 m. Nearest approach to a hidden player: 15.3 m to 11.5 m. Time to find the player did not change |
| Limits on how many enemies fire at the player and how many squads respond; one squad fewer in the forest and underground; wider spray for heavies | 8 to 17 enemies often attacked at once, and the forest, meant to be easiest, was among the deadliest | Bot runs that got out: forest 2 of 19 before, 26 of 48 after. After, the others follow the intended order: Downtown 14, Industrial 5, Underground 3 of 48. From first wound to death in the Industrial Zone: 4.4 s to 8.0 s (medians) |
| Squads start out of sight of the entry | Some stood in the open street when the player arrived | 60 quiet arrivals: first noticed after 6 s at the earliest, 7 noticed within 30 s |
| Search after losing the player: left alone | The "16 s to be found" from Milestone 2 came from teleporting the player. Measured again with a player who really runs and hides | Found after 4.7 s in the yard and 2.5 s Downtown (medians of 52 and 74 runs) |
| Brick less saturated, less relief | Too orange, too noisy | Judged from screenshots |
| Bandage held higher | It happened below the screen | Checked in screenshots |

## Fixed along the way

- The game froze for about 0.25 s at the first hit taken: the browser built a graphics program for the damage indicator. One of every HUD sign is now drawn while loading. This is probably also the 233 ms frame from Milestone 2.
- A healing key pressed while the hands were busy was ignored. It is now remembered for 0.9 s.
- Field signs in the same direction covered each other. They now stack.
- Path searches took up to 30 ms when the target was on another floor. They now use walking distances from twelve landmarks: updates over 6 ms fell from 434 to 5 in about 28,000. The grid is kept between visits, so a new deployment's simulation starts in 2 ms instead of about 400.
- Open doors blocked people beside the doorway, and in Kestrel Court they shut off the corridor. Paths keep clear of open leaves, and flat doors open inwards.
- Outdoor fog was drawn at full strength inside dark rooms and turned them grey.
- Shaders compiled during play and caused 55–90 ms freezes: every material is now drawn once while loading, soldier shaders are kept, and weapon shapes are shared.
- Sound failed on 48 kHz devices because reverb was prepared at 44.1 kHz. It is resampled now, and a sound failure can no longer stop the game.
- Glowing dashes in the lamp light came from raising a slightly negative number to a power.
- Light leaked along ceiling edges: shadows now use front faces.
- Far windows flickered because a per-building number was interpolated across the wall.

## Next

1. The user's playtest: gunplay, the loop, sounds and progression.
2. Better-looking enemies, trees, sandbags and vans; enemy voices.
3. Milestone 6.

## Recorded sounds (26 December 2026)

**Implemented and tested**
- The user compared 33 sounds on a listening page and chose recordings for 32; the generated alarm stays. The choices are `PICKS` in `tools/build-sounds.ts`, the cuts are in `tools/sound-cuts.ts`, and `tools/listen.ts` rebuilds the page (`http://localhost:5190/assets-raw/sounds/listen/index.html`).
- `tools/build-sounds.ts` packs 96 clips into `public/assets/sounds.mp3` (1.7 MB). The file opens with a click that `src/audio/recorded.ts` finds, so decoders that add silence do no harm. If the file cannot be read, the game warns in the console and uses generated sounds.
- Each shot is split into a crack and an echo. The echo plays fully in the open and faintly indoors, where the generated room echo takes over. Far shots carry their own echo.
- Raw shots were up to 15 dB quieter than the generated ones, so their peaks are held down and their bodies raised. Measured through the game's mixer: automatic fire is 1 to 3 dB below the old level, single shots 2 to 4 dB.
- 76 tests, `features`, `loop` and the release build pass. Release loads in 12.2 s. 45 s of Downtown at 1080p Medium: 60 fps; one 50 ms frame in each run where the bot died and restarted, none in the run without a restart.

**Untested:** nobody has heard the result in the game. The holding-down of peaks happened after the user chose, so the guns are denser than on the listening page. Not run: `crossing.ts`, Firefox, Safari.

**Notes**
- The dev server stopped once while the page was being rebuilt, probably because it watched the raw files. It now ignores `assets-raw/`.
- Still generated: enemy voices, wind, ricochets, bullets flying past, casings, alarm, interface. There is no music.

## Progression (26 December 2026)

**Implemented and tested**
- **Stations** (`src/data/progress.ts`): Operations, Intelligence, Storage, Workshop and Medical, each at its own place in the shelter with its own screen and two upgrades paid in marks and salvaged finds.
- **Attachments** (`src/data/attachments.ts`): twelve parts in seven slots, each with a gain and a cost. Each weapon takes its own set. Fitted parts change the numbers, the model in hand, the line of sight, the muzzle, the picture in the inventory, and (suppressor) the sound and how far enemies hear it. The weapon light replaces the shoulder light while a weapon is up.
- **Extended magazines** are items of their own, because magazines are counted one by one. They are used by reloading, not fitted at the workshop, and take 15% longer.
- **Condition:** 0.03% per shot (0.1% for a shell). Worn weapons spread and kick more, and never jam. The workshop repairs weapons and armour to 80%, or 100% from level 2.
- **Money, level, reputation:** level decides what the supplier sells, money pays, reputation gives better pay, lower prices and riskier contracts. Tests check that nothing can be bought, repaired or made and sold at a profit.
- **Story:** six contracts. The fifth, The Harrow Gate, opens the Industrial Zone.
- **Saves** are version 3. Version 2 saves load with the new parts empty.
- 91 tests, `features`, `loop`, `district`, `progress` and the build pass. Release loads in 12.5 s. 45 s of Downtown at 1080p Medium: 60 fps, one 50 ms frame, bot restarted once.

**Found by playing whole careers with the bot** (`tools/career.ts [seed]`), and changed
- The free kit had no pack, so a contract's medical case could never be picked up. The kit now has a day pack, and the deployment screen warns when there is no room.
- Losing a weapon led to a long run of pistol-only deaths. After two losses in a row, with no long gun in the stash, the free kit includes a borrowed, worn Vesk-9 that cannot be sold. The spec's free loadout is only a pistol; this goes beyond it on purpose.
- Low-risk contracts had about 13 to 16 enemies on the map, now about 6 to 8. Medium risk has one squad less nearby. Two story contracts went from medium to low risk.
- After these, ten of ten careers opened the zone, in 11 to 29 deployments and 12 to 31 minutes in the field. The bot rushes and dies more than a careful person would; a person's numbers are unknown. It also takes loot without the search delay.

**Limits of the tests:** `tools/progress.ts` gives itself money and finds, sets the first four story contracts as done, and marks the target as down instead of fighting. The career bot covers those parts, without a screen.

**Untested:** how any of it feels, whether prices and upgrade costs are fun, how suppressed shots sound. The Industrial Zone's economy was not simulated. Not run: `crossing.ts`, Firefox, Safari.
