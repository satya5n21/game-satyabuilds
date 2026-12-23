# BLACKOUT: DISTRICT ZERO — game specification

A realistic single-player first-person tactical extraction shooter **for the browser**. It must be fun
for hours: not an FPS prototype, a shooting gallery or a set of disconnected mechanics.

- Sections 1–16 describe the finished game. Section 17 decides **when** each part is built and wins on timing.
- Numbers are starting values. Tune them through testing and log the changes in `DEVELOPMENT_LOG.md`.
- Priority order when goals compete: working build, gunplay, enemy AI, first-person movement, extraction
  loop, combat environments, long-term progression, visual presentation.

> **Change from the original brief (owner's decision, 2026-12-23):** the brief asked for Unreal Engine 5 on
> Windows. The game is a **browser game** instead. Section 2 was rewritten for that, and mentions of Unreal,
> C++ and Blueprints elsewhere were dropped. Everything else in the brief still stands.

| Term | Meaning |
|---|---|
| Contract | A mission from the mission board: one primary objective, plus optional ones |
| Deployment | One trip into District Zero, from leaving the hideout to extraction or death |
| Loadout | Everything the player carries into a deployment |
| Stash | Permanent storage in the hideout |
| Zone | One of the four areas of the map |

## 1. Vision

Tactical FPS / extraction shooter with light survival elements. First person, offline single-player PvE,
desktop browser, mouse and keyboard. Tone: grounded, tense, cinematic, military. Learn from (never copy)
Escape from Tarkov (extraction tension, inventory, equipment risk), Ready or Not (deliberate combat,
believable enemies) and Battlefield (atmosphere, sound). All names, factions, characters, maps and
interfaces are original.

**Story.** District Zero, a large urban district with an industrial belt and forested outskirts, was
evacuated overnight after a military emergency that was never explained. Long-range communications have been
dead ever since; only short-range radio and buried landlines work. The player is an independent operative
in a small underground hideout at the edge of the district. Contracts arrive by landline.

**Hidden truth (revealed gradually, never told up front):** the contractor Meridian Containment was testing
a communications-denial system in the Underground Facility. The test failed and caused the blackout, and the
"emergency" was declared to cover it up. Meridian stayed to recover the system and remove the evidence. Tell
this through environments, documents, radio chatter, briefings and discoveries, all consistent with it.

## 2. Technology (browser)

- **Stack:** TypeScript, Three.js (WebGL 2) and Vite, like the other games in this repository. No server.
- **`src/sim/`** holds every rule: movement, weapons, damage, AI, later inventory, contracts, extraction and
  saving. It imports neither Three.js nor the DOM, so it runs headless in tests.
- **`src/data/`** holds weapon stats, items, enemies, contracts and loot. Balancing never needs logic changes.
- **`src/render/`, `src/audio/`, `src/ui/`** present the simulation. They contain no rules.
- **`src/levels/`** holds level definitions, authored in code.
- **Assets:** assets already in the project, then free assets with a suitable licence (ask before
  downloading), then original procedural work. Record every third-party asset in `ASSET_CREDITS.md`. Missing
  art never blocks gameplay; label placeholders and list them in the log.
- **Performance target:** 1920×1080 at 60 FPS average on Medium, render scaling allowed, on a GTX 1650
  (4 GB), Ryzen 5 5500U, 16 GB RAM, in current Chrome or Edge. Static light is baked at build time. About 12
  enemies in active combat logic at once; distant ones update less often.
- **Browser limits to respect:** no default binding on Ctrl (Ctrl+W closes the tab), Escape always releases
  the mouse and so always pauses, audio starts only after a click, and saves live in browser storage, so
  offer save export and import.
- **Version control:** Git. Do not commit `dist`, raw source audio, video or renders.

## 3. First-person movement

Responsive first, realistic second. Walk, run and sprint (stamina); crouch, jump, vault low obstacles; lean
both ways; smooth transitions; subtle sway, head movement and landing feedback; carried weight affects speed
and stamina; footsteps depend on surface and speed and enemies hear them; the weapon reacts to movement and
nearby walls; a body-worn flashlight, always available, that enemies can see (weapon lights are a brighter
upgrade). Optional after Milestone 5: prone. Settings for mouse sensitivity, ADS sensitivity, field of view,
key bindings, camera sway and shake, including off. No input delay or uncomfortable motion.

## 4. Weapons and gunplay — the most important feature

One modular, data-driven framework.

| Weapon | Role | Fire modes | Built in |
|---|---|---|---|
| Assault rifle | Versatile, medium range | Semi, auto | M1 |
| Submachine gun | Fast handling, close range | Semi, auto | M1 |
| Shotgun (pump, tube-fed) | Devastating up close, slow | Single | M2 |
| Pistol | Sidearm, always available | Semi | M2 |
| Two more primaries (e.g. marksman and battle rifle) | Progression unlocks | As suitable | M6 |

Two primaries and one sidearm. Weapons differ in recoil, weight, fire rate, handling, range, sound and
animation timing, and never feel like one weapon with different models. Required: learnable recoil patterns
with slight randomness; spread from stance and movement; hip-fire and ADS; individually tracked magazines and
a chambered round; tactical reload (keeps the chambered round) and longer empty reload (includes chambering);
shell-by-shell shotgun reload, interruptible by firing; switching, fire modes, inspection, magazine check;
muzzle flash, casings, occasional tracers, surface-specific impacts; distinct sounds for each weapon's
firing, mechanism and reload. Every shot gives immediate audio and visual feedback.

**Condition:** drops slightly when fired; low condition slightly raises spread and recoil. Weapons never jam
or break. The workshop repairs them.

**Attachments (M5):** red dots, holographics, scopes, suppressors, foregrips, stocks, extended magazines,
barrels, flashlights. Each weapon defines its slots and accepted attachments; every attachment has an effect
and a trade-off. Changed only at the Weapon Workshop, with live preview and stat comparison.

## 5. Combat and damage

Lethal but readable: the player always understands why they died. Player health 100. Zones: head, torso,
limbs, for everyone. An unarmoured standard enemy dies to 1–2 rifle hits to the head or 3–5 to the torso. No
single shot, shotgun blast included, kills the player from full health. Armour has durability, reduces damage
to covered zones until depleted, and is repaired in the hideout; helmets protect the head. Heavies have
visible weak points and are vulnerable to flanking rather than having more health. Heavy hits can cause
**bleeding** (slow loss, stopped by a bandage), the only injury effect. Bandages stop bleeding, medkits
restore health; both take time, are animated and can be interrupted. No passive regeneration. Near misses
**suppress**: mild visual and aim disturbance for the player, caution in enemies. Bullets penetrate wood,
plaster and sheet metal with reduced damage; concrete, brick and thick steel stop them. Frag grenades in M6
for the player and trained enemies, with clear warning sound and indicator. Provide a damage direction
indicator, hit sounds and visible hit reactions.

## 6. Enemy AI

Enemies never stand still in a fight or run straight at the player. Modular, shared, configured per type.

**States:** Unaware → Suspicious → Searching → Combat → Searching → patrol.

**Perception:** sight is a cone plus line of sight and builds up with distance, light, stance and movement.
Hearing covers gunfire, footsteps, doors and loud sounds, limited by distance and reduced by walls. Sound can
pass walls; **sight never does.** A sound gives an approximate position. When sight breaks, enemies act on
the last known position.

**Combat:** use cover, return fire, reposition, flank, reload with limited ammunition; coordinate through
audible callouts; fall back when badly hurt or outnumbered; miss believably, with accuracy improving on an
exposed target. The first shots at an unaware player are a warning, not a kill.

**Reinforcements:** some enemies can raise an alarm by radio or panel, and the player can interrupt it.
Reinforcements come from logical entry points, never spawn in view, and are limited per deployment.

| Tier | Behaviour |
|---|---|
| 1. Guard | Light gear, slow to react, may retreat |
| 2. Soldier | Uses cover, flanks and coordinates |
| 3. Heavy | Strong armour, slow, suppresses and advances |
| 4. Elite | Sharp senses, fast flanking, strong teamwork |
| 5. Boss | Unique named character with their own behaviour (Section 12) |

## 7. World

One interconnected map of four zones. Detail and density matter more than size.

| Zone | Character | Danger | Available |
|---|---|---|---|
| Forest Outskirts | Checkpoints, roads, small buildings, open combat | Low | From the start |
| Downtown | Apartments, shops, rooftops, parking structure, streets | Medium | From the start |
| Industrial Zone | Warehouses, factory floor, loading docks, high-value loot | High | Progression |
| Underground Facility | Dark corridors, laboratories, security areas, key intelligence | Very high | Story contracts |

Forest connects to Downtown, Downtown to Industrial. The Underground is entered from Downtown (metro tunnels)
and Industrial (freight lift). Locked zones have a visible, believable barrier. Debris, damaged buildings,
wrecked vehicles, traces of the evacuation and factions; fog, dust, interior and exterior lighting. Weather
and time of day are fixed per deployment and affect enemy senses. Every building is enterable with a reason,
or clearly sealed. Never a door that looks usable but is not.

## 8. Loot and inventory

Weapons, ammunition, magazines, attachments, medical supplies, armour, food, documents, valuables. Grid
inventory with stacking, rotation, drag and drop. Slots: two primaries, sidearm, helmet, body armour, rig,
backpack. Weight affects movement and stamina. Containers and lootable enemies, who drop what they actually
used. Inspection with description, rarity, weight, value. The inventory does **not** pause a deployment. Food
gives a temporary stamina bonus; there is no hunger or thirst. Documents take no space and, once read, stay
in the archive even after death. Items a contract asks for must be extracted.

## 9. Extraction loop

Choose a contract → prepare a loadout → choose an unlocked entry point and deploy → explore, fight, complete
objectives, loot → reach an extraction point → results and rewards → repair, sell, upgrade, deploy again.

At least two extraction points per deployment, varying, at least one unconditional. Others need a condition
(restore power, carry a key, pay a fee). Extracting means staying about 10 seconds; leaving resets it.
Conditional ones may be loud. No overall time limit.

| Result | Equipment and loot | Contract | Experience |
|---|---|---|---|
| Extracted, objective complete | Keep everything | Full reward | Full |
| Extracted, objective incomplete | Keep everything | No reward, can retry | Partial |
| Died or abandoned | Lose the whole loadout and all loot | No reward, can retry | Partial |

Stash, money, hideout, unlocks and reputation are never lost on death. **No dead ends:** a free basic loadout
(pistol, limited ammunition, one bandage) is always available and cannot be sold.

## 10. Contracts and replayability

Data-driven: objective type, location, faction, difficulty, optional objectives, rewards. Objective types:
recover intelligence, retrieve equipment, eliminate a target (M3); search a facility, investigate a signal
(M4); secure a location, rescue stranded personnel with companion AI (M6). **Story contracts** are hand-made,
one-time, reveal the plot and unlock zones. **Standard contracts** are generated, refreshed after every
deployment and repeatable forever. Vary enemy placement and patrols, loot, objective positions, extraction
points, weather, time of day and world events. Every deployment must be completable.

## 11. Hideout and progression

A walkable safe space. Health is restored on every return.

| Station | Purpose |
|---|---|
| Operations Room | Mission board, contract selection, objective tracking, deployment |
| Intelligence Room | Map, document archive, contract history, faction information |
| Storage | Stash, loadout preparation, supply terminal for buying and selling |
| Weapon Workshop | Attachments, weapon and armour repair |
| Medical Station | Craft medical supplies, unlock better medical equipment |

Stations have upgrade levels paid with money and salvaged valuables.

| Currency | Earned by | Used for |
|---|---|---|
| Experience and level | Every deployment | Unlocks weapons, attachments, equipment for purchase |
| Money | Contracts, selling loot | Buying, repairing, upgrading |
| Client reputation | Contracts for a client | Better contracts, prices and zone access |

Two or three neutral clients, separate from the factions. Achievements. A typical successful deployment gives
visible progress towards a goal. No excessive grinding.

## 12. Factions and bosses

| Faction | Identity | Territory | Style |
|---|---|---|---|
| Hollow Road | Smugglers and scavengers in mixed civilian gear | Forest Outskirts | Ambushes, SMGs, shotguns, loose patrols |
| Ashline | Military deserters in worn uniforms | Downtown | Rifles, organised squads, rooftop positions |
| Meridian Containment | Contractor in clean modern equipment | Industrial, Underground | Heavies, elites, alarms, strict patrols |

All are hostile to the player and to each other. Each has its own look, voice, weapons, patrols, contracts and
one boss. A boss has a unique combat behaviour, a readable weakness, an arena and a meaningful unique reward,
follows the same damage rules as everyone and is not a bullet sponge.

## 13. Audio

Spatial audio with attenuation and muffling through walls; weapons differ by weapon, distance and indoors or
outdoors; surface-specific footsteps for everyone; callouts that honestly signal what the AI is doing; radio
chatter, ambience, wind, rain, machinery, doors; UI feedback, extraction countdown and confirmation. Sounds
the player hears and noise the AI hears come from the same gameplay events.

## 14. User interface

Clean, readable, modern military. **Main menu:** Continue (only with a save), New Game, Settings. (A web page
cannot close itself, so there is no Exit there.) **Pause:** Resume, Settings, Abandon Deployment (with a
warning), Exit to menu. **HUD:** contextual, nothing permanent by default: stamina while used, stance on
change, health and armour when damaged or checked, weapon and ammunition on switch, reload or check,
objectives on key press or update, interaction prompts, bleeding, extraction countdown. **Inventory:**
equipment, carried grid and open container side by side. **Hideout:** one screen per station. **Results:**
outcome, objectives, items kept or lost, money, experience, reputation. Ammunition is an estimate from the
magazine check by default, with an exact counter as a setting. Every button works, or is not there.

## 15. Saving

Saved: level and experience, money, reputation, stash, loadout, weapon configurations and condition, upgrades,
story progress, contracts, zones, documents, achievements, settings. Autosave in the hideout after every
change that matters and at the end of every deployment. No saving during one; abandoning counts as death,
with a warning first. If the page closes unexpectedly, the player returns to the hideout with the loadout they
deployed with. Saves have a version number and a backup; a damaged save falls back to it.

## 16. Visual quality

Cohesive and realistic within the target. In order: lighting and atmosphere; first-person weapon and hand
animation; muzzle flash, impacts and particles; consistent materials; environmental detail. Consistent and
modest beats mixed-quality realistic. When an effect costs too much, simplify it.

## 17. Roadmap

One milestone at a time. A milestone is complete when its acceptance test passes in a running build. It may
add simple versions of later systems when needed, not full ones.

- **M0 Setup.** Project in this repository, folder structure, log, command-line build and test scripts.
  *Acceptance: the empty project builds from the command line and opens without errors.*
- **M1 Playable foundation.** Walk, run, sprint, crouch, jump; weapon framework with rifle and SMG (shooting,
  ADS, reload, switching, pickup); health, damage, hit zones; one enemy type that patrols, sees, shoots and
  dies; test level, minimal HUD, pause menu, death and restart. *Acceptance: launch, move, pick up and switch
  between two weapons, reload, defeat enemies, be killed and restart.*
- **M2 Satisfying combat.** Shotgun and pistol, recoil patterns, full weapon animations, inspection; weapon
  audio, impacts, casings, hit reactions; vaulting and leaning; full perception and combat AI with Guard and
  Soldier tiers; armour, bleeding, healing, suppression, penetration; settings menu. *Acceptance: four weapons
  clearly different in use; enemies take cover, flank, lose track of the player and never see through walls; a
  ten-minute combat test runs without errors at the target frame rate.* **Pause and ask the owner to playtest
  the gunplay before continuing.**
- **M3 Extraction loop.** Downtown at playable quality with a few enterable buildings; inventory, weight,
  containers, loot; basic hideout with mission board and stash; contract framework with three objective types;
  extraction points, results, equipment loss, free loadout; money and experience, main menu, saving.
  *Acceptance: from the main menu, accept a contract, equip, deploy, loot, extract, get rewards, quit, reload
  and find everything saved. Dying removes the loadout and nothing else.*
- **M4 Full District Zero.** The other three zones with connections and streaming; three factions and
  territories, Heavy tier; alarms, reinforcements, conditional extractions; two more objective types,
  documents, environmental storytelling; weather and time-of-day variants, basic flashlight. *Acceptance:
  cross all four zones without a loading screen or major hitch; each plays differently and has contracts and
  extraction points. Locks may be bypassed with a test option until M5.*
- **M5 Progression.** All five stations with upgrades; attachments, workshop, condition, repair; supply
  terminal, economy, unlocks, reputation, zone unlocking; first half of the story contracts. *Acceptance: a new
  save can go from the free loadout to unlocking the Industrial Zone through normal play, without dead ends or
  test options.*
- **M6 Content and polish.** Elite tier, three bosses, two more weapons, frag grenades; remaining objectives,
  world events, story contracts, achievements; audio, UI and environment polish; optimisation, balancing,
  fixes. *Acceptance: the story can be completed from a new save, standard contracts stay playable afterwards,
  the performance target is met in all zones, and there are no known crashes or blocking bugs.*

## 18. Working rules

1. Build, don't just plan. 2. Keep the game launchable at all times; fix a broken build first. 3. No fake
features: labelled placeholder *art* is fine, placeholder *functionality* presented as finished is not. 4. Test
every major system (compile, automated tests, in the game), and state clearly what could not be tested,
especially feel, fun, sound and looks. 5. Decide routine matters and log the important ones; ask only when
something must be installed, downloaded, bought or signed in to, licence terms accepted, existing work deleted
or replaced, or a playtest is due (end of M2). 6. Small, modular, data-driven systems. 7. At the end of each
milestone improve the weakest two or three gameplay elements, then move on. 8. Measure frame rate, memory, AI
cost and load time every milestone. 9. Keep `DEVELOPMENT_LOG.md` honest: tested, untested, incomplete, known
bugs, performance, decisions, placeholders, next priorities. 10. Keep going milestone by milestone except for
the pauses in rule 5, commit after each working step, and keep the log good enough to continue from alone.

**Final objective:** the player enters District Zero, survives an intense firefight, collects valuable loot,
narrowly escapes, returns to the hideout, upgrades a weapon, and immediately wants to deploy again.
