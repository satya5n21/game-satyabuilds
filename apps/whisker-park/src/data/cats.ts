export interface Coat {
  pattern: 'tabby' | 'tuxedo' | 'calico' | 'point' | 'patch' | 'spotted'
  base: string
  marking: string
  accent: string
  shade: number
  ink: number
  collar: number
  eyes: [string, string]
}

export interface Resident {
  name: string
  coat: Coat
  size: number
  home: [number, number]
  yaw: number
  range: number
  pace: number
  seed: number
  rest: number
}

export const residents: Resident[] = [
  {
    name: 'Pip', size: .91, home: [-1.74, 7.24], yaw: .82, range: 3.3, pace: .95, seed: 78624, rest: 2.8,
    coat: {
      pattern: 'tuxedo', base: '#44405a', marking: '#292840', accent: '#fffaf1',
      shade: 0x493963, ink: 0x30253e, collar: 0xff5c65, eyes: ['#187371', '#90ffd0'],
    },
  },
  {
    name: 'Maple', size: .84, home: [1.65, 7.65], yaw: -.87, range: 3.7, pace: .79, seed: 188832, rest: 5.1,
    coat: {
      pattern: 'calico', base: '#fff8e6', marking: '#555068', accent: '#ff9932',
      shade: 0xe9bcb1, ink: 0x673b45, collar: 0xb074ef, eyes: ['#30699e', '#65e6ff'],
    },
  },
  {
    name: 'Mist', size: .96, home: [-4.43, 1.42], yaw: .77, range: 5.9, pace: 1.08, seed: 9991, rest: .55,
    coat: {
      pattern: 'tabby', base: '#a5b7d4', marking: '#536187', accent: '#f1f8ff',
      shade: 0x8374ae, ink: 0x453659, collar: 0xff8b34, eyes: ['#315376', '#7ef5fc'],
    },
  },
  {
    name: 'Mocha', size: 1.02, home: [10, 7.3], yaw: -1.8, range: 8, pace: .82, seed: 298, rest: 1.6,
    coat: {
      pattern: 'point', base: '#ffe0ac', marking: '#714655', accent: '#a16552',
      shade: 0xcd9180, ink: 0x5c3741, collar: 0x379de7, eyes: ['#4157b2', '#8be8ff'],
    },
  },
  {
    name: 'Clover', size: .8, home: [-10.1, 7.1], yaw: 1.92, range: 7.5, pace: 1.14, seed: 996, rest: .12,
    coat: {
      pattern: 'patch', base: '#fffafa', marking: '#716594', accent: '#aea4d0',
      shade: 0xcbb7ec, ink: 0x504060, collar: 0xff709a, eyes: ['#715227', '#ffde65'],
    },
  },
  {
    name: 'Biscuit', size: .95, home: [3.4, -8.2], yaw: .6, range: 9.5, pace: 1.01, seed: 5903, rest: 2,
    coat: {
      pattern: 'spotted', base: '#e5ac70', marking: '#905039', accent: '#ad643d',
      shade: 0xc37b68, ink: 0x603239, collar: 0x68d462, eyes: ['#57744a', '#b8ff80'],
    },
  },
]
