# AFTERGLOW: The Last Flight — Build Plan

A third-person glider exploration game for the browser. One continuous sky world, a 10–15 minute
journey across five missions, no combat. The work goes into how the flying feels, how the sky
changes, the sound, and one cinematic flight that ends at the Last Beacon.

This is the plan for the first playable version (the vertical slice), built with the `world-taste`
skill (`.claude/skills/world-taste/`): declare, one direction per time of day, real references,
one system at a time, a real-browser check after each.

```
WORLD:      an endless sea of clouds with floating rock islands and abandoned sky stations, crossed in a small glider
TIME:       golden hour sliding to sunset, blue hour, then a clear starry night; one thunderstorm crossed in between
HERO SHOT:  the glider banking out of the last rain over a sunset cloud sea, the deck opening below on hundreds of
            lit floating islands, a tiny gold beacon far away on the horizon
DIRECTION:  "Above the clouds" (custom, below), one keyframe per time of day: golden, sunset, blue hour, night + storm
CAMERA:     low chase, 9 m behind and 2.5 m above the glider (the brief is flight; near detail = the glider itself,
            passing cloud puffs and island rock)
DIALS:      REALISM 6 · DENSITY 6 · LIFE 7
```

### Direction: Above the clouds (custom, written from `refs/`)

None of the skill's twenty directions is a sky world, so this one follows its shape. Numbers come from
the reference photos (`refs/OBSERVATIONS.md`) and are starting points for the check to move.

| Key | Sun elev. | Sun colour / int. | Zenith → horizon (sun side) | Clouds lit / shade | Fog | Exposure |
| --- | --- | --- | --- | --- | --- | --- |
| Golden | 11° | `#ffc683` / 5.0 | `#2e5489` → `#f6cd98` | `#ffe0b6` / `#717998` | warm cream `#e9bd8c` | 0.95 |
| Sunset | 2° | `#ff7a34` / 3.0 | `#3d5880` → `#ff8c44` | `#ff8d58` / `#5e5b6f` | rose `#c48a72` | 1.05 |
| Blue hour | -4° | `#8a8fd0` / 0.3 | `#091634` → `#5d6593` | `#84607a` / `#25284a` | indigo `#2f3b61` | 1.35 |
| Night | -8° (moon key) | `#9fb0e6` / 0.5 | `#0b1634` → `#212e55` | `#5a6488` / `#161d38` | navy `#1f2a4a` | 1.5 |
| Storm overlay | hidden | — | `#2a2f3c` → `#3d4859` | `#aeb3c1` / `#262a36` | slate, 4× density | 1.0 |

- **Palette:** amber and cream light, violet-grey cloud shadows, deep blue zenith, one warm gold accent
  (fragments, beacon, wingtip light) against everything cool after sunset.
- **Signature:** a cloud sea that turns violet in its shadows while its tops still burn gold toward the
  sun, and goes blue-lavender away from it.
- **Kills it:** grey or white cloud shadows; a hard sun disc; one fog colour in every direction; a pure
  black night sky; flat-lit islands with no sun side.

Post-processing follows the skill: tone mapping, bloom on real light sources only, fog and FXAA. The
grain, chromatic aberration, vignette and speed blur below are dropped unless asked for.

---

## 0. Ground rules

- **Original work.** The glider, the world, the islands, the story and the music are all our own.
  The reference images set the mood (warm skies, cloud seas, floating islands). We copy no other
  game's characters, art, UI or locations.
- **Same stack as Still Water**, so the monorepo stays consistent: Three.js (`^0.181`) + Vite 7,
  plain ES modules, no framework, no TypeScript.
- **No asset files.** Meshes, textures, clouds and sound are all generated in code, the way Still
  Water does it. The build stays small, loads fast and has no licensing questions.
- **Desktop first**: keyboard + mouse. Gamepad is a stretch goal. Touch is out of scope for this
  slice.
- **Target**: 60 fps at "Balanced" on a mid-range laptop GPU, with Low / Balanced / High tiers.

---

## 1. Where it lives and how it plugs into the monorepo

