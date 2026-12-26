# From toy to real

Why a code-built scene looks like a toy, and tested recipes for the parts the other files don't cover: cliffs and
boulders, snow and moss, waterfalls, and flowers. Added to this repo's copy of world-taste on 26 December 2026, after a
reel that turned a flat valley realistic in ten steps. Keep these files when you update the skill:
`references/realism.md`, `assets/lib/realism*.js`, and the lines in `SKILL.md` and `assets/lib/README.md` that name them.

## Why does it look like a toy?

Look at a screenshot, find what you see on the left, and fix that. Go from the top: the first rows change a frame most.

| What you see | What is missing | Where |
|---|---|---|
| No clear sun side; everything evenly lit | One low sun, a dim sky fill, shadows | `systems.md`, Sky and sun; `assets/lib/lighting.js` |
| Things don't shade each other: a bright forest behind a cliff | Shadows that reach that far, soft at the edge | `lighting.js` (cascades), or a tight shadow camera |
| Hills and mountains like smooth plaster | Displacement: broad mass, then ridges, then grain | Mountains, below; `systems.md`, Terrain |
| Cliffs like folded paper or melted wax | Fracture blocks, ledges and dark creases | Cliffs, below |
| One flat colour per object | Procedural surface: tone, patches, roughness and bumps together | Rock material, below; `assets/lib/terrain.js` |
| Texture smeared down vertical faces | Projection from three sides instead of from above | Rock material, below |
| Snow or moss painted on in a straight band | Growth that follows slope, height, damp and shade | Snow and moss, below |
| Trees like green cones | Alpha-cut needles on real branches | `assets/lib/trees.js` |
| Bare ground between a few props | Instanced grass and flowers in the thousands | `grass.js`; Flowers, below |
| Leaves and petals like painted card | Light passing through them toward the camera | `shading.js`; Flowers, below |
| Water like blue plastic | Mirror of the shore, depth colour, shoreline | `assets/lib/water.js` |
| Water that is a still picture | Moving normals; streaks that speed up as they fall | `water.js`; Waterfall, below |
| Far things as crisp as near ones | Aerial haze, and mist that pools low | `assets/lib/atmosphere.js` |
| Lit windows that are just yellow | Emissive above 1 with a little bloom, light on the ground nearby | `systems.md`, Render setup |

The reel added light and mist last because that makes a good reveal. Build the other way round, as `SKILL.md` says: sun
and sky come early, because every surface is judged under them.

## The files

| File | Use it for |
|---|---|
| `assets/lib/realism.js` | Shapes, textures, flower scatter and the whole waterfall. Works with either renderer |
| `assets/lib/realism-webgl.js` | Rock and flower materials for `WebGLRenderer` |
| `assets/lib/realism-webgpu.js` | The same functions for `WebGPURenderer`, which the kit uses |
| `assets/lib/realism-defaults.js` | Default rock colours and sizes, shared by both |

They need `core.js` beside them, and the WebGPU file also needs `shading.js`. `new-world.mjs` copies them all. Rendered on
three.js 0.181 and 0.187 (WebGL) and 0.187 (WebGPU). The WebGL materials patch three's shaders, so check them after a three upgrade.

## Cliffs and boulders

```js
import * as THREE from 'three';
import { cliffGeometry, boulderGeometry } from './lib/realism.js';
import { createRockMaterial } from './lib/realism-webgl.js';      // or realism-webgpu.js

const rock = createRockMaterial({
  sunDir, scale: 8,                          // metres one tile of detail covers
  wet: { line: waterLevel, height: 3 },      // dark, shiny band above the water
  moss: { amount: 0.9, top: 60 },
});
const cliff = new THREE.Mesh(cliffGeometry({ width: 78, height: 34, depth: 34, seed: 3, notch: { x: 4, width: 10, depth: 7, dip: 5 } }), rock);
cliff.position.set(0, waterLevel - 3, -46);  // sunk 3 m: the base is open
cliff.castShadow = cliff.receiveShadow = true;
scene.add(cliff);
```

- The shape is built in layers: vertical buttresses, ledges, big broken blocks, small blocks, grain. The blocks do the
  most work. Smooth noise alone looks like melted wax at any strength.
- `scale` decides how big the rock feels. About a fifth of a cliff's height; 2 to 3 for boulders; 70 to 150 for mountains.
  The same number on everything makes the cliff look like a pebble.
