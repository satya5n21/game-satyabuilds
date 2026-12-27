# Game studio playbook

**Status: built on 26 December 2026.** The skill works in any project and is installed for this user in
`~/.claude/skills/game-studio/`; that copy is the one to maintain. `game-studio.zip` beside this file is the same skill
for other computers. This playbook is background: where the two differ, the skill is right. Main differences: the
third-party `game-loop` skill is left out, the companion skills are bundled inside the skill as guides, and the audio
and playtest tools live in `~/.game-studio/`.

Facts checked on 26 December 2026. Repos, versions and licences change, so recheck anything older than about
two months before relying on it.

Each claim about a tool carries one of these labels:

- **Tested**: run on this PC on the date above, and it worked.
- **Documented**: stated by the project's own docs, not run here.
- **Reported**: from third parties, not confirmed.

## 1. What the skill should do

Take a one-line game idea and produce a playable, tested game with its own art, sound, music and voice.

- **Default target:** a Three.js + Vite browser game in this repo, under `apps/<name>/`.
- **Other targets, only when asked:** 2D web (Phaser or PixiJS), Unity, Unreal.
- **People still decide:** the idea, the look, whether it is fun, and when to publish. The tools do not replace
  taste or playtesting by a person.

## 2. This machine

| Item | Value | Consequence |
| --- | --- | --- |
| GPU | RTX 4060, 8 GB, about 3.6 GB in use by the desktop when checked | Run one AI model at a time. Close browsers and launchers first |
| RAM / CPU | 31 GB / Ryzen 5 7600X | Enough for CPU offload |
| Disk | C: 777 GB free, D: 137 GB free | Keep model weights on C: |
| OS | Windows 10, WSL2 with Ubuntu-22.04 and Debian | Linux-only tools go in WSL |
| Installed | Node 22, Python 3.14, ffmpeg, git, Docker | |
| Missing | uv, Blender, espeak-ng, conda, Godot | Install only when a step needs it |

Python 3.14 is too new for some of these tools: Kokoro needs below 3.14, ACE-Step 3.11-3.12, UniRig 3.11. Use
`uv` to supply the right version for each tool.

## 3. The tools

### Use by default

