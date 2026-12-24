import {
  BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, Euler, ExtrudeGeometry, Matrix4, Quaternion, Shape, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Material families for modelled objects. Colour comes from the vertices. */
export type Finish = 'matte' | 'paint' | 'metal' | 'glow';

type Vec = [number, number, number];
const M = new Matrix4(), Q = new Quaternion(), E = new Euler(), P = new Vector3(), S = new Vector3();

/** Collects simple shapes into one geometry per finish. Works without a browser, so the light bake can use it. */
export class Kit {
  private parts = new Map<Finish, BufferGeometry[]>();
  private stack: Matrix4[] = [new Matrix4()];

  push(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(new Matrix4().makeRotationFromEuler(E.set(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z)));
    return this;
  }
  pop(): this { this.stack.pop(); return this; }

  add(g: BufferGeometry, finish: Finish, color: number, at: Vec = [0, 0, 0], rot: Vec = [0, 0, 0], scale: Vec = [1, 1, 1], shade = 0): this {
    let geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(M.compose(P.set(...at), Q.setFromEuler(E.set(rot[0], rot[1], rot[2], 'YXZ')), S.set(...scale)));
    geo.applyMatrix4(this.stack[this.stack.length - 1]);
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const n = geo.attributes.position.count, c = new Color(color), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 3) {
      // A slight change per triangle keeps flat colours from looking computer-made.
      const k = 1 + (shade ? (((i * 7919) % 97) / 97 - 0.5) * shade : 0);
      for (let j = 0; j < 3 && i + j < n; j++) { a[(i + j) * 3] = c.r * k; a[(i + j) * 3 + 1] = c.g * k; a[(i + j) * 3 + 2] = c.b * k; }
    }
    geo.setAttribute('color', new BufferAttribute(a, 3));
    if (!this.parts.has(finish)) this.parts.set(finish, []);
    this.parts.get(finish)!.push(geo);
    geo = null as never;
    return this;
  }

  box(finish: Finish, color: number, at: Vec, size: Vec, rot: Vec = [0, 0, 0]): this { return this.add(new BoxGeometry(...size), finish, color, at, rot); }

  /** Box with chamfered long edges, so highlights catch. */
  bevel(finish: Finish, color: number, at: Vec, size: Vec, b = 0.01, rot: Vec = [0, 0, 0]): this {
    const [w, h, d] = size, x = w / 2 - b, y = h / 2 - b;
    const s = new Shape();
    s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
    const g = new ExtrudeGeometry(s, { depth: Math.max(0.0001, d - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -(d - b * 2) / 2);
    return this.add(g, finish, color, at, rot);
  }

  /** Cylinder along Y by default. */
  cyl(finish: Finish, color: number, at: Vec, r: number, h: number, seg = 12, rot: Vec = [0, 0, 0], r2 = r): this {
    return this.add(new CylinderGeometry(r2, r, h, seg), finish, color, at, rot);
  }
  /** Cylinder along Z, for barrels and tubes. */
  tube(finish: Finish, color: number, at: Vec, r: number, l: number, seg = 14, r2 = r): this { return this.cyl(finish, color, at, r2, l, seg, [Math.PI / 2, 0, 0], r); }
  ball(finish: Finish, color: number, at: Vec, r: number, scale: Vec = [1, 1, 1], seg = 10): this { return this.add(new SphereGeometry(r, seg, Math.max(5, Math.floor(seg * 0.7))), finish, color, at, [0, 0, 0], scale); }

  /** Extrudes an outline given in (z, y) across x. Used for anything best described from the side. */
  side(finish: Finish, color: number, outline: [number, number][], width: number, at: Vec = [0, 0, 0], b = 0.004, seg = 1): this {
    const s = new Shape();
    outline.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
    s.closePath();
    const g = new ExtrudeGeometry(s, { depth: Math.max(0.0001, width - b * 2), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: seg, steps: 1, curveSegments: 6 });
    g.translate(0, 0, -(width - b * 2) / 2);
    g.rotateY(Math.PI / 2);
    return this.add(g, finish, color, at);
  }

  /** Points so far per finish, to find out later which part of the result came from what. */
  mark(): Map<Finish, number> { return new Map([...this.parts].map(([f, l]) => [f, l.reduce((n, g) => n + g.attributes.position.count, 0)])); }

  build(): Map<Finish, BufferGeometry> {
    const out = new Map<Finish, BufferGeometry>();
    for (const [f, list] of this.parts) if (list.length) out.set(f, mergeGeometries(list, false)!);
    return out;
  }
}
