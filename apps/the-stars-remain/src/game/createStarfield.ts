import * as THREE from 'three';
import {
    ASCENSION,
    QualityLevel,
    smoothRamp,
    StarfieldSystem,
    WORLD_CONFIG
} from './gameTypes';

function createSeededRandom(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

export function createStarfield(initialQuality: QualityLevel): StarfieldSystem {
    const rootGroup = new THREE.Group();
    rootGroup.name = 'StarfieldRoot';

    // 1. HORIZON ATMOSPHERE DOME (Depth-tested at far plane 0.9998 * w so opaque terrain/rocks occlude it)
    const atmosphereGeo = new THREE.SphereGeometry(820, 48, 32);
    const atmosphereMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        uniforms: {
            uZenithColor: { value: new THREE.Color(0x02040a) },
            uMidSkyColor: { value: new THREE.Color(0x060b1a) },
            uHorizonColor: { value: new THREE.Color(0x0d172e) },
            uGroundColor: { value: new THREE.Color(0x03050a) }
        },
        vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        clipPos.z = clipPos.w * 0.9998;
        gl_Position = clipPos;
      }
    `,
        fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = dir.y;

        float up = clamp(y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, up));
        sky = mix(sky, uZenithColor, smoothstep(0.18, 0.82, up));

        float horizonBand = exp(-abs(y) * 14.0);
        sky += vec3(0.03, 0.05, 0.11) * horizonBand;

        vec3 finalColor = mix(uGroundColor, sky, smoothstep(-0.06, 0.01, y));
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `
    });
    const atmosphereMesh = new THREE.Mesh(atmosphereGeo, atmosphereMat);
    atmosphereMesh.frustumCulled = false;
    rootGroup.add(atmosphereMesh);

    // 2. CELESTIAL RIG (Rotates coherently opposite to player locomotion)
    const celestialRig = new THREE.Group();
    celestialRig.name = 'CelestialRig';
    rootGroup.add(celestialRig);

    // Band plane is near-vertical and runs along the spawn-to-monolith line, so the Milky Way
    // rises from behind the monolith and arches overhead. Walking drift pitches the sky about
    // the X axis, which is close to this normal, so the arc slides along itself instead of tipping away.
    const galacticNormal = new THREE.Vector3(0.93, 0.22, -0.29).normalize();
    const galacticUp = new THREE.Vector3(0, 1, 0);
    const galacticRight = new THREE.Vector3().crossVectors(galacticUp, galacticNormal).normalize();
    const galacticForward = new THREE.Vector3().crossVectors(galacticNormal, galacticRight).normalize();
    const galacticBasis = new THREE.Matrix3().set(
        galacticRight.x, galacticForward.x, galacticNormal.x,
        galacticRight.y, galacticForward.y, galacticNormal.y,
        galacticRight.z, galacticForward.z, galacticNormal.z
    );

    // 2A. MILKY WAY NEBULA DOME
    const milkyWayGeo = new THREE.SphereGeometry(800, 64, 48);
    const milkyWayMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uGlow: { value: 1.0 },
            uGalacticNormal: { value: galacticNormal },
            uGalacticRight: { value: galacticRight },
            uGalacticForward: { value: galacticForward }
        },
        vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vWorldDir;
      void main() {
        vLocalDir = normalize(position);
        vWorldDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        clipPos.z = clipPos.w * 0.9996;
        gl_Position = clipPos;
      }
    `,
        fragmentShader: /* glsl */ `
      uniform float uGlow;
      uniform vec3 uGalacticNormal;
      uniform vec3 uGalacticRight;
      uniform vec3 uGalacticForward;
      varying vec3 vLocalDir;
      varying vec3 vWorldDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.05 + vec3(11.3, 7.1, 17.9);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float horizonMask = smoothstep(0.005, 0.16, vWorldDir.y);
        if (horizonMask <= 0.001) discard;

        vec3 d = normalize(vLocalDir);
        float galLat = dot(d, uGalacticNormal);
        float galY = dot(d, uGalacticForward);

        float outerBand = exp(-galLat * galLat * 12.0);
        float innerCore = exp(-galLat * galLat * 48.0);
        float coreLongitude = smoothstep(-0.75, 0.80, galY);

        float n1 = fbm(d * 6.0);
        float n2 = fbm(d * 14.5 + vec3(n1 * 1.9));

        float riftMask = smoothstep(0.32, 0.64, n2) * exp(-galLat * galLat * 115.0);

        float density = outerBand * (0.35 + 0.90 * n1) * (0.50 + 0.60 * coreLongitude);
        density += innerCore * n1 * 0.55 * coreLongitude;
        density *= (1.0 - 0.76 * riftMask);

        vec3 deepBlue = vec3(0.08, 0.12, 0.28);
        vec3 blueViolet = vec3(0.22, 0.19, 0.42);
        vec3 softLavender = vec3(0.36, 0.30, 0.56);
        vec3 dustTeal = vec3(0.10, 0.24, 0.32);
        vec3 warmCore = vec3(0.52, 0.40, 0.44);

        vec3 col = mix(deepBlue, blueViolet, smoothstep(0.12, 0.48, density));
        // Patchy teal dust along the outer band and a warm glow in the core
        col = mix(col, dustTeal, smoothstep(0.45, 0.75, n2) * outerBand * (1.0 - innerCore) * 0.6);
        col = mix(col, softLavender, innerCore * coreLongitude * (1.0 - riftMask) * 0.75);
        col = mix(col, warmCore, innerCore * smoothstep(0.2, 0.9, coreLongitude) * smoothstep(0.45, 0.8, n1) * (1.0 - riftMask) * 0.55);

        float alpha = clamp(density * 0.78 * horizonMask * uGlow, 0.0, 0.85);
        gl_FragColor = vec4(col * alpha, 1.0);
      }
    `
    });
    const milkyWayMesh = new THREE.Mesh(milkyWayGeo, milkyWayMat);
    milkyWayMesh.frustumCulled = false;
    celestialRig.add(milkyWayMesh);

    // 2B. FULL-SPHERE STARFIELD (14,500 stars, depth-tested against opaque world geometry)
    const TOTAL_STARS_HIGH = 14500;
    const TOTAL_STARS_LOW = 8500;
    const positions = new Float32Array(TOTAL_STARS_HIGH * 3);
    const colors = new Float32Array(TOTAL_STARS_HIGH * 3);
    const sizes = new Float32Array(TOTAL_STARS_HIGH);
    const phases = new Float32Array(TOTAL_STARS_HIGH);

    const rand = createSeededRandom(20261025);
    const starPalette = [
        new THREE.Color(0xd8e6ff),
        new THREE.Color(0xf4f6ff),
        new THREE.Color(0xdccfff),
        new THREE.Color(0xfff0dd),
        new THREE.Color(0xb8d0ff),
        new THREE.Color(0xffdcb5),
        new THREE.Color(0x9fc0ff),
        new THREE.Color(0xffc896),
        new THREE.Color(0xffe8b0)
    ];

    const tempVec = new THREE.Vector3();
    const radius = 780;

    for (let i = 0; i < TOTAL_STARS_HIGH; i++) {
        // ~600 bright anchor stars carry the sky; HDR colour (> 1) lets bloom give them a soft halo
        const isAnchorStar = i < 600;
        const isMilkyWayStar = !isAnchorStar && i < 9800;

        if (isMilkyWayStar) {
            const lon = rand() * Math.PI * 2;
            const u = (rand() - 0.5) * 2;
            const lat = u * Math.abs(u) * 0.48 + (rand() - 0.5) * 0.13;
            const cosLat = Math.cos(lat);
            tempVec.set(
                Math.cos(lon) * cosLat,
                Math.sin(lon) * cosLat,
                Math.sin(lat)
            );
            tempVec.applyMatrix3(galacticBasis).normalize();
        } else {
            const u = rand() * 2 - 1;
            const theta = rand() * Math.PI * 2;
            const r = Math.sqrt(Math.max(0, 1 - u * u));
            tempVec.set(r * Math.cos(theta), u, r * Math.sin(theta)).normalize();
        }

        positions[i * 3] = tempVec.x * radius;
        positions[i * 3 + 1] = tempVec.y * radius;
        positions[i * 3 + 2] = tempVec.z * radius;

        const baseColor = starPalette[Math.floor(rand() * starPalette.length)];
        let brightness = 0.52 + rand() * 0.48;

        if (isAnchorStar) {
            const hero = rand() < 0.12;
            sizes[i] = hero ? 5.0 + rand() * 2.0 : 3.2 + rand() * 1.8;
            brightness = hero ? 1.5 + rand() * 0.5 : 1.0 + rand() * 0.45;
        } else if (isMilkyWayStar) {
            const rSize = rand();
            sizes[i] = rSize < 0.85 ? 1.3 + rand() * 1.2 : 2.4 + rand() * 1.3;
            brightness = 0.5 + rand() * 0.55;
        } else {
            const rSize = rand();
            sizes[i] = rSize < 0.80 ? 1.4 + rand() * 1.2 : 2.5 + rand() * 1.4;
            brightness = 0.55 + rand() * 0.5;
        }

        const maxChannel = isAnchorStar ? 2.0 : 1.0;
        colors[i * 3] = Math.min(maxChannel, baseColor.r * brightness);
        colors[i * 3 + 1] = Math.min(maxChannel, baseColor.g * brightness);
        colors[i * 3 + 2] = Math.min(maxChannel, baseColor.b * brightness);
        phases[i] = rand() * Math.PI * 2;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    starGeo.setDrawRange(0, initialQuality === 'high' ? TOTAL_STARS_HIGH : TOTAL_STARS_LOW);

    const starMat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uBrightness: { value: 1.0 }
        },
        vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;

      uniform float uTime;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vHorizonFade;

      void main() {
        vec4 worldVec = modelMatrix * vec4(position, 0.0);
        vec3 worldDir = normalize(worldVec.xyz);

        vHorizonFade = smoothstep(0.012, 0.14, worldDir.y);

        // Bright stars scintillate more deeply and a little slower than the faint field
        float bright = smoothstep(2.8, 4.5, aSize);
        float depth = mix(0.14, 0.38, bright);
        float speed = mix(1.7, 1.15, bright);
        float scint = 0.5 + 0.5 * sin(uTime * speed + aPhase * 6.2831) * sin(uTime * speed * 0.37 + aPhase * 3.1);
        float twinkle = 1.0 - depth * scint;
        vColor = aColor * twinkle;

        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        clipPos.z = clipPos.w * 0.9994;
        gl_Position = clipPos;

        float rawSize = aSize * uPixelRatio * (0.94 + 0.08 * sin(uTime * 1.2 + aPhase));
        gl_PointSize = clamp(rawSize, 1.2, 8.0 * uPixelRatio);
      }
    `,
        fragmentShader: /* glsl */ `
      uniform float uBrightness;
      varying vec3 vColor;
      varying float vHorizonFade;

      void main() {
        if (vHorizonFade <= 0.002) discard;

        vec2 uv = (gl_PointCoord - vec2(0.5)) * 2.0;
        float distSq = dot(uv, uv);
        if (distSq > 1.0) discard;

        float dist = sqrt(distSq);
        float core = exp(-distSq * 5.6);
        float halo = 0.32 * (1.0 - smoothstep(0.0, 1.0, dist));
        float intensity = (core + halo) * vHorizonFade;

        gl_FragColor = vec4(vColor * intensity * 1.25 * uBrightness, intensity);
      }
    `
    });

    const starPoints = new THREE.Points(starGeo, starMat);
    starPoints.frustumCulled = false;
    celestialRig.add(starPoints);

    // 2C. DEPTH-OCCLUDED SHOOTING STARS (head point + fading line + soft glowing trail of points)
    // The first one arrives 3.5-5.5 s into the walk in front of the player; then every 9-16 s,
    // usually somewhere in the player's field of view.
    const TRAIL_SEGMENTS = 8;
    const meteorGeo = new THREE.BufferGeometry();
    const meteorPositions = new Float32Array(TRAIL_SEGMENTS * 3);
    const meteorAlphas = new Float32Array(TRAIL_SEGMENTS);
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        const t = 1 - i / (TRAIL_SEGMENTS - 1);
        meteorAlphas[i] = Math.pow(t, 1.7);
    }

    const meteorPosAttr = new THREE.BufferAttribute(meteorPositions, 3);
    meteorPosAttr.setUsage(THREE.DynamicDrawUsage);
    meteorGeo.setAttribute('position', meteorPosAttr);
    meteorGeo.setAttribute('aTrailAlpha', new THREE.BufferAttribute(meteorAlphas, 1));

    const meteorMat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uOpacity: { value: 0 },
            uColor: { value: new THREE.Color(0xe3efff) }
        },
        vertexShader: /* glsl */ `
      attribute float aTrailAlpha;
      varying float vTrailAlpha;
      varying float vHorizonMask;

      void main() {
        vTrailAlpha = aTrailAlpha;
        vec3 worldDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        vHorizonMask = smoothstep(0.04, 0.16, worldDir.y);

        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        // Depth 0.9993 * w keeps shooting stars strictly behind all opaque rocks, dunes, and monolith
        clipPos.z = clipPos.w * 0.9993;
        gl_Position = clipPos;
      }
    `,
        fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vTrailAlpha;
      varying float vHorizonMask;

      void main() {
        float a = vTrailAlpha * uOpacity * vHorizonMask;
        if (a <= 0.002) discard;
        gl_FragColor = vec4(uColor * a, a);
      }
    `
    });

    const meteorLine = new THREE.Line(meteorGeo, meteorMat);
    meteorLine.frustumCulled = false;
    meteorLine.visible = false;
    celestialRig.add(meteorLine);

    // Brief bright head point on the shooting star
    const meteorHeadGeo = new THREE.BufferGeometry();
    const meteorHeadPos = new Float32Array(3);
    const meteorHeadPosAttr = new THREE.BufferAttribute(meteorHeadPos, 3);
    meteorHeadPosAttr.setUsage(THREE.DynamicDrawUsage);
    meteorHeadGeo.setAttribute('position', meteorHeadPosAttr);

    const meteorHeadMat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uOpacity: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
        },
        vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      varying float vHorizonMask;
      void main() {
        vec3 worldDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        vHorizonMask = smoothstep(0.04, 0.16, worldDir.y);
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        clipPos.z = clipPos.w * 0.9993;
        gl_Position = clipPos;
        gl_PointSize = 3.8 * uPixelRatio;
      }
    `,
        fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vHorizonMask;
      void main() {
        vec2 uv = (gl_PointCoord - vec2(0.5)) * 2.0;
        float distSq = dot(uv, uv);
        if (distSq > 1.0) discard;
        float falloff = exp(-distSq * 4.5) * uOpacity * vHorizonMask;
        gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * falloff, falloff);
      }
    `
    });

    const meteorHeadPoint = new THREE.Points(meteorHeadGeo, meteorHeadMat);
    meteorHeadPoint.frustumCulled = false;
    meteorHeadPoint.visible = false;
    celestialRig.add(meteorHeadPoint);

    // Thick glowing streak: many soft points along the path, shrinking and fading toward the tail
    const GLOW_SAMPLES = 36;
    const glowPositions = new Float32Array(GLOW_SAMPLES * 3);
    const glowFade = new Float32Array(GLOW_SAMPLES);
    for (let i = 0; i < GLOW_SAMPLES; i++) {
        glowFade[i] = 1 - i / (GLOW_SAMPLES - 1);
    }
    const glowGeo = new THREE.BufferGeometry();
    const glowPosAttr = new THREE.BufferAttribute(glowPositions, 3);
    glowPosAttr.setUsage(THREE.DynamicDrawUsage);
    glowGeo.setAttribute('position', glowPosAttr);
    glowGeo.setAttribute('aFade', new THREE.BufferAttribute(glowFade, 1));
    const glowMat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uOpacity: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uColor: { value: new THREE.Color(0xcfe3ff) }
        },
        vertexShader: /* glsl */ `
      attribute float aFade;
      uniform float uPixelRatio;
      varying float vFade;
      varying float vHorizonMask;
      void main() {
        vFade = aFade;
        vec3 worldDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        vHorizonMask = smoothstep(0.04, 0.16, worldDir.y);
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        clipPos.z = clipPos.w * 0.9993;
        gl_Position = clipPos;
        gl_PointSize = (1.4 + 3.6 * aFade * aFade) * uPixelRatio;
      }
    `,
        fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vFade;
      varying float vHorizonMask;
      void main() {
        vec2 uv = (gl_PointCoord - vec2(0.5)) * 2.0;
        float distSq = dot(uv, uv);
        if (distSq > 1.0) discard;
        float a = exp(-distSq * 3.2) * pow(vFade, 1.4) * uOpacity * vHorizonMask * 0.55;
        if (a <= 0.002) discard;
        gl_FragColor = vec4(uColor * a, a);
      }
    `
    });
    const meteorGlow = new THREE.Points(glowGeo, glowMat);
    meteorGlow.frustumCulled = false;
    meteorGlow.visible = false;
    celestialRig.add(meteorGlow);

    const getNextMeteorInterval = (isInitial: boolean): number => {
        return isInitial ? 3.5 + Math.random() * 2.0 : 9 + Math.random() * 7;
    };
    let isFirstMeteor = true;

    let meteorTimer = getNextMeteorInterval(true);
    let meteorActive = false;
    let meteorAge = 0;
    let meteorDuration = 0.85;
    let meteorPeakBrightness = 0.72;
    const meteorStart = new THREE.Vector3();
    const meteorVelocity = new THREE.Vector3();

    // Movement-driven celestial counter-drift state
    let accumPitch = 0;
    let accumRoll = 0;
    let accumYaw = 0;
    let smoothedVelX = 0;
    let smoothedVelZ = 0;

    // Ascension: the whole sky wheels around the zenith (integrated so it eases in/out)
    let ascensionSpin = 0;
    // 0..1 nearness to the monolith; eased so the sky swells and settles gently
    let approachTarget = 0;
    let approachCurrent = 0;
    const ASCENSION_SPIN_PEAK_RAD_PER_SEC = 1.15;

    return {
        group: rootGroup,

        update(dt, elapsedTime, playerPos, resolvedDx, resolvedDz, pixelRatio, allowShootingStars, ascensionTime, viewYaw) {
            rootGroup.position.copy(playerPos);

            starMat.uniforms.uTime.value = elapsedTime;
            starMat.uniforms.uPixelRatio.value = pixelRatio;
            meteorHeadMat.uniforms.uPixelRatio.value = pixelRatio;
            glowMat.uniforms.uPixelRatio.value = pixelRatio;

            const safeDt = Math.max(dt, 0.0001);
            const instVelX = resolvedDx / safeDt;
            const instVelZ = resolvedDz / safeDt;
            const smoothFactor = 1 - Math.exp(-safeDt * 8.5);
            smoothedVelX += (instVelX - smoothedVelX) * smoothFactor;
            smoothedVelZ += (instVelZ - smoothedVelZ) * smoothFactor;

            const driftScale = WORLD_CONFIG.STAR_DRIFT_RAD_PER_UNIT;
            accumPitch += -smoothedVelZ * safeDt * driftScale;
            accumRoll += smoothedVelX * safeDt * (driftScale * 0.85);
            accumYaw += -smoothedVelX * safeDt * (driftScale * 0.45);

            const siderealYaw = elapsedTime * 0.0006;
            const velocityLagPitch = -smoothedVelZ * 0.0042;
            const velocityLagRoll = smoothedVelX * 0.0035;

            celestialRig.rotation.order = 'YXZ';
            celestialRig.rotation.x = accumPitch + velocityLagPitch;
            celestialRig.rotation.z = accumRoll + velocityLagRoll;
            let spinEnvelope = 0;
            if (ascensionTime >= 0) {
                const rampUp = smoothRamp(ascensionTime, ASCENSION.SPIN_START, ASCENSION.SPIN_PEAK);
                const rampDown = 1 - smoothRamp(ascensionTime, ASCENSION.SPIN_PEAK + 0.6, ASCENSION.SPIN_END);
                spinEnvelope = rampUp * rampDown;
                ascensionSpin += spinEnvelope * ASCENSION_SPIN_PEAK_RAD_PER_SEC * safeDt;
            }
            approachCurrent += (approachTarget - approachCurrent) * (1 - Math.exp(-safeDt * 1.4));
            starMat.uniforms.uBrightness.value = 1.0 + spinEnvelope * 0.9 + approachCurrent * 0.35;
            milkyWayMat.uniforms.uGlow.value = 1.0 + approachCurrent * 0.4;

            celestialRig.rotation.y = accumYaw + siderealYaw + ascensionSpin;

            // Suspend active shooting stars if entering monolith reflection so quote is never distracted
            if (!allowShootingStars) {
                if (meteorActive) {
                    meteorActive = false;
                    meteorLine.visible = false;
                    meteorHeadPoint.visible = false;
                    meteorGlow.visible = false;
                    glowMat.uniforms.uOpacity.value = 0;
                    meteorMat.uniforms.uOpacity.value = 0;
                    meteorHeadMat.uniforms.uOpacity.value = 0;
                }
                return;
            }

            if (!meteorActive) {
                meteorTimer -= safeDt;
                if (meteorTimer <= 0) {
                    meteorActive = true;
                    meteorAge = 0;
                    meteorDuration = 0.95 + Math.random() * 0.4;
                    meteorPeakBrightness = 0.85 + Math.random() * 0.2;

                    // Aim where the player is looking: the first one always, later ones most of the time.
                    // The view direction is converted into the rotating celestial rig's frame.
                    const forwardWorldAz = Math.atan2(-Math.cos(viewYaw), -Math.sin(viewYaw));
                    const forwardLocalAz = forwardWorldAz + celestialRig.rotation.y;
                    const inView = isFirstMeteor || Math.random() < 0.7;
                    const az = inView
                        ? forwardLocalAz + (Math.random() - 0.5) * (isFirstMeteor ? 0.5 : 1.3)
                        : Math.random() * Math.PI * 2;
                    const el = inView ? 0.34 + Math.random() * 0.22 : 0.36 + Math.random() * 0.68;
                    isFirstMeteor = false;
                    const r = 740;
                    meteorStart.set(
                        Math.cos(az) * Math.cos(el) * r,
                        Math.sin(el) * r,
                        Math.sin(az) * Math.cos(el) * r
                    );

                    const sweep = Math.random() < 0.5 ? 1 : -1;
                    const tangent = new THREE.Vector3(
                        -Math.sin(az) * sweep + (Math.random() - 0.5) * 0.4,
                        -0.18 - Math.random() * 0.22,
                        Math.cos(az) * sweep + (Math.random() - 0.5) * 0.4
                    ).normalize();

                    meteorVelocity.copy(tangent).multiplyScalar(250 + Math.random() * 75);
                    meteorLine.visible = true;
                    meteorHeadPoint.visible = true;
                    meteorGlow.visible = true;
                }
            } else {
                meteorAge += safeDt;
                const t = meteorAge / meteorDuration;
                if (t >= 1) {
                    meteorActive = false;
                    meteorLine.visible = false;
                    meteorHeadPoint.visible = false;
                    meteorGlow.visible = false;
                    meteorMat.uniforms.uOpacity.value = 0;
                    meteorHeadMat.uniforms.uOpacity.value = 0;
                    glowMat.uniforms.uOpacity.value = 0;
                    meteorTimer = getNextMeteorInterval(false);
                } else {
                    const trailTimeSpan = 0.3;
                    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
                        const segTime = Math.max(0, meteorAge - (i / (TRAIL_SEGMENTS - 1)) * trailTimeSpan);
                        const sx = meteorStart.x + meteorVelocity.x * segTime;
                        const sy = meteorStart.y + meteorVelocity.y * segTime;
                        const sz = meteorStart.z + meteorVelocity.z * segTime;
                        meteorPosAttr.setXYZ(i, sx, sy, sz);
                        if (i === 0) {
                            meteorHeadPosAttr.setXYZ(0, sx, sy, sz);
                        }
                    }
                    const glowTimeSpan = 0.36;
                    for (let i = 0; i < GLOW_SAMPLES; i++) {
                        const segTime = Math.max(0, meteorAge - (i / (GLOW_SAMPLES - 1)) * glowTimeSpan);
                        glowPosAttr.setXYZ(
                            i,
                            meteorStart.x + meteorVelocity.x * segTime,
                            meteorStart.y + meteorVelocity.y * segTime,
                            meteorStart.z + meteorVelocity.z * segTime
                        );
                    }
                    glowPosAttr.needsUpdate = true;
                    meteorPosAttr.needsUpdate = true;
                    meteorHeadPosAttr.needsUpdate = true;

                    // Smooth fade in and graceful tail fade out
                    const envelope = Math.sin(t * Math.PI) * (1 - t * 0.25);
                    const currentOpacity = envelope * meteorPeakBrightness;
                    meteorMat.uniforms.uOpacity.value = currentOpacity;
                    meteorHeadMat.uniforms.uOpacity.value = currentOpacity;
                    glowMat.uniforms.uOpacity.value = currentOpacity;
                }
            }
        },

        setApproach(amount) {
            approachTarget = Math.max(0, Math.min(1, amount));
        },

        setQuality(quality) {
            starGeo.setDrawRange(0, quality === 'high' ? TOTAL_STARS_HIGH : TOTAL_STARS_LOW);
        },

        reset(spawnPos) {
            rootGroup.position.copy(spawnPos);
            accumPitch = 0;
            accumRoll = 0;
            accumYaw = 0;
            smoothedVelX = 0;
            smoothedVelZ = 0;
            ascensionSpin = 0;
            approachTarget = 0;
            approachCurrent = 0;
            milkyWayMat.uniforms.uGlow.value = 1.0;
            starMat.uniforms.uBrightness.value = 1.0;
            celestialRig.rotation.set(0, 0, 0);
            meteorActive = false;
            meteorLine.visible = false;
            meteorHeadPoint.visible = false;
            meteorMat.uniforms.uOpacity.value = 0;
            meteorHeadMat.uniforms.uOpacity.value = 0;
            meteorGlow.visible = false;
            glowMat.uniforms.uOpacity.value = 0;
            meteorTimer = getNextMeteorInterval(true);
            isFirstMeteor = true;
        },

        dispose() {
            atmosphereGeo.dispose();
            atmosphereMat.dispose();
            milkyWayGeo.dispose();
            milkyWayMat.dispose();
            starGeo.dispose();
            starMat.dispose();
            meteorGeo.dispose();
            meteorMat.dispose();
            meteorHeadGeo.dispose();
            meteorHeadMat.dispose();
            glowGeo.dispose();
            glowMat.dispose();
        }
    };
}