# MIDNIGHT LINE

> The player is a streak of golden light flying low over Earth at night, seen from space, pulling the edge of midnight behind them.

## The first minute

Open already in motion above the Pacific, a golden wake stretching to the bottom of the frame. The first steering input starts the clock. Auckland teaches alignment. Suva asks for a turn. By Sydney the player has seen how a city responds. Introduce aurora, then satellites and storms one at a time. As the pace builds, players learn when to take a boost and when to set up the next turn.

## Core loop

- Steer through each beacon. A hit launches fireworks that illuminate the clouds, turns the city gold and reveals its name with “2027”. A miss blacks it out with “still 2026”.
- Fly through aurora for speed. Hitting a satellite or storm briefly slows the streak. Steering remains responsive.
- Everyone finishes. A perfect flight lights all 24. Pull back to the globe, leave misses dark, then offer a share card reading “I brought 21 of 24 cities into 2027.” with the actual score. Retry without reloading.

## Midnight order

Auckland → Suva → Sydney → Brisbane → Tokyo → Beijing → Bangkok → Dhaka → Kathmandu → Delhi → Karachi → Kabul → Dubai → Doha → Cairo → Paris → London → Praia → Rio de Janeiro → Halifax → New York → Chicago → Denver → Los Angeles.

## Controls

| Action | Desktop | Phone |
| --- | --- | --- |
| Start and steer | Mouse or left/right arrows | Drag |
| 15-second automatic flight, buttons hidden | D | — |
| Replay | R or click | Tap replay |

## Look and sound

Low banking camera over NASA Earth at Night and Blue Marble imagery. A blue atmospheric rim separates moving clouds from dense stars and the Moon. Green and violet aurora frame a long gold trail with soft bloom. Original, logo-free presentation. Synthesize deep wind, soft city booms and an original score in Web Audio, adding layers as cities light up.

## Scope

Three.js and Vite for desktop and mobile browsers. About 90 seconds per run. Target playable input within three seconds and smooth phone performance with adaptive effects. First test the full route, hazards, scoring, ending, demo and retry with simple shapes. Then add visuals and audio, test development and production builds and inspect screenshots.

## Proposed design choices

Compress the distances between cities for readable turns while preserving midnight order and real locations on the final globe. Use brief slowdowns for collisions and reserve 24/24 for a perfect run. No early game over.
