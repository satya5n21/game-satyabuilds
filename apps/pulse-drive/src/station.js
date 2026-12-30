// The station: glass, ribs, light strips and padded modules along the tube, and everything bolted to
// or floating around the outside. Built once per song from its sections.

import * as THREE from 'three';
import { LANES, mod } from './chart.js';
import { ANGLE, CORNER, FACET, R, bentGlow, bentMaterial, extrude, hoop, instanced, model, outline, part } from './bend.js';

const CHUNK = 90;
const VARS = 'varying vec3 vCol; varying vec4 vLook; varying vec3 vL;';
// iPlace: distance, angle round the tube, height, length or width. iLook: whatever the shader wants.
const PARS = 'attribute vec4 iPlace; attribute vec3 iCol; attribute vec4 iLook;';
const c = (hex) => new THREE.Color(hex);
const WHITE = c('#dfe3e8');
const STEEL = c('#8e99a6');
const DARK = c('#2b333f');
const GOLD = c('#e7ab3d');

function rng(seed) {
  let a = seed;
  return () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
}

export class Station {
  constructor(shared) {
    this.shared = shared;
    this.group = new THREE.Group();
    this._geometry();
    this._materials();
  }

  // ---------------------------------------------------------------- shapes, made once

  _geometry() {
    // z runs -1 to 1 and is scaled per rib. The middle of the inside face is a light strip.
    this.rib = hoop([
      [-0.13, -0.72], [-0.13, -0.24], [-0.1, -0.2, 1], [-0.1, 0.2], [-0.13, 0.24], [-0.13, 0.72], [0.03, 1], [0.4, 1], [0.54, 0.7], [0.54, -0.7], [0.4, -1], [0.03, -1],
    ].reverse().map((p, i, all) => [p[0], p[1], all[(i + 1) % all.length][2] ?? 0]));

    this.ribFar = hoop([[-0.13, -1], [-0.13, 1, 1], [0.54, 1], [0.54, -1]].reverse().map((p, i, all) => [p[0], p[1], all[(i + 1) % all.length][2] ? 0.35 : 0]), 'aLed', 0);

    const pts = outline(4);
    const pos = [];
    const nor = [];
    const idx = [];
    const cuts = 8;
    for (let k = 0; k <= cuts; k++) for (const o of pts) {
      pos.push(o.cx + o.nx * 1.24, o.cy + o.ny * 1.24, -k / cuts);
      nor.push(-o.nx, -o.ny, 0);
    }
    const n = pts.length;
    for (let k = 0; k < cuts; k++) for (let i = 0; i < n; i++) {
      const a = k * n + i;
      const b = k * n + ((i + 1) % n);
      idx.push(a, b, b + n, a, b + n, a + n);
    }
    this.pane = new THREE.BufferGeometry();
    this.pane.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.pane.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    this.pane.setIndex(idx);

    const y = -CORNER;
    this.beam = extrude([[-0.13, y - 0.05], [0.13, y - 0.05], [0.1, y + 0.1], [0.045, y + 0.11, 1], [-0.045, y + 0.11], [-0.1, y + 0.1]], 8);
    this.pipe = extrude(Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2) * 0.15, y - 0.62 + Math.sin((i / 8) * Math.PI * 2) * 0.15]), 6);

    this.slab = new THREE.PlaneGeometry(2, 1, 1, 6);
    this.slab.rotateX(-Math.PI / 2);
    this.slab.translate(0, 0, -0.5);

    this.outside = buildOutside();
  }

  _materials() {
    const { shared } = this;
    this.ribMat = bentMaterial(shared, {
      params: { roughness: 0.34, metalness: 0.1 },
      vars: `${VARS} varying float vLed;`, pars: `${PARS} attribute float aLed;`,
      vertex: `vCol = iCol; vLook = iLook; vLed = aLed; vL = p; p.z *= iPlace.w; vAhead = iPlace.x - uDist; bend(p, n, iPlace.x);`,
      color: `diffuseColor.rgb = vCol; float lane = atan(vL.x, -vL.y) / ${ANGLE.toFixed(6)};
        float bolt = smoothstep(0.1, 0.07, length(vec2(abs(fract(lane * 2.0) - 0.5) * 1.95, abs(abs(vL.z) - 0.48) * 0.35)));
        diffuseColor.rgb *= 1.0 - 0.45 * bolt * step(length(vL.xy), 5.4);`,
      surface: `metalnessFactor = vLook.w; roughnessFactor = mix(0.3, 0.42, vLook.w);`,
      glow: `float lit = vLed * vLook.x * (0.8 + 1.5 * uKick * vLook.y + 5.0 * wave(vAhead));
        totalEmissiveRadiance += (vLook.x > 0.0 ? mix(uGlow, vec3(1.0), 0.12) : vec3(0.0)) * lit;
        totalEmissiveRadiance += uGlow * wave(vAhead) * 0.5;`,
    });

    // Glass is all reflection: what it lets through is simply what is behind it.
    this.glassMat = bentMaterial(shared, {
      params: { color: 0x000000, roughness: 0.03, metalness: 0, transparent: true, forceSinglePass: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
      vars: VARS, pars: PARS,
      vertex: `vCol = iCol; vLook = iLook; vL = vec3(p.xy, -p.z); p.z *= iPlace.w; vAhead = iPlace.x - p.z - uDist; bend(p, n, iPlace.x);`,
      out: `
        float lane = atan(vL.x, -vL.y) / ${ANGLE.toFixed(6)};
        float across = abs(lane - floor(lane + 0.5)) * 2.0;
        float mine = clamp(1.0 - abs(mod(lane - uLane + 4.0, 8.0) - 4.0) * 1.25, 0.0, 1.0) * smoothstep(46.0, 6.0, abs(vAhead)) * step(-8.0, vAhead);
        float far = smoothstep(110.0, 230.0, abs(vAhead));
        vec3 shine = totalSpecular / (1.0 + 1.5 * max3(totalSpecular)) * mix(1.0, 1.25, far); // mirrors the sky, but never blinds
        // A broad soft glint that slides over the panes as the tube turns past the sun.
        #if NUM_DIR_LIGHTS > 0
          float sheen = max(dot(reflect(-geometryViewDir, normal), directionalLights[0].direction), 0.0);
          shine += directionalLights[0].color * (0.012 * pow(sheen, 3.0) + 0.05 * pow(sheen, 24.0));
        #endif
        // Each pane sits in a dark seal with a bright bevelled edge.
        vec2 pane = vec2((1.0 - across) * ${FACET.toFixed(3)}, 0.0);
        float along = abs(fract(vL.z * 2.0 + 0.5) - 0.5) * vLook.x * 0.5;
        float edge = min(pane.x, along);
        float seal = smoothstep(0.2, 0.15, edge) * (1.0 - far);
        float bevel = smoothstep(0.05, 0.0, abs(edge - 0.25)) * (1.0 - far);
        vec3 led = vCol * (0.06 + 0.06 * uKick + 0.6 * wave(vAhead)) * (exp(-pane.x * 5.0) * 1.3 + far * smoothstep(0.7, 1.0, across) * 1.1);
        vec3 own = uGlow * mine * (0.08 + 0.25 * uFlash);
        vec3 tintCol = vec3(0.32, 0.62, 0.66) * (0.018 + 0.09 * bevel + 0.03 * far);
        gl_FragColor = vec4((shine + led) * (1.0 - 0.7 * seal) + own + tintCol + shine * bevel, 0.05 + 0.6 * seal + 0.05 * bevel + 0.1 * far);`,
    });

    this.beamMat = bentMaterial(shared, {
      params: { roughness: 0.35, metalness: 0.7 },
      vars: `${VARS} varying float vLed;`, pars: `${PARS} attribute float aLed;`,
      vertex: `vCol = iCol; vLook = iLook; vLed = aLed; vL = p; p.x *= iLook.x; p.z *= iPlace.w; vAhead = iPlace.x - p.z - uDist; p.xy = spin(p.xy, iPlace.y); n.xy = spin(n.xy, iPlace.y); bend(p, n, iPlace.x);`,
      color: `diffuseColor.rgb = vec3(0.62, 0.66, 0.7);`,
      glow: `totalEmissiveRadiance += vLed * mix(vCol, vec3(1.0), 0.06) * (1.35 + 1.4 * uKick + 4.0 * wave(vAhead));`,
    });

    this.pipeMat = bentMaterial(shared, {
      params: { roughness: 0.4, metalness: 0.2 },
      vars: VARS, pars: PARS,
      vertex: `vCol = iCol; vLook = iLook; vL = p; p.z *= iPlace.w; vAhead = iPlace.x - p.z - uDist; p.xy = spin(p.xy, iPlace.y); n.xy = spin(n.xy, iPlace.y); bend(p, n, iPlace.x);`,
      color: `diffuseColor.rgb = vCol;`,
    });

    // Wall panels. One height function per kind gives the relief, so a flat slab reads as upholstery,
    // slats or lockers.
    this.slabMat = bentMaterial(shared, {
      params: { side: THREE.DoubleSide, roughness: 0.6 },
      vars: `${VARS} varying vec3 vT, vB;`, pars: PARS,
      vertex: `vCol = iCol; vLook = iLook; vec2 half2 = vec2(${(FACET - 0.2).toFixed(3)}, iPlace.w * 0.5);
        vL = vec3(position.x * half2.x, (position.z + 0.5) * iPlace.w, half2.y);
        p = vec3(position.x * half2.x, -${R.toFixed(1)} + iPlace.z, position.z * iPlace.w); n = vec3(0.0, 1.0, 0.0);
        vAhead = iPlace.x - p.z - uDist;
        vec3 tx = vec3(cos(iPlace.y), sin(iPlace.y), 0.0), tz = vec3(0.0, 0.0, 1.0), o_; vec4 q_;
        pathAt(iPlace.x - p.z, o_, q_);
        vT = normalMatrix * turn(q_, tx); vB = normalMatrix * turn(q_, tz);
        p.xy = spin(p.xy, iPlace.y); n.xy = spin(n.xy, iPlace.y); bend(p, n, iPlace.x);`,
      color: `
        vec2 q = vL.xy; vec2 hs = vec2(${(FACET - 0.2).toFixed(3)}, vL.z);
        float kind = vLook.x;
        float sd = length(max(abs(q) - hs + 0.42, 0.0)) - 0.36;
        if (sd > 0.03) discard;
        diffuseColor.rgb = vCol;
        float screen = 0.0;
        vec2 sq = q / vec2(1.5, -1.05);
        if (kind > 1.5 && kind < 3.0) screen = smoothstep(0.03, 0.0, length(max(abs(sq) - 0.86, 0.0)) - 0.12);
        if (kind > 0.5 && kind < 1.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), smoothstep(0.02, 0.0, abs(abs(q.x) - 0.62) - 0.11));
        if (kind > 3.5 && kind < 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, vCol * 0.35, smoothstep(0.03, 0.0, abs(fract(q.y / 0.42) - 0.5) - 0.16) * step(abs(q.x), 1.45) * step(abs(q.y), hs.y - 0.7));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.016, 0.025), screen);
        diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(0.02, -0.06, sd));
        if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.7, 0.72, 0.75);`,
      surface: `roughnessFactor = kind < 0.5 ? 0.72 : kind < 1.5 ? 0.22 : 0.45; roughnessFactor = mix(roughnessFactor, 0.08, screen); metalnessFactor = kind > 3.5 && kind < 4.5 ? 0.5 : 0.0;`,
      relief: `
        {
          float e = 0.02; vec3 h;
          for (int i = 0; i < 3; i++) {
            vec2 r = q + vec2(i == 1 ? e : 0.0, i == 2 ? e : 0.0);
            float edge = length(max(abs(r) - hs + 0.42, 0.0)) - 0.36;
            float v = -0.13 * smoothstep(-0.2, 0.03, edge);
            if (kind < 0.5) { vec2 g = abs(fract(vec2(r.x / 1.25, r.y / 1.25 + 0.5)) - 0.5); v += -0.085 * smoothstep(0.32, 0.5, max(g.x, g.y)); }
            else if (kind > 1.5 && kind < 3.0) v += -0.07 * smoothstep(0.1, -0.05, length(max(abs(r / vec2(1.5, 1.05)) - 0.86, 0.0)) - 0.12);
            else if (kind > 3.5 && kind < 4.5) v += 0.07 * smoothstep(0.1, 0.5, abs(fract(r.y / 0.42) - 0.5)) * step(abs(r.x), 1.45) * step(abs(r.y), hs.y - 0.7);
            else if (kind > 4.5) { float door = min(abs(r.y), abs(r.x) + 0.3); v += -0.06 * smoothstep(0.08, 0.0, door); v += 0.08 * smoothstep(0.05, 0.0, length(max(abs(vec2(r.x, abs(r.y) - 0.5)) - vec2(0.34, 0.03), 0.0)) - 0.05); }
            h[i] = v;
          }
          normal = normalize(normal - faceDirection * (normalize(vT) * (h.y - h.x) + normalize(vB) * (h.z - h.x)) / e);
        }`,
      glow: `
        if (screen > 0.0 && gl_FrontFacing) {
          vec3 ink = mix(uGlow, vec3(1.0), 0.2);
          float px = 0.0;
          if (kind < 2.5) {
            float col = floor((sq.x + 0.9) * 5.0);
            float level = 0.12 + 0.8 * hash1(col + floor(uTime * 7.0) * 3.1 + vLook.y * 91.0) * (0.35 + 0.65 * uKick);
            px = step(abs(fract((sq.x + 0.9) * 5.0) - 0.5), 0.36) * step(-0.8, sq.y) * step(sq.y, -0.8 + level * 1.6) * step(abs(fract(sq.y * 7.0) - 0.5), 0.38);
          } else {
            // A cheerful face. It blinks, and looks where the ship goes.
            float blink = smoothstep(0.03, 0.08, abs(fract(uTime * 0.27 + vLook.y) - 0.5));
            vec2 look = vec2(0.1 * sin(uTime * 0.8 + vLook.y * 20.0), 0.0);
            vec2 eye = vec2(abs(sq.x - look.x) - 0.38, (sq.y - 0.14) / max(blink, 0.12));
            px = smoothstep(0.03, 0.0, length(max(abs(eye) - vec2(0.02, 0.12), 0.0)) - 0.1);
            vec2 m = sq - vec2(look.x, -0.18);
            px = max(px, smoothstep(0.035, 0.0, abs(length(m * vec2(1.0, 1.0)) - 0.3) - 0.035) * step(m.y, -0.1));
          }
          totalEmissiveRadiance += screen * ink * (px * (1.7 + 0.8 * uKick) + 0.03);
        }
        totalEmissiveRadiance += uGlow * wave(vAhead) * 0.35;`,
    });

    // Runway lights down the middle of every lane. The ship's own lane burns brighter.
    this.dotMat = bentGlow(shared, {
      vars: VARS, pars: PARS,
      vertex: `vL = vec3(p.x, p.z, 0.0); vCol = iCol; vLook = iLook; p = vec3(p.x * 0.085, -${R.toFixed(1)} + 0.02, p.z * iPlace.w); vAhead = iPlace.x - uDist;
        float away = abs(mod(iPlace.y / ${ANGLE.toFixed(6)} - uLane + 4.0, 8.0) - 4.0);
        vL.z = clamp(1.0 - away, 0.0, 1.0) * smoothstep(75.0, 20.0, vAhead);
        p.xy = spin(p.xy, iPlace.y); bend(p, n, iPlace.x);`,
      fragment: `void main() { float d = length(max(abs(vL.xy * vec2(1.0, 7.0)) - vec2(0.1, 6.1), 0.0));
        float a = smoothstep(0.9, 0.2, d); gl_FragColor = vec4(mix(vCol, vec3(1.0), 0.15) * a * smoothstep(150.0, 60.0, vAhead) * smoothstep(0.0, 12.0, vAhead) * (0.2 + 0.25 * uKick + vL.z * 1.5 + 2.0 * wave(vAhead)), 1.0); }`,
    });

    // Things outside: painted models with their own roughness, metal and light per vertex.
    this.toyMat = bentMaterial(shared, {
      params: { vertexColors: true, side: THREE.DoubleSide },
      vars: `${VARS} varying vec4 vMat;`, pars: `${PARS} attribute vec4 aMat;`,
      vertex: `vCol = iCol; vLook = iLook; vMat = aMat; vL = p;
        if (aMat.w > 0.5) { vec2 v = p.xy - vec2(0.42, 0.34); float a = 0.75 + 0.55 * sin(uTime * 5.0 + iLook.x * 9.0); p.xy = vec2(0.42, 0.34) + spin(v, a); n.xy = spin(n.xy, a); }
        p *= iPlace.w; float s = iLook.y * uTime + iLook.x * 6.283;
        if (iLook.y != 0.0) { p.xz = spin(p.xz, s); n.xz = spin(n.xz, s); p.xy = spin(p.xy, s * 0.6); n.xy = spin(n.xy, s * 0.6); p.y += 0.5 * sin(uTime * 0.9 + iLook.x * 20.0); }
        p.y -= iPlace.z; p.xy = spin(p.xy, iPlace.y); n.xy = spin(n.xy, iPlace.y); vAhead = iPlace.x - uDist; carry(p, n, iPlace.x);`,
      // Magenta marks the parts that take the section's paint.
      color: `if (vColor.r > 0.9 && vColor.g < 0.01 && vColor.b > 0.9) diffuseColor.rgb = vCol;
        if (vMat.y > 0.55 && vMat.y < 0.65) { vec2 g = abs(fract(vL.xy * vec2(1.0, 1.0)) - 0.5); float ln = smoothstep(0.44, 0.47, max(g.x, g.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), ln); }`,
      surface: `roughnessFactor = vMat.x; metalnessFactor = vMat.y;`,
      glow: `totalEmissiveRadiance += diffuseColor.rgb * vMat.z;`,
    });
  }

  // ---------------------------------------------------------------- a song's station

  build(chart, path) {
    for (const m of this.group.children) m.geometry.dispose();
    this.group.clear();
    this.path = path;
    const beat = chart.stepDur * 4;
    const from = -Math.floor((70 / chart.speedAt(0)) / beat);
    const beats = Math.round(chart.duration / beat);
    const to = beats + Math.ceil(400 / chart.speedAt(chart.duration) / beat);
    const rand = rng(chart.track.id.length * 977 + 5);
    const ribs = [];
    const panes = [];
    const beams = [];
    const pipes = [];
    const slabs = [];
    const dots = [];
    let was = chart.sections[0];
    let windows = [];

    for (let b = from; b < to; b++) {
      const t = b * beat;
      const sec = t < 0 ? chart.sections[0] : chart.sectionAt(Math.min(t + 1e-4, chart.duration - 0.001));
      const d0 = chart.dist(t);
      const len = chart.dist(t + beat - 1e-4) - d0;
      const light = c(sec.palette.light);
      const paint = c(sec.palette.paint);
      const bar = mod(b, 4) === 0;
      const { style } = sec;

      if (sec !== was) ribs.push({ d: d0, w: 1.15, col: paint, look: [1.6, 1, 0, 0] }, { d: d0 - 1.5, w: 0.3, col: WHITE, look: [0, 0, 0, 0] }, { d: d0 + 1.5, w: 0.3, col: WHITE, look: [0, 0, 0, 0] });
      else if (bar) ribs.push({ d: d0, w: 0.42, col: style === 'bridge' ? WHITE : paint, look: [1, 1, 0, 0] });
      else ribs.push({ d: d0, w: style === 'open' ? 0.13 : 0.24, col: style === 'bridge' ? paint : style === 'open' ? STEEL : WHITE, look: [style === 'glass' ? 0.55 : 0, 1, 0, style === 'open' ? 0.8 : 0] });
      if (style !== 'open') ribs.push({ d: d0 + len / 2, w: 0.09, col: STEEL, look: [0, 0, 0, 0.85] });
      was = sec;

      panes.push({ d: d0, w: len, col: light, look: [len, 0, 0, 0] });
      for (let k = 0; k < LANES; k++) {
        beams.push({ d: d0, th: (k + 0.5) * ANGLE, w: len, col: light, look: [style === 'open' ? 0.45 : 1, 0, 0, 0] });
        dots.push({ d: d0 + len * 0.25, th: k * ANGLE, w: 0.55, col: light }, { d: d0 + len * 0.75, th: k * ANGLE, w: 0.55, col: light });
      }
      for (const [k, col] of [[1, WHITE], [4, paint], [6, GOLD]]) pipes.push({ d: d0, th: (k + 0.5) * ANGLE, w: len, col });

      if (bar || !windows.length) windows = [0, 3, 5].map((k) => mod(k + (b >> 2) * 3));
      if (style === 'module') for (let h = 0; h < 2; h++) for (let f = 0; f < LANES; f++) {
        if (windows.includes(f)) continue;
        const r = rand();
        const kind = r < 0.42 ? 0 : r < 0.58 ? 1 : r < 0.68 ? 2 : r < 0.76 ? 2.7 : r < 0.88 ? 4 : 5;
        const col = kind === 1 ? paint : kind === 4 ? STEEL : kind === 5 ? c('#cfdbe4') : WHITE;
        slabs.push({ d: d0 + (len * h) / 2 + 0.14, th: f * ANGLE, w: len / 2 - 0.28, col, look: [kind, rand(), 0, 0] });
      } else if (style === 'bridge') for (let f = 0; f < LANES; f++) {
        if (mod(f + b * 3) % 4 !== 0) continue;
        slabs.push({ d: d0 + 0.32, th: f * ANGLE, w: len / 2 - 0.5, col: rand() < 0.6 ? paint : WHITE, look: [rand() < 0.75 ? 1 : 4, rand(), 0, 0] });
      }
    }

    // Only what is close is drawn in full. Far off, the glass alone carries the shape of the tube.
    this._add(this.pane, this.glassMat, panes, { order: 2, back: 24 });
    this._add(this.rib, this.ribMat, ribs, { cast: true, to: 150 });
    this._add(this.ribFar, this.ribMat, ribs.filter((r) => r.w > 0.1), { from: 150 });
    this._add(this.beam, this.beamMat, beams, { cast: true, back: 24, to: 170 });
    this._add(this.pipe, this.pipeMat, pipes, { back: 24, to: 230 });
    this._add(this.slab, this.slabMat, slabs, { cast: true, back: 14 });
    this._add(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.dotMat, dots, { order: 3, to: 150 });
    this._buildOutside(chart, path, rand);
  }

  /** Splits a list into stretches of tube so whole stretches can be skipped when out of view. */
  _add(base, material, list, { order = 0, cast = false, back = 4, reach = 8, from = 0, to = Infinity } = {}) {
    const groups = new Map();
    for (const it of list) {
      const k = Math.floor(it.d / CHUNK);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const p = [0, 0, 0];
    const q = [0, 0, 0, 1];
    for (const [k, items] of groups) {
      const n = items.length;
      const mesh = instanced(base, {
        iPlace: [Float32Array.from(items.flatMap((i) => [i.d, i.th ?? 0, i.y ?? 0, i.w ?? 1])), 4],
        iCol: [Float32Array.from(items.flatMap((i) => i.col.toArray())), 3],
        iLook: [Float32Array.from(items.flatMap((i) => i.look ?? [0, 0, 0, 0])), 4],
      }, n, material);
      this.path.at((k + 0.5) * CHUNK, p, q);
      mesh.userData.ball = new THREE.Sphere(new THREE.Vector3(...p), CHUNK / 2 + back + reach);
      mesh.renderOrder = order;
      mesh.receiveShadow = cast;
      Object.assign(mesh.userData, { cast, from, to });
      this.group.add(mesh);
    }
  }

  _buildOutside(chart, path, rand) {
    const lists = Object.fromEntries(Object.keys(this.outside).map((k) => [k, []]));
    const p = [0, 0, 0];
    const q = [0, 0, 0, 1];
    const at = new THREE.Vector3();
    const other = new THREE.Vector3();
    const rot = new THREE.Quaternion();
    /** True if a ball of this size, held off the tube at this angle, stays clear of every other loop. */
    const free = (d, th, y, size) => {
      path.at(d, p, q);
      at.set(Math.sin(th) * y, -Math.cos(th) * y, 0).applyQuaternion(rot.set(...q)).add(other.set(...p));
      for (let i = 0; i < path.n; i += 4) {
        const dd = (path.pos[i * 3] - at.x) ** 2 + (path.pos[i * 3 + 1] - at.y) ** 2 + (path.pos[i * 3 + 2] - at.z) ** 2;
        const near = Math.abs(i * path.step + path.start - d) < 60 ? 6.2 : 8;
        if (dd < (size + near) ** 2) return false;
      }
      return true;
    };
    const FIXED = [['solar', 17, 11], ['solar', 17, 11], ['module', 10, 4], ['dish', 9, 3], ['radiator', 11, 5]];
    const LOOSE = [['astronaut', 1.5, 2], ['astronaut', 1.5, 2], ['satellite', 1.6, 4], ['duck', 2.1, 3], ['crate', 1.5, 2], ['rocket', 1.8, 3], ['rock', 2.4, 3], ['rock', 1.2, 2]];
    const end = chart.distance + 380;
    let turn = 0;
    for (let d = -40; d < end; d += 26 + rand() * 20) {
      const sec = d < 0 ? chart.sections[0] : chart.sectionAt(Math.min(chart.timeAt(d), chart.duration - 0.001));
      const [name, y, size] = FIXED[turn++ % FIXED.length];
      const col = c(sec.palette.paint);
      for (let tries = 0; tries < 8; tries++) {
        const th = (Math.floor(rand() * 8) + 0.5) * ANGLE;
        if (!free(d, th, y, size - 1)) continue;
        lists[name].push({ d, th, y: 0, w: 1, col, look: [rand(), 0, 0, 0] });
        // Solar wings come in pairs, one each side.
        if (name === 'solar' && free(d, th + Math.PI, y, size - 1)) lists[name].push({ d, th: th + Math.PI, y: 0, w: 1, col, look: [rand(), 0, 0, 0] });
        break;
      }
    }
    for (let d = 10; d < end; d += 9 + rand() * 13) {
      const sec = chart.sectionAt(Math.min(chart.timeAt(Math.max(0, d)), chart.duration - 0.001));
      const [name, scale, size] = LOOSE[Math.floor(rand() * LOOSE.length)];
      const y = 10.5 + rand() * rand() * 22;
      const th = rand() * Math.PI * 2;
      if (!free(d, th, y, size)) continue;
      const paints = ['#ff6b4a', '#ffd23f', '#3fc9b0', '#5b78ff', '#ff83bb'];
      lists[name].push({ d, th, y, w: scale * (0.8 + rand() * 0.5), col: rand() < 0.4 ? c(sec.palette.paint) : c(paints[Math.floor(rand() * paints.length)]), look: [rand(), (rand() < 0.5 ? -1 : 1) * (name === 'astronaut' || name === 'duck' ? 0.12 : 0.3), 0, 0] });
    }
    for (const [name, list] of Object.entries(lists)) this._add(this.outside[name], this.toyMat, list, { reach: FIXED.some((f) => f[0] === name) ? 24 : 34, cast: name === 'solar' || name === 'module', to: name === 'solar' || name === 'module' ? Infinity : 190 });
  }

  /** Shows only the stretches the camera can see. */
  cull(frustum, camera, origin, range) {
    for (const m of this.group.children) {
      ball.center.copy(m.userData.ball.center).sub(origin);
      ball.radius = m.userData.ball.radius;
      const { from, to, cast } = m.userData;
      const away = ball.center.distanceTo(camera);
      const seen = frustum.intersectsSphere(ball);
      m.castShadow = cast && away - ball.radius < 30;
      m.visible = away - ball.radius < range && away >= from && away < to && (seen || m.castShadow);
    }
  }
}
const ball = new THREE.Sphere();

// ---------------------------------------------------------------- models

const PAINT = '#ff00ff'; // replaced by the instance's own colour

/** Fixed models hang off a corner of the tube: y runs down from the centreline. Keep below -5.45 or they poke through the glass. */
function buildOutside() {
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
  const ball2 = (r, a = 20, b = 14) => new THREE.SphereGeometry(r, a, b);
  const white = '#eef1f4';
  const steel = '#97a3b0';
  const metal = { rough: 0.35, metal: 0.85 };
  const enamel = { rough: 0.3 };

  const wing = [part(cyl(0.22, 0.22, 24, 10), steel, { ...metal, at: [0, -17.5, 0] }), part(cyl(0.7, 0.9, 1.4), PAINT, { ...enamel, at: [0, -6.17, 0] })];
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
    const y = -9.6 - i * 4.1;
    // 0.6 metal is the marker for solar cells, which the shader grids.
    wing.push(part(box(0.09, 3.8, 4.6), '#16308f', { rough: 0.16, metal: 0.6, at: [0, y, side * 2.75] }));
    wing.push(part(box(0.14, 0.12, 4.8), '#d9a441', { ...metal, at: [0, y - 1.95, side * 2.75] }));
  }
  // The cells face the way the tube runs, like sails, so they catch the eye on approach.
  const solar = model(wing).rotateY(Math.PI / 2);

  const hull = new THREE.CapsuleGeometry(2.6, 6, 10, 28);
  const podWindows = [];
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    podWindows.push(part(new THREE.TorusGeometry(0.42, 0.09, 8, 20), steel, { ...metal, at: [s * 2.6, -10.2, -2.8 + i * 1.4], turn: [0, Math.PI / 2, 0] }));
    podWindows.push(part(cyl(0.4, 0.4, 0.06), '#ffd9a0', { glow: 2.2, at: [s * 2.6, -10.2, -2.8 + i * 1.4], turn: [0, 0, Math.PI / 2] }));
  }
  const pod = model(
    part(cyl(1.1, 1.5, 3.2), steel, { ...metal, at: [0, -7.1, 0] }),
    part(hull, white, { ...enamel, at: [0, -10.2, 0], turn: [Math.PI / 2, 0, 0] }),
    part(cyl(2.66, 2.66, 0.7, 28), PAINT, { ...enamel, at: [0, -10.2, -3.4], turn: [Math.PI / 2, 0, 0] }),
    part(cyl(2.66, 2.66, 0.35, 28), PAINT, { ...enamel, at: [0, -10.2, 3.2], turn: [Math.PI / 2, 0, 0] }),
    part(cyl(0.05, 0.05, 2.6, 6), steel, { ...metal, at: [0, -14, 2] }), part(ball2(0.16, 10, 8), '#ff4530', { glow: 3, at: [0, -15.3, 2] }),
    podWindows,
  );

  const bowl = new THREE.LatheGeometry(Array.from({ length: 10 }, (_, i) => new THREE.Vector2((i / 9) * 2.7, ((i / 9) ** 2) * 1.0)), 32);
  const dish = model(
    part(cyl(0.18, 0.3, 3, 10), steel, { ...metal, at: [0, -6.97, 0] }),
    part(ball2(0.5), PAINT, { ...enamel, at: [0, -8.4, 0] }),
    part(bowl, white, { ...enamel, at: [0, -8.9, 0.3], turn: [Math.PI - 0.6, 0, 0] }),
    part(cyl(0.05, 0.05, 1.9, 6), steel, { ...metal, at: [0, -9.7, 0.85], turn: [-0.6, 0, 0] }),
    part(ball2(0.17, 10, 8), '#ff4530', { glow: 3, at: [0, -10.5, 1.4] }),
  );

  const fins = [part(cyl(0.2, 0.2, 11, 10), steel, { ...metal, at: [0, -11, 0] })];
  for (let i = 0; i < 6; i++) fins.push(part(box(4.6, 1.35, 0.1), i % 2 ? white : '#e2b04a', { rough: 0.3, metal: i % 2 ? 0.1 : 0.9, at: [0, -7.4 - i * 1.5, 0], turn: [i % 2 ? 0.3 : -0.3, 0, 0] }));

  const suit = { rough: 0.65 };
  const astronaut = model(
    part(new THREE.CapsuleGeometry(0.36, 0.42, 6, 16), white, suit), part(box(0.62, 0.78, 0.3), '#c9d2da', { ...suit, at: [0, 0.08, 0.38] }),
    part(ball2(0.37), white, { ...enamel, at: [0, 0.74, 0] }), part(ball2(0.31), '#ffb43a', { rough: 0.05, metal: 1, at: [0, 0.75, -0.11], scale: [1, 0.86, 1] }),
    part(new THREE.CapsuleGeometry(0.13, 0.52, 4, 10), white, { ...suit, at: [-0.55, 0.0, 0], turn: [0, 0, -0.5] }),
    part(new THREE.CapsuleGeometry(0.13, 0.52, 4, 10), white, { ...suit, at: [0.62, 0.6, 0], turn: [0, 0, -0.55], wave: 1 }), part(ball2(0.16, 12, 8), PAINT, { ...suit, at: [0.82, 0.94, 0], wave: 1 }),
    part(new THREE.CapsuleGeometry(0.15, 0.55, 4, 10), white, { ...suit, at: [-0.2, -0.75, 0.05], turn: [0.25, 0, -0.1] }), part(new THREE.CapsuleGeometry(0.15, 0.55, 4, 10), white, { ...suit, at: [0.22, -0.72, -0.08], turn: [-0.4, 0, 0.12] }),
    part(cyl(0.38, 0.38, 0.1), PAINT, { ...suit, at: [0, -0.14, 0] }), part(ball2(0.17, 12, 8), PAINT, { ...suit, at: [-0.72, -0.33, 0] }),
  );
  const duck = model(
    part(ball2(0.8, 28, 18), '#ffcf24', { rough: 0.22, scale: [0.95, 0.74, 1.15] }), part(ball2(0.5, 24, 16), '#ffcf24', { rough: 0.22, at: [0, 0.72, -0.5] }),
    part(new THREE.ConeGeometry(0.3, 0.55, 18), '#ffcf24', { rough: 0.22, at: [0, 0.32, 0.92], turn: [0.9, 0, 0] }),
    part(ball2(0.24, 16, 10), '#ff7a1a', { rough: 0.25, at: [0, 0.62, -0.98], scale: [1.15, 0.45, 1] }),
    ...[-1, 1].flatMap((s) => [part(ball2(0.085, 12, 8), '#15181d', { rough: 0.05, at: [s * 0.2, 0.86, -0.91] }), part(ball2(0.45, 16, 10), '#ffc010', { rough: 0.22, at: [s * 0.68, 0.06, 0.12], scale: [0.35, 0.62, 1.05] })]),
    part(new THREE.TorusGeometry(0.5, 0.09, 10, 28), white, { ...enamel, at: [0, 0.42, -0.42], turn: [1.35, 0, 0] }),
  );
  const satellite = model(
    part(box(0.9, 0.9, 1.1), '#e2b04a', { rough: 0.32, metal: 0.95 }), part(cyl(0.5, 0.42, 0.3), white, { ...enamel, at: [0, 0, -0.7], turn: [Math.PI / 2, 0, 0] }),
    part(box(3, 1, 0.05), '#16308f', { rough: 0.16, metal: 0.6, at: [2.2, 0, 0] }), part(box(3, 1, 0.05), '#16308f', { rough: 0.16, metal: 0.6, at: [-2.2, 0, 0] }),
    part(cyl(0.02, 0.02, 1.2, 6), steel, { ...metal, at: [0.2, 0.9, 0.2] }), part(ball2(0.07, 8, 6), '#ff4530', { glow: 4, at: [0.2, 1.5, 0.2] }),
  );
  const crate = model(
    part(box(1.5, 1.5, 1.5), PAINT, enamel),
    [-0.7, 0.7].flatMap((x) => [-0.7, 0.7].flatMap((y) => [part(box(0.2, 0.2, 1.62), white, { ...enamel, at: [x, y, 0] }), part(box(0.2, 1.62, 0.2), white, { ...enamel, at: [x, 0, y] }), part(box(1.62, 0.2, 0.2), white, { ...enamel, at: [0, x, y] })])),
  );
  const body = new THREE.LatheGeometry([[0, 1.5], [0.2, 1.25], [0.42, 0.8], [0.54, 0.2], [0.5, -0.5], [0.34, -0.95], [0, -0.95]].map((v) => new THREE.Vector2(...v)), 24);
  const rocket = model(
    part(body, white, enamel), part(new THREE.ConeGeometry(0.42, 0.8, 24), PAINT, { ...enamel, at: [0, 1.22, 0] }),
    part(new THREE.TorusGeometry(0.2, 0.06, 8, 20), PAINT, { ...enamel, at: [0, 0.42, 0.5] }), part(ball2(0.18), '#9fe4ff', { rough: 0.05, glow: 0.7, at: [0, 0.42, 0.46] }),
    [0, 1, 2].map((i) => part(new THREE.BoxGeometry(0.09, 0.85, 0.6), PAINT, { ...enamel, at: [Math.sin(i * 2.094) * 0.55, -0.82, Math.cos(i * 2.094) * 0.55], turn: [0, i * 2.094, 0] })),
    part(new THREE.ConeGeometry(0.28, 1.1, 14), '#ffb445', { glow: 4, at: [0, -1.5, 0], turn: [Math.PI, 0, 0] }),
  );
  const rockShape = new THREE.IcosahedronGeometry(1, 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < rockShape.attributes.position.count; i++) {
    v.fromBufferAttribute(rockShape.attributes.position, i);
    const s = 0.8 + 0.16 * Math.sin(v.x * 4.1 + 1) * Math.cos(v.y * 3.7) + 0.12 * Math.sin(v.z * 6.3 + v.x * 3) + 0.06 * Math.sin(v.y * 13);
    v.multiplyScalar(s);
    rockShape.attributes.position.setXYZ(i, v.x * 1.15, v.y * 0.85, v.z);
  }
  rockShape.computeVertexNormals();
  return { solar, module: pod, dish, radiator: model(fins), astronaut, duck, satellite, crate, rocket, rock: model(part(rockShape, '#7a6a60', { rough: 0.95 })) };
}
