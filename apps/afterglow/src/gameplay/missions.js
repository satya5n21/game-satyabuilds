// The journey as a list of missions, each a list of steps. A step has the objective text for the HUD, an
// optional target (the HUD's heading marker points at it), a done() test, and optional things that
// happen when it starts: a transmission to play, a checkpoint to set. Tests read the game's state
// (flags, fragments, where the player is), so pickups can be taken in any order and a step whose goal is
// already met simply passes.
import { DECK, PLACES } from '../world/layout.js';

export function buildMissions(g) {
  const S = g.world.sites;
  const stream = (id) => g.air.streams.find((s) => s.id === id);
  const gale = stream('gale'), storm = stream('storm');
  const at = (s, f) => s.pts[Math.round(f * (s.pts.length - 1))];
  // Later progress also completes earlier steps, so a player who cuts a corner is never left behind.
  const stormFrag = () => g.frags[2];
  const flying = () => g.flags.has('launched') || g.flags.has('airborne');
  const landedBeacon = () => g.flags.has('landed:beacon') || g.placed;
  const belowDeck = () => g.player.y < DECK.y - 25 && (g.nearXZ(DECK.hole, DECK.hole.r + 220) || g.player.z < DECK.z - DECK.az);
  return [
    {
      id: 'departure', num: '01', title: 'The Departure', checkpoint: 'start',
      steps: [
        // Skipping the radio (or climbing straight in) must not leave the objective behind once you fly.
        { text: 'Listen to the radio at the cabin', target: () => S.radio, done: () => g.flags.has('radio') || g.flags.has('boarded') || flying() },
        { text: 'Walk to your glider on the launch rail', target: () => g.boardPoint(), done: () => g.flags.has('boarded') || flying() },
        { text: 'Hold Shift to launch down the rail', done: flying },
      ],
    },
    {
      id: 'clouds', num: '02', title: 'Into the Clouds', say: 'launched', checkpoint: 'outpost',
      steps: [
        {
          text: () => `Fly through the rings along the wind stream  ${g.rings.passed} / ${g.rings.count}`,
          target: () => g.rings.next(), done: () => g.rings.finished || g.nearXZ(PLACES.arch, 260),
        },
        { text: 'Take the sun fragment under the arch', say: 'arch', target: () => g.fragments[0].position, done: () => g.frags[0] },
      ],
    },
    {
      id: 'observatory', num: '03', title: 'The Forgotten Observatory', say: 'frag1', checkpoint: 'arch',
      steps: [
        { text: 'Climb in a thermal, then land at the observatory', target: () => g.padByName('observatory').touch, done: () => g.flags.has('landed:observatory') },
        { text: 'Search the observatory on foot', say: 'landedObs', target: () => g.fragments[1].position, done: () => g.frags[1] },
        { text: 'Return to your glider and take off', say: 'frag2', target: () => g.boardPoint(), done: () => g.mode === 'fly' },
      ],
    },
    {
      id: 'gardens', num: '', title: 'The Wind Gardens', checkpoint: 'observatory',
      steps: [
        { text: 'Ride the stream to the Wind Gardens', target: () => S.gardens, done: () => g.nearXZ(PLACES.gardens, 420) || g.inStream('gale') || g.inStream('storm') || stormFrag() },
        { text: 'Catch the gale toward the storm', say: 'gardens', checkpoint: 'gardens', target: () => at(gale, 0.3), done: () => g.inStream('gale') || g.inStream('storm') || g.weather.weight > 0.75 || stormFrag() },
      ],
    },
    {
      id: 'storm', num: '04', title: 'Into the Storm', checkpoint: 'gardens',
      steps: [
        { text: 'Follow the bright stream into the storm', say: 'stormIn', target: () => at(storm, 0.3), done: () => g.weather.weight > 0.75 || g.nearXZ(S.station, 600) || stormFrag() },
        { text: 'Take the sun fragment at the lightning station', checkpoint: 'storm', target: () => g.fragments[2].position, done: () => g.frags[2] },
      ],
    },
    {
      id: 'beacon', num: '05', title: 'The Last Beacon', say: 'frag3', checkpoint: 'reveal',
      steps: [
        { text: 'Ride the stream out of the storm', target: () => at(storm, 1), done: () => (g.weather.weight < 0.35 && g.player.z < -5850) || belowDeck() || landedBeacon() },
        {
          text: 'Descend through the opening in the clouds', say: 'reveal', target: () => g.revealPoint,
          done: () => belowDeck() || landedBeacon(),
        },
        { text: 'Fly to the Last Beacon and land', checkpoint: 'isles', target: () => g.padByName('beacon').touch, done: landedBeacon },
        { text: 'Place the three sun fragments', say: 'beaconLand', target: () => S.sockets, done: () => g.placed },
      ],
    },
  ];
}

export class Missions {
  constructor(defs) {
    this.defs = defs;
    this.index = 0;
    this.step = 0;
    this.finished = false;
  }

  get mission() { return this.finished ? null : this.defs[this.index]; }
  get current() { return this.mission?.steps[this.step] ?? null; }

  text() {
    const s = this.current;
    if (!s) return this.finished ? 'Free flight' : '';
    return typeof s.text === 'function' ? s.text() : s.text;
  }

  target() {
    const s = this.current;
    return s && s.target ? s.target() : null;
  }

  set(index, step = 0) {
    this.index = Math.min(index, this.defs.length);
    this.step = step;
    this.finished = this.index >= this.defs.length;
  }

  /**
   * Advances past every step that is done. onStep(step, mission, isFirstOfMission, quiet) runs as each new
   * step begins; when several pass in one go, all but the last are quiet (checkpoints only, no lines or
   * cards) and the last counts as the first of its mission if the mission changed on the way.
   */
  update(onStep, onFinish) {
    const from = this.mission;
    const passed = [];
    let guard = 0;
    while (!this.finished && this.current && this.current.done() && guard++ < 20) {
      this.step++;
      let first = false;
      if (this.step >= this.mission.steps.length) {
        this.index++;
        this.step = 0;
        first = true;
        if (this.index >= this.defs.length) {
          this.finished = true;
          break;
        }
      }
      passed.push({ step: this.current, mission: this.mission, first });
    }
    passed.forEach((e, i) => {
      const last = i === passed.length - 1;
      onStep?.(e.step, e.mission, last ? e.mission !== from : e.first, !last);
    });
    if (this.finished && guard) onFinish?.();
    return passed.length > 0 || (this.finished && guard > 0);
  }
}
