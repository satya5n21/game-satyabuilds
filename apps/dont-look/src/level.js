// The facility: map parsing, geometry, collision, line of sight and pathfinding.
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { CELL, KEYCARD_COLORS, LIGHTS, MAP, WALL_H } from './config.js';
import { rng } from './rng.js';
import {
  ceilingTexture,
  floorTexture,
  glowTexture,
  lockerTexture,
  makeTexture,
  signTexture,
  wallTexture,
} from './textures.js';

const DIRS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
];

export function cellCenter(c, r, y = 0) {
  return new Vector3(c * CELL + CELL / 2, y, r * CELL + CELL / 2);
}

export class Level {
  constructor() {
    this.rows = MAP.length;
    this.cols = MAP[0].length;
    this.group = new Group();
    this.lockers = [];
    this.keycards = [];
    this.lights = [];
    this.colliders = []; // extra AABBs: { minX, maxX, minZ, maxZ }
    this.parse();
    this.build();
  }

  ch(c, r) {
    if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return '#';
    return MAP[r][c];
  }

  isWall(c, r) {
    const ch = this.ch(c, r);
    return ch === '#' || ch === 'X';
  }

  /** Walkable for SCP-096's pathfinding. */
  isOpen(c, r) {
    const ch = this.ch(c, r);
    return ch !== '#' && ch !== 'X' && ch !== 'L';
  }

  cellOf(pos) {
    return [Math.floor(pos.x / CELL), Math.floor(pos.z / CELL)];
  }

