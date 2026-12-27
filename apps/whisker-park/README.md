# Whisker Park

Phase 5 adds six wandering cats to the procedurally generated WebGL 2 park. Run these commands from the repository root using Node 22.12+ and npm.

```sh
npm install
npm run dev:whisker-park
```

Open [the development preview](http://127.0.0.1:5192/).

- Walk with **WASD** relative to the camera. Hold **Shift** to run.
- Tap **Space** to jump. Steer in the air with **WASD**. Try jumping onto a bench or walking up the playground stairs and down the slide.
- Drag to orbit and scroll to zoom. Right-drag while stopped to pan. The camera returns to the cat when you move.
- On a touchscreen, drag with one finger to orbit or use two fingers to pan and pinch. Movement currently requires a keyboard.
- Use the sliders menu to reset the view and inspect outlines, rim lighting and shadows independently.

## Park cats

Pip (tuxedo) and Maple (calico) start near the opening path. Look for Mist (silver tabby) by the seesaw, Mocha (cream with dark points) on the east trail, Clover (white with lilac patches) to the west and Biscuit (spotted brown) beyond the playground.

- `src/data/cats.ts` defines each cat's markings, colors, size, starting point and walking habits.
- `src/systems/NpcAI.ts` picks short walks near home, checks routes against park obstacles, yields to approaching players and pauses to look around.
- `src/entities/NpcCat.ts` uses the same rig and animator as the player. Offscreen cats keep moving while their visual updates are paused.

## Movement and collision

- `src/systems/Collision.ts` checks nearby boxes, posts and inclined surfaces using a spatial grid. `src/world/ParkCollision.ts` places them using the park layout and generated tree positions. The slide shares its curve with the rendered model.
- `src/entities/Movement.ts` handles acceleration, steering, gravity and landing. Jump input is buffered for 120 ms and remains valid for 85 ms after stepping off an edge.
- Collision uses simplified shapes around solid equipment, tree trunks, benches, the sign and fences. Foliage stays passable. The free orbit camera can still pass behind objects.

Run `npm test -w apps/whisker-park` to check movement, jumping, collision and wandering without starting the game.

## Static build

`npm run build:whisker-park` type-checks the project and writes the static site to `dist/` using relative asset URLs. To set an explicit hosting path, run `npm run build:whisker-park -- --base=/whisker-park/`. Serve the output over HTTP using `npm run preview -w apps/whisker-park` or a static host.

## Rendering

- `src/core/` handles WebGL setup, frame timing, quality limits, keyboard input and the third-person follow camera.
- `src/entities/` contains the procedural cat model, canvas-painted markings, movement and animation. Distance travelled drives the gait cycle. The cat tucks its paws in flight and compresses on impact. Soft contact shadows follow the body and paws independently of the park's static shadow map.
- `src/style/` contains the toon shader, outlines, lighting and procedural sky. The directional shadow map uses static silhouettes and refreshes when the light preset changes. Grass and leaves sway in the vertex shader.
- `src/data/worldLayout.ts` stores the trails, playground locations, benches and principal plantings in metres. The opening camera looks toward negative Z.
- `src/world/` constructs the park. The same canvas paths determine the ground texture and grass exclusion mask. Vegetation uses spatial batches and instanced grass with distance-based density.
- `src/preview/` contains the lighting presets, inspection controls and control hints.
