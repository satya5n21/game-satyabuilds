// The player's ship: a toy-like shuttle with a pilot in the bubble, drawn as one ordinary model.

import * as THREE from 'three';
import { RIDE } from './pieces.js';
import { model, part } from './bend.js';

export class Ship {
  constructor(shared) {
    this.rider = new THREE.Group(); // stands on the glass under the ship
    this.body = new THREE.Group(); // banks and bobs
    this.rider.add(this.body);
    this.shared = shared;

    const white = '#f4f3ee';
    const hot = '#ff5230';
    const steel = '#8b96a3';
    const enamel = { rough: 0.22 };
    const profile = [[0, -1.12], [0.11, -1.09], [0.24, -0.96], [0.36, -0.7], [0.44, -0.3], [0.46, 0.15], [0.42, 0.6], [0.34, 0.9], [0.28, 0.98], [0, 0.98]].map((v) => new THREE.Vector2(...v));
    const nose = [[0, -1.135], [0.12, -1.105], [0.255, -0.965], [0.33, -0.82], [0.32, -0.8]].map((v) => new THREE.Vector2(...v));
    const lie = { turn: [Math.PI / 2, 0, 0], scale: [1, 1, 0.8] };
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0.3, -0.25);
    wingShape.quadraticCurveTo(0.75, 0.1, 1.02, 0.42);
    wingShape.quadraticCurveTo(1.12, 0.6, 1.0, 0.78);
    wingShape.quadraticCurveTo(0.7, 0.7, 0.3, 0.72);
    const slab = { depth: 0.07, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3, curveSegments: 14 };
    const wing = new THREE.ExtrudeGeometry(wingShape, slab).rotateX(Math.PI / 2);
    const other = wing.clone().rotateZ(Math.PI);
    const finShape = new THREE.Shape();
    finShape.moveTo(0.2, 0.25);
    finShape.quadraticCurveTo(0.6, 0.75, 0.95, 0.8);
    finShape.lineTo(0.86, 0.25);
    const fin = new THREE.ExtrudeGeometry(finShape, { ...slab, depth: 0.05 }).rotateY(-Math.PI / 2);