```
apps/afterglow/
  experiment.json        # manifest: id "afterglow", number 2, route "/afterglow/"
  package.json           # three + vite, same scripts as still-water
  vite.config.js         # base './', port 5187
  index.html             # canvas, title screen, HUD, pause menu, ending overlay
  README.md              # how to play, controls, dev notes
  PLAN.md                # this file
  src/
    main.js              # boot, renderer, main loop, game state machine
    config.js            # every tuning number in one place: flight, sky keyframes, world layout
    save.js              # localStorage progress + settings (wrapped in try/catch)
    core/
      rng.js             # seeded RNG (the world is the same on every visit)
      noise.js           # simplex/fbm in JS, plus matching GLSL chunks
    sky/
      atmosphere.js      # time of day + storm blender, the single source of colour truth
      skydome.js         # sky shader: gradient, sun disc + glow, moon, stars
      clouds.js          # cloud sea shader + instanced cloud impostors + the reveal cloud deck
    weather/
      storm.js           # storm weight, lightning zones and strikes, downdraft columns
      rain.js            # GPU rain streaks around the camera, splashes when landed
    world/
      islands.js         # procedural floating-island mesh generator
      landmarks.js       # outpost, observatory, wind gardens, archipelago, beacon
      layout.js          # places islands, rings, thermals, wind streams, collectibles
      field.js           # "Thousand Isles": hundreds of instanced small floating rocks
    flight/
      glider.js          # the glider mesh, control-surface animation, wingtip lights, trails
      flight.js          # flight model
      air.js             # air field: wind vector at any point (thermals, streams, storm)
    player/
      walker.js          # simple on-foot controller for landed exploration
    camera.js            # chase, cinematic and look-around camera modes
    gameplay/
      missions.js        # five-mission state machine, scripted beats, transmissions
      pickups.js         # sun fragments, rings, recordings, upgrades
      checkpoints.js     # respawn points, soft fail handling
    audio/
      audio.js           # Web Audio mixer, wind, rain, thunder, motor, variometer, UI sounds
      music.js           # generative ambient score that follows the sky
    post.js              # bloom, colour grading, vignette, grain, sun glare, speed effects
    ui/
      hud.js             # aviation-instrument HUD
      menus.js           # title, pause, settings, ending
    style.css
```

Wiring into the repo (same steps as `apps/_template/README.md`):

- Root `package.json`: add `apps/afterglow` to `workspaces`, add `dev:afterglow` and
  `build:afterglow`, and put `build:afterglow` into `build:static` before `build:site`.
- `.claude/launch.json`: add an `afterglow` configuration on port 5187 so I can preview and test it.
- Root `README.md`: add row 2 to the games table.
- `experiment.json`: `status: "prototype"`, `media: ["webgl", "audio"]`,
  `input: ["pointer-lock", "keyboard"]`, a `capture` block that hides the title card.
- At the end: `npm run capture -- --only afterglow` for the homepage thumbnail.

---

## 2. The five systems

### A. A living sky (`sky/atmosphere.js`, `skydome.js`, `clouds.js`, `post.js`)

One number drives the whole look: **`skyT`**, from 0 (golden hour) to 1 (deep night). On top of
it sits **`storm`**, from 0 to 1. `atmosphere.js` blends a keyframe table and gives every other
system its values for this frame:

| Keyframe | skyT | Sun | Sky / horizon | Clouds | Fog | Grade |
| --- | --- | --- | --- | --- | --- | --- |
| Golden hour | 0.00 | high-ish, warm white-gold | pale gold → soft blue | golden tops, peach shade | light, warm | warm lift |
| Sunset | 0.35 | touching horizon, deep orange | orange band → violet | orange rims, purple bodies | denser, rose | orange/violet split |
| Blue hour | 0.65 | below horizon | indigo → teal glow on horizon | blue-grey, lit from below | blue | cool, crushed blacks |
| Night | 1.00 | moon up | navy → black, full stars | silver moonlit rims | thin, dark blue | blue shadows, gold lights |
| Storm (overlay) | any | hidden | slate, greenish tint | dark, heavy, low | very dense | desaturated, contrast up |

Each frame it outputs: sun/moon direction and colour, sky gradient colours, star visibility,
hemisphere and directional light, fog colour and density, cloud lit/shadow colours, bloom
strength, exposure and colour grading. **All transitions are continuous.** Nothing swaps. `skyT`
eases toward a target that the mission system sets, and it also drifts slowly with distance along
the route, so in five minutes of flying you watch golden hour turn into night.

