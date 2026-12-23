/** Plain vector maths for the simulation. Y is up; yaw 0 looks along -Z and positive yaw turns left. */
export interface V3 { x: number; y: number; z: number }

export const DEG = Math.PI / 180;
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const mad = (a: V3, b: V3, s: number): V3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x,
});
export const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const dist2d = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
export const mix3 = (a: V3, b: V3, t: number): V3 => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
});

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const c = clamp01(t); return c * c * (3 - 2 * c); };
/** Progress of `t` from `a` to `b`, eased and clamped. */
export const ramp = (t: number, a: number, b: number): number => smooth((t - a) / (b - a || 1e-6));
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt));
export const approach = (a: number, b: number, step: number): number => (a < b ? Math.min(a + step, b) : Math.max(a - step, b));

export const wrapAngle = (a: number): number => {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
};
export const angleDelta = (from: number, to: number): number => wrapAngle(to - from);
export const turnTowards = (from: number, to: number, step: number): number => {
  const d = angleDelta(from, to);
  return Math.abs(d) <= step ? to : from + Math.sign(d) * step;
};
export const dirFrom = (yaw: number, pitch: number): V3 => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
});
export const yawOf = (d: V3): number => Math.atan2(-d.x, -d.z);
export const pitchOf = (d: V3): number => Math.atan2(d.y, Math.hypot(d.x, d.z));
export const rightOf = (yaw: number): V3 => ({ x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) });

/** Damped spring used for recoil and camera reactions. */
export interface Spring { x: number; v: number }
export const spring = (): Spring => ({ x: 0, v: 0 });
export function stepSpring(s: Spring, target: number, stiffness: number, damping: number, dt: number): void {
  // Sub-step so stiff springs stay stable on slow frames.
  const n = Math.max(1, Math.ceil(dt / 0.006));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (-(s.x - target) * stiffness - s.v * damping) * h;
    s.x += s.v * h;
  }
}
