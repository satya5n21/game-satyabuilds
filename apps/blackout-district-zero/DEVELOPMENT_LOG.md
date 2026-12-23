# Development log

Newest state first. Read this and [GAME_SPEC.md](GAME_SPEC.md) to continue; nothing else is needed.

## Where the project stands (23 December 2026)

| Milestone | State |
|---|---|
| 0 Setup | Done |
| 1 Playable FPS foundation | Done, acceptance test passes with real input (`tools/playthrough.ts`) |
| 2 Satisfying combat | Built and tested by machine. **Waiting for the user's playtest of the gunplay** |
| 3 Extraction loop | Not started. Do not start before the playtest |

Branch `blackout-district-zero`. The game is marked `planned` in `experiment.json`, so the hub does not link to it, and it is not part of `build:static`.

## Implemented and tested

"Tested" means an automated test, or a script playing the real game with key and mouse events.

- **Movement:** walk, run, sprint with stamina, crouch, jump, vault, lean, weight.
- **Weapons:** rifle, SMG, pump shotgun, pistol. Recoil patterns, spread by stance and movement, aiming, tactical and empty reloads with individual magazines, shell-by-shell loading, fire modes, magazine check, inspection, pickup and switching. Bullets land within 0.1 pixel of the sights at 8 m.
- **Damage:** hit zones, vest and helmet durability, bleeding, bandage, medkit, suppression, penetration by material, and a cap so no single shot kills from full health.
- **Enemies:** Guard and Soldier tiers. Sight builds up over time and needs a clear line. Hearing uses the same events the player hears. They patrol, search, take cover, peek, flank, advance one at a time under covering fire, retreat, reload and call out what they are doing.
- **Level:** the yard, with armoury, firing lane, two-storey registry, depot with mezzanine, checkpoint and containers. Doors and breakable glass.
- **Interface:** title, pause, settings (controls, keys, view, graphics, sound; saved in the browser), death screen that explains the cause, contextual HUD, captions. Menus checked at 1024×640, 1920×1080 and 2560×1080.
- **Rendering:** baked light, one shadowed sun, HDR with bloom, dynamic resolution.

## Implemented, not judged

These run without errors, but only a person can say whether they are good. They are the playtest list.

- How each weapon feels: recoil, weight, aiming speed, and whether the four really differ in use
- Difficulty and fairness, and whether fights stay fun
- How everything sounds. No one has listened yet; tests only prove that sounds exist, differ and do not clip
- Mouse feel, view sway and comfort over a longer session

## Not tested

- Firefox and Safari (only Edge was used), high-refresh monitors
- Any computer other than this one

## Incomplete by design

Flashlight (Milestone 4), attachments and weapon condition (5), grenades, two more primaries, Heavy and Elite tiers and bosses (4 and 6), inventory, contracts, extraction, hideout and saved progress (3). The title screen therefore has no Continue button.

## Placeholders

- **Enemy voices** are synthesised speech-like sounds. Captions carry the meaning.
- Weapons, hands, enemies and props are simple modelled shapes.

## Known problems

- Once an enemy loses the player, finding them again takes about 16 s (median over 75 runs), and in about a third of runs more than 20 s. Squads close in, but a patient player can wait them out. Decide after the playtest whether that is too easy.
- The build is one 779 kB script (229 kB compressed), most of it three.js.

## Performance

Target: 60 fps average at 1920×1080 on Medium with a GTX 1650, Ryzen 5 5500U and 16 GB. Measured on that hardware in Edge, resolution scaling off, with a bot playing.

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
- **Two enemies at most aim properly at once,** and the first burst at an unaware player is a warning.
- **Ammunition is an estimate** by default; an exact counter is a setting.

## Tuning changes

| Change | Why | Effect |
|---|---|---|
| "Advance" must end at least 3 m nearer, one member at a time, with a squadmate covering | It chose the nearest cover, usually where the enemy already stood | Ground gained per advance: median 0.0 m to 6.3 m. Nearest approach to a hidden player: 15.3 m to 11.5 m. Time to find the player did not change |
| Brick less saturated, less relief | Too orange, too noisy | Judged from screenshots |
| Bandage held higher | It happened below the screen | Checked in screenshots |

## Fixed along the way

- Shaders compiled during play and caused 55–90 ms freezes: every material is now drawn once while loading, soldier shaders are kept, and weapon shapes are shared.
- Sound failed on 48 kHz devices because reverb was prepared at 44.1 kHz. It is resampled now, and a sound failure can no longer stop the game.
- Glowing dashes in the lamp light came from raising a slightly negative number to a power.
- Light leaked along ceiling edges: shadows now use front faces.
- Far windows flickered because a per-building number was interpolated across the wall.

## Next

1. The user plays the yard and reports on the playtest list above.
2. Tune gunplay and difficulty from that.
3. Milestone 3: Downtown, inventory and loot, hideout with mission board and stash, contracts, extraction, saving.
