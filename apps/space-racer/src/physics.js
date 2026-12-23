// Race simulation shared by the game and the headless balance tests: rail physics in
// (distance along the track, lateral offset) space, slipstream, boost pads, debris, rival
// driving and ship-to-ship contact. Nothing here touches the scene, audio or DOM.
import { HALF_WIDTH } from './track.js';

export const PHYS = {
  max: 300, boostMax: 440, accel: 110, brake: 200, coast: 28,
  steer: 170, latDamp: 3.3, centri: 0.5, wall: HALF_WIDTH - 2.2, hover: 1.3,
};

// Slipstream: tuck in close behind a rival for extra top speed and boost charge.
export const SLIP = { range: 50, width: 4, top: 0.085, accel: 0.8, charge: 0.12 };

// skill: rivals' top-speed range. grip: how hard they dare corner. look: how early they see
// corners and debris. band: how much they speed up when you lead / slow when you trail.
// grid: your starting slot (0 = pole). padSeek: share of rivals that hunt boost pads.
export const DIFF = {
  easy: { skill: [0.86, 0.92], grip: 1.0, look: 0.7, band: [0.03, 0.06], grid: 2, padSeek: 0.35 },
  normal: { skill: [0.91, 0.965], grip: 1.22, look: 0.9, band: [0.02, 0.035], grid: 3, padSeek: 0.6 },
  hard: { skill: [0.975, 1.015], grip: 1.75, look: 1.0, band: [0.012, 0.015], grid: 5, padSeek: 0.85 },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

export function newRacer(i) {
  return {
    i, isPlayer: i === 0,
    d: 0, prevD: 0, x: 0, vx: 0, speed: 0, energy: 0.5, padT: 0, padCd: 0, boosting: false, scraping: false,
    draft: 0, hitCd: 0, wallHit: 0, padEvent: false, debrisHit: false,
    steerVis: 0, throttleVis: 0, lapsDone: -1, lapStart: 0, lapTimes: [], finished: false, finishTime: 0,
    skill: 1, topMul: 1, lane: 0, padSeek: false, aiBoostT: 0, bumpCd: 0,
  };
}

export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  return { d: -10 - row * 16 - col * 6, x: col ? 7 : -7 };
}

// Put everyone on the grid (or, for the title demo, spread them around the lap).
export function resetRacers(world, rng, demo) {
  const { racers, player, track } = world;
  const D = DIFF[world.difficulty];
  const order = racers.filter((r) => !r.isPlayer).sort(() => rng() - 0.5);
  order.splice(Math.min(D.grid, order.length), 0, player);
  order.forEach((r, slot) => {
    const g = gridSlot(slot);
    Object.assign(r, {
      d: g.d, prevD: g.d, x: g.x, vx: 0, speed: 0, energy: 0.5, padT: 0, padCd: 0, boosting: false, scraping: false,
      draft: 0, hitCd: 0, wallHit: 0, padEvent: false, debrisHit: false,
      steerVis: 0, throttleVis: 0, lapsDone: -1, lapStart: 0, lapTimes: [], finished: false, finishTime: 0,
      aiBoostT: 0, topMul: 1,
    });
    // Rivals further back on the grid are a touch quicker, so the order shuffles early.
    r.skill = r.isPlayer ? 1 : D.skill[0] + ((slot + rng()) / racers.length) * (D.skill[1] - D.skill[0]);
    r.lane = (rng() - 0.5) * 8;
    r.padSeek = rng() < D.padSeek;
    if (demo) {
      r.d = r.prevD = rng() * track.length;
      r.speed = 220;
      r.skill = 0.9 + rng() * 0.1;
    }
  });
}