- Give boulders their own material with a smaller `scale` and `wet.height`. Use three or more seeds, turn and scale every
  copy, and sink each one 10 to 30%.
- Try several seeds and look at the outline against the sky. A flat top edge gives it away first.
- The default cliff is about 125,000 triangles. For one far away use `columns: 140, rows: 60`, about 22,000.

## Mountains, snow and moss

```js
import { mountainGeometry } from './lib/realism.js';

const range = new THREE.Mesh(
  mountainGeometry({ width: 2600, depth: 1000, height: 430, seed: 6 }),
  createRockMaterial({ sunDir, scale: 70, light: 0x8b8d92, dark: 0x34373d, snow: { line: 130, soft: 50, steep: 0.48 } }),
);
range.position.set(100, -10, -900);
```

- Keep the ridge spacing (`feature`) at 1.5 to 2 times the height. Closer than that and mountains turn into needles. Most
  of the height should come from a broad mass, with ridges only cutting into it.
- **Snow:** `line` is the height in metres where it starts and `soft` how ragged that edge is. `steep` is how level the
  ground must be to hold it: 0.45 to 0.5 leaves dark rock ribs between white faces, higher leaves only ledges white.
- Snow is never pure white. It takes the sun's colour in light and the sky's in shade, so keep `snowColor` pale blue-grey.
- **Moss** picks level ledges, creases, damp and the side away from the sun. Lower `amount` before changing its colour.
  Moss on every surface reads as green paint.
- For snow on your own terrain mesh, use the same material and give the geometry an `aCavity` attribute (all zeros is fine).

## Waterfall

```js
import { createWaterfall } from './lib/realism.js';

const falls = createWaterfall({ ...cliff.geometry.userData.fall, base: 3, width: 5.5, light: 0x8d8f96 });
cliff.add(falls.group);                      // added to the cliff, so it turns and moves with it
// every frame, time in seconds:
falls.update(time);
```

- `userData.fall` comes from the cliff's `notch`: the lip, and how far out the water must land to clear the wall. Without
  it, pass `top` (a `Vector3`) and `reach` yourself. Water that sinks into the rock is the most common fault.
- `base` is the pool's surface in the same space as `top`. Here the cliff is sunk 3 m, so the water is at 3.
- Streaks speed up as they fall. Water scrolling at one speed looks like a conveyor belt.
- Spray is not lit by the scene. `light` is the colour of light at the **foot** of the fall: a grey-blue in shade, close to
  the sun's colour in sun. Too bright and it becomes a glowing ball. With a day cycle call `falls.setLight(color)`.
- Put two or three boulders in the pool where the water lands, and add the sound: filtered noise that gets louder nearby.
- With the kit's mirror water nothing else is needed: the fall shows in the reflection by itself.

## Flowers

```js
import { createFlowers } from './lib/realism.js';
import { createFlowerMaterial } from './lib/realism-webgl.js';    // or realism-webgpu.js

const flowerMat = createFlowerMaterial();
scene.add(createFlowers({
  material: flowerMat, heightAt, accept: (x, z) => heightAt(x, z) > waterLevel + 0.4,
  drifts: [{ x: -5, z: 39, radius: 4, count: 70 }, { x: 6, z: 40, radius: 5, count: 90 }],
}));
scene.add(createFlowers({ material: flowerMat, heightAt, kind: 'daisy', height: [0.4, 0.62], tints: [0xffffff, 0xf4f2ea], drifts: [{ x: 0, z: 42, radius: 7, count: 130 }] }));
// every frame:
flowerMat.userData.update(time);
```

- Plant drifts, not a sprinkle. Each drift has one main colour with a few strays, like the wildflower direction (#19).
- They glow when the camera looks toward the sun, so put the best drift between the hero camera and a low sun. Shadows
  switch the glow off, so check no tree or cliff shades that drift.
- Keep grass shorter than the flowers near the camera, or only the tips show.
- A lupin is about 900 triangles. A few hundred near the camera is fine; do not cover a whole hillside.

## Limits

- The rock is good from about 3 m away. Closer, blend in a scanned CC0 texture.
- Cliffs have no real overhangs or caves. Use a model for an arch.
- The waterfall is one clean drop. For a cascade, chain several short ones over ledges.
- Flowers do not have a simpler version for distance.
