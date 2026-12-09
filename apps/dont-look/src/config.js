// Tunables and the facility map.

export const CELL = 3; // metres per map cell
export const WALL_H = 3.2;

// # wall   . floor   D doorway   L locker   S start   C SCP-096 cell
// 1 2 3 keycards   X exit gate (in the outer wall)
export const MAP = [
  '#########################',
  '#S....#.........#.......#',
  '#.....#.........#...1...#',
  '#.....D.........D.......#',
  '#L....#....L....#......L#',
  '###D#####D###D#####D#####',
  '#.......................#',
  '#...###########.#######.#',
  '#L..#.........#.#.....#.#',
  '#...#....C....D.D....L#.#',
  '#...#.........#.#.....#.#',
  '#...####D######.###D###.#',
  '#.......................#',
  '###D#######D#####D#####D#',
  '#.......#.....L.#.......#',
  '#...2...D.......#...3...#',
  '#.......#.......D.......#',
  '#......L#.......#L......#',
  '####################X####',
];

// Ceiling lights as [col, row, color, broken?]
export const LIGHTS = [
  [3, 2, 0xcfe2ff, false],
  [11, 2, 0xcfe2ff, true],
  [20, 2, 0xcfe2ff, false],
  [7, 6, 0xcfe2ff, true],
  [18, 6, 0xcfe2ff, false],
  [9, 9, 0xff2a1a, false],
  [19, 9, 0xcfe2ff, true],
  [23, 9, 0xcfe2ff, false],
  [4, 12, 0xcfe2ff, false],
  [13, 12, 0xff2a1a, false],
  [20, 12, 0xcfe2ff, true],
  [4, 16, 0xcfe2ff, false],
  [12, 15, 0xcfe2ff, true],
  [20, 16, 0xcfe2ff, false],
];

export const KEYCARD_COLORS = { 1: 0xffd23f, 2: 0xff7a2f, 3: 0xe5383b };

export const PLAYER = {
  radius: 0.32,
  eye: 1.62,
  walk: 2.6,
  sprint: 4.7,
  blind: 1.3, // speed with eyes closed
  staminaMax: 5,
};

export const SCP = {
  wander: 1.05,
  chase: 5.3,
  rageTime: 7,
  catchDist: 1.05,
};

export const SIGHT = {
  maxDist: 34,
  rate: 1.15,
  decay: 0.2,
  decayDelay: 1.3,
};

export const DEFAULT_SETTINGS = { volume: 0.8, sensitivity: 1 };
