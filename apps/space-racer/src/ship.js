// Procedural anti-grav racer (nose along +Z, up +Y), its engine flames and its light trail.
import * as THREE from 'three';

const flameMatCache = new Map();
function flameMaterial(color) {
  const key = color.getHexString();
  if (flameMatCache.has(key)) return flameMatCache.get(key);
  const mat = new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, power: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color; uniform float power;
      varying vec2 vUv;
      void main(){
        float a = pow(1.0 - vUv.y, 1.6);
        vec3 c = mix(color, vec3(1.0), pow(1.0 - vUv.y, 6.0) * 0.5);
        gl_FragColor = vec4(c * a * 1.7 * power, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  flameMatCache.set(key, mat);
  return mat;
}

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export function createShip({ hull, accent }) {
  const group = new THREE.Group();
  const body = new THREE.Group(); // rolled / yawed separately from the hover bob
  group.add(body);
  const accentCol = new THREE.Color(accent);

  // A faint self-glow keeps the hull readable on the night side and from straight behind.
  const hullMat = new THREE.MeshStandardMaterial({
    color: hull, metalness: 0.55, roughness: 0.32, emissive: new THREE.Color(hull).multiplyScalar(0.12),
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161a22, metalness: 0.7, roughness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1828, metalness: 0.9, roughness: 0.08, emissive: accentCol.clone().multiplyScalar(0.12),
  });
  const accentMat = new THREE.MeshBasicMaterial({ color: accentCol.clone().multiplyScalar(2.2), toneMapped: false });

  // Fuselage: a lathe, flattened
  const prof = [
    [0.0, 3.6], [0.22, 3.2], [0.5, 2.3], [0.72, 1.1], [0.82, 0.0], [0.8, -1.4], [0.68, -2.4], [0.5, -2.75], [0.0, -2.8],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const fuse = new THREE.LatheGeometry(prof, 20);
  fuse.rotateX(Math.PI / 2);
  fuse.scale(1.25, 0.6, 1);
  body.add(new THREE.Mesh(fuse, hullMat));

  // Swept wing, one shape through the hull
  const ws = new THREE.Shape();
  ws.moveTo(-0.6, 1.2);
  ws.lineTo(0.6, 1.2);
  ws.lineTo(3.4, -1.7);
  ws.lineTo(3.5, -2.6);
  ws.lineTo(0.6, -2.3);
  ws.lineTo(-0.6, -2.3);
  ws.lineTo(-3.5, -2.6);
  ws.lineTo(-3.4, -1.7);
  ws.closePath();
  const wing = new THREE.ExtrudeGeometry(ws, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 1 });
  wing.rotateX(Math.PI / 2);
  wing.translate(0, -0.05, 0);
  body.add(new THREE.Mesh(wing, darkMat));

  // Wingtip accent strips
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.0), accentMat);
    tip.position.set(3.45 * s, 0, -2.15);
    body.add(tip);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 1.2), hullMat);
    fin.position.set(1.15 * s, 0.6, -2.0);
    fin.rotation.x = -0.35;
    fin.rotation.z = -0.25 * s;
    body.add(fin);
  }

  // Light lines tracing the wing edges and a tail bar, so each ship reads as a shape in its
  // own colour from behind and at a distance.
  const edgeMat = new THREE.MeshBasicMaterial({ color: accentCol.clone().multiplyScalar(1.6), toneMapped: false });
  const edge = (x1, z1, x2, z2, y = 0.06) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), edgeMat);
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    m.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    body.add(m);
  };
  for (const s of [-1, 1]) {
    edge(0.62 * s, 1.2, 3.4 * s, -1.7); // leading edge
    edge(3.5 * s, -2.6, 1.5 * s, -2.42); // trailing edge, outboard of the engines
  }
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.08), edgeMat);
  tailBar.position.set(0, 0.42, -2.62);
  body.add(tailBar);

  // Dorsal stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 4.2), accentMat);
  stripe.position.set(0, 0.48, -0.2);
  body.add(stripe);

  // Cockpit canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
  canopy.scale.set(0.48, 0.38, 1.25);
  canopy.position.set(0, 0.32, 0.9);
  body.add(canopy);

  // Engines, nozzles, flames
  const flames = [];
  const fMat = flameMaterial(accentCol.clone());
  const nozzleMat = new THREE.MeshBasicMaterial({ color: accentCol.clone().lerp(new THREE.Color(1, 1, 1), 0.2).multiplyScalar(1.1), toneMapped: false });
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 2.0, 14).rotateX(Math.PI / 2), darkMat);
    pod.position.set(1.05 * s, 0.05, -2.1);
    body.add(pod);
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.07, 6, 16), hullMat);
    ringM.position.set(1.05 * s, 0.05, -3.1);
    body.add(ringM);
    const noz = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), nozzleMat);
    noz.position.set(1.05 * s, 0.05, -3.11);
    noz.rotation.y = Math.PI;
    body.add(noz);
    const flameGeo = new THREE.ConeGeometry(0.36, 1, 14, 1, true);
    flameGeo.rotateX(-Math.PI / 2); // apex toward -Z
    flameGeo.translate(0, 0, -0.5);
    const flame = new THREE.Mesh(flameGeo, fMat);
    flame.position.set(1.05 * s, 0.05, -3.1);
    body.add(flame);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: accentCol.clone().multiplyScalar(0.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }));
    glow.position.set(1.05 * s, 0.05, -3.4);
    glow.scale.setScalar(2.2);
    body.add(glow);
    flames.push({ flame, glow });
  }

  // Hover glow on the road underneath
  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: glowTexture(), color: accentCol.clone().multiplyScalar(0.7), blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true,
    }),
  );
  under.position.y = -1.15;
  group.add(under);

  group.traverse((o) => { o.frustumCulled = false; });

  let flick = 0;
  return {
    group,
    body,
    accent: accentCol,
    glowScale: 1, // the player's own ship sits close to the camera, so it uses a smaller glow
    setThrust(throttle, boost, dt) {
      flick += dt * 40;
      const f = 0.85 + 0.15 * Math.sin(flick) * Math.sin(flick * 1.7 + 1);
      const len = (0.6 + throttle * 1.6 + boost * 3.2) * f;
      for (const { flame, glow } of flames) {
        flame.scale.set(1 + boost * 0.25, 1 + boost * 0.25, len);
        glow.scale.setScalar((0.8 + throttle * 0.35 + boost * 1.1) * f * this.glowScale);
      }
      fMat.uniforms.power.value = 0.6 + throttle * 0.4 + boost * 0.6;
    },
  };
}

