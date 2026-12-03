// Rubber ducks: the game's only collectible. Some float, some rest on ledges, a few sit on pool floors.
import { BoxGeometry, ConeGeometry, Group, Mesh, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER, DUCKS } from './config.js';
import { litMaterial } from './materials.js';

function duckGeometries() {
  const body = new SphereGeometry(0.16, 24, 16).scale(1.3, 0.82, 1.0).translate(0, 0.12, 0);
  const tail = new ConeGeometry(0.07, 0.14, 12).rotateZ(Math.PI / 2 + 0.6).translate(-0.2, 0.2, 0);
  const head = new SphereGeometry(0.105, 20, 14).translate(0.12, 0.29, 0);
  const yellow = mergeGeometries([body, tail, head]);
  const beak = new BoxGeometry(0.11, 0.035, 0.09).translate(0.24, 0.27, 0);
  const beakLow = new BoxGeometry(0.09, 0.02, 0.07).translate(0.23, 0.245, 0);
  const orange = mergeGeometries([beak, beakLow]);
  const eyes = mergeGeometries([
    new SphereGeometry(0.018, 10, 8).translate(0.19, 0.32, 0.06),
    new SphereGeometry(0.018, 10, 8).translate(0.19, 0.32, -0.06),
  ]);
  return { yellow, orange, eyes };
}

export class Ducks {
  constructor(scene, list, found) {
    const geo = duckGeometries();
    const matYellow = litMaterial({ color: 0xffd23f, roughness: 0.35, emissive: 0x4a3200, emissiveIntensity: 0.35 });
    const matOrange = litMaterial({ color: 0xf47c30, roughness: 0.45 });
    const matEye = litMaterial({ color: 0x1d1a18, roughness: 0.2 }, false);
    this.items = [];
    for (const d of list) {
      const meta = DUCKS.find((m) => m.id === d.id);
      const grp = new Group();
      grp.add(new Mesh(geo.yellow, matYellow), new Mesh(geo.orange, matOrange), new Mesh(geo.eyes, matEye));
      grp.position.set(d.x, d.y ?? WATER, d.z);
      grp.rotation.y = d.rot ?? Math.random() * Math.PI * 2;
      scene.add(grp);
      const item = {
        ...d,
        name: meta ? meta.name : d.id,
        group: grp,
        found: found.has(d.id),
        collecting: 0,
        baseRot: grp.rotation.y,
        phase: Math.random() * 10,
        center: new Vector3(),
      };
      if (item.found) grp.visible = false;
      this.items.push(item);
    }
  }

  get foundCount() {
    return this.items.filter((d) => d.found).length;
  }

  collect(item, time) {
    if (item.found) return;
    item.found = true;
    item.collecting = time;
  }

  update(time) {
    for (const d of this.items) {
      const g = d.group;
      if (d.found && !d.collecting) continue;
      if (d.collecting) {
        const t = (time - d.collecting) / 0.9;
        if (t >= 1) {
          g.visible = false;
          d.collecting = 0;
          continue;
        }
        g.position.y = (d.mode === 'float' ? WATER : d.y) + Math.sin(t * Math.PI) * 0.6 + t * 0.3;
        g.rotation.y = d.baseRot + t * Math.PI * 3;
        g.scale.setScalar(1 - t * t);
        continue;
      }
      if (d.mode === 'float') {
        g.position.y = WATER - 0.03 + Math.sin(time * 1.4 + d.phase) * 0.012;
        g.rotation.y = d.baseRot + Math.sin(time * 0.2 + d.phase) * 0.6;
        g.rotation.z = Math.sin(time * 1.1 + d.phase) * 0.05;
        g.rotation.x = Math.cos(time * 0.9 + d.phase) * 0.04;
      } else if (d.mode === 'sunk') {
        g.rotation.z = Math.sin(time * 0.8 + d.phase) * 0.08;
      }
      d.center.set(g.position.x, g.position.y + 0.2, g.position.z);
    }
  }
}
