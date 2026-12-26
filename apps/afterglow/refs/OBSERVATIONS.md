# Observations: targets from the references

Hex values are region averages sampled from the JPEGs (final screen colours, after the camera). Match the
relationships (warm against cool, light against dark) before the exact values. Numbers in brackets are
file numbers in that folder. Credits are in `CREDITS.md`. Rejected near misses are in `REJECTED.txt`.

## Sky and light (hero, wide, away, bluehour, night)

1. **Golden-hour sky is blue above, gold only in the clouds.** The zenith stays a real blue, `#2e5489` to
   `#2a6bb0` [hero 01, 02], while the low sky away from the cloud is a pale grey-blue `#8ba1af` [hero 01].
   The warm colour lives in the clouds, not in the air: the lit cloud core is `#e3a657` to `#fdde84`
   [hero 01, 02]. Do not paint the whole sky orange at golden hour.
2. **Cloud shadows are violet-grey, never neutral.** Unlit cloud sides read `#5e5b6f` to `#717998`
   [hero 01, 02], and at dusk `#625664` with a mauve lit edge `#796772` [away 03]. They are 2.5 to 3.5
   times darker on screen than the gold side of the same cloud.
3. **Sunset turns the whole air pink-violet.** Upper sky `#d99385`, a dark rose band at the horizon
   `#8f5061`, and the cloud sea under it goes lavender-violet `#675f91` to `#6c6393` [wide 01]. The cloud
   sea is not white at sunset; it takes the sky's colour and only its tops near the sun stay bright.
4. **Low sun on a cloud sea.** Near the sun the horizon is a warm cream `#f1dcbe`, the sky above is
   cool pale blue `#b5c7df`, and the cloud sea is dusty pink-grey `#b69ea6` [wide 03]. The sun core
   melts into a wide soft glow; there is no hard disc edge.
5. **Layers fade toward the sun.** Each ridge further away is lighter and closer to the sky colour:
   near ridge `#61371e`, middle haze `#b56e31`, far ridge `#e28a30`, sky `#c67745` [wide 02]. Use the
   same rule for islands: distant islands melt into the haze colour of their direction.
6. **Away from the sun the air goes cool.** Looking away at golden hour: grey-blue sky `#91949f`, clouds
   lit a soft silver `#b7b9bf`, a faint warm horizon `#b5a39b` [away 02]. Fog colour must depend on view
   direction (warm toward the sun, cool away).
7. **Blue hour keeps colour.** Zenith deep navy `#091634`, low sky `#5d6593` periwinkle, and clouds become
   dark silhouettes `#25284a` with only a faint pink rim on the side toward the set sun [bluehour 03,
   01, 02]. The sky is never black.
8. **Night is warm-black with a faint band.** The night sky away from towns averages `#2b2827`, the Milky
   Way band `#4e453e` [night 03]; at altitude it reads bluer [night 01]. Stars are many small points of
   different brightness, a few clearly brighter. For our world: navy rather than brown, since the
   moonlit cloud sea lifts the bottom of the frame.

## Storm (storm)

9. **Inside a storm the light collapses.** The sky at night under a storm is near black-violet `#0f0a12`
   and the bolt is not white but lilac `#a890a1` once averaged with its glow [storm 01]. Branches fork
   downward and sideways; the main channel is thin and very bright, with a wide soft purple light in the
   cloud around it.
10. **Daylight storm front.** The shelf cloud is pale blue-grey `#aeb3c1` on its lit face, the rain
    curtain below it a dark slate `#3d4859` [storm 02]. Hard contrast between the lit cloud top and the
    dark rain shaft is what reads as a storm. Seen from above, thunderheads are tall towers with
    anvil tops, much taller than the cloud sea around them [storm 03].

## Islands (islands)

11. **Rock pillars, not cones.** Sandstone pillars are tall and narrow (height 3 to 6 times width), with
    vertical fissures, flat-ish tops crowned with dark green pine, and ledges with shrubs part way down
    [islands 01, 02, 03]. Rock is warm grey-tan in sun and blue-grey in shadow; vegetation is a dark
    blue-green, much darker than the rock. Use these photos for shape only; colours come from the
    time-of-day keys.

## Glider (near)

12. **Long, thin wings.** Span is about 1.8 times the fuselage length, the wings are very slender (aspect
    ratio around 18), with a thin tail boom and a T-tail [near 01, 03]. White glossy body that picks up the sky colour on top and darker on the belly.
    The silhouette, not detail, makes it read.

## Beacon (beacon)

13. **A warm lamp with soft beams.** The lantern core is near-white with an amber halo and warm rays that
    fade along their length; the tower body is lit by its own spill from above [beacon 01, 03]. Against
    a night sky the beam is visible as a soft volume, not a hard cone.

## What to avoid (from the slop list, for this world)

- Grey cloud shadows (they must be violet-grey or blue).
- A white cloud sea at sunset (it takes the sky colour).
- One fog colour in every direction.
- A hard, sharp-edged sun disc.
- A pure black night sky, or every star the same brightness.
- Islands that are all the same size, or symmetric cones.