    const parts = [
      part(new THREE.LatheGeometry(profile, 36), white, { ...enamel, ...lie }),
      part(new THREE.LatheGeometry(nose, 36), hot, { ...enamel, ...lie }),
      part(wing, hot, { ...enamel, at: [0, 0.02, 0] }), part(other, hot, { ...enamel, at: [0, -0.05, 0] }),
      part(fin, hot, { ...enamel, at: [0.05, 0.12, 0] }),
      part(new THREE.TorusGeometry(0.29, 0.045, 10, 30), steel, { rough: 0.3, metal: 0.9, at: [0, 0.27, -0.24], turn: [Math.PI / 2, 0, 0], scale: [1, 1.35, 1] }),
      // The pilot
      part(new THREE.SphereGeometry(0.17, 22, 16), white, { rough: 0.3, at: [0, 0.42, -0.18] }),
      part(new THREE.SphereGeometry(0.145, 20, 14), '#2a1a46', { rough: 0.05, metal: 0.3, at: [0, 0.42, -0.24], scale: [1, 0.8, 1] }),
      part(new THREE.SphereGeometry(0.05, 10, 8), '#ffd23f', { rough: 0.3, at: [0, 0.6, -0.16] }),
      part(new THREE.TorusGeometry(0.15, 0.035, 8, 24), '#ffd23f', { rough: 0.4, at: [0, 0.28, -0.16], turn: [Math.PI / 2, 0, 0] }),
    ];
    for (const s of [-1, 1]) {
      parts.push(
        part(new THREE.CylinderGeometry(0.15, 0.19, 0.62, 20), white, { ...enamel, at: [s * 0.44, -0.03, 0.72], turn: [Math.PI / 2, 0, 0] }),
        part(new THREE.CylinderGeometry(0.195, 0.17, 0.2, 20, 1, true), steel, { rough: 0.28, metal: 0.95, at: [s * 0.44, -0.03, 1.09], turn: [Math.PI / 2, 0, 0] }),
        part(new THREE.CircleGeometry(0.16, 20), '#8fe6ff', { glow: 5, at: [s * 0.44, -0.03, 1.08] }),
        part(new THREE.SphereGeometry(0.055, 12, 8), '#fff2cf', { glow: 3.5, at: [s * 0.2, -0.05, -1.0] }),
        part(new THREE.SphereGeometry(0.045, 10, 8), s < 0 ? '#ff3a2a' : '#3dff8a', { glow: 4, at: [s * 1.05, -0.01, 0.62] }),
      );
    }
    const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 0.7, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
    skin.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec4 vMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
      Object.assign(s.uniforms, { uGlow: shared.uGlow });
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vMat; uniform vec3 uGlow;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = vMat.x; metalnessFactor = vMat.y;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (vMat.z + 0.06 + uGlow * 0.12);');
    };
    this.hull = new THREE.Mesh(model(parts), skin);
    this.hull.castShadow = this.hull.receiveShadow = true;
    const bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.29, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.6),
      new THREE.MeshPhysicalMaterial({ color: '#bfeaff', roughness: 0.02, transparent: true, opacity: 0.2, specularIntensity: 1, ior: 1.6, depthWrite: false }),
    );
    bubble.position.set(0, 0.3, -0.24);
    bubble.scale.set(1, 1.12, 1.35);
    bubble.renderOrder = 7;
    this.body.add(this.hull, bubble);

    const glow = (fragment, extra = {}) => new THREE.ShaderMaterial({
      uniforms: { ...shared, uCue: { value: 0 }, uCol: { value: new THREE.Color('#ffffff') } },
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform float uTime, uBeat, uRide, uFlash, uCue; uniform vec3 uGlow, uCol;\n${fragment}`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...extra,
    });
    this.flames = new THREE.Mesh(
      model([-1, 1].map((s) => part(new THREE.ConeGeometry(0.14, 1.25, 14, 6, true).translate(0, 0.625, 0), '#fff', { at: [s * 0.44, -0.03, 1.06], turn: [Math.PI / 2, 0, 0] }))),
      glow(`void main() { float z = clamp((vP.z - 1.06) / 1.25, 0.0, 1.0); float f = 0.85 + 0.15 * sin(uTime * 61.0) * sin(uTime * 37.0);
        gl_FragColor = vec4(mix(vec3(0.75, 0.95, 1.0), vec3(0.15, 0.45, 1.0), z) * pow(1.0 - z, 1.6) * 2.4 * f, 1.0); }`),
    );
    this.flames.renderOrder = 7;
    this.body.add(this.flames);

    // Light from the engines on the glass below, which is what shows how high the ship is.
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.2).rotateX(-Math.PI / 2), glow(`void main() { float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(0.35, 0.75, 1.0), uGlow, 0.4) * pow(max(0.0, 1.0 - r), 2.0) * (0.5 + 0.35 * uBeat + 0.8 * uFlash), 1.0); }`));
    this.pool.position.y = -RIDE + 0.06;
    this.pool.renderOrder = 4;
    this.rider.add(this.pool);

    // Closes in on the ship over the last beat before a gate, and meets it on the beat.
    // Two rings, because Overdrive's double gates come so close that both have to show at once.
    this.cues = [0, 1].map(() => new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 8, 1, Math.PI / 8), glow('void main() { gl_FragColor = vec4(mix(uCol, vec3(1.0), uCue * 0.5) * (0.9 + 1.1 * uCue), 1.0); }', { depthTest: false })));
    for (const cue of this.cues) {
      cue.renderOrder = 9;
      cue.position.z = 0.4;
      cue.visible = false;
      this.rider.add(cue);
    }

    this.lamp = new THREE.PointLight('#cfeaff', 14, 26, 1.6);
    this.lamp.position.set(0, 0.9, -1.6);
    this.rider.add(this.lamp);
  }
}
