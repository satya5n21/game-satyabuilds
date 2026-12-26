# Asset credits

Some surfaces and props are photographs and scans from [Poly Haven](https://polyhaven.com), licensed [CC0](https://polyhaven.com/license). Credit is not required and is given with thanks. `tools/build-assets.ts` shrinks, simplifies and recolours them; the results are in `public/assets`.

| Used for | Poly Haven asset |
|---|---|
| Asphalt | [asphalt_02](https://polyhaven.com/a/asphalt_02) |
| Pavement and dark concrete | [concrete_pavement_02](https://polyhaven.com/a/concrete_pavement_02) |
| Brick | [red_brick_03](https://polyhaven.com/a/red_brick_03) |
| Green plaster | [damaged_plaster](https://polyhaven.com/a/damaged_plaster) |
| Shipping containers (blue and ochre are recoloured) | [rusty_painted_metal](https://polyhaven.com/a/rusty_painted_metal) |
| Corrugated iron | [worn_corrugated_iron](https://polyhaven.com/a/worn_corrugated_iron) |
| Concrete barrier | [concrete_road_barrier_02](https://polyhaven.com/a/concrete_road_barrier_02) |
| Covered car | [covered_car](https://polyhaven.com/a/covered_car) |
| Roller shutters | [rollershutter_door](https://polyhaven.com/a/rollershutter_door) |
| Roof cooling units | [exterior_aircon_unit](https://polyhaven.com/a/exterior_aircon_unit) |
| Rubbish bags | [trashbag](https://polyhaven.com/a/trashbag) |
| Barrel | [Barrel_02](https://polyhaven.com/a/Barrel_02) |
| Wooden crates | [wooden_crate_02](https://polyhaven.com/a/wooden_crate_02) |
| Cardboard box | [cardboard_box_01](https://polyhaven.com/a/cardboard_box_01) |
| Tyres | [old_tyre](https://polyhaven.com/a/old_tyre) |
| Weeds | [weed_plant_02](https://polyhaven.com/a/weed_plant_02) |
| Manhole covers | [water_manhole_cover](https://polyhaven.com/a/water_manhole_cover) |

## Works that must be credited

These were downloaded from Sketchfab by the project's owner and are licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The game names their authors on its Credits page. All were changed, as noted.

| Used for | Work and author | Changes |
|---|---|---|
| Vesk-9 in first person and its movements, gloved arms with every weapon and while healing | [SMG FPS Animations](https://sketchfab.com/3d-models/smg-fps-animations-ca37ea9148dc4fcc9cc632175d311b23) by [Cransh](https://sketchfab.com/ccransh). Its author credits the gun, "Masterpiece Arms 30 SST SMG", to eNse7en and the arms, "fp-arms", to DJMaesen (bumstrum) | Maker's names, badges and serial numbers painted out, images made smaller and recoloured, movements resampled and retimed (`tools/build-hands.ts`) |
| Open wrecks | [Abandoned Generic Sedan 1](https://sketchfab.com/3d-models/abandoned-generic-sedan-1-game-ready-6a2169dafc254f399387a679305bb1bf) by [Rashad Ibrahimli](https://sketchfab.com/rashad-ibrahimli) | Simplified, doors, bonnet and boot closed, recoloured (`tools/build-assets.ts`) |
| Crashed cars | [Crashed Abandoned Car](https://sketchfab.com/3d-models/crashed-abandoned-car-game-ready-66ef51a84c9843dda53bf0b4b9020011) by [Rashad Ibrahimli](https://sketchfab.com/rashad-ibrahimli) | Simplified, straightened, recoloured (`tools/build-assets.ts`) |

### Footsteps

From [Footsteps on different surfaces](https://opengameart.org/content/footsteps-on-different-surfaces) by congusbongus, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The Credits page names the recording artists too. Changes: volume, and compressed to MP3.

| Used for | Original recording |
|---|---|
| Concrete and tarmac | [footstep-concrete.wav](https://freesound.org/people/swuing/sounds/38873/) by swuing, CC BY 3.0 |
| Earth and carpet | [footstep-grass.wav](https://freesound.org/people/swuing/sounds/38874/) by swuing, CC BY 3.0 |
| Metal | [fboots on aluminum ladder 01](https://freesound.org/people/Eelke/sounds/462598/) by Eelke, CC BY 3.0 |
| Gravel | [Gravel Footsteps](https://freesound.org/people/Ali_6868/packs/21608/) by Ali_6868, CC0 |

## Recorded sounds that need no credit

All [CC0](https://creativecommons.org/publicdomain/zero/1.0/), named with thanks. `tools/build-sounds.ts` cuts, levels and packs them into `public/assets/sounds.mp3`.

| Used for | Source |
|---|---|
| Gunshots near and far | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney |
| Magazine in, pump forward | [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds) by SpringySpringo |
| Magazine out, bolt | [Handgun reload sound effect](https://opengameart.org/content/handgun-reload-sound-effect) by zer0_sol |
| Pump back, shotgun shells | [Shotgun reload sound effects](https://opengameart.org/content/shotgun-reload-sound-effects) by zer0_sol |
| Steps on wood, bullets on concrete, glass, training target, door opening, lock, machinery | [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck |
| Bullets on metal and wood, door closing | [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) by rubberduck |
| Indoor hum, generator, goods lift | [30 CC0 SFX loops](https://opengameart.org/content/30-cc0-sfx-loops) by rubberduck |
| Rain | [Rain (loopable)](https://opengameart.org/content/rain-loopable) by Ylmir |

Everything else is original. There are no third-party fonts.

| Asset | Source |
|---|---|
| Other textures, sky, signs | Generated at load time by `src/render/textures.ts` and `src/render/world.ts` |
| Other weapons, enemies, other props | Built from simple shapes in `src/render` |
| Other sound effects, reverb, alarm and voices | Synthesised at load time by `src/audio/synth.ts` |
| Baked light | Computed from the level by `tools/bake.ts` |
| Fonts | Whatever the player's system provides |

Library: [three.js](https://threejs.org), MIT licence.

Weapon names, factions and signs are invented. The Vesk-9's model in first person follows a real weapon's shape, without its names or badges.
