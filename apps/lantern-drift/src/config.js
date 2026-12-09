export const LANTERN_COUNT = 30;

export const DEFAULT_SETTINGS = {
  master: 0.8,
  ambience: 0.8,
  music: 0.7,
};

// Places the river passes through. The title appears once as the boat crosses each z.
export const REACHES = [
  { z: 5, name: 'The Quiet Reach', sub: 'Push off. The river will carry you.' },
  { z: -150, name: 'Stone Bridge', sub: 'Someone hung lamps here long ago.' },
  { z: -330, name: 'Whispering Reeds', sub: 'Keep to the middle, and listen.' },
  { z: -520, name: 'The Long Bend', sub: 'Lit lanterns will show you the way.' },
  { z: -700, name: 'The Narrows', sub: 'Nearly there.' },
  { z: -790, name: 'Lantern Lake', sub: 'The water opens out under the stars.' },
];

// Bell notes for each lantern you light, a pentatonic scale in D.
export const BELL_NOTES = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99];