**Sky dome:** one big sphere with a custom shader: altitude gradient, sun disc with a wide glow
(Mie-style lobe), horizon haze, procedural stars (hashed cells, twinkle) that fade in after
blue hour, a moon disc, and a faint aurora-like band for the finale.

**Clouds**, in three layers. Real raymarched volumetrics are too heavy for most laptops, so:

1. **Cloud sea**: a huge plane below everything (y = 0) with a cheap raymarched-heightfield
   shader (4–8 steps of fbm). Soft rolling tops, self-shadowing toward the sun, slow movement,
   and lit rims from `atmosphere`. Dropping into it means fog and a soft respawn (see Gameplay).
2. **Cloud puffs**: instanced camera-facing impostors with noise-shaped soft edges, lit with a
   fake sun-direction normal, faded when close so flying through them feels like entering cloud
   (fog jumps up, sound muffles). Grouped into banks, towers and the storm wall.
3. **The reveal deck**: a mid-level cloud layer with a shaped hole, placed so that after the
   storm you descend through the opening and see the Thousand Isles below (the "memorable
   moment" in section 6).

**Post:** ACES tone mapping, bloom (sun, beacon, fragments, wingtip lights), per-keyframe colour
grading (lift/gamma/gain), vignette, film grain, light chromatic aberration, a screen-space sun
glare/streak when facing the sun, and a subtle radial speed blur + FOV kick in steep dives.

### B. Gliding that feels good (`flight/flight.js`, `air.js`, `glider.js`, `camera.js`)

A **forgiving energy model**, not a full aerodynamic sim. It has to read as real (dive to gain
speed, climb to spend it) while being hard to mess up.

- **State:** position, velocity, orientation (quaternion), airspeed, motor charge.
- **Pitch (W/S):** W noses down, S noses up, with smoothed input. Climbing trades speed for
  height (`g·sin(pitch)`), diving does the reverse. That gives you dive and climb for free.
- **Lift and drag:** lift scales with airspeed², tuned so level flight sinks slowly (glide ratio
  about 1:18). Drag grows with speed² plus induced drag in tight turns.
- **Steering (A/D):** rolls into a bank. The bank turns the velocity (a coordinated turn), and the
  wings level themselves when you let go. A small yaw assist makes it responsive at low speed.
- **Forgiving stall:** below minimum speed the nose drops gently and the controls go soft. No
  spin and no crash, you just recover speed.
- **Shift, the motor:** a small electric pusher prop gives thrust from a **charge** meter.
  Thermals, wind streams and sun fragments recharge it, so the motor helps but cannot replace
  reading the air.
- **Space, air brake / flare:** adds drag and pitches the nose up slightly, for slowing down and
  landing.
- **The air field (`air.js`):** one function, `windAt(position, time)`, used by flight, particles
  and audio:
  - **Thermals:** vertical columns with a smooth falloff and a lift profile that is strongest in
    the core, shown as shimmering heat haze and rising motes.
  - **Wind streams:** Catmull-Rom curves with a tube radius. Inside, air pushes along the curve
    and gently pulls you toward the middle. Shown as glowing ribbons and streaming particles.
  - **Downdrafts and turbulence:** storm only (see C).
- **Variometer:** an instrument plus a soft rising beep when you are climbing, like a real
  glider's vario. It is how you "feel" a thermal, and it suits the audio-first direction.
- **Camera (C cycles modes):**
  1. **Chase**: behind and slightly above, with lag. FOV widens with speed. The horizon tilts a
     little with the bank. Mouse looks around and eases back to centre.
  2. **Cinematic**: slow drifting crane/orbit shots, letterbox bars, HUD hidden, controls still
     work. For people who just want to watch.
  3. **Close**: tight over-the-shoulder view near the canopy, for speed.
- **The glider model:** built from code: a lathed fuselage, tapered wings with a light airfoil
  shape and dihedral, a T-tail, a glass canopy with the pilot's silhouette, a small rear prop that
  spins with the throttle, ailerons/elevator/rudder that move with input, wingtip nav lights, and
  ribbon trails from the wingtips at speed. Cream and copper colours so it stands out against
  every sky.

**Rule from the brief: the glider must feel good before more locations go in.** Milestone 2 is
all about this, on a small test island with a few thermals and one wind stream.

### C. Storm encounters (`weather/storm.js`, `rain.js`)

The storm is an **environmental challenge**. It never kills you outright.

- **Storm weight** rises as you get near the Storm Archipelago (and in one scripted moment
  earlier, as foreshadowing). It drives the atmosphere overlay, the rain, the fog and the sound.
- **Low visibility:** dense fog, cloud impostors packed close, rain streaks. The wind streams
  through the storm glow brighter, so they become your safe paths.
- **Lightning zones:** marked areas where the clouds glow from inside before a strike (about
  2 s of warning, plus a rising crackle). The strike is a branching bolt mesh, a full-screen
  flash and thunder. If you are inside the zone: a hard jolt, a burst of turbulence, and some
  motor charge lost. Never a game over.
- **Downdrafts:** visible falling rain shafts that push you down. Escape them by diving out
  sideways or catching a stream.
- **Turbulence:** small random forces, camera shake and wing flex that grow with storm weight.
- **Shelter island:** a rocky overhang inside the archipelago. You can land there; the rain sound
  changes, the wind drops away and the storm becomes something you watch. It also works as a
  checkpoint.

### D. Floating islands and discoveries (`world/islands.js`, `landmarks.js`, `layout.js`, `field.js`)

**Island generator:** a top surface (noisy displaced disc with a grassy/rocky vertex-colour
blend) on an inverted, eroded rock cone below, with hanging roots, little waterfalls that fall
off into mist on the bigger ones, and seeded variation. One function makes everything from tiny
rocks to large landmark islands. Small rocks are instanced.

**World route** (about 8–9 km, seen from above; the player flies roughly "north"):

```
                                   ★ THE LAST BEACON (400, 600, -7000)
                                   │  tall tower on a high island, golden light
                         · · · · · │ · ·  Thousand Isles (instanced field, below the reveal deck)
                           ☁ reveal deck with an opening
            ⛈  STORM ARCHIPELAGO (-200, 350, -5200), radius ~900
               shelter overhang · lightning zones · downdrafts · fragment 3
                 ↑ big wind stream
      ✿ WIND GARDENS (-600, 450, -3600): arches, spiral rocks, wind chimes, upgrade
                 ↑
                 ◎ FORGOTTEN OBSERVATORY (300, 520, -2600): needs a thermal to reach, fragment 2
               ↗
     ○○○ ring course along a wind stream, ends at the arch island with fragment 1 (900, 380, -1500)
   ↗
⌂ STARTING OUTPOST (0, 420, 0): hangar, launch ramp, windsock, radio
```

Units are metres. Islands sit between y ≈ 150 and 700, above the cloud sea at y = 0.

**Each landmark has something to find:**

| Location | Built from | Discoveries |
| --- | --- | --- |
| Starting Outpost | hangar, launch rail, windsock, lamp posts, radio mast | the radio message that starts the journey, a journal |
| Forgotten Observatory | cracked dome, giant telescope, catwalks, scattered papers | recording "the sun is dimming", sun fragment 2, glider upgrade: Stabilisers |
| Wind Gardens | stone arches, spiral rock formations, hanging chimes, floating stepping stones | upgrade: Long Wings (glide efficiency), a recording, a hidden grotto |
| Storm Archipelago | jagged spires, an old lightning-rod station, the shelter overhang | sun fragment 3, recording |
| Last Beacon | tall tower, mirror array, empty fragment sockets | the finale |
| Hidden (off route) | 2–3 secret spots: a sunken bell, a wreck, a lone tree | recordings, upgrade: Thermal Vanes (more lift from thermals) |

### E. Ambient sound (`audio/audio.js`, `music.js`)

All synthesised with Web Audio, like Still Water. A mixer with **snapshots** that crossfade:
`flying`, `in-cloud`, `storm`, `landed`, `cinematic`, `finale`.

- **Wind:** filtered noise in layers. Pitch, cutoff and level follow airspeed, with a howl in dives
  and a flutter when you stall. Panned by sideslip.
- **Rain:** a noise bed plus random droplet ticks on the canopy. **When landed, the wind fades
  down and the rain spreads out around you** (wider stereo, more reverb, ground patter), the
  contrast the brief asks for.
- **Thunder:** a low noise burst with a falling low-pass sweep. Distant ones roll; close ones
  crack. It arrives after the flash with a delay based on distance.
- **Motor and mechanics:** a prop hum (saw plus filtered noise) that follows throttle, servo
  clicks when control surfaces move, wing creak under load, a thunk on touchdown.
- **Cloud entry:** a muffled low-pass on everything plus a soft whoosh.
- **Variometer:** soft beeps whose pitch and rate follow climb rate (can be turned off).
- **Music:** generative pads and sparse bells, with a chord set per sky stage. Warm major-ish at
  golden hour, suspended at sunset, a **noticeable key/colour change when night arrives**, tension
  drones in the storm, and a slow swell for the beacon finale.
- Audio starts on the first click (browser rule), from the title screen's Start button.

---

## 3. How a playthrough runs (`gameplay/missions.js`)

A small state machine on one continuous map. Missions set objectives, the `skyT` target, storm
weight, music state and **transmissions**: short typed subtitle messages from an unknown voice
over the radio. No cutscenes that take control away, except the finale camera.

| Mission | Objective | Sky | Teaches / feels like |
| --- | --- | --- | --- |
| 01 The Departure | wake at the outpost, read the radio, walk to the glider, launch off the rail | golden hour | calm, wonder |
| 02 Into the Clouds | follow the wind stream through ~10 rings, catch a thermal, take fragment 1 | golden → early sunset | pitch, bank, streams, thermals, motor |
| 03 The Forgotten Observatory | climb on thermals to the observatory, land, explore on foot, find the recording + fragment 2 | sunset | landing, exploring, story |
| (bridge) Wind Gardens | optional upgrade and secrets, then ride the big stream toward the storm | sunset → blue hour | freedom, choice |
| 04 Into the Storm | cross the archipelago, dodge lightning and downdrafts, shelter, take fragment 3 | storm over blue hour → night | tension, then relief |
| 05 The Last Beacon | come out of the storm, descend through the reveal deck, fly to the beacon, land, place the fragments | night | the payoff |

**Pickups:** sun fragments (3, required), rings (guide the path in M2 and give a little charge),
recordings and journals (optional, about 6, read from a log in the pause menu), upgrades (3,
small and noticeable).

**Landing and exploring:** each landmark has a marked landing pad. Come in slow (Space to flare)
and low. On touchdown the glider rolls to a stop and you can press **E** to climb out. On foot the
pilot is a simple third-person walker on the island's surface (walk, look, E to interact), limited
to the landmark area. Press E at the glider to take off again: a hop launch with a small boost,
or roll off the edge to dive and pick up speed.

**Fail states stay soft:**
- Hitting an island too fast: a bump, a bounce away with a camera jolt and a little charge lost.
  Only a very hard hit fades to the last checkpoint.
- Sinking into the cloud sea: "the clouds catch you". Fade out, then fade back in at the last
  checkpoint with an updraft under you.
- Progress (missions, fragments, discoveries, upgrades, last checkpoint) is saved, with Continue
  on the title screen.

**Ending:** place the three fragments, the beacon lights, a ring of light spreads across the sky
and the islands, the stars brighten into a full starfield with the faint aurora band, short
credits, then **free flight** in the night world.

---

## 4. Controls

| Key | Action |
| --- | --- |
| W / S | pitch down (dive) / pitch up (climb). "Invert pitch" option in settings |
| A / D | bank and steer left / right |
| Shift | motor (uses charge) |
| Space | air brake / flare |
| E | interact / land / climb out / take off |
| Mouse | look around (pointer lock after clicking into the game) |
| C | change camera: chase → cinematic → close |
| H | hide HUD |
| Esc | pause (settings, log, controls) |

On foot: WASD to walk, mouse to look, Shift to jog, E to interact.

---

## 5. HUD and menus (`ui/`)

Minimal futuristic aviation instruments in thin lines and soft glow, out at the screen edges:

- Airspeed tape (left) and altitude tape (right), with a variometer needle next to the altitude.
- A heading strip (top) with a small diamond for the current objective and its distance.
- Motor charge arc and three sun-fragment slots (bottom centre).
- Contextual prompts ("E: land", "thermal"), mission title cards that fade, transmission subtitles.
- Small warnings: STALL, LIGHTNING, DOWNDRAFT.
- The HUD fades out on its own in cinematic mode and when there's nothing to say.

Menus: a title screen with the glider drifting over a live sky (Start / Continue / Settings), a
pause menu (Resume, Settings, Log, Controls), and an ending screen. Settings: quality tier, render
scale, master/ambience/music/vario volume, mouse sensitivity, invert Y, invert pitch, FOV, camera
shake, motion blur on/off.

---

## 6. The moment it's all for

The finale is scripted so it lands every time:

1. Fragment 3 is collected. The storm stream carries you out of the archipelago, still in rain.
2. Storm weight falls over about 20 s. The rain thins and stops, and thunder rolls further away.
3. `skyT` has crossed into blue hour behind the storm. The last red glow sits on the horizon.
4. Ahead, the reveal deck opens. Descending through the gap shows the Thousand Isles: hundreds of
   small floating islands lit by the last light.
5. The music changes to its night chords. Stars fade in.
6. Far away, a small golden point: the Last Beacon, with a soft pulse and its own glow.

---

## 7. Build order (milestones)

Each milestone ends with something playable and tested in the preview browser. The order follows
the brief's eight hours, with flight feel moved up next to the sky, as the brief prioritises.

| # | Milestone | Done when |
| --- | --- | --- |
| M0 | **Scaffold**: app folder, manifest, Vite config, workspace + scripts, launch.json entry | `npm run dev:afterglow` shows a canvas; the hub build sees the manifest |
| M1 | **Sky and world base**: atmosphere blender, sky dome, cloud sea, cloud impostors, fog, lights, post. Debug slider for `skyT` and `storm` | scrubbing 0→1 runs golden → night smoothly with no pops; 60 fps |
| M2 | **Glider and flight**: glider mesh, flight model, air field (thermals + one stream), camera modes, debug flight readout | dives, climbs, turns, thermals and streams all feel good on a test island; no way to get stuck |
| M3 | **World**: island generator, the five landmarks, the route layout, rings, Thousand Isles field, reveal deck | the whole route can be flown end to end and every landmark reads clearly from the air |
| M4 | **Weather**: storm weight, rain, lightning zones and strikes, downdrafts, turbulence, shelter; `skyT` tied to progress | flying into the archipelago builds a storm and flying out clears it, with smooth transitions |
| M5 | **Gameplay**: missions, transmissions, pickups, landing, on-foot walker, upgrades, checkpoints, soft fails, save/continue, ending | a full run from M1 to the ending works, Continue restores progress |
| M6 | **Audio**: mixer and snapshots, wind, rain (with the landed contrast), thunder, motor, mechanics, cloud entry, vario, generative music | each sound responds to the game state; nothing clips; mute and sliders work |
| M7 | **Polish**: HUD, menus, title and ending, glider details (trails, control surfaces, lights), grading pass per sky stage, sun glare, particles | it looks and sounds like the brief; no placeholder UI |
| M8 | **Test and ship**: full playthroughs, a perf pass on all tiers, bug fixes, `npm run build`, thumbnail capture, READMEs | clean production build, a 10–15 min run with no blockers, the card shows on the hub |

**How I'll test.** A debug hook (`?debug` in the URL) adds teleport-to-mission, `skyT`/storm
sliders, free camera, an fps/draw-call readout and air-field visualisation. With it I can drive
the preview browser to each beat, check the console, and take screenshots at every milestone
without flying the whole route each time. Flight feel gets tuned with numbers in `config.js`.

---

## 8. Risks and what I'll cut first if needed

| Risk | Plan |
| --- | --- |
| Clouds cost too much (overdraw from impostors) | cap the count per tier, use soft depth fade, fewer and larger puffs on Low, drop raymarch steps on the cloud sea |
| Flight tuning takes longer than planned | tune it first (M2) and keep all constants in one file; the motor and the forgiving stall cover rough edges |
| On-foot exploration grows too big | keep areas small; the fallback is a "landed" orbit camera where you click glowing interactables, with no walking |
| "Detailed glider" from primitives looks plain | spend the detail on silhouette, moving control surfaces, lights, trails and material contrast instead of polygon count |
| Too much content for one session | in order of what goes first: hidden spots → Wind Gardens upgrade → close camera → gamepad. The five missions, the sky cycle, the storm and the finale stay |
| Audio is quiet or harsh on some speakers | compressor on the master bus, conservative levels, separate sliders |
| Browser support | WebGL2 required (no WebGPU path yet); a friendly message if it's missing |

**Out of scope for this slice:** touch controls, multiplayer, more than one save slot, photo mode,
WebGPU, localisation.
