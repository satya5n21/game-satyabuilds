// Paper lanterns floating on the river. Unlit ones bob near where they were left, glowing faintly.
// Once lit, a lantern drifts down-river ahead of the boat to show the way, and when it reaches the
// lake it lifts into the sky.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { LANTERN_COUNT } from './config.js';
import { mulberry32 } from './rng.js';
import { riverCenter, riverHalfWidth } from './river.js';

const RISE_Z = -845;

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

const baseGeometry = new BoxGeometry(0.5, 0.05, 0.5);
const bodyGeometry = new CylinderGeometry(0.18, 0.21, 0.42, 8);
const roofGeometry = new ConeGeometry(0.27, 0.14, 8);
const woodMaterial = new MeshStandardMaterial({ color: 0x4a3322, roughness: 1 });
const roofMaterial = new MeshStandardMaterial({ color: 0x2b1f1a, roughness: 1 });

class Lantern {
  constructor(index, z, r, glowTexture, rng) {
    this.index = index;
    this.z0 = z;
    this.z = z;
    this.r = r;
    this.targetR = (rng() - 0.5) * 0.7;
    this.phase = rng() * Math.PI * 2;
    this.state = 'idle'; // idle | lit | rising
    this.glow = 0;
    this.speed = 0;
    this.vy = 0;
    this.height = 0;
    this.riseAt = RISE_Z - rng() * 70;
    this.x = 0;
    this.gone = false;
    this.justRose = false;

    this.group = new Group();
    const base = new Mesh(baseGeometry, woodMaterial);
    base.position.y = 0.02;
    this.bodyMaterial = new MeshStandardMaterial({
      color: 0xe9d7b0,
      emissive: new Color(1.0, 0.5, 0.15),
      emissiveIntensity: 0.1,
      roughness: 0.9,
    });
    const body = new Mesh(bodyGeometry, this.bodyMaterial);
    body.position.y = 0.27;
    const roof = new Mesh(roofGeometry, roofMaterial);
    roof.position.y = 0.55;
    this.spriteMaterial = new SpriteMaterial({
      map: glowTexture,
      color: new Color(1.0, 0.58, 0.22),
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.2,
    });
    this.sprite = new Sprite(this.spriteMaterial);
    this.sprite.position.y = 0.32;
    this.sprite.renderOrder = 3;
    this.group.add(base, body, roof, this.sprite);
    this.update(0, 0);
  }

  light() {
    this.state = 'lit';
    this.speed = 0.4;
  }

  update(dt, time) {
    const idle = this.state === 'idle';
    if (idle) {
      this.z = this.z0 + Math.sin(time * 0.21 + this.phase) * 0.9;
      this.rr = this.r + Math.sin(time * 0.17 + this.phase * 1.7) * 0.05;
    } else if (this.state === 'lit') {
      this.speed = Math.min(2.3, this.speed + dt * 0.6);
      this.z -= this.speed * dt;
      this.r += (this.targetR - this.r) * (1 - Math.exp(-dt * 0.25));
      this.rr = this.r;
      if (this.z < this.riseAt) {
        this.state = 'rising';
        this.justRose = true;
      }
    } else {
      this.vy = Math.min(2.4, this.vy + dt * 0.1);
      this.height += this.vy * dt;
      this.z -= 0.7 * dt;
      this.rr = this.r;
      if (this.height > 260) this.gone = true;
    }

    const w = riverHalfWidth(this.z);
    this.x = riverCenter(this.z) + this.rr * w + (this.state === 'rising' ? Math.sin(time * 0.3 + this.phase) * this.height * 0.05 : 0);
    const bob = this.state === 'rising' ? 0 : Math.sin(time * 1.4 + this.phase) * 0.03 + 0.03;
    this.group.position.set(this.x, this.height + bob, this.z);
    this.group.rotation.set(Math.sin(time * 1.1 + this.phase) * 0.05, this.phase + time * 0.05, Math.sin(time * 0.9 + this.phase * 2) * 0.05);

    if (!idle) this.glow = Math.min(1, this.glow + dt / 1.4);
    if (idle) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.7 + this.phase);
      this.bodyMaterial.emissiveIntensity = 0.1 + 0.18 * pulse;
      this.spriteMaterial.opacity = 0.16 + 0.16 * pulse;
      this.sprite.scale.setScalar(0.9);
    } else {
      const flicker = 0.93 + 0.07 * Math.sin(time * 7 + this.phase * 3) * Math.sin(time * 3.1 + this.phase);
      this.bodyMaterial.emissiveIntensity = (0.3 + 3.2 * this.glow) * flicker;
      this.spriteMaterial.opacity = 0.7 * this.glow;
      this.sprite.scale.setScalar(0.9 + 2.1 * this.glow * (1 + this.height * 0.004));
    }
    this.group.visible = !this.gone;
  }

  /** Strength of the glow cast on the water and land (it fades as the lantern climbs). */
  intensity() {
    if (this.state === 'idle') return 0;
    return this.glow * Math.max(0, 1 - this.height / 7);
  }
}

export class Lanterns {
  constructor(scene) {
    const rng = mulberry32(5);
    this.glowTexture = makeGlowTexture();
    this.list = [];
    for (let i = 0; i < LANTERN_COUNT; i++) {
      const z = -22 - (i * 748) / (LANTERN_COUNT - 1) + (rng() - 0.5) * 12;
      const side = i % 2 === 0 ? -1 : 1;
      const r = side * (0.15 + rng() * 0.5);
      const lantern = new Lantern(i, z, r, this.glowTexture, rng);
      this.list.push(lantern);
      scene.add(lantern.group);
    }
    // Real lights borrowed by the nearest lit lanterns so trees and the boat pick up their glow.
    this.pool = Array.from({ length: 4 }, () => {
      const l = new PointLight(0xffa24a, 0, 34, 2);
      scene.add(l);
      return l;
    });
    this.tmp = new Vector3();
  }

  get litCount() {
    return this.list.filter((l) => l.state !== 'idle').length;
  }

  nearestUnlit(x, z, maxDist) {
    let best = null;
    let bestD = maxDist * maxDist;
    for (const l of this.list) {
      if (l.state !== 'idle') continue;
      const d = (l.x - x) ** 2 + (l.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    return best;
  }

  update(dt, time, boat) {
    for (const l of this.list) {
      l.update(dt, time);
      if (l.justRose) {
        l.justRose = false;
        this.onRise?.(l);
      }
    }

    // Hand the pooled lights to the lit lanterns nearest the boat.
    const lit = this.list.filter((l) => l.intensity() > 0.05);
    lit.sort((a, b) => (a.x - boat.x) ** 2 + (a.z - boat.z) ** 2 - ((b.x - boat.x) ** 2 + (b.z - boat.z) ** 2));
    this.pool.forEach((light, i) => {
      const l = lit[i];
      if (!l) {
        light.intensity = 0;
        return;
      }
      light.position.set(l.x, l.group.position.y + 0.7, l.z);
      light.intensity = 9 * l.intensity();
    });
  }

  /** Writes lit lanterns into the shared shader light list from `start`; returns the new length. */
  writeLights(lights, start) {
    let n = start;
    for (const l of this.list) {
      const k = l.intensity();
      if (k <= 0.01 || n >= lights.length) continue;
      lights[n++].set(l.x, 0.7 + l.group.position.y, l.z, k);
    }
    return n;
  }
}