// A ribbon of recent positions, faded toward the tail.
export class Trail {
  constructor(color, n = 30, width = 0.9) {
    this.n = n;
    this.width = width;
    const pos = new Float32Array(n * 2 * 3);
    const alpha = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = Math.pow(1 - i / (n - 1), 1.5);
      alpha[i * 2] = a;
      alpha[i * 2 + 1] = a;
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: color.clone() }, strength: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float alpha; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // Fade out right in front of the camera so your own trail doesn't smear across the view.
          vA = alpha * smoothstep(6.0, 22.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color; uniform float strength; varying float vA;
        void main(){ gl_FragColor = vec4(color * vA * strength * 0.9, 1.0); }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  reset(p) {
    const a = this.posAttr.array;
    for (let i = 0; i < this.n * 2; i++) a.set([p.x, p.y, p.z], i * 3);
    this.posAttr.needsUpdate = true;
  }

  push(p, side, strength) {
    const a = this.posAttr.array;
    a.copyWithin(6, 0, (this.n - 1) * 6);
    const w = this.width;
    a[0] = p.x - side.x * w; a[1] = p.y - side.y * w; a[2] = p.z - side.z * w;
    a[3] = p.x + side.x * w; a[4] = p.y + side.y * w; a[5] = p.z + side.z * w;
    this.posAttr.needsUpdate = true;
    this.mat.uniforms.strength.value = strength;
  }
}
