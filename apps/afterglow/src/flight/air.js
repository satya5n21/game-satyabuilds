// The air: one place that answers "which way is the wind here?" for the flight model, the particles and
// the sound. Thermals are rising columns, streams are tubes of fast air along a curve, and the storm adds
// downdraft shafts and turbulence.
import { CatmullRomCurve3, Vector3 } from 'three';
import { smoothstep } from '../core/rng.js';

export class AirField {
  constructor({ thermals = [], streams = [], downdrafts = [] } = {}) {
    this.thermals = thermals;
    this.downdrafts = downdrafts;
    this.streams = streams.map((s) => {
      const curve = new CatmullRomCurve3(s.points, false, 'centripetal');
      const length = curve.getLength();
      const n = Math.max(40, Math.round(length / 25));
      const pts = curve.getSpacedPoints(n);
      const tans = pts.map((_, i) => curve.getTangentAt(i / n));
      return { ...s, curve, length, pts, tans };
    });
    this.storm = null;           // { x, z, radius, strength }
    this.turbulence = 0;
    this.gustScale = 1;          // the stabilisers upgrade calms the gusts
    this._v = new Vector3();
    this.info = { thermal: 0, stream: 0, streamDir: new Vector3(), streamIndex: -1, streamT: 0, downdraft: 0, storm: 0 };
  }

  /** Writes the wind at pos into out and fills this.info. */
  sample(pos, time, out) {
    out.set(0, 0, 0);
    const info = this.info;
    info.thermal = 0;
    info.stream = 0;
    info.downdraft = 0;
    info.streamIndex = -1;

    for (const t of this.thermals) {
      // The column leans a little downwind with height and wanders slowly.
      const lean = (pos.y - t.base) * 0.08;
      const cx = t.x + lean + Math.sin(time * 0.05 + t.x) * 12;
      const cz = t.z + Math.cos(time * 0.04 + t.z) * 12;
      const d = Math.hypot(pos.x - cx, pos.z - cz) / t.radius;
      if (d > 1.6) continue;
      const vertical = smoothstep(t.base - 40, t.base + 60, pos.y) * (1 - smoothstep(t.top - 120, t.top, pos.y));
      const core = Math.exp(-d * d * 1.0);
      const lift = t.strength * core * vertical - t.strength * 0.15 * smoothstep(0.9, 1.25, d) * (1 - smoothstep(1.25, 1.6, d)) * vertical;
      out.y += lift;
      // Air flows in toward the core, so a glider circling a little wide drifts back into the lift.
      if (d > 0.05) {
        const inflow = 3.0 * vertical * smoothstep(1.5, 0.3, d);
        out.x += ((cx - pos.x) / (d * t.radius)) * inflow;
        out.z += ((cz - pos.z) / (d * t.radius)) * inflow;
      }
      info.thermal = Math.max(info.thermal, core * vertical);
    }

    for (let si = 0; si < this.streams.length; si++) {
      const s = this.streams[si];
      let best = Infinity, bi = 0;
      for (let i = 0; i < s.pts.length; i++) {
        const p = s.pts[i];
        const dd = (p.x - pos.x) ** 2 + (p.y - pos.y) ** 2 + (p.z - pos.z) ** 2;
        if (dd < best) { best = dd; bi = i; }
      }
      const d = Math.sqrt(best);
      if (d > s.radius * 1.3) continue;
      const f = smoothstep(s.radius * 1.3, s.radius * 0.35, d);
      // Fade in at the start and out at the end of the stream.
      const tt = bi / (s.pts.length - 1);
      const ends = smoothstep(0, 0.04, tt) * (1 - smoothstep(0.96, 1, tt));
      const k = f * ends;
      const tan = s.tans[bi];
      out.addScaledVector(tan, s.speed * k);
      // Gentle pull toward the middle of the tube.
      this._v.copy(s.pts[bi]).sub(pos).multiplyScalar(0.25 * k);
      out.add(this._v);
      if (k > info.stream) {
        info.stream = k;
        info.streamDir.copy(tan);
        info.streamIndex = si;
        info.streamT = tt;
      }
    }

    for (const dd of this.downdrafts) {
      const d = Math.hypot(pos.x - dd.x, pos.z - dd.z) / dd.radius;
      if (d > 1.2) continue;
      const k = smoothstep(1.2, 0.3, d) * (dd.active ?? 1);
      out.y -= dd.strength * k;
      info.downdraft = Math.max(info.downdraft, k);
    }

    if (this.storm && this.storm.strength > 0) {
      const s = this.storm;
      const d = Math.hypot(pos.x - s.x, pos.z - s.z) / s.radius;
      const k = smoothstep(1.25, 0.6, d) * s.strength * this.gustScale;
      info.storm = k;
      // Turbulence: a few incommensurate sines, cheap and smooth enough to feel like gusts.
      if (k > 0) {
        const a = time * 1.7, b = time * 2.9, c = time * 0.8;
        out.x += (Math.sin(a + pos.z * 0.01) + Math.sin(b * 1.3)) * 2.2 * k;
        out.y += (Math.sin(b + pos.x * 0.013) * 1.6 + Math.sin(a * 2.3) * 1.1) * 1.4 * k;
        out.z += (Math.sin(c * 3.1 + pos.x * 0.01) + Math.sin(a * 0.7)) * 2.2 * k;
      }
    } else {
      info.storm = 0;
    }
    return out;
  }
}