export function createSim(track) {
  const F = track.makeFrame();
  const F2 = track.makeFrame();

  function stepRacer(world, r, c, dt) {
    track.sample(r.d, F);
    r.padEvent = false;
    r.debrisHit = false;

    // Slipstream builds while you sit in a rival's wake and drops fast when you pull out.
    let tow = 0;
    for (const o of world.racers) {
      if (o === r) continue;
      const dd = track.wrap(o.d - r.d);
      if (dd > 5 && dd < SLIP.range && Math.abs(o.x - r.x) < SLIP.width && o.speed > 120) {
        tow = Math.max(tow, 1 - (dd - 5) / (SLIP.range - 5));
      }
    }
    tow *= clamp((r.speed - 120) / 100, 0, 1);
    r.draft += (tow - r.draft) * damp(tow > r.draft ? 1.8 : 5, dt);

    const wantBoost = c.boost && r.energy > 0.01;
    r.boosting = wantBoost || r.padT > 0;
    if (wantBoost) r.energy = Math.max(0, r.energy - 0.3 * dt);
    else r.energy = Math.min(1, r.energy + (0.045 + SLIP.charge * r.draft) * dt);
    r.padT = Math.max(0, r.padT - dt);
    r.padCd -= dt;
    r.hitCd -= dt;

    const top = (r.boosting ? PHYS.boostMax : PHYS.max) * r.topMul * (1 + SLIP.top * r.draft);
    if (c.throttle > 0 && r.speed < top) {
      r.speed += PHYS.accel * (r.boosting ? 2.2 : 1) * (1 + SLIP.accel * r.draft) * c.throttle * (1 - 0.55 * (r.speed / top)) * dt;
    } else if (c.throttle <= 0) {
      r.speed -= PHYS.coast * dt;
    }
    // Overspeed (after a boost or a tow) bleeds off gradually rather than snapping back.
    if (r.speed > top) r.speed -= ((r.speed - top) * 0.6 + 5) * dt;
    if (c.brake) r.speed -= PHYS.brake * c.brake * dt;
    r.speed = Math.max(0, r.speed);

    const grip = Math.min(1, r.speed / 70);
    r.vx += (c.steer * PHYS.steer * grip - F.k * r.speed * r.speed * PHYS.centri) * dt;
    r.vx -= r.vx * PHYS.latDamp * dt;
    r.x += r.vx * dt;
    r.prevD = r.d;
    r.d += r.speed * dt;

    r.scraping = false;
    r.wallHit = 0;
    if (Math.abs(r.x) > PHYS.wall) {
      const s = Math.sign(r.x);
      r.x = s * PHYS.wall;
      const into = r.vx * s;
      if (into > 0) {
        r.vx = -r.vx * 0.35;
        r.wallHit = into;
        r.speed -= Math.min(r.speed * 0.3, into * 0.9);
      }
      r.scraping = true;
      r.speed -= r.speed * 0.3 * dt;
    }

    if (r.padCd <= 0) {
      for (const pad of track.pads) {
        const dd = track.wrap(r.d - pad.d);
        if (dd >= 0 && dd < 16 && Math.abs(r.x - pad.x) < 5.6) {
          r.padT = 1.3;
          r.energy = Math.min(1, r.energy + 0.14);
          r.padCd = 0.6;
          r.speed = Math.max(r.speed, PHYS.max * r.topMul * 0.95);
          r.padEvent = true;
          break;
        }
      }
    }

    // Debris: swept test so a fast ship can't skip through between frames.
    if (r.hitCd <= 0) {
      for (const deb of track.debris) {
        const now = track.wrap(r.d - deb.d);
        const before = track.wrap(r.prevD - deb.d);
        if (before <= 1.5 && now >= -1.5 && now < 40 && Math.abs(r.x - deb.x) < deb.r + 2.1) {
          r.speed *= 0.45;
          r.padT = 0;
          r.vx += (r.x >= deb.x ? 1 : -1) * 22;
          r.hitCd = 0.8;
          r.debrisHit = true;
          break;
        }
      }
    }
    r.steerVis += (c.steer - r.steerVis) * damp(6, dt);
    r.throttleVis += ((c.throttle > 0 ? 1 : 0) - r.throttleVis) * damp(5, dt);
  }

  // The fastest speed a rival will carry from here, given the corners coming up.
  function cornerLimit(r, grip, look) {
    const reach = 40 + r.speed * 0.9 * look;
    let limit = Infinity;
    for (let s = 0; s <= reach; s += 10) {
      track.sample(r.d + s, F2);
      const k = Math.abs(F2.k);
      if (k < 0.002) continue;
      const v = Math.sqrt((PHYS.steer * grip) / (k * PHYS.centri));
      limit = Math.min(limit, Math.sqrt(v * v + 2 * 150 * s));
    }
    return limit;
  }

  const aiCtl = new Map();
  function aiControl(world, r, dt) {
    const D = DIFF[world.difficulty];
    let c = aiCtl.get(r);
    if (!c) aiCtl.set(r, (c = { steer: 0, throttle: 1, brake: 0, boost: false }));

    track.sample(r.d + 45 + r.speed * 0.35, F2);
    let target = clamp(F2.k * 11000, -12, 12) + r.lane;
    if (r.padSeek) {
      for (const pad of track.pads) {
        const dd = track.wrap(pad.d - r.d);
        if (dd > 15 && dd < 170) { target = pad.x; break; }
      }
    }
    for (const o of world.racers) {
      if (o === r) continue;
      const dd = track.wrap(o.d - r.d);
      if (dd > 0 && dd < 32 && Math.abs(o.x - target) < 4.6 && o.speed < r.speed + 8) {
        target = o.x + (o.x > 0 ? -6.5 : 6.5);
      }
    }
    // Dodge debris in the line (this wins over everything else). Only the next piece counts.
    let gain = 0.07;
    const seen = 25 + r.speed * 0.7 * D.look;
    for (const deb of track.debris) {
      const dd = track.wrap(deb.d - r.d);
      if (dd < 3 || dd > seen) continue;
      // Pass on the side you're already on, and don't cut across in front of it.
      const clear = deb.r + 4.6;
      let side = r.x >= deb.x ? 1 : -1;
      if (Math.abs(deb.x + side * clear) > 16.5) side = -side;
      if ((target - deb.x) * side < clear) target = deb.x + side * clear;
      gain = 0.14;
      break;
    }
    target = clamp(target, -16, 16);
    track.sample(r.d, F);
    const ff = (F.k * r.speed * r.speed * PHYS.centri) / PHYS.steer;
    c.steer = clamp((target - r.x) * gain - r.vx * 0.02 + ff, -1, 1);

    const limit = cornerLimit(r, D.grip, D.look);
    c.throttle = r.speed < limit - 2 ? 1 : 0;
    c.brake = r.speed > limit + 6 ? clamp((r.speed - limit) / 40, 0, 1) : 0;

    r.aiBoostT -= dt;
    if (r.aiBoostT <= 0 && r.energy > 0.55 && limit > PHYS.boostMax && Math.abs(F2.k) < 0.0012 && Math.random() < dt * 0.4) {
      r.aiBoostT = 0.8 + Math.random() * 1.2;
    }
    if (limit < PHYS.max) r.aiBoostT = 0;
    c.boost = r.aiBoostT > 0;

    // Rivals breathe a little so they trade places. A small catch-up keeps the pack in reach,
    // but only past a dead zone, so a clean lap still builds a real lead.
    let mul = r.skill * (1 + 0.018 * Math.sin(world.raceTime * 0.27 + r.i * 1.9));
    const player = world.player;
    if (!world.demo && !r.isPlayer && !player.finished) {
      const gap = player.d - r.d;
      if (gap > 150) mul *= 1 + Math.min((gap - 150) / 3000, D.band[0]);
      else if (gap < -250) mul *= 1 - Math.min((-gap - 250) / 3000, D.band[1]);
    }
    if (!r.isPlayer) r.topMul = mul;
    return c;
  }

  // Ship-to-ship contact. Returns true when the player was in a fresh bump.
  function collide(world, dt) {
    const { racers } = world;
    let playerBump = false;
    for (let i = 0; i < racers.length; i++) {
      for (let j = i + 1; j < racers.length; j++) {
        const a = racers[i], b = racers[j];
        const dd = track.wrap(a.d - b.d);
        const dx = a.x - b.x;
        if (Math.abs(dd) > 6 || Math.abs(dx) > 3.6) continue;
        const s = dx === 0 ? (a.i < b.i ? 1 : -1) : Math.sign(dx);
        const overlap = 3.6 - Math.abs(dx);
        a.x += s * overlap * 0.5;
        b.x -= s * overlap * 0.5;
        a.vx += s * 14;
        b.vx -= s * 14;
        if (Math.abs(dx) < 2.4) {
          const behind = dd < 0 ? a : b;
          const ahead = dd < 0 ? b : a;
          if (behind.speed > ahead.speed) {
            const dv = behind.speed - ahead.speed;
            behind.speed -= dv * 0.55;
            ahead.speed += dv * 0.3;
          }
          behind.d -= (6 - Math.abs(dd)) * 0.5;
        }
        if ((a.isPlayer || b.isPlayer) && a.bumpCd <= 0 && b.bumpCd <= 0) {
          playerBump = true;
          a.bumpCd = b.bumpCd = 0.35;
        }
      }
    }
    for (const r of racers) r.bumpCd -= dt;
    return playerBump;
  }

  return { stepRacer, aiControl, collide, cornerLimit };
}
