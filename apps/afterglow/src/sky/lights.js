// One key light (the sun, then the moon) and a sky fill, both driven by the atmosphere so they always agree
// with the sky. The shadow box follows whatever the camera is looking at, kept tight for crisp shadows.
import { DirectionalLight, HemisphereLight, Object3D, Vector3 } from 'three';

export class Lights {
  constructor(scene, atmo, { shadowSize = 2048 } = {}) {
    this.atmo = atmo;
    this.key = new DirectionalLight(0xffffff, 4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(shadowSize, shadowSize);
    const cam = this.key.shadow.camera;
    cam.left = cam.bottom = -140;
    cam.right = cam.top = 140;
    cam.near = 10;
    cam.far = 2400;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.6;
    this.target = new Object3D();
    this.key.target = this.target;
    this.hemi = new HemisphereLight(0xbfd4ff, 0x6a5a5a, 1);
    scene.add(this.key, this.target, this.hemi);
    this.focus = new Vector3();
  }

  update(focus) {
    const p = this.atmo.p;
    this.focus.copy(focus);
    // Snap the shadow box in texel steps so shadows don't crawl while flying.
    const step = 280 / this.key.shadow.mapSize.x;
    const fx = Math.round(focus.x / step) * step;
    const fy = Math.round(focus.y / step) * step;
    const fz = Math.round(focus.z / step) * step;
    this.target.position.set(fx, fy, fz);
    this.key.position.copy(this.atmo.lightDir).multiplyScalar(1200).add(this.target.position);
    this.key.color.copy(p.sunColor);
    this.key.intensity = p.sunIntensity;
    this.hemi.color.copy(p.hemiSky);
    this.hemi.groundColor.copy(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity + this.atmo.flash * 2.5;
  }
}