| Role | Tool | Version checked | Licence | Status |
| --- | --- | --- | --- | --- |
| Design and engine knowledge | [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | 3.1.0 | Apache-2.0 | Playtest script **tested**; the rest documented |
| Playtester | `web-game-playtest`, from the same repo | 3.1.0 | Apache-2.0 | **Tested** on Metropolis |
| World art direction | `world-taste`, already in `.claude/skills/` | local | local | Already used by this repo |
| Sound effects | [jsfxr](https://github.com/chr15m/jsfxr) | 1.4.1 | Unlicense | **Tested**, 10 presets to WAV |
| Voice | [Kokoro](https://github.com/hexgrad/kokoro), through `kokoro-js` | 1.2.1 | Apache-2.0 | **Tested** on CPU, 5 s of speech in 3 s |
| Music | [ACE-Step 1.5](https://github.com/ACE-Music/ACE-Step-1.5) | 0.1.8 | MIT | Documented for 8 GB; about 10 GB of weights |
| 3D modelling | [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender) | 2.7.0 | GPL-3.0 | Documented; needs Blender |

### Use when the game needs it

| Role | Tool | Version checked | Licence | Status |
| --- | --- | --- | --- | --- |
| 2D character animation | [Rigby2D](https://github.com/jaisurya-dev-art/rigby2d) | 0.6.2 | MIT or Apache-2.0 | **Tested**: MCP server starts, 70 tools. No rig made |
| Unity | [unity-mcp](https://github.com/CoplayDev/unity-mcp) | 10.3.0 | MIT | Documented; needs Unity 2021.3+ |
| Unreal | [EngineWire (Unreal_mcp)](https://github.com/ChiR24/Unreal_mcp) | 0.6.0 | MIT | Documented; stable release covers UE 5.0-5.8 |
| Studio process | [Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) | 1.3.0 | MIT | Documented. Separate project only, see below |
| Procedural textures | [Material Maker](https://github.com/RodZill4/material-maker) | 1.8 | MIT | Documented. A manual app; its CLI only exports finished `.ptex` files |

### Too heavy to run as published on 8 GB

| Role | Tool | Published requirement | What to do instead |
| --- | --- | --- | --- |
| Image to 3D | [TRELLIS.2](https://github.com/microsoft/TRELLIS.2) | 24 GB VRAM, tested only on Linux | Hugging Face demo, a rented 24 GB GPU, or [ComfyUI's workflow](https://docs.comfy.org/tutorials/3d/trellis2). 8 GB at 512³ is **reported**, not confirmed |
| Text to animation | [HY-Motion 1.0](https://github.com/Tencent-Hunyuan/HY-Motion-1.0) | 26 GB (Lite: 24 GB) | Mixamo clips, or the hosted demo. An 8 GB [ComfyUI node](https://github.com/jtydhr88/ComfyUI-HY-Motion1) is **reported** |
| Auto-rigging | [UniRig](https://github.com/VAST-AI-Research/UniRig) | 8 GB, which leaves no room for the desktop | Mixamo for humanoids, Blender for the rest, or UniRig in WSL as an experiment |

UniRig's own README points to its successor, [SkinTokens](https://github.com/VAST-AI-Research/SkinTokens), which
needs 14 GB.

### Leave out

- **[Genex](https://github.com/genex-games/genex-desktop)** as a playtester. It is a complete competing desktop
  app, not a testing component. Its Windows build is an unsigned preview, and asset generation uses paid credits.

### Traps the skill must know

1. **HY-Motion's licence** excludes the EU, UK and South Korea, and that covers its output too. A public website
   reaches those places, so do not ship HY-Motion animation in a published game without legal advice.
2. **HY-Motion cannot do** animals, seamless loops, in-place cycles or two-person motion. Game walk cycles are
   loops, so it is a poor fit even on a large GPU.
3. **TRELLIS.2 is MIT, but it depends on nvdiffrast**, whose licence is non-commercial. Check this before commercial use.
4. **mcp-for-blender runs any Python the AI writes.** Set `BLENDER_MCP_SAFE_MODE=1`. It sends anonymous usage data
   unless `DISABLE_TELEMETRY=true`.
5. **Claude-Code-Game-Studios takes over a project** with its own `CLAUDE.md`, settings and hooks. Never copy it
   into this repo. Its author says the Godot, Unity and Unreal route has not been shown to work yet.
6. **jsfxr's `tone` preset** returned one `NaN` sample per buffer in every test. Use its WAV output, which played
   normally, or replace `NaN` with 0 before using the raw buffer.
7. **Kokoro reads clearly but is not an actor.** Use it for narration, guides and radio lines, not for shouting or crying.

## 4. Setup

Install in tiers. Do not install everything up front. Ask before each large download.

### Tier 1: enough for a complete browser game

Run from the repo root. Install selected skills, not all 82: every installed skill's description takes up context.

```powershell
npx skills add gamedev-skills/awesome-gamedev-agent-skills --skill game-feel
```

Repeat with `--skill` for: `level-design`, `audio-design`, `input-systems`, `camera-systems`,
`performance-optimization`, `threejs-gltf-loading`, `web-game-playtest`. For 2D add `phaser-core` or
`pixijs-rendering`, plus one genre skill if it matches, such as `platformer`.

Where `threejs-materials-lighting` or `game-visuals` would overlap with `world-taste`, `world-taste` wins.

Audio tools stay out of the games' dependencies. Keep them in `tools/game-studio/` with their own `package.json`:

```powershell
npm install --prefix tools/game-studio jsfxr@1.4.1 kokoro-js@1.2.1
```

### Tier 2: music

```powershell
winget install --id=astral-sh.uv -e
```

```powershell
git clone https://github.com/ACE-Music/ACE-Step-1.5.git C:\ai\ACE-Step-1.5
```

In that folder run `uv sync`, then `uv run acestep-api` (port 8001). Settings for this GPU: the 2B turbo model
(`acestep-v15-turbo`), the 0.6B language model, the `pt` backend, INT8 and CPU offload on. The XL models need 12 GB or
more.

### Tier 3: 3D modelling

Install Blender, then:

```powershell
uvx mcp-for-blender setup
```

Add `BLENDER_MCP_SAFE_MODE=1` and `DISABLE_TELEMETRY=true` to the server's `env`. Prefer this over the
`irm ... | iex` installer, which runs a remote script unseen.

### Tier 4: only for a specific game

- **Rigby2D:** clone it, then `claude mcp add rigby2d -- node <path>/src/mcp/server.js --root <project>`.
- **Unity:** Package Manager > Add from git URL >
  `https://github.com/CoplayDev/unity-mcp.git?path=/MCPForUnity#v10.3.0`, then Window > MCP for Unity >
  Configure All Detected Clients.
- **Unreal:** install EngineWire from Fab, enable it, restart the editor, then add the MCP server using the token in
  `<project>/Saved/MCP/capability-token`. Treat that token as a password and never commit it.

## 5. The workflow

Each step has a gate. Do not start the next step until the gate passes.

### Step 1: Brief

Ask at most one round of questions: genre, player goal, look, controls, session length. Accept "you pick".
Write `apps/<name>/BRIEF.md`, one page: the idea in the person's own words, the first minute of play, the core loop,
win and fail states, art direction, an asset list, and what is out of scope.

**Gate:** the person approves the brief.

### Step 2: Grey-box prototype

Copy `apps/_template/`, then follow its README for the manifest, workspace and scripts. Build the core loop with
plain shapes and no assets. Expose a small read-only state in development builds for testing:

```js
if (import.meta.env.DEV) window.render_game_to_text = () => JSON.stringify({ phase, score });
```

**Gate:** the loop can be started, won, lost and restarted, a playtest plan proves it, and the person has played it
and says it is worth continuing. If it is not fun with boxes, change the design now.

### Step 3: Asset list

Turn the brief into a table: name, type, source, budget, licence, status. Choose the first source that works:

1. Code: procedural geometry, shaders, canvas textures. Best fit for this repo, with nothing to download.
2. CC0 libraries such as Poly Haven, Kenney and Quaternius. Confirm the licence on each asset's page.
3. Blender through MCP, for hard-surface props and set pieces.
4. AI generation, for hero assets that justify the setup.

**Gate:** every asset has a source and a licence that allows public release.

### Step 4: Visuals

Follow `world-taste` for the world, light and materials. For each 3D model:

1. Export GLB with real-world scale, the origin at the base and applied transforms.
2. Compress it: `npx @gltf-transform/cli optimize in.glb out.glb --texture-compress webp`.
3. Check it in the game, not only in Blender.

Starting budgets for the web: under 10k triangles per prop, under 30k per main character, 1K textures by default,
under 15 MB for the first load. Raw TRELLIS.2 output is far denser (its example exports up to a million faces with a
4K texture), so always reduce it.

For characters: rig in Mixamo or Blender, use loopable clips, and retarget in Blender.

**Gate:** screenshots match the art direction and the frame rate holds on a mid-range machine.

### Step 5: Audio

**Effects.** Generate about eight candidates per event and let the person choose. Save the chosen parameters next to
the WAV so the sound can be recreated.

```js
const { sfxr } = require('jsfxr');
const { writeFileSync } = require('node:fs');
const params = sfxr.generate('pickupCoin'); // laserShoot, explosion, powerUp, hitHurt, jump, blipSelect, click
const wav = Buffer.from(sfxr.toWave(params).dataURI.split(',')[1], 'base64');
writeFileSync('pickup.wav', wav);
writeFileSync('pickup.json', JSON.stringify(params, null, 2));
```

These sound retro. For realistic footsteps, wind or water, use CC0 recordings or Web Audio synthesis.

**Voice.** Keep lines in a JSON file, one entry per line of dialogue, and always show subtitles.

```js
import { KokoroTTS } from 'kokoro-js';
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
const audio = await tts.generate('Welcome back, pilot.', { voice: 'af_heart' }); // 28 voices, see tts.voices
audio.save('line-001.wav');
```

The first run downloads the model. Give each character one fixed voice.

**Music.** `POST http://localhost:8001/release_task` with `prompt` and `audio_duration` (10 to 600 seconds), poll
`POST /query_result` until `status` is 1, then download the returned `/v1/audio` URL. Read `docs/en/API.md` in the
clone for the current parameters. Ask for instrumental music. Generated tracks do not loop cleanly, so crossfade the
ends.

Convert everything for the web, for example
`ffmpeg -i in.wav -af loudnorm=I=-16:TP=-1.5 -c:a libmp3lame -q:a 4 out.mp3`. Start audio only after a click or key
press, and include a mute control.

**Gate:** the person has listened to it. Claude cannot judge how audio sounds, only that files are valid and not silent.

### Step 6: Game feel

Tune controls, camera, hit feedback, difficulty and restart speed. Change one thing at a time and replay the same
route after each change.

**Gate:** the person confirms the controls feel right.

### Step 7: Playtest

Start the dev server, then run from the repo root, where Playwright is already installed. Adjust the skill path if the
installer put it elsewhere:

```powershell
node .claude/skills/web-game-playtest/scripts/playtest.mjs http://127.0.0.1:5188 --plan plan.json --out .playtest/run-01 --channel msedge
```

A plan must include real input followed by a check. This shape ran successfully on Metropolis:

```json
{
  "viewport": [1280, 720],
  "steps": [
    {"visible": "#st-go"},
    {"click": "#st-go"},
    {"visible": "#hud"},
    {"down": "KeyW"},
    {"capture": "walk"},
    {"up": "KeyW"},
    {"expectText": ["#mm-n", "N"]},
    {"capture": "after"}
  ]
}
```

That check only proves the HUD is drawn. For a real test, assert something the input changed, such as score or phase.
Exit code 0 is a pass, 1 a failure or browser error, 2 a bad plan. Open the screenshots even on a pass. Cover start,
win, lose, restart, a small laptop screen and a phone. Keep `.playtest/` out of git.

**Gate:** zero errors, screenshots inspected, and one person other than the maker has played it.

### Step 8: Release

1. Complete `experiment.json`, then run `npm run build` and `npm run capture`.
2. Write `apps/<name>/CREDITS.md`: every asset, tool, source and licence, and which assets were AI-generated.
3. Preview with `npm run preview`.
4. Commit, push and deploy only when the person asks.

## 6. Rules for the skill

1. Ask before downloads over 500 MB, installs, paid services, publishing and deploying.
2. Pin versions. Do not install from a branch tip or pipe a remote script into a shell.
3. Run one GPU model at a time and stop it afterwards. Check `nvidia-smi` first.
4. Never say an asset or feature works without having run it. Say what was not tested.
5. If a tool fails twice, use the fallback in section 7 and say so.
6. Keep model weights, virtual environments and raw exports out of git.
7. Prefer fewer tools. Most games in this repo need Tier 1 only.

## 7. Fallbacks

| If this fails | Use |
| --- | --- |
| ACE-Step | acemusic.ai, CC0 music, or generative music in Web Audio |
| kokoro-js | Kokoro in Python 3.12 with espeak-ng, or subtitles only |
| jsfxr | sfxr.me in a browser, or Web Audio synthesis |
| Blender MCP | Procedural Three.js geometry, or CC0 models |
| TRELLIS.2 | Its hosted demo, or model it in Blender |
| UniRig or HY-Motion | Mixamo |
| Playtest script | A direct Playwright script; `playwright` is already a dev dependency |

## 8. Skill layout

```text
.claude/skills/game-studio/
  SKILL.md                 workflow, gates and rules; under 300 lines
  references/
    tools.md               section 3: tools, licences, traps
    setup.md               sections 2 and 4
    audio.md               step 5 in full
    engines.md             Unity, Unreal and 2D differences
  scripts/
    check-env.mjs          reports installed tools, free VRAM and disk; changes nothing
    make-sfx.mjs           preset + count -> WAV files and parameters
    make-voice.mjs         lines.json -> WAV files
    make-music.mjs         prompt + seconds -> track, through the ACE-Step API
  templates/
    BRIEF.md
    assets.md
    CREDITS.md
    playtest-plan.json
```

`SKILL.md` description to start from:

> Build a complete browser game from an idea: brief, prototype, art, sound, music, voice, playtest and release. Use
> when the user asks to make, prototype or finish a game, or to create game assets or audio. Defaults to Three.js in
> this repo; supports Phaser, Unity and Unreal on request. For the look of a 3D world, use world-taste.

The skill is finished when:

- `check-env.mjs` runs on this PC and reports correctly.
- Each script has produced a real file, or its missing requirement is clearly reported.
- A tiny test game goes through steps 1 to 7 using Tier 1 only, with a passing playtest.
- "Make me a small game about X" triggers it, and "fix this CSS" does not.

## 9. Prompt to build the skill

> Read `docs/game-studio-playbook.md` and build the `game-studio` skill it describes in `.claude/skills/game-studio/`.
> First recheck the versions, licences and hardware requirements in section 3 and tell me what changed. Use Tier 1
> only, and ask before installing anything from another tier. Write the scripts, run each one, then prove the skill by
> making a tiny game through step 7. Tell me plainly what you could not test.