  parse() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const ch = MAP[r][c];
        if (ch === 'S') this.start = [c, r];
        else if (ch === 'C') this.scpStart = [c, r];
        else if (ch === 'X') this.exitCell = [c, r];
        else if ('123'.includes(ch)) this.keycards.push({ id: Number(ch), c, r });
        else if (ch === 'L') this.lockers.push({ c, r });
      }
    }
  }

  build() {
    const rand = rng(96);
    const wallMat = new MeshStandardMaterial({ map: makeTexture(wallTexture()), roughness: 0.92 });
    const floorTex = makeTexture(floorTexture());
    floorTex.repeat.set(this.cols, this.rows);
    const floorMat = new MeshStandardMaterial({ map: floorTex, roughness: 0.75, metalness: 0.05 });
    const ceilTex = makeTexture(ceilingTexture());
    ceilTex.repeat.set(this.cols * 1.5, this.rows * 1.5);
    const ceilMat = new MeshStandardMaterial({ map: ceilTex, roughness: 1 });

    const W = this.cols * CELL;
    const H = this.rows * CELL;
    const floor = new Mesh(new PlaneGeometry(W, H), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, H / 2);
    floor.receiveShadow = true;
    this.group.add(floor);
    const ceil = new Mesh(new PlaneGeometry(W, H), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(W / 2, WALL_H, H / 2);
    this.group.add(ceil);

    // Walls: only the cells that touch open space.
    const wallCells = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (MAP[r][c] !== '#') continue;
        let touches = false;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (!this.isWall(c + dc, r + dr)) touches = true;
        if (touches) wallCells.push([c, r]);
      }
    }
    const walls = new InstancedMesh(new BoxGeometry(CELL, WALL_H, CELL), wallMat, wallCells.length);
    const m = new Matrix4();
    wallCells.forEach(([c, r], i) => {
      m.makeTranslation(c * CELL + CELL / 2, WALL_H / 2, r * CELL + CELL / 2);
      walls.setMatrixAt(i, m);
    });
    walls.receiveShadow = true;
    walls.castShadow = true;
    this.group.add(walls);

    this.buildDoorFrames();
    this.buildLights(rand);
    this.buildLockers();
    this.buildKeycards();
    this.buildExit();
    this.buildSigns();
    this.buildDecor(rand);
  }

  buildDoorFrames() {
    const mat = new MeshStandardMaterial({ color: 0x3a3c3a, roughness: 0.6, metalness: 0.5 });
    const stripe = new MeshStandardMaterial({ color: 0xc9a227, roughness: 0.7 });
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (MAP[r][c] !== 'D') continue;
        // passage runs along z if walls are left and right
        const alongZ = this.isWall(c - 1, r) && this.isWall(c + 1, r);
        const g = new Group();
        g.position.copy(cellCenter(c, r));
        if (!alongZ) g.rotation.y = Math.PI / 2;
        for (const side of [-1, 1]) {
          const post = new Mesh(new BoxGeometry(0.22, WALL_H, 0.5), mat);
          post.position.set(side * (CELL / 2 - 0.11), WALL_H / 2, 0);
          g.add(post);
        }
        const lintel = new Mesh(new BoxGeometry(CELL, 0.55, 0.5), mat);
        lintel.position.set(0, WALL_H - 0.275, 0);
        g.add(lintel);
        const band = new Mesh(new BoxGeometry(CELL - 0.44, 0.08, 0.52), stripe);
        band.position.set(0, WALL_H - 0.6, 0);
        g.add(band);
        // a blast door jammed half open
        const slab = new Mesh(new BoxGeometry(CELL * 0.36, WALL_H - 0.55, 0.16), mat);
        slab.position.set(CELL * 0.32, (WALL_H - 0.55) / 2, 0);
        slab.castShadow = true;
        g.add(slab);
        this.group.add(g);
        const p = g.position;
        // the jammed slab is solid
        const half = [CELL * 0.18, 0.1];
        const off = alongZ ? [CELL * 0.32, 0] : [0, -CELL * 0.32];
        const hx = alongZ ? half[0] : half[1];
        const hz = alongZ ? half[1] : half[0];
        this.colliders.push({ minX: p.x + off[0] - hx, maxX: p.x + off[0] + hx, minZ: p.z + off[1] - hz, maxZ: p.z + off[1] + hz });
      }
    }
  }

  buildLights(rand) {
    const panelOn = new MeshBasicMaterial({ color: 0xe8f2ff });
    const panelOff = new MeshStandardMaterial({ color: 0x2a2c2c, roughness: 0.5 });
    const red = new MeshBasicMaterial({ color: 0xff3020 });
    const geo = new BoxGeometry(1.3, 0.05, 0.36);
    for (const [c, r, color, broken] of LIGHTS) {
      const p = cellCenter(c, r, WALL_H - 0.35);
      const isRed = color === 0xff2a1a;
      const light = new PointLight(color, isRed ? 9 : 11, isRed ? 11 : 13, 1.7);
      light.position.copy(p);
      this.group.add(light);
      const panel = new Mesh(geo, isRed ? red : panelOn);
      panel.position.set(p.x, WALL_H - 0.03, p.z);
      this.group.add(panel);
      this.lights.push({
        light,
        panel,
        on: isRed ? red : panelOn,
        off: panelOff,
        base: light.intensity,
        broken,
        red: isRed,
        timer: rand() * 3,
        phase: rand() * 10,
      });
    }
    // dead panels elsewhere for texture
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (!this.isOpen(c, r) || (c + r) % 3) continue;
        if (LIGHTS.some(([lc, lr]) => lc === c && lr === r)) continue;
        const panel = new Mesh(geo, panelOff);
        const p = cellCenter(c, r, WALL_H - 0.03);
        panel.position.copy(p);
        if (rand() < 0.5) panel.rotation.y = Math.PI / 2;
        this.group.add(panel);
      }
    }
  }

  updateLights(dt, time, dread) {
    for (const l of this.lights) {
      let k = 1;
      if (l.red) {
        k = 0.55 + 0.45 * Math.max(0, Math.sin(time * 2.4 + l.phase));
      } else if (l.broken) {
        l.timer -= dt;
        if (l.timer < 0) {
          l.timer = 0.04 + Math.random() * (Math.random() < 0.2 ? 1.5 : 0.18);
          l.state = Math.random() < 0.55;
        }
        k = l.state ? 1 : 0.05;
      }
      if (dread > 0 && !l.red && Math.random() < dread * 0.08) k *= 0.2;
      l.light.intensity = l.base * k;
      l.panel.material = k > 0.3 ? l.on : l.off;
    }
  }

  /** Brightness factor (0..1) of the nearest working light at a position. */
  lightAt(pos) {
    let best = 0;
    for (const l of this.lights) {
      const d = l.light.position.distanceTo(pos);
      const k = (l.light.intensity / l.base) * Math.max(0, 1 - d / 7);
      if (k > best) best = k;
    }
    return best;
  }

  buildLockers() {
    const front = new MeshStandardMaterial({ map: makeTexture(lockerTexture()), roughness: 0.55, metalness: 0.4 });
    const body = new MeshStandardMaterial({ color: 0x3f4a44, roughness: 0.6, metalness: 0.4 });
    for (const lk of this.lockers) {
      // face away from a wall, into open space
      let dir = null;
      for (const [dx, dz] of DIRS) {
        if (this.isOpen(lk.c + dx, lk.r + dz) && this.isWall(lk.c - dx, lk.r - dz)) {
          dir = [dx, dz];
          break;
        }
      }
      if (!dir) dir = DIRS.find(([dx, dz]) => this.isOpen(lk.c + dx, lk.r + dz)) || [0, 1];
      const center = cellCenter(lk.c, lk.r);
      const depth = 0.62;
      const pos = center.clone().add(new Vector3(-dir[0], 0, -dir[1]).multiplyScalar(CELL / 2 - depth / 2));
      const g = new Group();
      g.position.copy(pos);
      g.rotation.y = Math.atan2(dir[0], dir[1]);
      const box = new Mesh(new BoxGeometry(0.95, 2.15, depth), [body, body, body, body, front, body]);
      box.position.y = 1.075;
      box.castShadow = box.receiveShadow = true;
      g.add(box);
      this.group.add(g);
      lk.pos = pos;
      lk.dir = new Vector3(dir[0], 0, dir[1]);
      lk.yaw = Math.atan2(-dir[0], -dir[1]); // camera yaw that looks out of the locker
      lk.box = box;
      const hx = dir[0] ? depth / 2 : 0.475;
      const hz = dir[0] ? 0.475 : depth / 2;
      lk.aabb = { minX: pos.x - hx, maxX: pos.x + hx, minZ: pos.z - hz, maxZ: pos.z + hz };
    }
  }

  buildKeycards() {
    const glow = glowTexture();
    const stand = new MeshStandardMaterial({ color: 0x2b2d2e, roughness: 0.5, metalness: 0.6 });
    for (const k of this.keycards) {
      const color = KEYCARD_COLORS[k.id];
      const p = cellCenter(k.c, k.r);
      const g = new Group();
      g.position.copy(p);
      const table = new Mesh(new BoxGeometry(0.8, 0.9, 0.6), stand);
      table.position.y = 0.45;
      table.castShadow = table.receiveShadow = true;
      g.add(table);
      const card = new Mesh(
        new BoxGeometry(0.34, 0.02, 0.22),
        new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.4 })
      );
      card.position.y = 1.15;
      g.add(card);
      const halo = new Sprite(new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
      halo.scale.setScalar(0.9);
      halo.position.y = 1.15;
      g.add(halo);
      const light = new PointLight(color, 2.2, 4.5, 2);
      light.position.y = 1.4;
      g.add(light);
      this.group.add(g);
      k.group = g;
      k.card = card;
      k.halo = halo;
      k.pos = p.clone().setY(1.1);
      k.taken = false;
      this.colliders.push({ minX: p.x - 0.4, maxX: p.x + 0.4, minZ: p.z - 0.3, maxZ: p.z + 0.3 });
    }
  }

  buildExit() {
    const [c, r] = this.exitCell;
    const p = cellCenter(c, r);
    const frameMat = new MeshStandardMaterial({ color: 0x2b2e2f, roughness: 0.5, metalness: 0.7 });
    const doorMat = new MeshStandardMaterial({ color: 0x5c6163, roughness: 0.45, metalness: 0.75 });
    const g = new Group();
    g.position.set(p.x, 0, p.z - CELL / 2 + 0.02); // north face of the wall cell
    const frame = new Mesh(new BoxGeometry(CELL, WALL_H, 0.25), frameMat);
    frame.position.set(0, WALL_H / 2, 0);
    g.add(frame);
    const door = new Mesh(new BoxGeometry(CELL - 0.5, WALL_H - 0.5, 0.2), doorMat);
    door.position.set(0, (WALL_H - 0.5) / 2, -0.1);
    door.castShadow = true;
    g.add(door);
    for (let i = 0; i < 5; i++) {
      const s = new Mesh(new BoxGeometry(CELL - 0.5, 0.12, 0.03), new MeshStandardMaterial({ color: i % 2 ? 0x151515 : 0xc9a227 }));
      s.position.set(0, 0.25 + i * 0.12, -0.21);
      g.add(s);
    }
    const lampMat = new MeshBasicMaterial({ color: 0xff2a1a });
    const lamp = new Mesh(new BoxGeometry(0.3, 0.3, 0.1), lampMat);
    lamp.position.set(CELL / 2 - 0.15, 2.1, -0.2);
    g.add(lamp);
    const lampLight = new PointLight(0xff2a1a, 2.5, 6, 2);
    lampLight.position.set(1, 2.1, -0.8);
    g.add(lampLight);
    this.group.add(g);
    this.exit = { group: g, door, lamp, lampMat, lampLight, pos: new Vector3(p.x, 1.4, p.z - CELL / 2 - 0.1), open: 0 };
  }

  setExitUnlocked() {
    this.exit.lampMat.color.set(0x35ff6a);
    this.exit.lampLight.color.set(0x35ff6a);
  }

  /** Adds a sign to the wall on side `dir` of floor cell (c, r). */
  sign(c, r, dir, lines, style, w = 1.6) {
    const [dx, dz] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
    const t = signTexture(lines, style);
    const mesh = new Mesh(
      new PlaneGeometry(w, w / 2),
      new MeshStandardMaterial({ map: t, transparent: style === 'scrawl', roughness: 0.9 })
    );
    const p = cellCenter(c, r, style === 'scrawl' ? 1.5 : 1.75);
    p.x += dx * (CELL / 2 - 0.01);
    p.z += dz * (CELL / 2 - 0.01);
    mesh.position.copy(p);
    mesh.rotation.y = Math.atan2(-dx, -dz);
    this.group.add(mesh);
  }

  buildSigns() {
    this.sign(7, 12, 'n', ['SCP-096', 'CLASS: EUCLID', 'NO VISUAL CONTACT'], 'plate');
    this.sign(14, 10, 'e', ['SCP-096', 'CONTAINMENT'], 'plate');
    this.sign(3, 1, 'n', ['DON\'T LOOK', 'AT ITS FACE'], 'scrawl', 2.4);
    this.sign(21, 17, 's', ['GATE B', 'EXIT', 'LEVEL-3 CLEARANCE'], 'plate');
    this.sign(15, 6, 'n', ['SECTOR C', 'RESEARCH WING'], 'plate');
    this.sign(23, 12, 'e', ['CLOSE', 'YOUR EYES'], 'scrawl', 2);
    this.sign(1, 15, 'w', ['IT HEARS', 'YOU RUN'], 'scrawl', 2);
  }

  buildDecor(rand) {
    const deskMat = new MeshStandardMaterial({ color: 0x4a4038, roughness: 0.8 });
    const metal = new MeshStandardMaterial({ color: 0x5a5e5c, roughness: 0.5, metalness: 0.6 });
    const screen = new MeshStandardMaterial({ color: 0x0b1410, emissive: 0x0b2a18, roughness: 0.3 });
    const paper = new MeshStandardMaterial({ color: 0xd8d4c4, roughness: 1 });
    const reserved = (c, r) => {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ('DLSC123'.includes(this.ch(c + dc, r + dr))) return true;
      return false;
    };
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (MAP[r][c] !== '.') continue;
        // scattered papers anywhere
        if (rand() < 0.3) {
          const sheet = new Mesh(new PlaneGeometry(0.21, 0.3), paper);
          sheet.rotation.x = -Math.PI / 2;
          sheet.rotation.z = rand() * Math.PI;
          const p = cellCenter(c, r, 0.005);
          sheet.position.set(p.x + (rand() - 0.5) * 2, 0.005, p.z + (rand() - 0.5) * 2);
          sheet.receiveShadow = true;
          this.group.add(sheet);
        }
        if (reserved(c, r)) continue;
        let open = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (this.isOpen(c + dc, r + dr)) open++;
        if (open < 6) continue; // rooms only, not corridors
        const wallDir = DIRS.find(([dx, dz]) => this.isWall(c + dx, r + dz));
        if (!wallDir || rand() > 0.32) continue;
        const [dx, dz] = wallDir;
        const center = cellCenter(c, r);
        const g = new Group();
        const depth = 0.75;
        g.position.copy(center).add(new Vector3(dx, 0, dz).multiplyScalar(CELL / 2 - depth / 2 - 0.02));
        g.rotation.y = Math.atan2(-dx, -dz);
        const kind = rand();
        let hx = 0.8;
        if (kind < 0.55) {
          const top = new Mesh(new BoxGeometry(1.6, 0.06, depth), deskMat);
          top.position.y = 0.76;
          g.add(top);
          for (const sx of [-0.74, 0.74]) {
            const leg = new Mesh(new BoxGeometry(0.06, 0.76, depth - 0.05), metal);
            leg.position.set(sx, 0.38, 0);
            g.add(leg);
          }
          const mon = new Mesh(new BoxGeometry(0.5, 0.36, 0.06), metal);
          mon.position.set(-0.3, 1.0, 0.15);
          g.add(mon);
          const scr = new Mesh(new PlaneGeometry(0.44, 0.3), screen);
          scr.position.set(-0.3, 1.0, 0.115);
          scr.rotation.y = Math.PI;
          g.add(scr);
        } else {
          hx = 0.6;
          const shelf = new Mesh(new BoxGeometry(1.2, 2.0, 0.5), metal);
          shelf.position.y = 1.0;
          g.add(shelf);
          for (let i = 0; i < 3; i++) {
            const box = new Mesh(new BoxGeometry(0.4 + rand() * 0.3, 0.3, 0.4), deskMat);
            box.position.set((rand() - 0.5) * 0.5, 0.45 + i * 0.6, -0.02);
            g.add(box);
          }
        }
        g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.group.add(g);
        const p = g.position;
        const ex = dx ? depth / 2 : hx;
        const ez = dx ? hx : depth / 2;
        this.colliders.push({ minX: p.x - ex, maxX: p.x + ex, minZ: p.z - ez, maxZ: p.z + ez });
      }
    }
  }

  /** Pushes a circle at (pos.x, pos.z) out of walls and props. Mutates pos. */
  collide(pos, radius) {
    const [cc, cr] = this.cellOf(pos);
    const boxes = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = cc + dc;
        const r = cr + dr;
        if (this.isWall(c, r)) boxes.push({ minX: c * CELL, maxX: (c + 1) * CELL, minZ: r * CELL, maxZ: (r + 1) * CELL });
      }
    }
    for (const lk of this.lockers) boxes.push(lk.aabb);
    for (const b of this.colliders) boxes.push(b);
    for (let iter = 0; iter < 2; iter++) {
      for (const b of boxes) {
        const nx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const nz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        let dx = pos.x - nx;
        let dz = pos.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 < 1e-8) {
          // centre is inside the box: push out along the shallowest axis
          const pens = [pos.x - b.minX, b.maxX - pos.x, pos.z - b.minZ, b.maxZ - pos.z];
          const i = pens.indexOf(Math.min(...pens));
          if (i === 0) pos.x = b.minX - radius;
          else if (i === 1) pos.x = b.maxX + radius;
          else if (i === 2) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
          continue;
        }
        const d = Math.sqrt(d2);
        dx /= d;
        dz /= d;
        pos.x = nx + dx * radius;
        pos.z = nz + dz * radius;
      }
    }
  }

  /** True if nothing solid (walls, closed gate) sits between two points. */
  lineOfSight(a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const steps = Math.ceil(len / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = Math.floor((a.x + dx * t) / CELL);
      const r = Math.floor((a.z + dz * t) / CELL);
      if (this.isWall(c, r)) return false;
    }
    return true;
  }

  /** Breadth-first path between cells, as a list of [c, r] excluding the start. */
  path(from, to) {
    const key = (c, r) => r * this.cols + c;
    const [tc, tr] = to;
    if (!this.isOpen(tc, tr)) return null;
    const prev = new Map([[key(...from), null]]);
    const queue = [from];
    while (queue.length) {
      const [c, r] = queue.shift();
      if (c === tc && r === tr) break;
      for (const [dx, dz] of DIRS) {
        const n = [c + dx, r + dz];
        const k = key(...n);
        if (prev.has(k) || !this.isOpen(...n)) continue;
        prev.set(k, [c, r]);
        queue.push(n);
      }
    }
    if (!prev.has(key(tc, tr))) return null;
    const out = [];
    let cur = [tc, tr];
    while (cur && !(cur[0] === from[0] && cur[1] === from[1])) {
      out.unshift(cur);
      cur = prev.get(key(...cur));
    }
    return out;
  }

  randomOpenCell(rand = Math.random) {
    for (;;) {
      const c = Math.floor(rand() * this.cols);
      const r = Math.floor(rand() * this.rows);
      if (this.isOpen(c, r)) return [c, r];
    }
  }

  /** Nearest open cell to a world position (for players standing in odd spots). */
  nearestOpen(pos) {
    const [c, r] = this.cellOf(pos);
    if (this.isOpen(c, r)) return [c, r];
    for (const [dx, dz] of DIRS) if (this.isOpen(c + dx, r + dz)) return [c + dx, r + dz];
    return [c, r];
  }

  reset() {
    for (const k of this.keycards) {
      k.taken = false;
      k.card.visible = k.halo.visible = true;
    }
    this.exit.open = 0;
    this.exit.door.position.y = (WALL_H - 0.5) / 2;
    this.exit.lampMat.color.set(0xff2a1a);
    this.exit.lampLight.color.set(0xff2a1a);
  }
}

export { Color };
