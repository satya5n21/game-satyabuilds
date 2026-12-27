// Every word the game says: the radio voice, the recordings left along the route, the upgrades and the
// credits. Kept apart from the logic so the writing can be read (and changed) in one place.

export const VOICE = 'UNKNOWN  ·  118.6';

// Transmissions, by moment. Each entry is a list of lines typed out one after another.
export const LINES = {
  radio: [
    'Is anyone still at the outpost? This is the Last Beacon.',
    'The sun slips lower every evening. Three pieces of it fell along the old route.',
    'Bring them to me before the dark closes. Your glider is on the rail.',
  ],
  launched: ['Good. The wind ahead knows the way. The rings mark the stream.'],
  arch: ['The arch, dead ahead. Something warm is waiting under it.'],
  frag1: [
    'One. Feel the cockpit warm? Now climb: the observatory sits high.',
    'Find the rising air and circle in it. Hold the bank and let it lift you.',
  ],
  approach: ['Follow the landing lights in. Press E when you are lined up and it will set you down.'],
  landedObs: ['They watched the sun from here until the end. Look around.'],
  frag2: ['Two. Do you hear that? The storm has woken.', 'There is no way around it. Only through.'],
  gardens: ['The wind gardens. The chimes still answer the wind.', 'The gale beyond them runs straight to the storm.'],
  stormIn: ['Stay inside the bright stream. Where the clouds glow, lightning follows.'],
  shelter: ['The old overhang. Rest if you need to. The storm cannot reach you here.'],
  frag3: ['Three. Now ride it out, and do not look back.'],
  reveal: ['There. Below the clouds. Can you see the lights?', 'Follow them down to me.'],
  beaconLand: ['You came all this way. Set them in the sockets.'],
  finale: ['...', 'Look up.'],
  free: ['The sky is yours now. Fly as long as you like.'],
};

export const MESSAGES = {
  caught: 'The clouds catch you.',
  hard: 'Too hard. Back to the last safe air.',
  missing: (n) => `The sockets wait for three fragments. You carry ${n}.`,
};

// Recordings and journals left along the route, read in the pause menu's log once found.
export const RECORDINGS = {
  journal: {
    title: 'Outpost journal', where: 'The outpost',
    lines: [
      'Day 212. The sun rose late again and set early.',
      'The keeper at the Last Beacon says the light is leaking out of the sky, a little more each evening.',
      'She asked for the three fragments back. Somebody has to fly them. I patched the left aileron. It will hold.',
    ],
  },
  observatory: {
    title: 'Observatory log', where: 'The Forgotten Observatory',
    lines: [
      'Brightness down four percent this month. Down nine since spring.',
      'We measured it twelve different ways, hoping one of them was wrong. None were.',
      'We packed the fragment by the lens case. If you are hearing this, take it to the beacon. The telescope can only watch.',
    ],
  },
  chimes: {
    title: 'The chime keeper', where: 'The Wind Gardens',
    lines: [
      'Every chime here was tuned to a wind that no longer blows.',
      'The gale still comes through at dusk, and the whole garden sings a little flat. I like it better that way.',
      'Ride the gale south. It goes where you need to go.',
    ],
  },
  wreck: {
    title: 'Scratched into a canopy', where: 'A wreck, off the route',
    lines: [
      'Tried to go over the storm. The air up there is thinner than it looks.',
      'Came down here and walked away. The vanes on the wing root still work. Take them.',
      'And do not go over. Go through.',
    ],
  },
  shelter: {
    title: 'Under the overhang', where: 'The shelter',
    lines: [
      'Waited out the storm here twice. Count between the glow and the strike: two breaths, never more.',
      'When the cloud lights up above you, turn. The stream is safe. The stream has always been safe.',
    ],
  },
  keeper: {
    title: 'The keeper’s note', where: 'The Last Beacon',
    lines: [
      'If I am not here when you land, set them in anyway.',
      'The beacon remembers how to burn. It only needs the sun given back, three pieces at a time, by someone who flew all the way.',
    ],
  },
};

export const UPGRADES = {
  stabilisers: { title: 'Stabilisers', text: 'Steadier in gusts and turbulence, and the controls bite harder.' },
  wings: { title: 'Long Wings', text: 'Longer wingtips: a flatter glide, and less speed lost in turns.' },
  vanes: { title: 'Thermal Vanes', text: 'Vanes that catch rising air: thermals lift you faster.' },
};

export const CREDITS = [
  ['AFTERGLOW', 'The Last Flight'],
  ['The beacon is lit.'],
  ['Every island, cloud, light and gust', 'made in code, in the browser'],
  ['Built with three.js'],
  ['Thank you for flying.'],
];

export const CONTROLS = [
  ['W / S', 'dive / climb'],
  ['A / D', 'bank and turn'],
  ['Shift', 'motor (uses charge) · take off'],
  ['Space', 'air brake'],
  ['E', 'interact · land at a pad · climb out'],
  ['Mouse', 'look around (click the view to capture it)'],
  ['C', 'camera: chase, cinematic, close'],
  ['H', 'hide the HUD'],
  ['Esc', 'pause, log, settings'],
  ['On foot', 'WASD walk, Shift jog, E interact'],
];
