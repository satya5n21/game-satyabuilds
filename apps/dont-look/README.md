# Don't Look

A first-person hide-and-survive horror game. The power at Site-19 is out and SCP-096 has left its
cell. Find three keycards and open Gate B without ever seeing its face.

Three.js + Vite, no image or audio assets: textures are drawn on canvases at load time and every
sound (the crying, the screaming, the facility hum) is synthesised with Web Audio.

```sh
npm run dev:dont-look     # from the repository root, http://127.0.0.1:5182
npm run build:dont-look
```

## How it plays

- **Exposure.** If its face is on screen, unblocked, and turned toward you, an exposure meter fills.
  It fills faster when the face is close, centred, and lit (ceiling lights or your flashlight), and
  slower through fog. It drains slowly once you look away. When it fills, SCP-096 screams for seven
  seconds and then runs you down.
- **Hiding.** Hold Space (or the right mouse button) to close your eyes: you can still shuffle along
  slowly. Lockers (E) hide you completely while it wanders past. Once it is enraged, nothing hides you.
- **Noise.** Sprinting, slamming a locker, or opening the gate makes noise. If it hears you it stops,
  turns toward the sound, and wanders over, which usually means it is now facing you.
- **Phones and tablets.** Play in landscape. Your left thumb drags a floating stick to move, and your
  right thumb drags anywhere else to look. Hold **EYES** to close your eyes; **USE** lights up when there
  is something to pick up or hide in; **RUN** toggles sprinting until you let go of the stick; **LIGHT**
  toggles the flashlight. The game pauses if you turn the phone upright or switch apps.
- **Its behaviour.** It wanders the facility crying, often toward your area, and sometimes sits in a
  corner with its face in its hands (mostly safe unless you get in front of it and close).

## Code

| File | What it does |
| --- | --- |
| `src/config.js` | The ASCII facility map, light positions and gameplay tunables. |
| `src/level.js` | Builds the facility, collision, line of sight and BFS pathfinding. |
| `src/scp096.js` | The procedural SCP-096 model, its poses and gait, and its state machine. |
| `src/audio.js` | Web Audio synthesis: ambience, positional crying/screaming, heartbeat, stingers. |
| `src/textures.js` | Canvas textures (concrete, tiles, lockers, signs) and film grain frames. |
| `src/main.js` | Game loop, player controller, the exposure test, HUD and menus. |

Use `window.__dontlook` in the browser console to inspect the live state.

## Licence note

SCP-096 was created by Dr Dan on the [SCP Foundation wiki](https://scp-wiki.wikidot.com/scp-096) and
is licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The game credits it on
the title screen. Because of the share-alike terms, the SCP-derived content in this folder (the
character, its description and the game's text about it) should be treated as CC BY-SA 3.0 rather
than the repository's MIT licence.
