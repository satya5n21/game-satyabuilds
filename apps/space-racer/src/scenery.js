// Things beside the track for scale and speed: drifting asteroids, a ring station near the
// start, and a few satellites.
import * as THREE from 'three';
import { HALF_WIDTH } from './track.js';

function rockGeometry(rng, detail = 2) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const bumps = Array.from({ length: 7 }, () => ({
    d: new THREE.Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize(),
    s: 0.15 + rng() * 0.3,
    w: 0.2 + rng() * 0.5,
  }));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 1;
    for (const b of bumps) {
      const k = v.dot(b.d);
      if (k > 1 - b.w) r -= b.s * Math.pow((k - (1 - b.w)) / b.w, 2); // craters
    }
    r += (rng() - 0.5) * 0.08;
    v.multiplyScalar(r);
    pos.setXYZ(i, v.x * (1 + rng() * 0.02), v.y * 0.85, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createScenery(scene, track, rng) {
  const group = new THREE.Group();
  scene.add(group);
  const f = track.makeFrame();

  // ---- Asteroids ----
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6d655c, roughness: 0.95, metalness: 0.05, flatShading: true });
  const geos = [rockGeometry(rng, 1), rockGeometry(rng, 2), rockGeometry(rng, 1)];
  const rocks = [];
  const perGeo = 70;
  const meshes = geos.map((g) => {
    const m = new THREE.InstancedMesh(g, rockMat, perGeo);
    m.frustumCulled = false;
    group.add(m);
    return m;
  });
  for (let gi = 0; gi < geos.length; gi++) {
    for (let i = 0; i < perGeo; i++) {
      // Denser fields around a few stretches of the lap.
      const cluster = [0.1, 0.36, 0.62, 0.9][Math.floor(rng() * 4)];
      const u = rng() < 0.7 ? cluster + (rng() - 0.5) * 0.08 : rng();
      track.sample(u * track.length, f);
      const scale = 2 + Math.pow(rng(), 3) * 38;
      const side = rng() < 0.5 ? -1 : 1;
      const lateral = side * (HALF_WIDTH + 18 + scale * 1.3 + rng() * 380);
      const vertical = (rng() - 0.3) * 200;
      const p = f.p.clone().addScaledVector(f.s, lateral).addScaledVector(f.u, vertical);
      // Keep them clear of the planet.
      if (p.length() < 1035) p.setLength(1035 + rng() * 30);
      rocks.push({
        mesh: meshes[gi], i, p, scale,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6)),
        spin: new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), (rng() - 0.5) * 0.6,
        ),
      });
    }
  }
  const m4 = new THREE.Matrix4();
  const sv = new THREE.Vector3();
  const qStep = new THREE.Quaternion();
  const identity = new THREE.Quaternion();
  function writeRocks(dt) {
    for (const r of rocks) {
      if (dt) {
        qStep.copy(identity).slerp(r.spin, dt);
        r.q.multiply(qStep);
      }
      sv.setScalar(r.scale);
      m4.compose(r.p, r.q, sv);
      r.mesh.setMatrixAt(r.i, m4);
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  }
  writeRocks(0);

  // ---- Ring station near the start ----
  const station = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.7, roughness: 0.35 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3a414d, metalness: 0.8, roughness: 0.4 });
  const windowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 1.1), toneMapped: false });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x1b2d6b, metalness: 0.6, roughness: 0.3, emissive: 0x050a20 });
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(140, 11, 16, 96), metal));
  for (let i = 0; i < 96; i++) {
    if (rng() < 0.35) continue;
    const a = (i / 96) * Math.PI * 2;
    const w = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.4), windowMat);
    w.position.set(Math.cos(a) * 140, Math.sin(a) * 140, 11.1);
    w.rotation.z = a;
    wheel.add(w);
  }
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 270, 10), darkMetal);
    spoke.rotation.z = (i / 4) * Math.PI;
    wheel.add(spoke);
  }
  wheel.add(new THREE.Mesh(new THREE.SphereGeometry(22, 24, 16), metal));
  station.add(wheel);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 200, 12), darkMetal);
  mast.rotation.x = Math.PI / 2;
  station.add(mast);
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(180, 1.2, 50), panelMat);
    panel.position.set(0, 0, s * 120);
    panel.rotation.z = Math.PI / 2;
    station.add(panel);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.4, 0.3), toneMapped: false }));
    beacon.position.set(0, 0, s * 102);
    station.add(beacon);
  }
  track.sample(260, f);
  station.position.copy(f.p).addScaledVector(f.s, -420).addScaledVector(f.u, 140);
  station.lookAt(0, 0, 0);
  station.traverse((o) => { o.frustumCulled = false; });
  group.add(station);

  // ---- Satellites ----
  const sats = [];
  for (let i = 0; i < 9; i++) {
    const sat = new THREE.Group();
    sat.add(new THREE.Mesh(new THREE.BoxGeometry(3, 3, 4), new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.9, roughness: 0.3 })));
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(9, 0.2, 3), panelMat);
      p.position.x = s * 6.5;
      sat.add(p);
    }
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 3, 0.6), toneMapped: false }));
    blink.position.y = 2;
    sat.add(blink);
    track.sample(rng() * track.length, f);
    sat.position.copy(f.p).addScaledVector(f.s, (rng() < 0.5 ? -1 : 1) * (60 + rng() * 120)).addScaledVector(f.u, 30 + rng() * 80);
    sat.rotation.set(rng() * 6, rng() * 6, rng() * 6);
    sat.scale.setScalar(1.5);
    group.add(sat);
    sats.push({ sat, blink, phase: rng() * 6, spin: (rng() - 0.5) * 0.3 });
  }

  return {
    update(dt, time) {
      wheel.rotation.z += dt * 0.05;
      writeRocks(dt);
      for (const s of sats) {
        s.sat.rotation.y += dt * s.spin;
        s.blink.visible = Math.sin(time * 3 + s.phase) > 0.7;
      }
    },
  };
}
